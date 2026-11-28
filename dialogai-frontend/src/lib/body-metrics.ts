/**
 * Pure signal-processing helpers for the face + pose pipeline.
 * No React, no MediaPipe imports — unit-testable in isolation.
 *
 * Coordinates are MediaPipe-normalised: x,y in [0,1] of the frame, y down.
 * Pose distances are normalised by shoulder width ("sw") so thresholds hold
 * regardless of how far the user sits from the camera.
 */

export interface Pt { x: number; y: number; z?: number; visibility?: number }

export const rad2deg = (r: number) => (r * 180) / Math.PI;
export const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
export const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Euler angles (degrees) from MediaPipe's 4x4 facial transformation matrix
 * (column-major). yaw = turn left/right, pitch = nod up/down, roll = tilt.
 */
export function eulerFromMatrix(data: number[]): { yaw: number; pitch: number; roll: number } {
  const m = (r: number, c: number) => data[c * 4 + r];
  const pitch = Math.atan2(m(2, 1), m(2, 2));
  const yaw = Math.atan2(-m(2, 0), Math.hypot(m(2, 1), m(2, 2)));
  const roll = Math.atan2(m(1, 0), m(0, 0));
  return { yaw: rad2deg(yaw), pitch: rad2deg(pitch), roll: rad2deg(roll) };
}

/** Fallback head pose from landmarks when the matrix isn't available. */
export function eulerFromLandmarks(lm: Pt[]): { yaw: number; pitch: number; roll: number } {
  const nose = lm[1], lEye = lm[33], rEye = lm[263], chin = lm[152], forehead = lm[10];
  const eyeMid = { x: (lEye.x + rEye.x) / 2, y: (lEye.y + rEye.y) / 2 };
  const eyeDist = Math.max(dist(lEye, rEye), 1e-3);
  const faceH = Math.max(chin.y - forehead.y, 1e-3);
  return {
    yaw: ((nose.x - eyeMid.x) / eyeDist) * 90,
    pitch: ((nose.y - eyeMid.y) / faceH - 0.22) * -160,
    roll: rad2deg(Math.atan2(rEye.y - lEye.y, rEye.x - lEye.x)),
  };
}

type BS = { categoryName: string; score: number };
export function blendshapeMap(categories: BS[] | undefined): Record<string, number> {
  const out: Record<string, number> = {};
  for (const c of categories ?? []) out[c.categoryName] = c.score;
  return out;
}

/** Gaze direction from eye blendshapes: h<0 = looking to the user's left, v<0 = down. */
export function gazeFromBlendshapes(b: Record<string, number>): { h: number; v: number } {
  const g = (k: string) => b[k] ?? 0;
  // For the left eye, "out" is towards the user's left; for the right eye "in" is.
  const h = ((g("eyeLookInRight") - g("eyeLookOutRight")) + (g("eyeLookOutLeft") - g("eyeLookInLeft"))) / 2;
  const v = ((g("eyeLookUpLeft") + g("eyeLookUpRight")) - (g("eyeLookDownLeft") + g("eyeLookDownRight"))) / 2;
  return { h: -h, v };
}

export function classifyExpression(b: Record<string, number>): string {
  const g = (k: string) => b[k] ?? 0;
  const smile = (g("mouthSmileLeft") + g("mouthSmileRight")) / 2;
  const browDown = (g("browDownLeft") + g("browDownRight")) / 2;
  const browUp = g("browInnerUp");
  const eyeWide = (g("eyeWideLeft") + g("eyeWideRight")) / 2;
  const press = (g("mouthPressLeft") + g("mouthPressRight")) / 2;
  const frown = (g("mouthFrownLeft") + g("mouthFrownRight")) / 2;

  if (smile > 0.45) return "happy";
  if (browDown > 0.4 && (press > 0.25 || frown > 0.2)) return "stressed";
  if (browUp > 0.45 && browDown > 0.2) return "confused";
  if (eyeWide > 0.35 && browUp > 0.3) return "surprised";
  if (smile > 0.18 || browUp > 0.3) return "engaged";
  return "neutral";
}

