/**
 * Live coaching rules — turns raw speech/voice/body signals into caution
 * alerts during a session.
 *
 * Every rule must hold continuously for `holdMs` before it fires (so a single
 * glance away doesn't trigger "look at the camera"), and then stays quiet for
 * `cooldownMs` so the user isn't nagged. Pure logic: the hook feeds it a
 * context snapshot every tick.
 */

import type { LiveBody } from "@/hooks/use-body-analysis";
import type { FillerHit } from "@/hooks/use-live-speech";
import type { CoachLanguage } from "@/lib/coach-language";
import { HINDI_TIPS, burstWords, recent } from "@/lib/live-coach-hi";

export type AlertCategory =
  | "filler_words" | "speaking_pace" | "clarity" | "eye_contact" | "general"
  | "voice" | "body_language" | "head_movement" | "gestures" | "posture";
export type AlertSeverity = "warning" | "info" | "positive";

export interface CoachAlert {
  id: number;
  ruleId: string;
  category: AlertCategory;
  severity: AlertSeverity;
  title: string;
  message: string;
  /** Always English: it goes into the English report, and the PDF font has no Hindi. */
  reportText: string;
  t: number;
}

export interface CoachContext {
  t: number;                       // seconds since recording started
  body: LiveBody | null;           // null when camera/CV unavailable
  poseAvailable: boolean;
  wpm: number;
  wpmRange: [number, number];
  fillers: FillerHit[];
  hedges: FillerHit[];
  fillerTolerancePerMin: number;
  speechSupported: boolean;
  volume: number;
  isSpeaking: boolean;
  silenceSeconds: number;
  recentEyeContact: number;        // 0-1 over the last 60 s
}

interface Rule {
  id: string;
  category: AlertCategory;
  severity: AlertSeverity;
  holdMs: number;
  cooldownMs: number;
  /** Earliest time (s) the rule may fire — lets the user settle in. */
  after?: number;
  when: (c: CoachContext) => boolean;
  title: string | ((c: CoachContext) => string);
  message: string | ((c: CoachContext) => string);
}

const face = (c: CoachContext) => c.body !== null && c.body.facePresent;

