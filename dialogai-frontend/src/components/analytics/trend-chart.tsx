"use client";

import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import type { SessionAnalytics } from "@/lib/types";

interface TrendChartProps {
  history: SessionAnalytics[];
}

interface ChartPoint {
  label: string;
  clarity: number;
  confidence: number;
  engagement: number;
  overall: number;
}

export function TrendChart({ history }: TrendChartProps) {
  const data: ChartPoint[] = history
    .filter((s) => s.score !== null)
    .reverse() // chronological order
    .map((s, i) => ({
      label: `#${i + 1}`,
      clarity: s.score!.clarity_score,
      confidence: s.score!.confidence_score,
      engagement: s.score!.engagement_score,
      overall: s.score!.overall_score,
    }));

  if (data.length < 2) {
    return (
      <div className="flex h-48 items-center justify-center rounded-xl border border-ink-line bg-ink-raised">
        <p className="text-sm text-slate-dim">
          Complete 2 or more sessions to see your trend.
        </p>
      </div>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={260}>
      <LineChart data={data} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-ink-line)" vertical={false} />
        <XAxis
          dataKey="label"
          tick={{ fill: "var(--color-slate-dim)", fontSize: 11, fontFamily: "var(--font-plex-mono)" }}
          axisLine={{ stroke: "var(--color-ink-line)" }}
          tickLine={false}
        />
        <YAxis
          domain={[0, 100]}
          tick={{ fill: "var(--color-slate-dim)", fontSize: 11, fontFamily: "var(--font-plex-mono)" }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          contentStyle={{
            background: "var(--color-ink-raised)",
            border: "1px solid var(--color-ink-line)",
            borderRadius: 8,
            color: "var(--color-paper)",
            fontSize: 12,
            fontFamily: "var(--font-plex-mono)",
          }}
          cursor={{ stroke: "var(--color-ink-line)" }}
        />
        <Legend
          wrapperStyle={{ fontSize: 11, fontFamily: "var(--font-plex-mono)", color: "var(--color-slate)" }}
        />
        <Line type="monotone" dataKey="overall" stroke="var(--color-signal)" strokeWidth={2} dot={{ r: 3, fill: "var(--color-signal)" }} />
        <Line type="monotone" dataKey="clarity" stroke="var(--color-pulse)" strokeWidth={1.5} dot={false} strokeDasharray="4 2" />
        <Line type="monotone" dataKey="confidence" stroke="var(--color-slate)" strokeWidth={1.5} dot={false} strokeDasharray="4 2" />
        <Line type="monotone" dataKey="engagement" stroke="var(--color-flag)" strokeWidth={1.5} dot={false} strokeDasharray="4 2" />
      </LineChart>
    </ResponsiveContainer>
  );
}