/**
 * Detects back-and-forth oscillations (head nods on pitch, shakes on yaw).
 * A gesture = two direction reversals of at least `amp` degrees within
 * `maxPeriod` seconds.
 */
export class OscillationDetector {
  private peak = NaN;
  private trough = NaN;
  private dir = 0;
  private reversals: number[] = [];
  constructor(private amp: number, private maxPeriod: number) {}

  update(v: number, t: number): boolean {
    if (Number.isNaN(this.peak)) {
      this.peak = this.trough = v;
      return false;
    }
    let reversed = false;
    if (this.dir >= 0) {
      if (v > this.peak) this.peak = v;
      if (v < this.peak - this.amp) { this.dir = -1; this.trough = v; reversed = true; }
    }
    if (!reversed && this.dir <= 0) {
      if (v < this.trough) this.trough = v;
      if (v > this.trough + this.amp) { this.dir = 1; this.peak = v; reversed = true; }
    }
    if (!reversed) return false;
    this.reversals = this.reversals.filter((r) => t - r <= this.maxPeriod);
    this.reversals.push(t);
    if (this.reversals.length >= 2) {
      this.reversals = [];
      return true;
    }
    return false;
  }
}

/** Exponential moving average for noisy 2-D points. */
export class SmoothedPoint {
  private p: Pt | null = null;
  constructor(private alpha = 0.45) {}
  update(q: Pt): Pt {
    this.p = this.p ? { x: this.p.x + (q.x - this.p.x) * this.alpha, y: this.p.y + (q.y - this.p.y) * this.alpha } : { x: q.x, y: q.y };
    return this.p;
  }
  reset() { this.p = null; }
}

/**
 * Classifies recent hand motion (positions in shoulder-width units) into
 * purposeful gesturing vs. fidgeting.
 *   gesture: moving and covering real space (range > 0.35 sw)
 *   fidget:  moving but confined to a small area, with repeated reversals —
 *            fast fidgeting can be as quick as a gesture, so speed alone
 *            can't separate them; the spatial range does.
 */
export function classifyHandMotion(track: { x: number; y: number; t: number }[]): { gesture: boolean; fidget: boolean } {
  if (track.length < 4) return { gesture: false, fidget: false };
  const span = track[track.length - 1].t - track[0].t;
  if (span < 0.5) return { gesture: false, fidget: false };
  let path = 0;
  let reversals = 0;
  let prevDx = 0;
  for (let i = 1; i < track.length; i++) {
    const dx = track[i].x - track[i - 1].x;
    const dy = track[i].y - track[i - 1].y;
    path += Math.hypot(dx, dy);
    if (Math.abs(dx) > 0.02 && prevDx !== 0 && Math.sign(dx) !== Math.sign(prevDx)) reversals++;
    if (Math.abs(dx) > 0.02) prevDx = dx;
  }
  const speed = path / span;
  const xs = track.map((p) => p.x);
  const ys = track.map((p) => p.y);
  const range = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  const gesture = speed > 0.6 && range > 0.35;
  const fidget = !gesture && speed > 0.3 && range < 0.3 && reversals >= 3;
  return { gesture, fidget };
}

/** Posture 0-100 from how high the head sits above the shoulders vs. the calibrated upright baseline. */
export function postureScore(neckRatio: number, baseline: number): number {
  if (!baseline || baseline <= 0) return 80;
  const rel = neckRatio / baseline;
  return clamp(((rel - 0.6) / 0.35) * 100);
}

/** Per-frame attention 0-100 from head pose and gaze. */
export function attentionScore(yaw: number, pitch: number, gaze: { h: number; v: number }, eyesClosed: boolean): number {
  let s = 100;
  s -= Math.max(Math.abs(yaw) - 5, 0) * 2.4;
  s -= Math.max(Math.abs(pitch) - 5, 0) * 2.6;
  s -= Math.max(Math.abs(gaze.h) - 0.15, 0) * 60;
  s -= Math.max(-gaze.v - 0.2, 0) * 60;
  if (eyesClosed) s -= 25;
  return clamp(s);
}
