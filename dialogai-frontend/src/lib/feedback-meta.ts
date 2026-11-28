import {
  Activity,
  AudioLines,
  Eye,
  Hand,
  Lightbulb,
  MessageSquareText,
  PersonStanding,
  ScanFace,
  Sparkles,
  Timer,
  User,
  type LucideIcon,
} from "lucide-react";

export interface CategoryMeta {
  label: string;
  icon: LucideIcon;
  /** Group for filtering on the analytics timeline. */
  group: "speech" | "voice" | "body" | "content";
}

export const CATEGORY_META: Record<string, CategoryMeta> = {
  filler_words: { label: "Fillers", icon: MessageSquareText, group: "speech" },
  speaking_pace: { label: "Pace", icon: Timer, group: "speech" },
  clarity: { label: "Clarity", icon: Sparkles, group: "content" },
  knowledge_gap: { label: "Content gap", icon: Lightbulb, group: "content" },
  voice: { label: "Voice", icon: AudioLines, group: "voice" },
  eye_contact: { label: "Eye contact", icon: Eye, group: "body" },
  head_movement: { label: "Head movement", icon: ScanFace, group: "body" },
  posture: { label: "Posture", icon: PersonStanding, group: "body" },
  gestures: { label: "Gestures", icon: Hand, group: "body" },
  body_language: { label: "Presence", icon: User, group: "body" },
  general: { label: "General", icon: Activity, group: "speech" },
};

export const categoryMeta = (c: string): CategoryMeta => CATEGORY_META[c] ?? CATEGORY_META.general;

export const SEVERITY_STYLES = {
  warning: { text: "text-flag", border: "border-flag/40", bg: "bg-flag/10", dot: "bg-flag", hex: "#ff6b6b" },
  info: { text: "text-signal", border: "border-signal/40", bg: "bg-signal/10", dot: "bg-signal", hex: "#ff9f4a" },
  positive: { text: "text-pulse", border: "border-pulse/40", bg: "bg-pulse/10", dot: "bg-pulse", hex: "#54d6c4" },
} as const;

export const severityStyle = (s: string) => SEVERITY_STYLES[s as keyof typeof SEVERITY_STYLES] ?? SEVERITY_STYLES.info;

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function scoreTone(score: number): "pulse" | "signal" | "flag" {
  if (score >= 70) return "pulse";
  if (score >= 45) return "signal";
  return "flag";
}
