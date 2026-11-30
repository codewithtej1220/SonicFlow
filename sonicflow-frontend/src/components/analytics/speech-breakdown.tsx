"use client";

import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { SessionInsights } from "@/lib/types";
import { formatClock } from "@/lib/feedback-meta";

function Stat({ label, value, sub, tone = "paper" }: { label: string; value: string; sub?: string; tone?: "paper" | "pulse" | "signal" | "flag" }) {
  const color = { paper: "text-paper", pulse: "text-pulse", signal: "text-signal", flag: "text-flag" }[tone];
  return (
    <div className="rounded-lg border border-ink-line bg-ink px-4 py-3">
      <p className="font-data text-[10px] uppercase tracking-widest text-slate-dim">{label}</p>
      <p className={`mt-1 font-data text-2xl ${color}`}>{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-slate">{sub}</p>}
    </div>
  );
}

const KIND_LABEL: Record<string, string> = { vocal: "Vocal (um, uh)", verbal: "Verbal (like, you know)", vague: "Vague (and stuff)" };

/** Filler, hedge, pause, and pace detail for the speech side of a session. */
export function SpeechBreakdown({ insights }: { insights: SessionInsights }) {
  const sp = insights.speech;
  const [lo, hi] = insights.scenario.wpm_range;
  const tol = sp.filler_tolerance_per_min;
  const fillerTone = sp.fillers_per_minute <= tol / 2 ? "pulse" : sp.fillers_per_minute <= tol ? "signal" : "flag";
  const paceTone = sp.pace_label === "normal" ? "pulse" : "signal";
  const breakdown = Object.entries(sp.filler_breakdown).slice(0, 8);
  const maxCount = Math.max(1, ...breakdown.map(([, n]) => n));
  const chartData = sp.pace_timeline.map((w) => ({ t: w.start, label: formatClock(w.start), wpm: w.wpm, fillers: w.filler_count }));

  return (
    <div className="flex flex-col gap-6">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Pace" value={`${Math.round(sp.words_per_minute)}`} sub={`wpm · target ${lo}–${hi}`} tone={paceTone} />
        <Stat label="Fillers" value={`${sp.filler_count}`} sub={`${sp.fillers_per_minute.toFixed(1)}/min · aim ≤ ${tol}`} tone={fillerTone} />
        {sp.slips_per_minute != null && <Stat label="Hindi slips" value={`${sp.bridges?.length ?? 0}`} sub={`${Math.round((sp.hindi_share ?? 0) * 100)}% of your words`} tone={sp.bridges?.length ? "flag" : "pulse"} />}
        <Stat label="Hedges" value={`${sp.hedge_count}`} sub={sp.repetition_count ? `${sp.repetition_count} repeated words` : "softening phrases"} tone={sp.hedge_count > 5 ? "signal" : "paper"} />
        <Stat label="Long pauses" value={`${sp.pauses.long_count}`} sub={sp.pauses.longest ? `longest ${sp.pauses.longest.toFixed(1)}s` : "none over 2s"} />
      </div>

      {chartData.length >= 2 && (
        <div>
          <p className="mb-2 text-sm text-slate">Pace over time <span className="text-slate-dim">(shaded band = target)</span></p>
          <div className="h-48 w-full">
            <ResponsiveContainer>
              <ComposedChart data={chartData} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                <CartesianGrid stroke="var(--color-ink-line)" vertical={false} />
                <ReferenceArea y1={lo} y2={hi} fill="var(--color-pulse)" fillOpacity={0.08} stroke="none" />
                <XAxis dataKey="label" tick={{ fill: "var(--color-slate-dim)", fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fill: "var(--color-slate-dim)", fontSize: 10 }} axisLine={false} tickLine={false} domain={[0, (max: number) => Math.max(200, Math.ceil(max / 20) * 20)]} />
                <Tooltip
                  cursor={{ stroke: "var(--color-slate)", strokeDasharray: "3 3" }}
                  contentStyle={{ background: "var(--color-ink-raised)", color: "var(--color-paper)", border: "1px solid var(--color-ink-line)", borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: "var(--color-slate)" }}
                  formatter={(v, name) => [name === "wpm" ? `${v} wpm` : `${v}`, name === "wpm" ? "Pace" : "Fillers"]}
                />
                <Area type="monotone" dataKey="wpm" stroke="none" fill="var(--color-signal)" fillOpacity={0.08} />
                <Line type="monotone" dataKey="wpm" stroke="var(--color-signal)" strokeWidth={2} dot={{ r: 3, fill: "var(--color-signal)", stroke: "var(--color-ink-raised)", strokeWidth: 2 }} activeDot={{ r: 5 }} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <p className="mb-3 text-sm text-slate">Most-used fillers</p>
          {breakdown.length === 0 ? (
            <p className="text-sm text-pulse">No filler words detected. Excellent.</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {breakdown.map(([word, n]) => (
                <li key={word} className="flex items-center gap-3">
                  <span className="w-24 shrink-0 truncate font-data text-xs text-paper">&ldquo;{word}&rdquo;</span>
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-ink-line">
                    <div className="h-full rounded-full bg-flag/80" style={{ width: `${(n / maxCount) * 100}%` }} />
                  </div>
                  <span className="w-6 text-right font-data text-xs text-slate">{n}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <p className="mb-3 text-sm text-slate">Filler types</p>
          <ul className="flex flex-col gap-1.5 text-sm">
            {Object.entries(sp.filler_kinds).map(([k, n]) => (
              <li key={k} className="flex justify-between border-b border-ink-line pb-1.5">
                <span className="text-slate">{KIND_LABEL[k] ?? k}</span>
                <span className="font-data text-paper">{n}</span>
              </li>
            ))}
            {Object.keys(sp.hedge_breakdown).length > 0 && (
              <li className="pt-1 text-xs text-slate-dim">
                Hedges: {Object.entries(sp.hedge_breakdown).slice(0, 4).map(([w, n]) => `“${w}” ×${n}`).join(", ")}
              </li>
            )}
          </ul>
          {sp.filler_bursts.length > 0 && (
            <p className="mt-3 text-xs text-signal">
              {sp.filler_bursts.length} filler cluster{sp.filler_bursts.length > 1 ? "s" : ""} at{" "}
              {sp.filler_bursts.slice(0, 4).map((b) => formatClock(b.t)).join(", ")} — likely where you lost your thread.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
