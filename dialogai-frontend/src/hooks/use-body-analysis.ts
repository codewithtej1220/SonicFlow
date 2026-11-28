"use client";

/**
 * Real-time body-language analysis in the browser (WASM/GPU, no server compute).
 *
 * Two MediaPipe models run on alternating frames of the webcam preview:
 *   FaceLandmarker — head pose (yaw/pitch/roll from the transformation
 *                    matrix), gaze + blinks + expression (blendshapes),
 *                    framing (in frame / centred / distance)
 *   PoseLandmarker — posture (head height above shoulders vs. calibrated
 *                    upright baseline), shoulder tilt, sway, hand gestures
 *                    vs. fidgeting, face touching, crossed arms
 *
 * Head movement is tracked as angular speed, and nods/shakes as pitch/yaw
 * oscillations.
 *
 * Frame metrics are aggregated into ~2 s windows. While a session is
 * recording each window is POSTed to /cv/engagement/{id}; the live state is
 * exposed (throttled) for the overlay and through `read()` for the coach.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { getAccessToken, API_URL } from "@/lib/api";
import {
  OscillationDetector,
  SmoothedPoint,
  attentionScore,
  blendshapeMap,
  clamp,
  classifyExpression,
  classifyHandMotion,
  dist,
  eulerFromLandmarks,
  eulerFromMatrix,
  gazeFromBlendshapes,
  postureScore,
  rad2deg,
  type Pt,
} from "@/lib/body-metrics";

const MP_VERSION = "0.10.35"; // keep in sync with package.json
const WASM_CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}/wasm`;
const FACE_MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const POSE_MODEL = "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task";

const FRAME_MS = 70;          // loop tick; face and pose alternate → ~7 fps each
const WINDOW_MS = 2000;       // aggregation window = one backend sample
const UI_MS = 160;            // live-state re-render throttle

export type Distance = "ok" | "too_close" | "too_far";
export type GazeAway = "left" | "right" | "up" | "down" | null;

export interface LiveBody {
  facePresent: boolean;
  faceCentered: boolean;
  distance: Distance;
  lighting: "ok" | "dark" | "bright" | "unknown";
  eyeContact: boolean;
  gazeAway: GazeAway;
  yaw: number;
  pitch: number;
  roll: number;
  headMovement: number;     // deg/s, smoothed
  nodsRecent: number;       // nods in the last 10 s
  shakesRecent: number;
  attention: number;
  expression: string;
  smile: number;
  blinkRate: number;        // per minute, rolling
  bodyVisible: boolean;
  posture: number | null;
  slouching: boolean;
  shoulderTilt: number | null;
  handsVisible: boolean;
  gesturing: boolean;
  fidgeting: boolean;
  touchingFace: boolean;
  armsCrossed: boolean;
  calibrated: boolean;
}

export interface SessionBodyStats {
  eyeContactRate: number;
  avgAttention: number;
  postureAvg: number | null;
  gestureRate: number;
  faceTouches: number;
  nods: number;
  samples: number;
}

const INITIAL: LiveBody = {
  facePresent: false, faceCentered: false, distance: "ok", lighting: "unknown", eyeContact: false,
  gazeAway: null, yaw: 0, pitch: 0, roll: 0, headMovement: 0, nodsRecent: 0, shakesRecent: 0,
  attention: 0, expression: "neutral", smile: 0, blinkRate: 0, bodyVisible: false, posture: null,
  slouching: false, shoulderTilt: null, handsVisible: false, gesturing: false, fidgeting: false,
  touchingFace: false, armsCrossed: false, calibrated: false,
};

interface Window {
  start: number;
  frames: number; faceFrames: number; eyeFrames: number; downFrames: number;
  attention: number; yaw: number; pitch: number; roll: number; move: number; smile: number;
  expr: Record<string, number>;
  nods: number; shakes: number; blinks: number;
  poseFrames: number; bodyFrames: number; posture: number; postureN: number; slouchFrames: number;
  tilt: number; gestureFrames: number; fidgetFrames: number; touches: number; crossedFrames: number;
  shoulderX: number[];
}

const newWindow = (start: number): Window => ({
  start, frames: 0, faceFrames: 0, eyeFrames: 0, downFrames: 0, attention: 0, yaw: 0, pitch: 0, roll: 0,
  move: 0, smile: 0, expr: {}, nods: 0, shakes: 0, blinks: 0, poseFrames: 0, bodyFrames: 0, posture: 0,
  postureN: 0, slouchFrames: 0, tilt: 0, gestureFrames: 0, fidgetFrames: 0, touches: 0, crossedFrames: 0,
  shoulderX: [],
});

export interface BodyAnalysisState {
  status: "idle" | "loading" | "ready" | "error";
  poseAvailable: boolean;
  live: LiveBody;
  start: (video: HTMLVideoElement) => Promise<void>;
  stop: () => void;
  calibrate: () => void;
  beginStreaming: (sessionId: string, getElapsed: () => number) => void;
  endStreaming: () => Promise<void>;
  read: () => LiveBody;
  sessionStats: () => SessionBodyStats;
}

export function useBodyAnalysis(): BodyAnalysisState {
  const [status, setStatus] = useState<BodyAnalysisState["status"]>("idle");
  const [poseAvailable, setPoseAvailable] = useState(false);
  const [live, setLive] = useState<LiveBody>(INITIAL);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const faceRef = useRef<any>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const poseRef = useRef<any>(null);
  const loopRef = useRef(0);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const liveRef = useRef<LiveBody>({ ...INITIAL });
  const frameCount = useRef(0);
  const lastUi = useRef(0);

  // Calibration / smoothing state
  const neutral = useRef({ yaw: 0, pitch: 0, roll: 0, n: 0, target: 25 });
  const neckBaseline = useRef({ sum: 0, n: 0, value: 0 });
  const prevHead = useRef<{ yaw: number; pitch: number; t: number } | null>(null);
  const smoothHead = useRef({ yaw: 0, pitch: 0, roll: 0, init: false });
  const moveEma = useRef(0);
  const nodDet = useRef(new OscillationDetector(7, 1.2));
  const shakeDet = useRef(new OscillationDetector(9, 1.2));
  const nodTimes = useRef<number[]>([]);
  const shakeTimes = useRef<number[]>([]);
  const blinkTimes = useRef<number[]>([]);
  const eyesClosedPrev = useRef(false);
  const wristL = useRef(new SmoothedPoint());
  const wristR = useRef(new SmoothedPoint());
  const trackL = useRef<{ x: number; y: number; t: number }[]>([]);
  const trackR = useRef<{ x: number; y: number; t: number }[]>([]);
  const touchFrames = useRef(0);
  const lightCanvas = useRef<HTMLCanvasElement | null>(null);
  const lastLight = useRef(0);

  // Streaming state
  const win = useRef<Window>(newWindow(0));
  const sessionRef = useRef<{ id: string; getElapsed: () => number } | null>(null);
  const pending = useRef<Promise<unknown>[]>([]);
  const stats = useRef({ eye: 0, att: 0, posture: 0, postureN: 0, gesture: 0, body: 0, touches: 0, nods: 0, n: 0 });

  const initPromise = useRef<Promise<void> | null>(null);

  const initModels = useCallback(() => {
    // Concurrent callers (e.g. StrictMode's double effect) share one load.
    initPromise.current ??= loadModels();
    return initPromise.current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadModels = async () => {
    if (faceRef.current) return;
    setStatus("loading");
    try {
      const { FaceLandmarker, PoseLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
      const make = async (delegate: "GPU" | "CPU") =>
        FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: FACE_MODEL, delegate },
          runningMode: "VIDEO",
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
        });
      faceRef.current = await make("GPU").catch(() => make("CPU"));
      setStatus("ready");

      // Pose is optional: load after face so the essential checks start sooner.
      const makePose = async (delegate: "GPU" | "CPU") =>
        PoseLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: POSE_MODEL, delegate },
          runningMode: "VIDEO",
          numPoses: 1,
        });
      try {
        poseRef.current = await makePose("GPU").catch(() => makePose("CPU"));
        setPoseAvailable(true);
      } catch (err) {
        console.warn("Pose model unavailable — posture/gesture feedback disabled:", err);
      }
    } catch (err) {
      console.warn("MediaPipe failed to load — continuing without body-language analysis:", err);
      setStatus("error");
    }
  };

  const checkLighting = useCallback((video: HTMLVideoElement, now: number) => {
    if (now - lastLight.current < 1500) return;
    lastLight.current = now;
    try {
      const c = lightCanvas.current ?? (lightCanvas.current = document.createElement("canvas"));
      c.width = 32; c.height = 18;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, 32, 18);
      const px = ctx.getImageData(0, 0, 32, 18).data;
      let lum = 0;
      for (let i = 0; i < px.length; i += 4) lum += 0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2];
      lum /= px.length / 4;
      liveRef.current.lighting = lum < 55 ? "dark" : lum > 215 ? "bright" : "ok";
    } catch { /* tainted canvas etc. — leave as is */ }
  }, []);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const processFace = useCallback((result: any, tSec: number) => {
    const L = liveRef.current;
    const w = win.current;
    const lm: Pt[] | undefined = result?.faceLandmarks?.[0];
    if (!lm) {
      Object.assign(L, { facePresent: false, eyeContact: false, attention: 0, gazeAway: null });
      prevHead.current = null;
      return;
    }
    w.faceFrames++;

    // Framing
    let minX = 1, maxX = 0;
    for (const p of lm) { if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x; }
    const faceW = maxX - minX;
    const nose = lm[1];
    L.facePresent = true;
    L.faceCentered = nose.x > 0.28 && nose.x < 0.72 && nose.y > 0.2 && nose.y < 0.75;
    L.distance = faceW > 0.55 ? "too_close" : faceW < 0.13 ? "too_far" : "ok";

    // Head pose
    const matrix = result.facialTransformationMatrixes?.[0]?.data as number[] | undefined;
    const raw = matrix && matrix.length === 16 ? eulerFromMatrix(matrix) : eulerFromLandmarks(lm);
    const n = neutral.current;
    if (n.n < n.target) {
      n.yaw = (n.yaw * n.n + raw.yaw) / (n.n + 1);
      n.pitch = (n.pitch * n.n + raw.pitch) / (n.n + 1);
      n.roll = (n.roll * n.n + raw.roll) / (n.n + 1);
      n.n++;
      L.calibrated = n.n >= n.target;
    }
    const sh = smoothHead.current;
    const yawAdj = raw.yaw - n.yaw, pitchAdj = raw.pitch - n.pitch, rollAdj = raw.roll - n.roll;
    if (!sh.init) Object.assign(sh, { yaw: yawAdj, pitch: pitchAdj, roll: rollAdj, init: true });
    sh.yaw += (yawAdj - sh.yaw) * 0.5;
    sh.pitch += (pitchAdj - sh.pitch) * 0.5;
    sh.roll += (rollAdj - sh.roll) * 0.3;

    // Angular speed
    const prev = prevHead.current;
    if (prev && tSec > prev.t) {
      const speed = Math.hypot(sh.yaw - prev.yaw, sh.pitch - prev.pitch) / (tSec - prev.t);
      moveEma.current = moveEma.current * 0.75 + Math.min(speed, 200) * 0.25;
    }
    prevHead.current = { yaw: sh.yaw, pitch: sh.pitch, t: tSec };

    if (nodDet.current.update(sh.pitch, tSec)) { nodTimes.current.push(tSec); w.nods++; }
    if (shakeDet.current.update(sh.yaw, tSec)) { shakeTimes.current.push(tSec); w.shakes++; }
    nodTimes.current = nodTimes.current.filter((t) => tSec - t <= 10);
    shakeTimes.current = shakeTimes.current.filter((t) => tSec - t <= 10);

    // Eyes & expression
    const b = blendshapeMap(result.faceBlendshapes?.[0]?.categories);
    const gaze = gazeFromBlendshapes(b);
    const blink = ((b.eyeBlinkLeft ?? 0) + (b.eyeBlinkRight ?? 0)) / 2;
    const eyesClosed = blink > 0.55;
    if (eyesClosed && !eyesClosedPrev.current) {
      blinkTimes.current.push(tSec);
      w.blinks++;
    }
    eyesClosedPrev.current = eyesClosed;
    blinkTimes.current = blinkTimes.current.filter((t) => tSec - t <= 30);

    const lookingDown = sh.pitch < -12 || gaze.v < -0.35;
    const eyeContact = Math.abs(sh.yaw) < 14 && Math.abs(sh.pitch) < 12 && Math.abs(gaze.h) < 0.4 && gaze.v > -0.4 && !eyesClosed;
    let gazeAway: GazeAway = null;
    if (!eyeContact) {
      if (lookingDown) gazeAway = "down";
      else if (sh.pitch > 12 || gaze.v > 0.4) gazeAway = "up";
      else if (sh.yaw + gaze.h * 30 > 0) gazeAway = "right";
      else gazeAway = "left";
    }
    const att = attentionScore(sh.yaw, sh.pitch, gaze, eyesClosed);
    const expression = classifyExpression(b);
    const smile = ((b.mouthSmileLeft ?? 0) + (b.mouthSmileRight ?? 0)) / 2;

    Object.assign(L, {
      eyeContact, gazeAway, attention: att, expression, smile,
      yaw: sh.yaw, pitch: sh.pitch, roll: sh.roll, headMovement: moveEma.current,
      nodsRecent: nodTimes.current.length, shakesRecent: shakeTimes.current.length,
      blinkRate: Math.min(blinkTimes.current.length * 2, 120),
    });

    if (eyeContact) w.eyeFrames++;
    if (lookingDown) w.downFrames++;
    w.attention += att; w.yaw += sh.yaw; w.pitch += sh.pitch; w.roll += sh.roll;
    w.move += moveEma.current; w.smile += smile;
    w.expr[expression] = (w.expr[expression] ?? 0) + 1;
  }, []);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const processPose = useCallback((result: any, tSec: number) => {
    const L = liveRef.current;
    const w = win.current;
    w.poseFrames++;
    const lm: Pt[] | undefined = result?.landmarks?.[0];
    const vis = (p?: Pt) => (p?.visibility ?? 0) > 0.6 && p!.x > 0 && p!.x < 1 && p!.y > 0 && p!.y < 1;
    if (!lm || !vis(lm[11]) || !vis(lm[12])) {
      Object.assign(L, { bodyVisible: false, posture: null, slouching: false, handsVisible: false,
        gesturing: false, fidgeting: false, touchingFace: false, armsCrossed: false, shoulderTilt: null });
      return;
    }
    w.bodyFrames++;
    const ls = lm[11], rs = lm[12], nose = lm[0];
    const sw = Math.max(dist(ls, rs), 0.05);
    const mid = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };

    // Posture: head height above the shoulder line, relative to upright baseline.
    const neck = (mid.y - nose.y) / sw;
    const base = neckBaseline.current;
    if (base.n < 20) {
      base.sum += neck; base.n++;
      base.value = base.sum / base.n;
    }
    const posture = postureScore(neck, base.value);
    const slouching = base.n >= 20 && neck / base.value < 0.8;
    const tilt = rad2deg(Math.atan2(ls.y - rs.y, ls.x - rs.x));
    const shoulderTilt = Math.abs(tilt) > 90 ? tilt - Math.sign(tilt) * 180 : tilt;

    // Hands: smoothed wrist tracks in shoulder-width units.
    const handIn = (i: number) => vis(lm[i]) && lm[i].y < mid.y + 1.6 * sw;
    const leftIn = handIn(15), rightIn = handIn(16);
    const pushTrack = (track: typeof trackL, sp: SmoothedPoint, p: Pt) => {
      const s = sp.update(p);
      track.current.push({ x: s.x / sw, y: s.y / sw, t: tSec });
      track.current = track.current.filter((q) => tSec - q.t <= 1.2);
    };
    if (leftIn) pushTrack(trackL, wristL.current, lm[15]); else { trackL.current = []; wristL.current.reset(); }
    if (rightIn) pushTrack(trackR, wristR.current, lm[16]); else { trackR.current = []; wristR.current.reset(); }
    const ml = classifyHandMotion(trackL.current);
    const mr = classifyHandMotion(trackR.current);
    const gesturing = ml.gesture || mr.gesture;
    const fidgeting = !gesturing && (ml.fidget || mr.fidget);

    // Face touch: index finger or wrist near nose/mouth for 2+ pose frames.
    const faceRefPts = [lm[0], lm[9], lm[10]];
    const near = [15, 16, 19, 20].some((i) => vis(lm[i]) && faceRefPts.some((f) => dist(lm[i], f) < 0.3 * sw));
    touchFrames.current = near ? touchFrames.current + 1 : 0;
    const touchingFace = touchFrames.current >= 2;
    if (touchFrames.current === 2) w.touches++;

    // Arms crossed: each wrist past the body midline at torso height.
    const torso = (p: Pt) => p.y > mid.y + 0.2 * sw && p.y < mid.y + 1.6 * sw;
    const armsCrossed = vis(lm[15]) && vis(lm[16]) && torso(lm[15]) && torso(lm[16])
      && (lm[15].x - mid.x) * (ls.x - mid.x) < 0 && (lm[16].x - mid.x) * (rs.x - mid.x) < 0
      && Math.abs(lm[15].x - mid.x) > 0.1 * sw && Math.abs(lm[16].x - mid.x) > 0.1 * sw;

    Object.assign(L, {
      bodyVisible: true, posture, slouching, shoulderTilt, handsVisible: leftIn || rightIn,
      gesturing, fidgeting, touchingFace, armsCrossed,
    });
    w.posture += posture; w.postureN++;
    if (slouching) w.slouchFrames++;
    w.tilt += shoulderTilt;
    if (gesturing) w.gestureFrames++;
    if (fidgeting) w.fidgetFrames++;
    if (armsCrossed) w.crossedFrames++;
    w.shoulderX.push(mid.x / sw);
  }, []);

  const flushWindow = useCallback((now: number) => {
    const w = win.current;
    win.current = newWindow(now);
    const session = sessionRef.current;
    if (!session || w.frames < 3) return;

    const faceN = Math.max(w.faceFrames, 1);
    const facePresent = w.faceFrames / Math.max(w.frames, 1);
    const bodyN = Math.max(w.bodyFrames, 1);
    const bodyVisible = w.poseFrames ? w.bodyFrames / w.poseFrames : 0;
    const expr = Object.entries(w.expr).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "neutral";
    const swayStd = w.shoulderX.length > 2
      ? Math.sqrt(w.shoulderX.reduce((s, x, _, arr) => s + (x - arr.reduce((a, b) => a + b, 0) / arr.length) ** 2, 0) / w.shoulderX.length)
      : 0;
    const eyeContact = w.faceFrames > 0 && w.eyeFrames / faceN > 0.5;
    const attention = w.faceFrames > 0 ? w.attention / faceN : 0;

    const body: Record<string, number> = {
      face_present: +facePresent.toFixed(3),
      head_movement: +(w.move / faceN).toFixed(2),
      nods: w.nods,
      shakes: w.shakes,
      roll: +clamp(w.roll / faceN, -90, 90).toFixed(1),
      looking_down: +(w.downFrames / faceN).toFixed(3),
      smile: +(w.smile / faceN).toFixed(3),
      blink_rate: +Math.min((w.blinks / ((now - w.start) / 60000 || 1)), 200).toFixed(1),
    };
    if (w.poseFrames > 0) {
      body.body_visible = +bodyVisible.toFixed(3);
      if (w.bodyFrames > 0) {
        Object.assign(body, {
          posture: +(w.postureN ? w.posture / w.postureN : 0).toFixed(1),
          slouch: +(w.slouchFrames / bodyN).toFixed(3),
          shoulder_tilt: +clamp(w.tilt / bodyN, -90, 90).toFixed(1),
          gesture: +(w.gestureFrames / bodyN).toFixed(3),
          fidget: +(w.fidgetFrames / bodyN).toFixed(3),
          face_touch: w.touches,
          arms_crossed: +(w.crossedFrames / bodyN).toFixed(3),
          sway: +clamp(swayStd * 5, 0, 1).toFixed(3),
        });
      }
    }

    const st = stats.current;
    if (w.faceFrames > 0) { st.n++; st.att += attention; if (eyeContact) st.eye++; }
    if (w.bodyFrames > 0) { st.body++; st.posture += body.posture ?? 0; st.postureN++; st.gesture += body.gesture ?? 0; }
    st.touches += w.touches; st.nods += w.nods;

    const token = getAccessToken();
    if (!token) return;
    const p = fetch(`${API_URL}/cv/engagement/${session.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        timestamp_offset_seconds: Math.max(0, +session.getElapsed().toFixed(2)),
        eye_contact_detected: eyeContact,
        attention_score: +clamp(attention).toFixed(1),
        facial_expression: expr,
        head_pose_yaw: w.faceFrames ? +(w.yaw / faceN).toFixed(1) : null,
        head_pose_pitch: w.faceFrames ? +(w.pitch / faceN).toFixed(1) : null,
        body_metrics: body,
      }),
    }).catch(() => { /* best-effort */ });
    pending.current.push(p);
    p.finally(() => { pending.current = pending.current.filter((x) => x !== p); });
  }, []);

  const tick = useCallback(() => {
    const video = videoRef.current;
    const now = performance.now();
    if (video && video.readyState >= 2 && video.videoWidth > 0) {
      const tSec = now / 1000;
      frameCount.current++;
      win.current.frames++;
      try {
        if (poseRef.current && frameCount.current % 2 === 0) {
          processPose(poseRef.current.detectForVideo(video, now), tSec);
        } else if (faceRef.current) {
          processFace(faceRef.current.detectForVideo(video, now), tSec);
        }
      } catch {
        /* skip a bad frame */
      }
      checkLighting(video, now);
    }
    if (now - win.current.start >= WINDOW_MS) flushWindow(now);
    if (now - lastUi.current >= UI_MS) {
      lastUi.current = now;
      setLive({ ...liveRef.current });
    }
  }, [checkLighting, flushWindow, processFace, processPose]);

  const start = useCallback(async (video: HTMLVideoElement) => {
    videoRef.current = video;
    await initModels();
    if (!faceRef.current) return;
    window.clearInterval(loopRef.current);
    win.current = newWindow(performance.now());
    loopRef.current = window.setInterval(tick, FRAME_MS);
  }, [initModels, tick]);

  const stop = useCallback(() => {
    window.clearInterval(loopRef.current);
    loopRef.current = 0;
    sessionRef.current = null;
  }, []);

  const calibrate = useCallback(() => {
    neutral.current = { yaw: 0, pitch: 0, roll: 0, n: 0, target: 25 };
    neckBaseline.current = { sum: 0, n: 0, value: 0 };
    smoothHead.current.init = false;
    liveRef.current.calibrated = false;
  }, []);

  const beginStreaming = useCallback((sessionId: string, getElapsed: () => number) => {
    sessionRef.current = { id: sessionId, getElapsed };
    stats.current = { eye: 0, att: 0, posture: 0, postureN: 0, gesture: 0, body: 0, touches: 0, nods: 0, n: 0 };
    win.current = newWindow(performance.now());
  }, []);

  const endStreaming = useCallback(async () => {
    flushWindow(performance.now());
    sessionRef.current = null;
    await Promise.race([Promise.allSettled(pending.current), new Promise((r) => setTimeout(r, 2500))]);
  }, [flushWindow]);

  useEffect(() => () => {
    window.clearInterval(loopRef.current);
    try { faceRef.current?.close?.(); poseRef.current?.close?.(); } catch { /* ignore */ }
  }, []);

  const read = useCallback(() => liveRef.current, []);
  const sessionStats = useCallback((): SessionBodyStats => {
    const s = stats.current;
    return {
      eyeContactRate: s.n ? s.eye / s.n : 0,
      avgAttention: s.n ? s.att / s.n : 0,
      postureAvg: s.postureN ? s.posture / s.postureN : null,
      gestureRate: s.body ? s.gesture / s.body : 0,
      faceTouches: s.touches,
      nods: s.nods,
      samples: s.n,
    };
  }, []);

  return { status, poseAvailable, live, start, stop, calibrate, beginStreaming, endStreaming, read, sessionStats };
}
