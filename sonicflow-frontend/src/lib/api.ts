import type {
  ApiErrorBody,
  CommunicationSession,
  ScenarioType,
  TokenPair,
  User,
} from "@/lib/types";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

const ACCESS_TOKEN_KEY = "sonicflow_access_token";
const REFRESH_TOKEN_KEY = "sonicflow_refresh_token";

// Tokens live in localStorage rather than httpOnly cookies for this phase.
// That's simpler to wire up end-to-end but means they're readable by any JS
// on the page (XSS risk). Before a real production launch, move this to a
// Next.js route-handler proxy that sets httpOnly cookies — noted here so it
// doesn't get forgotten, same as the backend's process-local revocation set.

export function getAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(ACCESS_TOKEN_KEY);
}

function getRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function storeTokens(tokens: TokenPair): void {
  window.localStorage.setItem(ACCESS_TOKEN_KEY, tokens.access_token);
  window.localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refresh_token);
}

export function clearTokens(): void {
  window.localStorage.removeItem(ACCESS_TOKEN_KEY);
  window.localStorage.removeItem(REFRESH_TOKEN_KEY);
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function parseError(res: Response): Promise<never> {
  let detail = res.statusText;
  try {
    const body = (await res.json()) as ApiErrorBody;
    if (body.detail) {
      // FastAPI Pydantic validation errors return detail as an array
      if (Array.isArray(body.detail)) {
        type ValidationError = { loc?: string[]; msg?: string };
        const messages = body.detail.map((err: ValidationError) => {
          const field = err.loc?.slice(1).join('.') || 'field';
          return `${field}: ${err.msg ?? 'invalid value'}`;
        });
        detail = messages.join('; ');
      } else {
        detail = body.detail;
      }
    }
  } catch {
    // body wasn't JSON — fall back to statusText
  }
  throw new ApiError(res.status, detail);
}

interface RequestOptions {
  method?: string;
  body?: unknown;
  auth?: boolean;
}

/** fetch with the login attached. An expired login is renewed once, then the request is sent again. */
export async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const send = () => {
    const token = getAccessToken();
    return fetch(`${API_URL}${path}`, {
      ...init,
      headers: { ...init.headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    });
  };
  const res = await send();
  return res.status === 401 && (await tryRefresh()) ? send() : res;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, auth = true } = options;
  const init: RequestInit = {
    method,
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  };
  const res = auth ? await authFetch(path, init) : await fetch(`${API_URL}${path}`, init);

  if (!res.ok) {
    await parseError(res);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

let refreshing: Promise<boolean> | null = null;

/** Requests that fail together share one renewal. */
function tryRefresh(): Promise<boolean> {
  refreshing ??= renewLogin().finally(() => { refreshing = null; });
  return refreshing;
}

async function renewLogin(): Promise<boolean> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;
  try {
    const res = await fetch(`${API_URL}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!res.ok) {
      // Only a rejected login logs the student out, not a server that is restarting.
      if (res.status === 401) clearTokens();
      return false;
    }
    storeTokens((await res.json()) as TokenPair);
    return true;
  } catch {
    return false;
  }
}

async function downloadReport(sessionId: string, kind: "pdf" | "csv"): Promise<void> {
  const res = await authFetch(`/reports/${sessionId}/${kind}?utc_offset=${-new Date().getTimezoneOffset()}`);
  if (!res.ok) await parseError(res);   // otherwise the error itself would be saved as the report
  const url = URL.createObjectURL(await res.blob());
  const a = document.createElement("a");
  a.href = url;
  a.download = `sonicflow-report-${sessionId.slice(0, 8)}.${kind}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export const api = {
  register: (email: string, full_name: string, password: string) =>
    request<User>("/auth/register", {
      method: "POST",
      body: { email, full_name, password },
      auth: false,
    }),

  login: (email: string, password: string) =>
    request<TokenPair>("/auth/login", {
      method: "POST",
      body: { email, password },
      auth: false,
    }),

  logout: () => request<void>("/auth/logout", { method: "POST" }),

  me: () => request<User>("/auth/me"),

  createSession: (scenario_type: ScenarioType) =>
    request<CommunicationSession>("/sessions/create", {
      method: "POST",
      body: { scenario_type },
    }),

  startSession: (sessionId: string) =>
    request<CommunicationSession>(`/sessions/${sessionId}/start`, { method: "POST" }),

  endSession: (sessionId: string) =>
    request<CommunicationSession>(`/sessions/${sessionId}/end`, { method: "POST" }),

  getSession: (sessionId: string) => request<CommunicationSession>(`/sessions/${sessionId}`),

  listSessions: () => request<CommunicationSession[]>("/sessions"),
};

// ---- Analytics ----
export const analyticsApi = {
  getSession: (sessionId: string) =>
    request<import("@/lib/types").SessionAnalytics>(`/analytics/session/${sessionId}`),

  getHistory: () =>
    request<import("@/lib/types").SessionAnalytics[]>("/analytics/history"),

  getDetails: (sessionId: string) =>
    request<import("@/lib/types").SessionDetails>(`/analytics/session/${sessionId}/details`),

  downloadPDF: (sessionId: string) => downloadReport(sessionId, "pdf"),
  downloadCSV: (sessionId: string) => downloadReport(sessionId, "csv"),

  uploadAudio: (sessionId: string, blob: Blob, videoBlob?: Blob | null, wisprText?: string) => {
    const form = new FormData();
    const ext = blob.type.includes("mp4") ? "mp4" : blob.type.includes("ogg") ? "ogg" : "webm";
    form.append("audio", blob, `session.${ext}`);
    if (wisprText) form.append("wispr_text", wisprText);
    if (videoBlob && videoBlob.size > 0) {
      form.append("video", videoBlob, "session-video.webm");
    }
    return authFetch(`/feedback/upload/${sessionId}`, { method: "POST", body: form });
  },
};

// ---- Live coaching ----
export const liveApi = {
  postEvents: (
    sessionId: string,
    events: { category: string; severity: string; message: string; timestamp_offset_seconds: number }[],
  ) => request<{ stored: number }>(`/cv/events/${sessionId}`, { method: "POST", body: { events } }),
};

// ---- Admin ----
export const adminApi = {
  listUsers: () => request<import("@/lib/types").User[]>("/admin/users"),
  listSessions: () =>
    request<import("@/lib/types").CommunicationSession[]>("/admin/sessions"),
  health: () =>
    request<{ status: string; counts: Record<string, number> }>("/admin/health"),
  deactivateUser: (userId: string) =>
    request<void>(`/admin/users/${userId}/deactivate`, { method: "POST" }),
  activateUser: (userId: string) =>
    request<void>(`/admin/users/${userId}/activate`, { method: "POST" }),
};

export interface ParsedSetup {
  scenario_type: ScenarioType | null;
  topic: string | null;
  minutes: number | null;
  date: string | null;
}

export type PracticeBadge = "filler_fighter" | "steady_pace" | "eye_contact_ace" | "comeback";

export interface PracticeAttempt {
  n: number;
  session_id: string;
  date: string | null;
  finished_at?: string | null;
  fillers_per_min: number | null;
  wpm: number | null;
  slips_per_min: number | null;
  gap_percent: number | null;
  badges: PracticeBadge[];
}

export interface CoachFeedback {
  analysed: boolean;
  fix_text: string | null;
  try_sentence: string | null;
  language: string;
  badges: PracticeBadge[];
  structure?: Record<string, boolean | null>;
  bridges?: { original: string; english: string | null; hints: Record<string, string> }[];
  keys: { llm: boolean; message: string | null };
}

export interface TranscriptComparison {
  gap_percent: number;
  raw_words: number;
  saved: boolean;
  /** Joining every `said` (or every `meant`) gives the full text back. */
  parts: { kind: "same" | "filler" | "removed" | "changed" | "added" | "punctuation"; said: string; meant: string }[];
}

export interface CorrectedTranscript {
  text: string;
  source: "ai" | "rules";
  keys: CoachFeedback["keys"];
}

export const coachApi = {
  parseSetup: (text: string, today: string) => request<ParsedSetup>("/setup/parse", { method: "POST", body: { text, today }, auth: false }),
  corrected: (id: string) => request<CorrectedTranscript>(`/coach/corrected/${id}`),
  compare: (id: string, clean_text: string, topic?: string) =>
    request<TranscriptComparison>(`/coach/said-vs-meant/${id}`, { method: "POST", body: { clean_text, topic } }),
  progress: () => request<{ attempts: PracticeAttempt[] }>("/coach/progress"),
  feedback: (id: string, lang: "en" | "hi" = "en") => request<CoachFeedback>(`/coach/feedback/${id}?lang=${lang}`),
};
