import type { ScenarioType } from "@/lib/types";

/**
 * Scenario content for the practice UI: what the user sees and hears.
 *
 * Scoring targets (pace range, rubric, weights) live on the backend in
 * app/intelligence/scenarios.py — keep `wpmRange` here in sync with it so
 * the live pace meter agrees with the final analysis.
 */
export interface ScenarioConfig {
  type: ScenarioType;
  name: string;
  tagline: string;
  description: string;
  why: string;
  /** Who the user is talking to — shown on the prompt card. */
  counterpart: string;
  /** Rotating prompts; for interviews/meetings these are the "AI" turns. */
  prompts: string[];
  tips: string[];
  focus: string[];
  wpmRange: [number, number];
  /** Suggested length in seconds. */
  targetSeconds: [number, number];
  difficulty: "Starter" | "Intermediate" | "Advanced";
  /** Filler tolerance per minute before the live coach warns. */
  fillerTolerancePerMin: number;
}

export const SCENARIOS: ScenarioConfig[] = [
  {
    type: "interview_simulation",
    name: "Interview Simulation",
    tagline: "Answer like the strongest candidate in the room.",
    description: "Behavioural and situational questions from an AI interviewer. Scored on STAR structure, measurable results, and confident delivery.",
    why: "Use this before an interview to turn past work into specific stories you can recall under pressure.",
    counterpart: "Interviewer",
    prompts: [
      "Tell me about yourself and what brings you to this role.",
      "Walk me through a project you're proud of. What was your specific contribution?",
      "Describe a time you disagreed with a teammate. How did you resolve it?",
      "Tell me about a mistake you made at work and what you learned from it.",
      "Give an example of a goal you set and how you achieved it.",
      "Why should we hire you over other candidates?",
    ],
    tips: [
      "Use STAR: Situation, Task, Action, Result.",
      "Say \"I\" for what you did — not \"we\".",
      "End with a number: % improved, time saved, users reached.",
      "Look into the lens as if it's the interviewer's eyes.",
    ],
    focus: ["STAR structure", "Quantified results", "Confidence"],
    wpmRange: [120, 160],
    targetSeconds: [60, 180],
    difficulty: "Intermediate",
    fillerTolerancePerMin: 2.5,
  },
  {
    type: "presentation_practice",
    name: "Presentation Practice",
    tagline: "Structure that an audience can follow.",
    description: "Deliver a short talk with an agenda, clear sections, evidence, and a strong close. Scored on signposting, pace, and stage presence.",
    why: "Rehearse a class presentation or project demo so listeners can follow your argument and remember the main point.",
    counterpart: "Audience",
    prompts: [
      "Present a project or idea you know well in under 3 minutes.",
      "Pitch a new feature for a product you use every day.",
      "Explain a complex topic from your field to a non-expert audience.",
      "Present the results of a recent piece of work and what comes next.",
    ],
    tips: [
      "Open with a one-line roadmap: \"Today I'll cover three things…\"",
      "Signpost: \"First… Next… Finally…\"",
      "Back each claim with an example or number.",
      "Close by restating your key message.",
    ],
    focus: ["Signposting", "Evidence", "Stage presence"],
    wpmRange: [120, 160],
    targetSeconds: [120, 420],
    difficulty: "Intermediate",
    fillerTolerancePerMin: 3,
  },
  {
    type: "public_speaking",
    name: "Public Speaking",
    tagline: "Hook them, move them, leave them with something.",
    description: "Speak to a large audience: a strong opening hook, a story, and a memorable call to action. Scored on vocal variety, body language, and pacing.",
    why: "Prepare for a toast, talk, or pitch by testing what grabs attention and what makes your ending stick.",
    counterpart: "Audience of 200",
    prompts: [
      "Give a 2-minute toast at a friend's celebration.",
      "Deliver a motivational talk on a challenge you overcame.",
      "Open a conference with a talk on why your field matters.",
      "Convince the audience to adopt one small daily habit.",
    ],
    tips: [
      "Open with a question, story, or surprising fact — not your name.",
      "Slow down. Pauses feel longer to you than to the audience.",
      "Vary your pitch: lift on key words, drop to end statements.",
      "End with a single, concrete ask.",
    ],
    focus: ["Opening hook", "Vocal variety", "Body language"],
    wpmRange: [110, 150],
    targetSeconds: [90, 420],
    difficulty: "Advanced",
    fillerTolerancePerMin: 3,
  },
  {
    type: "meeting_simulation",
    name: "Meeting Simulation",
    tagline: "Concise updates, clear asks.",
    description: "Give a status update to your team lead: progress, blockers, next steps. Scored on structure, brevity, and clarity.",
    why: "Practise before a stand-up or team meeting so people leave knowing what changed, what is blocked, and what you need from them.",
    counterpart: "Team lead",
    prompts: [
      "Give your weekly status update: done, in progress, blockers.",
      "Your project is a week behind. Explain why and propose a recovery plan.",
      "Ask your team for a decision between two options, with your recommendation.",
      "Summarise the outcome of a meeting and assign next steps.",
    ],
    tips: [
      "Lead with the headline: on track, at risk, or blocked.",
      "Name blockers explicitly — or say \"no blockers\".",
      "Finish with owners, dates, and any decision you need.",
      "Aim for under 2 minutes.",
    ],
    focus: ["Structure", "Brevity", "Clear asks"],
    wpmRange: [130, 170],
    targetSeconds: [60, 200],
    difficulty: "Starter",
    fillerTolerancePerMin: 2.5,
  },
  {
    type: "group_discussion",
    name: "Group Discussion",
    tagline: "Hold your position — and bring others in.",
    description: "Respond to a debate topic with a clear position, reasons, and engagement with other viewpoints. Scored on reasoning and collaboration.",
    why: "Prepare for seminars and panels by making your point, acknowledging a counterargument, and giving others room to speak.",
    counterpart: "Panel of 4",
    prompts: [
      "\"Remote work is better for productivity than office work.\" Share your view.",
      "\"AI will create more jobs than it replaces.\" Do you agree?",
      "\"Social media does more harm than good.\" Make your case.",
      "\"Every student should learn to code.\" What's your position?",
    ],
    tips: [
      "State your position in the first sentence.",
      "Give reasons with \"because…\" and an example.",
      "Acknowledge a counterpoint — it adds credibility.",
      "Invite others in: \"What do you all think?\"",
    ],
    focus: ["Clear position", "Reasoning", "Collaboration"],
    wpmRange: [120, 165],
    targetSeconds: [60, 240],
    difficulty: "Intermediate",
    fillerTolerancePerMin: 3,
  },
  {
    type: "casual_conversation",
    name: "Casual Conversation",
    tagline: "Natural, warm, two-way.",
    description: "Low-pressure small talk. Share details, ask open questions, and react with warmth. Scored on flow, engagement, and expressiveness.",
    why: "Get comfortable meeting new people, keeping small talk going, and asking questions that invite a fuller answer.",
    counterpart: "New acquaintance",
    prompts: [
      "Tell me about the best trip you've ever taken.",
      "What's something you've been learning or getting into lately?",
      "Describe your ideal weekend.",
      "What's a book, film, or show you'd recommend, and why?",
    ],
    tips: [
      "Share specific details — names, places, small moments.",
      "Ask an open question back: \"What about you?\"",
      "Smile and react — warmth is contagious.",
      "Relax your pace; it's a conversation, not a speech.",
    ],
    focus: ["Flow", "Warmth", "Open questions"],
    wpmRange: [120, 180],
    targetSeconds: [45, 300],
    difficulty: "Starter",
    fillerTolerancePerMin: 4,
  },
];

const BY_TYPE = Object.fromEntries(SCENARIOS.map((s) => [s.type, s])) as Record<ScenarioType, ScenarioConfig>;

export function getScenario(type: string | null | undefined): ScenarioConfig {
  return BY_TYPE[(type ?? "") as ScenarioType] ?? BY_TYPE.casual_conversation;
}

export const XP_BY_DIFFICULTY: Record<ScenarioConfig["difficulty"], number> = {
  Starter: 20,
  Intermediate: 30,
  Advanced: 40,
};

export function scenarioXp(type: ScenarioType | null): number {
  const scenario = type ? BY_TYPE[type] : undefined;
  return scenario ? XP_BY_DIFFICULTY[scenario.difficulty] : 0;
}

export function earnedScenarioXp(type: ScenarioType | null, analysisStatus: string | null): number {
  return analysisStatus === "done" ? scenarioXp(type) : 0;
}
