"use client";

import { CircleCheck, Circle, LoaderCircle, TriangleAlert } from "lucide-react";
import type { LiveBody } from "@/hooks/use-body-analysis";

export type CheckState = "ok" | "warn" | "pending" | "loading";

export interface PreflightCheck {
  id: string;
  label: string;
  state: CheckState;
  hint: string;
  required: boolean;
}

export function buildChecks(args: {
  hasVideo: boolean;
  modelStatus: "idle" | "loading" | "ready" | "error";
  poseAvailable: boolean;
  live: LiveBody;
  micHeard: boolean;
  speechSupported: boolean;
}): PreflightCheck[] {
  const { hasVideo, modelStatus, poseAvailable, live, micHeard, speechSupported } = args;
  const cv = hasVideo && modelStatus === "ready";
  const checks: PreflightCheck[] = [
    {
      id: "mic", label: "Microphone", required: true,
      state: micHeard ? "ok" : "pending",
      hint: micHeard ? "We can hear you." : "Say a few words to test your mic.",
    },
    {
      id: "camera", label: "Camera", required: false,
      state: hasVideo ? "ok" : "warn",
      hint: hasVideo ? "Camera connected." : "No camera — body-language feedback will be skipped.",
    },
  ];
  if (hasVideo) {
    checks.push({
      id: "models", label: "Body-language AI", required: false,
      state: modelStatus === "ready" ? "ok" : modelStatus === "error" ? "warn" : "loading",
      hint: modelStatus === "ready" ? (poseAvailable ? "Face + posture tracking ready." : "Face tracking ready; loading posture…")
        : modelStatus === "error" ? "Couldn't load the vision models (offline?). You can still practise."
        : "Loading face & pose models…",
    });
  }
  if (cv) {
    checks.push(
      {
        id: "face", label: "Framing", required: false,
        state: live.facePresent && live.faceCentered && live.distance === "ok" ? "ok" : "warn",
        hint: !live.facePresent ? "We can't see your face."
          : live.distance === "too_close" ? "Sit back a little."
          : live.distance === "too_far" ? "Move closer to the camera."
          : !live.faceCentered ? "Centre your face in the guide." : "Nicely framed.",
      },
      {
        id: "light", label: "Lighting", required: false,
        state: live.lighting === "ok" ? "ok" : live.lighting === "unknown" ? "loading" : "warn",
        hint: live.lighting === "dark" ? "It's dark — face a window or lamp." : live.lighting === "bright" ? "Too bright / backlit." : "Lighting looks good.",
      },
      {
        id: "eyes", label: "Look at the lens", required: false,
        state: live.eyeContact ? "ok" : "warn",
        hint: live.eyeContact ? "Calibrated to your camera." : "Look directly into the camera lens for a moment.",
      },
    );
    if (poseAvailable) {
      checks.push({
        id: "body", label: "Shoulders in view", required: false,
        state: live.bodyVisible ? "ok" : "warn",
        hint: live.bodyVisible ? "Posture & gesture tracking on." : "Show your shoulders to enable posture & gesture feedback.",
      });
    }
  }
  checks.push({
    id: "speech", label: "Live transcript", required: false,
    state: speechSupported ? "ok" : "warn",
    hint: speechSupported ? "Live filler detection on (uses your browser's speech service)." : "Use Chrome or Edge for live filler alerts.",
  });
  return checks;
}

const ICON = {
  ok: <CircleCheck className="h-4 w-4 text-pulse" aria-hidden />,
  warn: <TriangleAlert className="h-4 w-4 text-signal" aria-hidden />,
  pending: <Circle className="h-4 w-4 text-slate-dim" aria-hidden />,
  loading: <LoaderCircle className="h-4 w-4 animate-spin text-slate" aria-hidden />,
};

export function PreflightChecklist({ checks }: { checks: PreflightCheck[] }) {
  return (
    <ul className="flex flex-col gap-2.5">
      {checks.map((c) => (
        <li key={c.id} className="flex items-start gap-3">
          <span className="mt-0.5">{ICON[c.state]}</span>
          <div className="min-w-0">
            <p className="text-sm text-paper">
              {c.label}
              {c.required && c.state !== "ok" && <span className="ml-1.5 font-data text-[10px] uppercase text-flag">required</span>}
            </p>
            <p className="text-xs text-slate">{c.hint}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
