"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { LiveBody } from "@/hooks/use-body-analysis";
import type { FillerHit } from "@/hooks/use-live-speech";
import type { CoachAlert } from "@/lib/live-coach";
import { categoryMeta, formatClock, severityStyle } from "@/lib/feedback-meta";

interface LiveCoachPanelProps {
  isRecording: boolean;
  elapsed: number;
  wpm: number;
  wpmRange: [number, number];
  volume: number;
  isSpeaking: boolean;
  fillers: FillerHit[];
  fillerBreakdown: Record<string, number>;
  hedgeCount: number;
  speechSupported: boolean;
  body: LiveBody | null;
  bodyEnabled: boolean;
  poseAvailable: boolean;
  eyeContactRate: number;
  alerts: CoachAlert[];
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return <p className="mb-2 font-data text-[10px] uppercase tracking-widest text-slate-dim">{children}</p>;
}

function PaceMeter({ wpm, range }: { wpm: number; range: [number, number] }) {
  const max = 240;
  const pos = Math.min(wpm / max, 1) * 100;
  const lo = (range[0] / max) * 100;
  const hi = (range[1] / max) * 100;
  const inRange = wpm >= range[0] && wpm <= range[1];
  const tone = wpm === 0 ? "text-slate-dim" : inRange ? "text-pulse" : wpm > range[1] ? "text-flag" : "text-signal";
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-xs text-slate">Pace</span>
        <span className={`font-data text-sm ${tone}`}>{wpm > 0 ? `${wpm} wpm` : "—"}</span>
      </div>
      <div className="relative h-2 rounded-full bg-ink-line" role="meter" aria-valuenow={wpm} aria-valuemin={0} aria-valuemax={max} aria-label="Speaking pace">
        <div className="absolute inset-y-0 rounded-full bg-pulse/25" style={{ left: `${lo}%`, width: `${hi - lo}%` }} />
        {wpm > 0 && (
          <div
            className="absolute top-1/2 h-3.5 w-1 -translate-x-1/2 -translate-y-1/2 rounded-full bg-paper transition-[left] duration-500"
            style={{ left: `${pos}%` }}
          />
        )}
      </div>
      <p className="mt-1 font-data text-[10px] text-slate-dim">target {range[0]}–{range[1]}</p>
    </div>
  );
}

function VolumeMeter({ volume, isSpeaking }: { volume: number; isSpeaking: boolean }) {
  const pct = Math.min(volume / 0.6, 1) * 100;
  const quiet = isSpeaking && volume < 0.14;
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-xs text-slate">Volume</span>
        <span className={`font-data text-[11px] ${quiet ? "text-flag" : isSpeaking ? "text-pulse" : "text-slate-dim"}`}>
          {quiet ? "quiet" : isSpeaking ? "speaking" : "silent"}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-ink-line">
        <div
          className="h-full rounded-full transition-[width] duration-100"
          style={{ width: `${pct}%`, backgroundColor: quiet ? "#ff6b6b" : "var(--color-pulse)" }}
        />
      </div>
    </div>
  );
}

type Tone = "pulse" | "signal" | "flag" | "slate";
type Reading = [string, Tone];

function Tile({ label, reading }: { label: string; reading: Reading }) {
  const [value, tone] = reading;
  const color = { pulse: "text-pulse", signal: "text-signal", flag: "text-flag", slate: "text-slate-dim" }[tone];
  return (
    <div className="rounded-md border border-ink-line bg-ink px-3 py-2">
      <p className="font-data text-[10px] uppercase tracking-wide text-slate-dim">{label}</p>
      <p className={`mt-0.5 text-sm font-medium ${color}`}>{value}</p>
    </div>
  );
}

