"use client";

interface SpeechStatsChartProps {
  fillerCount: number;
  wpm: number;
}

interface StatBarConfig {
  name: string;
  value: number;
  max: number;
  benchmark: number;
  isGood: boolean;
}

export function SpeechStatsChart({ fillerCount, wpm }: SpeechStatsChartProps) {
  const bars: StatBarConfig[] = [
    {
      name: "Filler words",
      value: fillerCount,
      max: 20,
      benchmark: 3,
      isGood: fillerCount <= 3,
    },
    {
      name: "Words per minute",
      value: Math.round(wpm),
      max: 280,
      benchmark: 140,
      isGood: wpm >= 110 && wpm <= 170,
    },
  ];

  return (
    <div className="flex flex-col gap-7">
      {bars.map((d) => {
        const pct = Math.min((d.value / d.max) * 100, 100);
        const benchmarkPct = (d.benchmark / d.max) * 100;
        const color = d.isGood ? "var(--color-pulse)" : pct < 60 ? "#ff9f4a" : "#ff6b6b";

        return (
          <div key={d.name}>
            <div className="mb-2 flex items-baseline justify-between">
              <span className="text-sm text-slate">{d.name}</span>
              <span className="font-data text-xl text-paper">{d.value}</span>
            </div>
            <div className="relative h-3 w-full overflow-hidden rounded-full bg-ink-line">
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{ width: `${pct}%`, backgroundColor: color }}
              />
              <div
                className="absolute top-0 h-full w-px bg-slate"
                style={{ left: `${benchmarkPct}%` }}
              />
            </div>
            <div className="mt-1.5 flex justify-between font-data text-[10px] text-slate-dim">
              <span>0</span>
              <span>target: {d.benchmark}</span>
              <span>{d.max}+</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}
