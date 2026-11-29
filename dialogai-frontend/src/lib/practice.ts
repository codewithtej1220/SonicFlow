import { api } from "@/lib/api";
import type { ScenarioType } from "@/lib/types";

export interface PracticeGoal {
  id: string;
  topic: string;
  description: string;
  focus: string;
  scenario: ScenarioType;
  minutes: number | null;
  date: string;
}

export interface PracticeContext {
  goal?: PracticeGoal;
  daily?: string;
}

interface PracticeJournal {
  goals: PracticeGoal[];
  sessions: Record<string, PracticeContext>;
}

function journalKey(userId: string) {
  return `sonicflow-practice:${userId}`;
}

export function readJournal(userId: string): PracticeJournal {
  try {
    const stored = localStorage.getItem(journalKey(userId));
    if (stored) return JSON.parse(stored) as PracticeJournal;
  } catch {}
  return { goals: [], sessions: {} };
}

export function saveGoal(userId: string, goal: PracticeGoal) {
  const journal = readJournal(userId);
  const goals = [goal, ...journal.goals.filter((item) => item.id !== goal.id)];
  localStorage.setItem(journalKey(userId), JSON.stringify({ ...journal, goals }));
  return goals;
}

export async function startPractice(userId: string, scenario: ScenarioType, context: PracticeContext) {
  const { id } = await api.createSession(scenario);
  if (context.goal || context.daily) {
    const journal = readJournal(userId);
    journal.sessions[id] = context;
    localStorage.setItem(journalKey(userId), JSON.stringify(journal));
  }
  return `/session?session_id=${encodeURIComponent(id)}&scenario=${scenario}`;
}

export function dayKey(date: Date): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

const dailyPrompts = [
  "Explain one thing you learned today.",
  "Tell a story about a small win.",
  "Describe your favourite place without naming it.",
  "Teach someone a skill in one minute.",
  "Recommend a film, book, or song.",
  "Explain a tricky idea in plain language.",
  "Talk about something you’re looking forward to.",
];

export function dailyPrompt(offset = 0) {
  const day = new Date();
  const dayNumber = Math.floor(Date.UTC(day.getFullYear(), day.getMonth(), day.getDate()) / 86400000);
  return dailyPrompts[(dayNumber + offset) % dailyPrompts.length];
}
