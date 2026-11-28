"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Dumbbell, Pause, Play, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RewriteItem } from "@/lib/types";
import { formatClock } from "@/lib/feedback-meta";

/**
 * AI coaching demonstration: the user's own weakest sentences rewritten the
 * way a skilled speaker would say them, playable aloud as a model delivery,
 * plus targeted practice drills.
 */
export function AICoach({ summary, rewrites, drills, source, onSeek }: {
  summary: string;
  rewrites: RewriteItem[];
  drills: string[];
  source: "gpt" | "heuristic";
  onSeek?: (t: number) => void;
}) {
  const [active, setActive] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const [canSpeak, setCanSpeak] = useState(false);

  useEffect(() => setCanSpeak(typeof window !== "undefined" && "speechSynthesis" in window), []);
  useEffect(() => () => { if (typeof window !== "undefined") window.speechSynthesis?.cancel(); }, []);

  const current = rewrites[active];

  const playModel = () => {
    const synth = window.speechSynthesis;
    if (speaking) {
      synth.cancel();
      setSpeaking(false);
      return;
    }
    synth.cancel();
    const u = new SpeechSynthesisUtterance(current.improved);
    u.rate = 0.95;   // measured, confident pace
    u.pitch = 1.0;
    u.onend = () => setSpeaking(false);
    u.onerror = () => setSpeaking(false);
    setSpeaking(true);
    synth.speak(u);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-start gap-3 rounded-lg border border-signal/25 bg-signal/5 px-5 py-4">
        <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-signal" aria-hidden />
        <div>
          <p className="text-sm leading-relaxed text-paper">{summary}</p>
          <p className="mt-1 font-data text-[10px] uppercase tracking-wide text-slate-dim">
            {source === "gpt" ? "AI analysis (GPT)" : "Rule-based analysis · add an OpenAI key for deeper feedback"}
          </p>
        </div>
      </div>

      {rewrites.length > 0 && (
        <div>
          <div className="mb-3 flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-paper">Say it better</p>
            <div className="flex gap-1.5" role="tablist" aria-label="Rewrites">
              {rewrites.map((_, i) => (
                <button
                  key={i}
                  type="button"
                  role="tab"
                  aria-selected={i === active}
                  onClick={() => { setActive(i); window.speechSynthesis?.cancel(); setSpeaking(false); }}
                  className={`h-2 rounded-full transition-all ${i === active ? "w-6 bg-signal" : "w-2 bg-slate-dim/40 hover:bg-slate-dim"}`}
                  aria-label={`Rewrite ${i + 1}`}
                />
              ))}
            </div>
          </div>
          <AnimatePresence mode="wait">
            <motion.div key={active} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
              className="grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-flag/25 bg-flag/5 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <p className="font-data text-[10px] uppercase tracking-widest text-flag">You said</p>
                  {current.timestamp !== null && onSeek && (
                    <button type="button" onClick={() => onSeek(current.timestamp!)} className="font-data text-[10px] text-slate-dim hover:text-signal">
                      {formatClock(current.timestamp)} ▸
                    </button>
                  )}
                </div>
                <p className="text-sm leading-relaxed text-paper/80">{current.original}</p>
              </div>
              <div className="rounded-lg border border-pulse/25 bg-pulse/5 p-4">
                <div className="mb-2 flex items-center justify-between">
                  <p className="font-data text-[10px] uppercase tracking-widest text-pulse">Try instead</p>
                  {canSpeak && (
                    <Button variant="ghost" size="sm" onClick={playModel} className="h-6 px-2" aria-label={speaking ? "Stop model delivery" : "Hear model delivery"}>
                      {speaking ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                      <span className="text-[11px]">{speaking ? "Stop" : "Hear it"}</span>
                    </Button>
                  )}
                </div>
                <p className="text-sm font-medium leading-relaxed text-paper">{current.improved}</p>
              </div>
            </motion.div>
          </AnimatePresence>
          <p className="mt-2 text-xs text-slate">{current.why}</p>
        </div>
      )}

      {drills.length > 0 && (
        <div>
          <p className="mb-3 flex items-center gap-2 text-sm font-medium text-paper">
            <Dumbbell className="h-4 w-4 text-pulse" aria-hidden /> Practice drills for next time
          </p>
          <ol className="flex flex-col gap-2">
            {drills.map((d, i) => (
              <li key={i} className="flex gap-3 rounded-lg border border-ink-line bg-ink px-4 py-3 text-sm text-slate">
                <span className="font-data text-pulse">{i + 1}</span>
                <span className="leading-relaxed">{d}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
