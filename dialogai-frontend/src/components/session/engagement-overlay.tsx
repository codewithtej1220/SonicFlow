"use client";

interface EngagementOverlayProps {
  isActive: boolean;
  eyeContact: boolean;
  attentionScore: number;
  expression: string;
  headYaw: number;
  headPitch: number;
}

const EXPRESSION_EMOJI: Record<string, string> = {
  neutral: "◎",
  happy: "◉",
  stressed: "⊗",
  engaged: "✦",
  confused: "⊙",
};

const EXPRESSION_COLOR: Record<string, string> = {
  neutral: "text-slate",
  happy: "text-pulse",
  stressed: "text-flag",
  engaged: "text-signal",
  confused: "text-flag",
};

export function EngagementOverlay({
  isActive,
  eyeContact,
  attentionScore,
  expression,
  headYaw,
  headPitch,
}: EngagementOverlayProps) {
  if (!isActive) return null;

  const attentionPct = Math.round(attentionScore);
  const noPersonDetected = attentionPct === 0 && !eyeContact;
  const attentionColor =
    attentionPct >= 70 ? "text-pulse" : attentionPct >= 45 ? "text-signal" : "text-flag";

  // Show prominent alert when no person detected
  if (noPersonDetected) {
    return (
      <div className="rounded-lg border-2 border-flag bg-flag/20 px-4 py-4 mt-2 animate-pulse">
        <div className="flex items-center gap-3">
          <span className="text-2xl">⚠️</span>
          <div className="flex-1">
            <p className="font-semibold text-flag text-sm">No person detected</p>
            <p className="text-xs text-flag/80 mt-0.5">Position yourself in the camera frame to continue</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-4 rounded-lg border border-ink-line bg-ink-raised px-4 py-2.5 mt-2">
      {/* Eye contact */}
      <div className="flex flex-col items-center">
        <span className={`text-xs font-data ${eyeContact ? "text-pulse" : "text-flag"}`}>
          {eyeContact ? "👁 Contact" : "👁 Away"}
        </span>
      </div>

      <div className="h-6 w-px bg-ink-line" />

      {/* Attention bar */}
      <div className="flex flex-1 flex-col gap-1">
        <div className="flex justify-between">
          <span className="font-data text-[10px] uppercase tracking-wide text-slate-dim">
            Attention
          </span>
          <span className={`font-data text-xs ${attentionColor}`}>{attentionPct}</span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-line">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${attentionPct}%`,
              backgroundColor:
                attentionPct >= 70 ? "var(--color-pulse)" : attentionPct >= 45 ? "#ff9f4a" : "#ff6b6b",
            }}
          />
        </div>
      </div>

      <div className="h-6 w-px bg-ink-line" />

      {/* Expression */}
      <div className="flex items-center gap-1.5">
        <span className={EXPRESSION_COLOR[expression] ?? "text-slate"}>
          {EXPRESSION_EMOJI[expression] ?? "◎"}
        </span>
        <span className="font-data text-[10px] capitalize text-slate">{expression}</span>
      </div>

      <div className="h-6 w-px bg-ink-line" />

      {/* Head pose */}
      <div className="hidden sm:flex items-center gap-1 font-data text-[10px] text-slate-dim">
        <span>Yaw {headYaw > 0 ? "+" : ""}{headYaw}°</span>
        <span className="text-ink-line">·</span>
        <span>Pitch {headPitch > 0 ? "+" : ""}{headPitch}°</span>
      </div>
    </div>
  );
}
