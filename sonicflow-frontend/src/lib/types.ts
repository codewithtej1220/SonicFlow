// Mirrors app/schemas/* on the backend. Keep in sync manually for now —
// codegen from the OpenAPI schema is a reasonable upgrade once this is
// past v1.

export type UserRole = "user" | "admin";

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
}

export interface TokenPair {
  access_token: string;
  refresh_token: string;
  token_type: string;
}

export type ScenarioType =
  | "presentation_practice"
  | "interview_simulation"
  | "group_discussion"
  | "casual_conversation"
  | "public_speaking"
  | "meeting_simulation";

export type SessionStatus = "created" | "active" | "completed" | "abandoned";

export interface CommunicationSession {
  id: string;
  user_id: string;
  scenario_id: string;
  status: SessionStatus;
  started_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  created_at: string;
  scenario_type: ScenarioType | null;
  analysis_status: string | null;
}

export interface ApiErrorBody {
  detail: string;
}

// ---- Analytics ----
export type FeedbackCategory =
  | "filler_words" | "speaking_pace" | "clarity"
  | "eye_contact" | "knowledge_gap" | "general"
  | "voice" | "body_language" | "head_movement" | "gestures" | "posture";

export type FeedbackSeverity = "info" | "warning" | "positive";

export interface FeedbackEvent {
  id: string;
  session_id: string;
  category: FeedbackCategory;
  severity: FeedbackSeverity;
  message: string;
  timestamp_offset_seconds: number;
  source_module: string;
}

export interface CommunicationScore {
  id: string;
  session_id: string;
  clarity_score: number;
  confidence_score: number;
  engagement_score: number;
  overall_score: number;
  filler_word_count: number;
  words_per_minute: number;
  body_language_score: number | null;
  content_score: number | null;
  pace_score: number | null;
  created_at: string;
}

export interface SessionAnalytics {
  session_id: string;
  score: CommunicationScore | null;
  feedback: FeedbackEvent[];
  transcript_count: number;
  duration_seconds: number | null;
  has_video: boolean;
  analysis_status: "pending" | "processing" | "done" | "failed" | null;
  analysis_error: string | null;
  scenario_type: ScenarioType | null;
  scenario_name: string | null;
  started_at: string | null;
}

export interface TranscriptMark {
  index: number;
  length: number;
  kind: "vocal" | "verbal" | "vague" | "hedge" | "repetition" | "unclear" | "hindi";
  word: string;
}

export interface InsightTranscriptSegment {
  start: number;
  end: number;
  text: string;
  marks: TranscriptMark[];
}

export interface RubricItem {
  id: string;
  label: string;
  score: number;
  feedback: string;
  evidence: string;
}

export interface RewriteItem {
  original: string;
  improved: string;
  why: string;
  timestamp: number | null;
}

export interface VoiceInsights {
  pitch_median_hz: number;
  pitch_variability_st: number;
  pitch_range_st: number;
  volume_mean_db: number;
  volume_variability_db: number;
  trailing_off_ratio: number;
  speech_ratio: number;
  is_monotone: boolean;
  is_quiet: boolean;
  expressiveness_score: number;
}

export interface BodyInsights {
  sample_count: number;
  eye_contact_rate: number;
  avg_attention: number;
  head_stability: number;
  nod_count: number;
  shake_count: number;
  posture_score: number | null;
  gesture_activity: number | null;
  fidget_rate: number | null;
  face_touch_count: number;
  arms_crossed_ratio: number | null;
  looking_away_events: number;
  out_of_frame_seconds: number;
  smile_ratio: number;
  expression_distribution: Record<string, number>;
  engagement_score: number;
  body_language_score: number;
}

export interface SessionInsights {
  version: number;
  scenario: { key: ScenarioType; name: string; goal: string; wpm_range: [number, number]; target_duration: [number, number] };
  speech: {
    total_words: number;
    duration_seconds: number;
    words_per_minute: number;
    articulation_rate: number;
    pace_label: "slow" | "normal" | "fast";
    pace_variability: number;
    filler_count: number;
    fillers_per_minute: number;
    filler_breakdown: Record<string, number>;
    filler_kinds: { vocal: number; verbal: number; vague: number };
    hedge_count: number;
    hedge_breakdown: Record<string, number>;
    repetition_count: number;
    pauses: { count: number; long_count: number; longest: number; total_seconds: number };
    pace_timeline: { start: number; end: number; wpm: number; filler_count: number }[];
    filler_timeline: { t: number; word: string; kind: string }[];
    filler_bursts: { t: number; count: number; words: string[] }[];
    filler_tolerance_per_min: number;
    /** Missing for recordings made before Hindi slips were counted. */
    slips_per_minute?: number;
    hindi_share?: number;
    bridges?: unknown[];
  };
  transcript_source?: "wispr" | "shruti" | null;
  voice: VoiceInsights | null;
  body: BodyInsights | null;
  engagement_timeline: { t: number; attention: number; eye_contact: boolean; posture: number | null; head_movement: number | null }[];
  scores: { pace: number | null; body_language: number | null; content: number | null };
  rubric: RubricItem[];
  rewrites: RewriteItem[];
  drills: string[];
  suggestions: string[];
  knowledge_gaps: string[];
  keywords: string[];
  coach_summary: string;
  nlp_source: "gpt" | "heuristic";
  transcript: InsightTranscriptSegment[];
}

export interface SessionDetails {
  session_id: string;
  report: { summary: string | null; strengths: string | null; weaknesses: string | null; recommendations: string | null } | null;
  insights: SessionInsights | null;
}