export function LiveCoachPanel(p: LiveCoachPanelProps) {
  const minutes = Math.max(p.elapsed / 60, 0.5);
  const fillerRate = p.fillers.length / minutes;
  const top = Object.entries(p.fillerBreakdown).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const b = p.body;

  const head: Reading = !b?.facePresent ? ["—", "slate"] : b.headMovement > 35 ? ["Restless", "flag"] : b.headMovement > 18 ? ["Active", "signal"] : ["Steady", "pulse"];
  const posture: Reading = !p.poseAvailable ? ["n/a", "slate"] : !b?.bodyVisible ? ["Not visible", "slate"]
    : b.slouching ? ["Slouching", "flag"] : (b.posture ?? 0) >= 75 ? ["Upright", "pulse"] : ["OK", "signal"];
  const hands: Reading = !p.poseAvailable ? ["n/a", "slate"] : b?.touchingFace ? ["Touching face", "flag"] : b?.fidgeting ? ["Fidgeting", "flag"]
    : b?.armsCrossed ? ["Arms crossed", "flag"] : b?.gesturing ? ["Gesturing", "pulse"] : b?.handsVisible ? ["Still", "signal"] : ["Out of view", "slate"];
  const eye: Reading = !b?.facePresent ? ["No face", "flag"] : b.eyeContact ? ["On camera", "pulse"] : [`Looking ${b.gazeAway ?? "away"}`, "flag"];

  return (
    <div className="flex flex-col gap-6">
      <section>
        <SectionLabel>Voice</SectionLabel>
        <div className="flex flex-col gap-4">
          <PaceMeter wpm={p.wpm} range={p.wpmRange} />
          <VolumeMeter volume={p.volume} isSpeaking={p.isSpeaking} />
          <div>
            <div className="mb-1.5 flex items-baseline justify-between">
              <span className="text-xs text-slate">Filler words</span>
              <span className={`font-data text-sm ${p.fillers.length === 0 ? "text-pulse" : fillerRate > 4 ? "text-flag" : "text-signal"}`}>
                {p.fillers.length}
                {p.isRecording && p.elapsed > 30 && <span className="ml-1 text-[10px] text-slate-dim">({fillerRate.toFixed(1)}/min)</span>}
              </span>
            </div>
            {top.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {top.map(([w, n]) => (
                  <span key={w} className="rounded-full border border-flag/30 bg-flag/10 px-2 py-0.5 font-data text-[10px] text-flag">
                    {w} ×{n}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-slate-dim">
                {p.speechSupported ? "None yet — nice." : "Live detection needs Chrome or Edge; fillers are counted after the session."}
              </p>
            )}
            {p.hedgeCount > 0 && (
              <p className="mt-1.5 text-[11px] text-slate">{p.hedgeCount} hedge{p.hedgeCount > 1 ? "s" : ""} (&ldquo;I think&rdquo;, &ldquo;maybe&rdquo;…)</p>
            )}
          </div>
        </div>
      </section>

      {p.bodyEnabled && (
        <section>
          <SectionLabel>Presence</SectionLabel>
          <div className="grid grid-cols-2 gap-2">
            <Tile label="Eye contact" reading={eye} />
            <Tile label="Session eye contact" reading={[p.isRecording ? `${Math.round(p.eyeContactRate * 100)}%` : "—",
              !p.isRecording ? "slate" : p.eyeContactRate >= 0.6 ? "pulse" : p.eyeContactRate >= 0.4 ? "signal" : "flag"]} />
            <Tile label="Head" reading={head} />
            <Tile label="Posture" reading={posture} />
            <Tile label="Hands" reading={hands} />
            <Tile label="Expression" reading={[b?.facePresent ? b.expression : "—",
              b?.expression === "stressed" ? "flag" : b?.expression === "happy" || b?.expression === "engaged" ? "pulse" : "slate"]} />
          </div>
        </section>
      )}

      <section className="min-h-0">
        <SectionLabel>Coach alerts</SectionLabel>
        {p.alerts.length === 0 ? (
          <p className="py-4 text-center text-xs text-slate-dim">
            {p.isRecording ? "No alerts — you're doing well." : "Alerts about pace, fillers, eye contact, posture, and gestures appear here."}
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            <AnimatePresence initial={false}>
              {p.alerts.slice(0, 25).map((a) => {
                const Icon = categoryMeta(a.category).icon;
                const sev = severityStyle(a.severity);
                return (
                  <motion.li
                    key={a.id}
                    initial={{ opacity: 0, x: 16 }}
                    animate={{ opacity: 1, x: 0 }}
                    className={`flex items-start gap-2 rounded-md border ${sev.border} ${sev.bg} px-3 py-2`}
                  >
                    <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${sev.text}`} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className={`text-xs font-medium ${sev.text}`}>{a.title}</p>
                    </div>
                    <span className="font-data text-[10px] text-slate-dim">{formatClock(a.t)}</span>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        )}
      </section>
    </div>
  );
}
