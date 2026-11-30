"use client";

import { VideoOff } from "lucide-react";
import type { LiveBody } from "@/hooks/use-body-analysis";

interface WebcamPanelProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isActive: boolean;
  hasVideo: boolean;
  isRecording: boolean;
  live?: LiveBody | null;
  /** Show the head-and-shoulders framing guide (pre-flight). */
  showGuide?: boolean;
  children?: React.ReactNode;
}

export function WebcamPanel({ videoRef, isActive, hasVideo, isRecording, live, showGuide, children }: WebcamPanelProps) {
  const framedWell = live?.facePresent && live.faceCentered && live.distance === "ok";

  return (
    <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-ink-line bg-ink-raised">
      <video
        ref={videoRef}
        muted
        playsInline
        autoPlay
        className={`h-full w-full scale-x-[-1] object-cover transition-opacity duration-500 ${
          isActive && hasVideo ? "opacity-100" : "opacity-0"
        }`}
      />

      {!isActive && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-dim">
          <VideoOff className="h-8 w-8" aria-hidden />
          <p className="text-xs">Camera off</p>
        </div>
      )}
      {isActive && !hasVideo && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 px-6 text-center text-slate">
          <VideoOff className="h-8 w-8" aria-hidden />
          <p className="text-xs">Audio-only session — body-language feedback is off.</p>
        </div>
      )}

      {/* Head-and-shoulders guide */}
      {isActive && hasVideo && showGuide && (
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 160 90" preserveAspectRatio="xMidYMid meet" aria-hidden>
          <ellipse
            cx="80" cy="38" rx="15" ry="20"
            fill="none"
            stroke={framedWell ? "var(--color-pulse)" : "#ff9f4a"}
            strokeWidth="0.6"
            strokeDasharray="2 1.5"
          />
          <path
            d="M44 90 C48 70 62 63 80 62 C98 63 112 70 116 90"
            fill="none"
            stroke={framedWell ? "var(--color-pulse)" : "#ff9f4a"}
            strokeWidth="0.6"
            strokeDasharray="2 1.5"
          />
        </svg>
      )}

      {isRecording && (
        <div className="absolute right-3 top-3 flex items-center gap-1.5 rounded-full bg-ink/80 px-2.5 py-1 backdrop-blur">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-flag" />
          <span className="font-data text-[10px] uppercase tracking-wide text-paper">rec</span>
        </div>
      )}

      {children}
    </div>
  );
}
