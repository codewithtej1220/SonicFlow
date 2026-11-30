"use client";

import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { BodyInsights, SessionInsights, VoiceInsights } from "@/lib/types";
import { formatClock } from "@/lib/feedback-meta";

function Meter({ label, value, display, good, hint }: { label: string; value: number; display: string; good: boolean | null; hint?: string }) {
  const color = good === null ? "var(--color-slate)" : good ? "var(--color-pulse)" : "var(--color-signal)";
  return (
    <div>
      <div className="mb-1 flex items-baseline justify-between">
        <span className="text-sm text-slate">{label}</span>
        <span className="font-data text-sm text-paper">{display}</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-ink-line">
        <div className="h-full rounded-full" style={{ width: `${Math.max(2, Math.min(100, value))}%`, backgroundColor: color }} />
      </div>
      {hint && <p className="mt-1 text-[11px] text-slate-dim">{hint}</p>}
    </div>
  );
}

export function VoiceCard({ voice }: { voice: VoiceInsights }) {
  return (
    <div className="flex flex-col gap-4">
      <Meter
        label="Expressiveness" value={voice.expressiveness_score} display={`${Math.round(voice.expressiveness_score)}/100`}
        good={voice.expressiveness_score >= 60}
      />
      <Meter
        label="Pitch variation" value={(voice.pitch_variability_st / 6) * 100} display={`${voice.pitch_variability_st.toFixed(1)} st`}
        good={!voice.is_monotone}
        hint={voice.is_monotone ? "Monotone — lift your pitch on key words." : "Healthy range is roughly 2–6 semitones."}
      />
      <Meter
        label="Trailing off" value={voice.trailing_off_ratio * 100} display={`${Math.round(voice.trailing_off_ratio * 100)}%`}
        good={voice.trailing_off_ratio < 0.35}
        hint="Share of sentences that faded in volume at the end."
      />
      <Meter
        label="Volume" value={Math.min(100, Math.max(0, (voice.volume_mean_db + 50) * 3))} display={voice.is_quiet ? "quiet" : "good"}
        good={!voice.is_quiet}
      />
      {voice.pitch_median_hz > 0 && (
        <p className="text-[11px] text-slate-dim">Median pitch {Math.round(voice.pitch_median_hz)} Hz · voiced {Math.round(voice.speech_ratio * 100)}% of the recording</p>
      )}
    </div>
  );
}

export function BodyLanguageCard({ body, timeline }: { body: BodyInsights; timeline: SessionInsights["engagement_timeline"] }) {
  const data = timeline.map((p) => ({ label: formatClock(p.t), attention: Math.round(p.attention), eye: p.eye_contact }));
  const pct = (v: number | null) => (v === null ? "n/a" : `${Math.round(v * 100)}%`);
  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-x-6 gap-y-4">
        <Meter label="Eye contact" value={body.eye_contact_rate * 100} display={pct(body.eye_contact_rate)} good={body.eye_contact_rate >= 0.6}
          hint={body.looking_away_events ? `${body.looking_away_events} look-away episode${body.looking_away_events > 1 ? "s" : ""}` : "No long look-aways"} />
        <Meter label="Head stability" value={body.head_stability} display={`${Math.round(body.head_stability)}/100`} good={body.head_stability >= 60}
          hint={`${body.nod_count} nods · ${body.shake_count} shakes`} />
        <Meter label="Posture" value={body.posture_score ?? 0} display={body.posture_score === null ? "n/a" : `${Math.round(body.posture_score)}/100`}
          good={body.posture_score === null ? null : body.posture_score >= 70} hint={body.posture_score === null ? "Shoulders weren't in view" : undefined} />
        <Meter label="Gestures" value={(body.gesture_activity ?? 0) * 100} display={pct(body.gesture_activity)}
          good={body.gesture_activity === null ? null : body.gesture_activity >= 0.12 && body.gesture_activity <= 0.65}
          hint="Share of time hands were actively gesturing" />
        <Meter label="Fidgeting" value={(body.fidget_rate ?? 0) * 100} display={pct(body.fidget_rate)}
          good={body.fidget_rate === null ? null : body.fidget_rate < 0.2} hint={`${body.face_touch_count} face touch${body.face_touch_count === 1 ? "" : "es"}`} />
        <Meter label="Smiling" value={body.smile_ratio * 100} display={pct(body.smile_ratio)} good={null}
          hint={body.out_of_frame_seconds ? `${Math.round(body.out_of_frame_seconds)}s out of frame` : undefined} />
      </div>

      {data.length >= 3 && (
        <div>
          <p className="mb-2 text-sm text-slate">Attention over time <span className="text-slate-dim">(ticks below = eye contact)</span></p>
          <div className="h-40 w-full">
            <ResponsiveContainer>
              <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
                <CartesianGrid stroke="var(--color-ink-line)" vertical={false} />
                <XAxis dataKey="label" tick={{ fill: "var(--color-slate-dim)", fontSize: 10 }} axisLine={false} tickLine={false} minTickGap={24} />
                <YAxis domain={[0, 100]} tick={{ fill: "var(--color-slate-dim)", fontSize: 10 }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ stroke: "var(--color-slate)", strokeDasharray: "3 3" }}
                  contentStyle={{ background: "var(--color-ink-raised)", color: "var(--color-paper)", border: "1px solid var(--color-ink-line)", borderRadius: 8, fontSize: 12 }}
                  labelStyle={{ color: "var(--color-slate)" }}
                  formatter={(v, _n, item) => [`${v}${(item?.payload as { eye?: boolean })?.eye ? " · eye contact" : " · looking away"}`, "Attention"]}
                />
                <Line type="monotone" dataKey="attention" stroke="var(--color-pulse)" strokeWidth={2} dot={false} activeDot={{ r: 4 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="ml-[22px] mr-2 flex h-1.5 gap-px overflow-hidden rounded-full" aria-label="Eye contact over time">
            {data.map((d, i) => <span key={i} className={`flex-1 ${d.eye ? "bg-pulse/70" : "bg-ink-line"}`} />)}
          </div>
        </div>
      )}
    </div>
  );
}
