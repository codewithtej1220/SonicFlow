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
    .map((s, i) => ({
      label: `#${i + 1}`,
      clarity: s.score!.clarity_score,
      confidence: s.score!.confidence_score,
      engagement: s.score!.engagement_score,
      overall: s.score!.overall_score,
    }))
    .reverse(); // chronological order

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
        <CartesianGrid strokeDasharray="3 3" stroke="#262d3a" vertical={false} />
        <XAxis
          dataKey="label"
          tick={{ fill: "#5b6275", fontSize: 11, fontFamily: "var(--font-plex-mono)" }}
          axisLine={{ stroke: "#262d3a" }}
          tickLine={false}
        />
        <YAxis
          domain={[0, 100]}
          tick={{ fill: "#5b6275", fontSize: 11, fontFamily: "var(--font-plex-mono)" }}
          axisLine={false}
          tickLine={false}
        />
        <Tooltip
          contentStyle={{
            background: "#181d26",
            border: "1px solid #262d3a",
            borderRadius: 8,
            color: "#f4f1e8",
            fontSize: 12,
            fontFamily: "var(--font-plex-mono)",
          }}
          cursor={{ stroke: "#262d3a" }}
        />
        <Legend
          wrapperStyle={{ fontSize: 11, fontFamily: "var(--font-plex-mono)", color: "#8b93a6" }}
        />
        <Line type="monotone" dataKey="overall" stroke="#ff9f4a" strokeWidth={2} dot={{ r: 3, fill: "#ff9f4a" }} />
        <Line type="monotone" dataKey="clarity" stroke="#54d6c4" strokeWidth={1.5} dot={false} strokeDasharray="4 2" />
        <Line type="monotone" dataKey="confidence" stroke="#8b93a6" strokeWidth={1.5} dot={false} strokeDasharray="4 2" />
        <Line type="monotone" dataKey="engagement" stroke="#b9722f" strokeWidth={1.5} dot={false} strokeDasharray="4 2" />
      </LineChart>
    </ResponsiveContainer>
  );
}
