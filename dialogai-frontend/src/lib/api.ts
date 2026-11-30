import type {
  ApiErrorBody,
  CommunicationSession,
  ScenarioType,
  TokenPair,
  User,
} from "@/lib/types";

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

const ACCESS_TOKEN_KEY = "dialogai_access_token";
const REFRESH_TOKEN_KEY = "dialogai_refresh_token";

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
  /** Internal: prevents infinite retry loops on the refresh call itself. */
  _isRetry?: boolean;
}

async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, auth = true, _isRetry = false } = options;

  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (auth) {
    const token = getAccessToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const url = `${API_URL}${path}`;

  const res = await fetch(url, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (res.status === 401 && auth && !_isRetry && getRefreshToken()) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      return request<T>(path, { ...options, _isRetry: true });
    }
  }

  if (!res.ok) {
    await parseError(res);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

async function tryRefresh(): Promise<boolean> {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;
  try {
    const res = await fetch(`${API_URL}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!res.ok) {
      clearTokens();
      return false;
    }
    const tokens = (await res.json()) as TokenPair;
    storeTokens(tokens);
    return true;
  } catch {
    clearTokens();
    return false;
  }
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

  downloadPDF: (sessionId: string): void => {
    const token = getAccessToken();
    // Trigger browser download by creating a temporary anchor
    const a = document.createElement("a");
    a.href = `${API_URL}/reports/${sessionId}/pdf`;
    a.download = `sonicflow-report-${sessionId.slice(0,8)}.pdf`;
    // Add auth via a fetch-then-blob approach (anchors can't set headers)
    fetch(`${API_URL}/reports/${sessionId}/pdf`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        a.href = url;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      });
  },

  downloadCSV: (sessionId: string): void => {
    const token = getAccessToken();
    fetch(`${API_URL}/reports/${sessionId}/csv`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.blob())
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `sonicflow-report-${sessionId.slice(0,8)}.csv`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      });
  },

  uploadAudio: (sessionId: string, blob: Blob, videoBlob?: Blob | null, wisprText?: string) => {
    const token = getAccessToken();
    if (!token) throw new Error("Not authenticated - please log in again");

    const form = new FormData();
    const ext = blob.type.includes("mp4") ? "mp4" : blob.type.includes("ogg") ? "ogg" : "webm";
    form.append("audio", blob, `session.${ext}`);
    if (wisprText) form.append("wispr_text", wisprText);
    if (videoBlob && videoBlob.size > 0) {
      form.append("video", videoBlob, "session-video.webm");
    }
    return fetch(`${API_URL}/feedback/upload/${sessionId}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    });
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
  parseSetup: (text: string) => request<ParsedSetup>("/setup/parse", { method: "POST", body: { text }, auth: false }),
  corrected: (id: string) => request<CorrectedTranscript>(`/coach/corrected/${id}`),
  compare: (id: string, clean_text: string, topic?: string) =>
    request<TranscriptComparison>(`/coach/said-vs-meant/${id}`, { method: "POST", body: { clean_text, topic } }),
  progress: () => request<{ attempts: PracticeAttempt[] }>("/coach/progress"),
  feedback: (id: string, lang: "en" | "hi" = "en") => request<CoachFeedback>(`/coach/feedback/${id}?lang=${lang}`),
};
