"use client";

/**
 * MediaPipe face analysis hook.
 *
 * Uses @mediapipe/tasks-vision FaceLandmarker to run real face mesh inference
 * on webcam frames inside the browser (WASM, no server-side compute).
 *
 * Derives per-frame:
 *   - Eye contact score  (Eye Aspect Ratio bilateral average vs gaze threshold)
 *   - Head pose yaw/pitch from the face oval landmark centroids vs nose tip
 *   - Expression label   (neutral | happy | stressed | engaged | confused)
 *   - Attention score    (0-100 composite)
 *
 * Every SEND_INTERVAL_MS it batches those samples, averages them, and POSTs
 * one EngagementSample to the backend /cv/engagement/{sessionId} endpoint.
 *
 * Model WASM is loaded from the official CDN (jsDelivr mirror of npm) so no
 * bundler config is needed. The hook handles async initialisation gracefully
 * and does nothing until the model is ready.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { getAccessToken } from "@/lib/api";

const WASM_CDN =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

// How often we run inference (ms) — 100ms = 10 fps, light on CPU
const INFER_INTERVAL_MS = 100;
// How often we POST to the backend
const SEND_INTERVAL_MS = 2000;
// Eye landmark indices for MediaPipe face mesh
const LEFT_EYE_OUTER = 33;
const LEFT_EYE_TOP = 159;
const LEFT_EYE_BOTTOM = 145;
const RIGHT_EYE_OUTER = 362;
const RIGHT_EYE_TOP = 386;
const RIGHT_EYE_BOTTOM = 374;
// Nose tip index
const NOSE_TIP = 1;
// Chin and forehead for pitch
const CHIN = 152;
const FOREHEAD = 10;

export interface FaceAnalysisState {
  isReady: boolean;
  isRunning: boolean;
  currentExpression: string;
  currentAttentionScore: number;
  eyeContactDetected: boolean;
  headPoseYaw: number;
  headPosePitch: number;
  startAnalysis: (video: HTMLVideoElement, sessionId: string) => Promise<void>;
  stopAnalysis: () => void;
}

export function useFaceAnalysis(): FaceAnalysisState {
  const [isReady, setIsReady] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [currentExpression, setCurrentExpression] = useState("neutral");
  const [currentAttentionScore, setCurrentAttentionScore] = useState(0);
  const [eyeContactDetected, setEyeContactDetected] = useState(false);
  const [headPoseYaw, setHeadPoseYaw] = useState(0);
  const [headPosePitch, setHeadPosePitch] = useState(0);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const landmarkerRef = useRef<any>(null);
  const inferTimerRef = useRef<number>(0);
  const sendTimerRef = useRef<number>(0);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sampleBufRef = useRef<any[]>([]);
  const sessionIdRef = useRef<string>("");
  const neutralPoseRef = useRef({ yaw: 0, pitch: 0, count: 0 });
  const apiUrlRef = useRef(
    (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000")
  );

  // Initialise the MediaPipe model once (lazy, first call to startAnalysis)
  const initModel = useCallback(async () => {
    if (landmarkerRef.current) return;
    try {
      const { FaceLandmarker, FilesetResolver } = await import(
        "@mediapipe/tasks-vision"
      );
      const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
      landmarkerRef.current = await FaceLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
        runningMode: "VIDEO",
        numFaces: 1,
        outputFaceBlendshapes: true,
        outputFacialTransformationMatrixes: false,
      });
      setIsReady(true);
    } catch (err) {
      console.warn("MediaPipe FaceLandmarker failed to load:", err);
      // Graceful degradation — the session still works without CV
    }
  }, []);

  const startAnalysis = useCallback(
    async (video: HTMLVideoElement, sessionId: string) => {
      sessionIdRef.current = sessionId;
      await initModel();
      if (!landmarkerRef.current) return;

      setIsRunning(true);

      // Inference loop
      inferTimerRef.current = window.setInterval(() => {
        if (!landmarkerRef.current || video.readyState < 2) return;
        
        try {
          const result = landmarkerRef.current.detectForVideo(
            video,
            performance.now()
          );
          
          // No face detected - reset to zero/neutral state
          if (!result.faceLandmarks || result.faceLandmarks.length === 0) {
            setCurrentExpression("neutral");
            setCurrentAttentionScore(0);
            setEyeContactDetected(false);
            setHeadPoseYaw(0);
            setHeadPosePitch(0);
            return;
          }

          const lm = result.faceLandmarks[0];
          const bs = result.faceBlendshapes?.[0]?.categories ?? [];

          // Check if face is complete (all key landmarks visible)
          // If any critical landmark is at the edge or outside frame, treat as no face
          const noseTip = lm[NOSE_TIP];
          const leftOuter = lm[LEFT_EYE_OUTER];
          const rightOuter = lm[RIGHT_EYE_OUTER];
          const chin = lm[CHIN];
          const forehead = lm[FOREHEAD];
          
          // Check if face is cropped (landmarks too close to edges)
          const isFaceCropped = 
            noseTip.x < 0.05 || noseTip.x > 0.95 ||
            noseTip.y < 0.05 || noseTip.y > 0.95 ||
            forehead.y < 0.02 || // Top of head cut off
            chin.y > 0.98 || // Bottom cut off
            leftOuter.x < 0.02 || // Left side cut off
            rightOuter.x > 0.98; // Right side cut off
          
          if (isFaceCropped) {
            // Face detected but cropped/incomplete - treat as no face
            setCurrentExpression("neutral");
            setCurrentAttentionScore(0);
            setEyeContactDetected(false);
            setHeadPoseYaw(0);
            setHeadPosePitch(0);
            return;
          }

          const sample = _extractSample(lm, bs, neutralPoseRef);
          sampleBufRef.current.push(sample);

          // Update live display state from the latest sample
          setCurrentExpression(sample.expression);
          setCurrentAttentionScore(Math.round(sample.attentionScore));
          setEyeContactDetected(sample.eyeContact);
          setHeadPoseYaw(Math.round(sample.yaw));
          setHeadPosePitch(Math.round(sample.pitch));
        } catch (err) {
          // Silently skip frame if MediaPipe detection fails
          // This is normal when video feed is unstable or face moves out of frame
          return;
        }
      }, INFER_INTERVAL_MS);

      // Backend send loop
      sendTimerRef.current = window.setInterval(async () => {
        const buf = sampleBufRef.current.splice(0);
        if (buf.length === 0 || !sessionIdRef.current) return;

        const avg = _averageSamples(buf);
        const token = getAccessToken();
        if (!token) return;

        try {
          await fetch(
            `${apiUrlRef.current}/cv/engagement/${sessionIdRef.current}`,
            {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                Authorization: `Bearer ${token}`,
              },
              body: JSON.stringify(avg),
            }
          );
        } catch {
          // Non-critical — CV samples are best-effort
        }
      }, SEND_INTERVAL_MS);
    },
    [initModel]
  );

  const stopAnalysis = useCallback(() => {
    clearInterval(inferTimerRef.current);
    clearInterval(sendTimerRef.current);
    sampleBufRef.current = [];
    setIsRunning(false);
  }, []);

  useEffect(
    () => () => {
      clearInterval(inferTimerRef.current);
      clearInterval(sendTimerRef.current);
    },
    []
  );

  return {
    isReady,
    isRunning,
    currentExpression,
    currentAttentionScore,
    eyeContactDetected,
    headPoseYaw,
    headPosePitch,
    startAnalysis,
    stopAnalysis,
  };
}

// ---------------------------------------------------------------------------
// Signal extraction helpers
// ---------------------------------------------------------------------------

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function _extractSample(landmarks: any[], blendshapes: any[], neutralPoseRef: React.MutableRefObject<{ yaw: number; pitch: number; count: number }>) {
  // Head pose via nose tip relative to eye midpoint and face height
  const noseTip = landmarks[NOSE_TIP];
  const leftOuter = landmarks[LEFT_EYE_OUTER];
  const rightOuter = landmarks[RIGHT_EYE_OUTER];
  const leftEyeTop = landmarks[LEFT_EYE_TOP];
  const leftEyeBottom = landmarks[LEFT_EYE_BOTTOM];
  const rightEyeTop = landmarks[RIGHT_EYE_TOP];
  const rightEyeBottom = landmarks[RIGHT_EYE_BOTTOM];
  const eyeMidX = (leftOuter.x + rightOuter.x) / 2;
  const eyeMidY = (leftEyeTop.y + leftEyeBottom.y + rightEyeTop.y + rightEyeBottom.y) / 4;

  // Yaw: horizontal offset of nose from eye centre (mirrored image)
  const yaw = (noseTip.x - eyeMidX) * -120;

  // Pitch: vertical offset normalized by eye distance and face height
  const chin = landmarks[CHIN];
  const forehead = landmarks[FOREHEAD];
  const faceH = Math.max(0.1, chin.y - forehead.y);
  const verticalOffset = eyeMidY - noseTip.y;
  const pitch = Math.max(-45, Math.min(45, (verticalOffset / (faceH * 0.45)) * 60));

  // Calibrate neutral pose over the first few frames so straight-ahead is treated as 0°.
  if (neutralPoseRef.current.count < 10) {
    neutralPoseRef.current = {
      yaw: (neutralPoseRef.current.yaw * neutralPoseRef.current.count + yaw) / (neutralPoseRef.current.count + 1),
      pitch: (neutralPoseRef.current.pitch * neutralPoseRef.current.count + pitch) / (neutralPoseRef.current.count + 1),
      count: neutralPoseRef.current.count + 1,
    };
  }

  const adjustedYaw = yaw - neutralPoseRef.current.yaw;
  const adjustedPitch = pitch - neutralPoseRef.current.pitch;

  // Calculate Eye Aspect Ratio (EAR) to detect eye openness and gaze
  const leftEAR = Math.abs(leftEyeTop.y - leftEyeBottom.y) / Math.abs(leftOuter.x - landmarks[33].x);
  const rightEAR = Math.abs(rightEyeTop.y - rightEyeBottom.y) / Math.abs(rightOuter.x - landmarks[362].x);
  const avgEAR = (leftEAR + rightEAR) / 2;
  
  // Detect if eyes are looking down (pupil position relative to eye landmarks)
  const lookingDown = adjustedPitch < -10; // Pitch below -10° indicates looking down
  
  // Eye contact: looking roughly forward with tighter constraints
  // Requires: yaw within ±15°, pitch within ±12°, and eyes reasonably open
  const eyeContact = Math.abs(adjustedYaw) < 15 && 
                     Math.abs(adjustedPitch) < 12 && 
                     !lookingDown &&
                     avgEAR > 0.15; // Eyes must be reasonably open

  // Enhanced attention score calculation with more sensitivity:
  // 1. Base penalty for yaw deviation (horizontal head turn)
  const yawPenalty = Math.abs(adjustedYaw) * 3.5; // Increased from 2.2
  
  // 2. Stronger penalty for pitch deviation (looking up/down)
  const pitchPenalty = Math.abs(adjustedPitch) * 4.5; // Increased from 2.5
  
  // 3. Extra penalty for looking down (common in presentations when reading notes)
  const lookingDownPenalty = lookingDown ? 25 : 0;
  
  // 4. Penalty for eye closure or squinting
  const eyeOpennessPenalty = avgEAR < 0.18 ? 15 : 0;
  
  // 5. Reward for direct eye contact
  const eyeContactBonus = eyeContact ? 10 : 0;

  // Calculate final attention score (0-100)
  let attentionScore = 100 - yawPenalty - pitchPenalty - lookingDownPenalty - eyeOpennessPenalty + eyeContactBonus;
  
  // Clamp between 0 and 100
  attentionScore = Math.max(0, Math.min(100, attentionScore));

  // Expression from blendshapes (top-scoring category wins)
  const expression = _classifyExpression(blendshapes);

  return {
    timestamp_offset_seconds: performance.now() / 1000,
    eye_contact_detected: eyeContact,
    attention_score: attentionScore,
    facial_expression: expression,
    head_pose_yaw: adjustedYaw,
    head_pose_pitch: adjustedPitch,
    // local display aliases
    eyeContact,
    yaw: adjustedYaw,
    pitch: adjustedPitch,
    adjustedYaw,
    adjustedPitch,
    attentionScore,
    expression,
  };
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function _classifyExpression(blendshapes: any[]): string {
  if (!blendshapes.length) return "neutral";
  type BS = { categoryName: string; score: number };
  const get = (name: string) =>
    (blendshapes as BS[]).find((b) => b.categoryName === name)?.score ?? 0;

  const mouthSmile = get("mouthSmileLeft") + get("mouthSmileRight");
  const eyeWide = get("eyeWideLeft") + get("eyeWideRight");
  const browFurrow = get("browDownLeft") + get("browDownRight");
  const jawOpen = get("jawOpen");

  if (mouthSmile > 0.6) return "happy";
  if (browFurrow > 0.5 && jawOpen < 0.1) return "stressed";
  if (eyeWide > 0.5 && jawOpen > 0.2) return "engaged";
  if (browFurrow > 0.3 && eyeWide > 0.3) return "confused";
  return "neutral";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function _averageSamples(samples: any[]) {
  const n = samples.length;
  return {
    timestamp_offset_seconds:
      samples[samples.length - 1].timestamp_offset_seconds,
    eye_contact_detected: samples.filter((s) => s.eyeContact).length / n > 0.5,
    attention_score: samples.reduce((a, s) => a + s.attentionScore, 0) / n,
    facial_expression: _mode(samples.map((s) => s.expression)),
    head_pose_yaw: samples.reduce((a, s) => a + s.yaw, 0) / n,
    head_pose_pitch: samples.reduce((a, s) => a + s.pitch, 0) / n,
  };
}

function _mode(arr: string[]): string {
  const freq: Record<string, number> = {};
  let max = 0;
  let mode = arr[0];
  for (const v of arr) {
    freq[v] = (freq[v] ?? 0) + 1;
    if (freq[v] > max) {
      max = freq[v];
      mode = v;
    }
  }
  return mode;
}