export const RULES = [
  // ---- Framing ----
  {
    id: "out_of_frame", category: "body_language", severity: "warning", holdMs: 1500, cooldownMs: 15000,
    when: (c) => c.body !== null && !c.body.facePresent,
    title: "You're out of frame",
    message: "Move back into view so your audience can see your face.",
  },
  {
    id: "too_close", category: "body_language", severity: "info", holdMs: 2500, cooldownMs: 45000,
    when: (c) => face(c) && c.body!.distance === "too_close",
    title: "A little too close",
    message: "Sit back slightly — head and shoulders should both be visible.",
  },
  {
    id: "too_far", category: "body_language", severity: "info", holdMs: 2500, cooldownMs: 45000,
    when: (c) => face(c) && c.body!.distance === "too_far",
    title: "Move closer",
    message: "You're small in frame; expressions are hard to read from here.",
  },
  {
    id: "off_center", category: "body_language", severity: "info", holdMs: 3500, cooldownMs: 60000,
    when: (c) => face(c) && !c.body!.faceCentered,
    title: "Re-centre yourself",
    message: "Shift so your face is in the middle of the frame.",
  },

  // ---- Eye contact & head ----
  {
    id: "looking_away", category: "eye_contact", severity: "warning", holdMs: 1500, cooldownMs: 12000, after: 3,
    when: (c) => face(c) && !c.body!.eyeContact && c.body!.gazeAway !== "down",
    title: "Look back at the camera",
    message: (c) => `Your gaze drifted ${c.body?.gazeAway ?? "away"}. Speak to the lens as if it's a person.`,
  },
  {
    id: "looking_down", category: "eye_contact", severity: "warning", holdMs: 2000, cooldownMs: 15000, after: 3,
    when: (c) => face(c) && c.body!.gazeAway === "down",
    title: "Eyes up",
    message: "Glance at your notes, then bring your eyes back to the camera.",
  },
  {
    id: "head_restless", category: "head_movement", severity: "warning", holdMs: 1500, cooldownMs: 20000,
    when: (c) => face(c) && c.body!.headMovement > 35,
    title: "Steady your head",
    message: "Lots of head movement can read as nervous. Anchor your head; let your hands add emphasis.",
  },
  {
    id: "head_tilt", category: "head_movement", severity: "info", holdMs: 3500, cooldownMs: 60000,
    when: (c) => face(c) && Math.abs(c.body!.roll) > 15,
    title: "Level your head",
    message: "Your head is tilted. A level head reads as more assured.",
  },
  {
    id: "over_nodding", category: "head_movement", severity: "info", holdMs: 0, cooldownMs: 45000,
    when: (c) => face(c) && c.body!.nodsRecent >= 6 && c.isSpeaking,
    title: "Easy on the nodding",
    message: "Frequent nodding while you speak can look like seeking approval.",
  },
  {
    id: "tense", category: "body_language", severity: "info", holdMs: 8000, cooldownMs: 60000, after: 10,
    when: (c) => face(c) && c.body!.expression === "stressed",
    title: "Relax your face",
    message: "Your brow looks tense. Unclench your jaw and soften your expression.",
  },

  // ---- Posture & hands ----
  {
    id: "slouching", category: "posture", severity: "warning", holdMs: 2500, cooldownMs: 30000, after: 3,
    when: (c) => c.poseAvailable && !!c.body?.bodyVisible && c.body.slouching,
    title: "Sit up tall",
    message: "You're slouching. Shoulders back, chin level — it also steadies your voice.",
  },
  {
    id: "shoulder_tilt", category: "posture", severity: "info", holdMs: 3500, cooldownMs: 60000,
    when: (c) => c.poseAvailable && !!c.body?.bodyVisible && Math.abs(c.body.shoulderTilt ?? 0) > 10,
    title: "Square your shoulders",
    message: "You're leaning to one side. Centre your weight.",
  },
  {
    id: "arms_crossed", category: "posture", severity: "warning", holdMs: 2500, cooldownMs: 30000,
    when: (c) => c.poseAvailable && !!c.body?.armsCrossed,
    title: "Uncross your arms",
    message: "Crossed arms read as closed-off. Keep an open stance.",
  },
  {
    id: "face_touch", category: "gestures", severity: "warning", holdMs: 600, cooldownMs: 15000,
    when: (c) => c.poseAvailable && !!c.body?.touchingFace,
    title: "Hands away from your face",
    message: "Face-touching signals nerves. Rest your hands below your chin.",
  },
  {
    id: "fidgeting", category: "gestures", severity: "warning", holdMs: 2000, cooldownMs: 25000,
    when: (c) => c.poseAvailable && !!c.body?.fidgeting,
    title: "Fidgeting detected",
    message: "Still your hands — rest them together when you're not gesturing.",
  },
  {
    id: "no_gestures", category: "gestures", severity: "info", holdMs: 40000, cooldownMs: 120000, after: 30,
    when: (c) => c.poseAvailable && !!c.body?.bodyVisible && !c.body.handsVisible && c.isSpeaking,
    title: "Use your hands",
    message: "Bring your hands into frame — natural gestures make points land.",
  },

  // ---- Speech ----
  {
    id: "filler_burst", category: "filler_words", severity: "warning", holdMs: 0, cooldownMs: 15000,
    when: (c) => recent(c.fillers, c.t, 15).length >= 3,
    title: "Filler words piling up",
    message: (c) => `${burstWords(c)} — pause silently instead. A beat of silence sounds confident.`,
  },
  {
    id: "filler_rate", category: "filler_words", severity: "warning", holdMs: 0, cooldownMs: 60000, after: 60,
    when: (c) => recent(c.fillers, c.t, 60).length > c.fillerTolerancePerMin * 1.5,
    title: "High filler rate",
    message: (c) => `${recent(c.fillers, c.t, 60).length} fillers in the last minute. Slow down and let pauses do the work.`,
  },
  {
    id: "hedging", category: "clarity", severity: "info", holdMs: 0, cooldownMs: 45000,
    when: (c) => recent(c.hedges, c.t, 30).length >= 3,
    title: "Hedging",
    message: "\"I think\", \"maybe\", \"kind of\"… State your key points with conviction.",
  },
  {
    id: "too_fast", category: "speaking_pace", severity: "warning", holdMs: 3000, cooldownMs: 25000, after: 8,
    when: (c) => c.wpm > c.wpmRange[1] + 15,
    title: "Slow down",
    message: (c) => `~${c.wpm} wpm. Aim for ${c.wpmRange[0]}–${c.wpmRange[1]}; pause after each key point.`,
  },
  {
    id: "too_slow", category: "speaking_pace", severity: "info", holdMs: 2500, cooldownMs: 40000, after: 8,
    when: (c) => c.wpm > 0 && c.wpm < c.wpmRange[0] - 10 && c.silenceSeconds < 3,
    title: "Pick up the pace",
    message: (c) => `~${c.wpm} wpm. A little more energy will hold attention.`,
  },
  {
    id: "long_silence", category: "speaking_pace", severity: "info", holdMs: 0, cooldownMs: 20000,
    when: (c) => c.silenceSeconds >= 4.5,
    title: "Keep going",
    message: "Lost your place? A bridge like \"Let me put it another way…\" keeps the flow.",
  },
  {
    id: "too_quiet", category: "voice", severity: "warning", holdMs: 2500, cooldownMs: 40000, after: 3,
    when: (c) => c.isSpeaking && c.volume < 0.14,
    title: "Speak up",
    message: "Your voice is quiet. Project from your diaphragm or move closer to the mic.",
  },

  // ---- Encouragement ----
  {
    id: "praise_eye_contact", category: "eye_contact", severity: "positive", holdMs: 0, cooldownMs: 90000, after: 45,
    when: (c) => face(c) && c.recentEyeContact > 0.8,
    title: "Great eye contact",
    message: "You've held the camera's gaze well for the last minute.",
  },
  {
    id: "praise_clean", category: "filler_words", severity: "positive", holdMs: 0, cooldownMs: 120000, after: 60,
    when: (c) => c.speechSupported && recent(c.fillers, c.t, 60).length === 0 && c.wpm > 0,
    title: "Clean delivery",
    message: "No filler words in the last minute — keep it up.",
  },
] as const satisfies readonly Rule[];

