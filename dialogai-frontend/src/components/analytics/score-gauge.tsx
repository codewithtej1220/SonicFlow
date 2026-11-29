"use client";



interface ScoreGaugeProps {
  score: number;
  label: string;
  color?: "signal" | "pulse" | "flag" | "slate";
  size?: "sm" | "lg";
}

const COLORS = {
  signal: "var(--color-signal)",
  pulse: "var(--color-pulse)",
  flag: "var(--color-flag)",
  slate: "var(--color-slate)",
};

function scoreColor(score: number): "pulse" | "signal" | "flag" {
  if (score >= 70) return "pulse";
  if (score >= 45) return "signal";
  return "flag";
}

export function ScoreGauge({ score, label, color, size = "sm" }: ScoreGaugeProps) {
  const resolvedColor = color ?? scoreColor(score);
  const accent = COLORS[resolvedColor];
  const isLg = size === "lg";
  const dim = isLg ? 140 : 88;
  const cx = dim / 2;
  const r = isLg ? 56 : 34;
  const stroke = isLg ? 9 : 6;
  const circumference = 2 * Math.PI * r;
  // We use ~270° arc (¾ circle) starting from bottom-left
  const arcFraction = 0.75;
  const arcLen = circumference * arcFraction;
  const offset = arcLen - (score / 100) * arcLen;
  const rotate = 135; // start at bottom-left

  return (
    <div className="flex flex-col items-center gap-1">
      <svg
        width={dim}
        height={dim}
        viewBox={`0 0 ${dim} ${dim}`}
        aria-label={`${label}: ${score}`}
      >
        {/* Track */}
        <circle
          cx={cx} cy={cx} r={r}
          fill="none"
          stroke="var(--color-ink-line)"
          strokeWidth={stroke}
          strokeDasharray={`${arcLen} ${circumference}`}
          strokeDashoffset={0}
          strokeLinecap="round"
          transform={`rotate(${rotate} ${cx} ${cx})`}
        />
        {/* Fill */}
        <circle
          cx={cx} cy={cx} r={r}
          fill="none"
          stroke={accent}
          strokeWidth={stroke}
          strokeDasharray={`${arcLen} ${circumference}`}
          strokeDashoffset={offset}
          strokeLinecap="round"
          transform={`rotate(${rotate} ${cx} ${cx})`}
          style={{ transition: "stroke-dashoffset 0.8s cubic-bezier(0.34,1.56,0.64,1)" }}
        />
        {/* Score number */}
        <text
          x={cx} y={cx + (isLg ? 6 : 4)}
          textAnchor="middle"
          fill="var(--color-paper)"
          fontSize={isLg ? 28 : 17}
          fontFamily="var(--font-plex-mono, monospace)"
          fontWeight="500"
        >
          {Math.round(score)}
        </text>
      </svg>
      <span className={`font-data uppercase tracking-widest text-slate ${isLg ? "text-xs" : "text-[10px]"}`}>
        {label}
      </span>
    </div>
  );
}

export function ScoreRow({ scores }: {
  scores: {
    clarity: number; confidence: number; engagement: number; overall: number;
    bodyLanguage?: number | null; content?: number | null;
  }
}) {
  return (
    <div className="flex flex-wrap items-end justify-around gap-6 py-4">
      <ScoreGauge score={scores.overall} label="Overall" size="lg" />
      <div className="flex flex-wrap justify-center gap-6">
        <ScoreGauge score={scores.clarity} label="Clarity" />
        <ScoreGauge score={scores.confidence} label="Confidence" />
        <ScoreGauge score={scores.engagement} label="Engagement" />
        {scores.bodyLanguage != null && <ScoreGauge score={scores.bodyLanguage} label="Body" />}
        {scores.content != null && <ScoreGauge score={scores.content} label="Content" />}
      </div>
    </div>
  );
}