export type RuleId = (typeof RULES)[number]["id"];

/** Stateful evaluator: tracks hold timers and cooldowns per rule. */
export class LiveCoach {
  private since = new Map<string, number>();
  private lastFired = new Map<string, number>();
  private nextId = 1;

  evaluate(c: CoachContext, nowMs: number, language: CoachLanguage = "en"): CoachAlert[] {
    const resolve = (text: Rule["message"]) => (typeof text === "function" ? text(c) : text);
    const fired: CoachAlert[] = [];
    for (const r of RULES as readonly (Rule & { id: RuleId })[]) {
      if (c.t < (r.after ?? 0)) { this.since.delete(r.id); continue; }
      let active = false;
      try { active = r.when(c); } catch { active = false; }
      if (!active) { this.since.delete(r.id); continue; }
      const start = this.since.get(r.id) ?? nowMs;
      this.since.set(r.id, start);
      if (nowMs - start < r.holdMs) continue;
      const last = this.lastFired.get(r.id);
      if (last !== undefined && nowMs - last < r.cooldownMs) continue;
      this.lastFired.set(r.id, nowMs);
      this.since.delete(r.id);
      const shown = language === "hi" ? HINDI_TIPS[r.id] : r;
      fired.push({
        id: this.nextId++,
        ruleId: r.id,
        category: r.category,
        severity: r.severity,
        title: resolve(shown.title),
        message: resolve(shown.message),
        reportText: `${resolve(r.title)}: ${resolve(r.message)}`,
        t: c.t,
      });
    }
    // At most one new warning at a time so the screen never floods.
    const warnings = fired.filter((a) => a.severity === "warning");
    return warnings.length > 1 ? [warnings[0], ...fired.filter((a) => a.severity !== "warning")] : fired;
  }

  reset() {
    this.since.clear();
    this.lastFired.clear();
  }
}
