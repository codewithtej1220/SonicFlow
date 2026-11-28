"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Lightbulb, SkipForward, Volume2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ScenarioConfig } from "@/lib/scenarios";

/**
 * The scenario's "other side": the interviewer's question, the meeting ask,
 * the debate motion. Can be read aloud with the browser's speech synthesis
 * so practising feels like a real exchange.
 */
export function PromptCard({ scenario, index, onNext, compact }: {
  scenario: ScenarioConfig;
  index: number;
  onNext: () => void;
  compact?: boolean;
}) {
  const [tip, setTip] = useState(0);
  const [canSpeak, setCanSpeak] = useState(false);
  const prompt = scenario.prompts[index % scenario.prompts.length];

  useEffect(() => setCanSpeak(typeof window !== "undefined" && "speechSynthesis" in window), []);
  useEffect(() => {
    const id = window.setInterval(() => setTip((t) => (t + 1) % scenario.tips.length), 9000);
    return () => window.clearInterval(id);
  }, [scenario.tips.length]);
  useEffect(() => () => { if (typeof window !== "undefined") window.speechSynthesis?.cancel(); }, []);

  const speak = () => {
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(prompt);
    u.rate = 0.98;
    synth.speak(u);
  };

  return (
    <div className="rounded-xl border border-signal/25 bg-signal/5 px-5 py-4">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="font-data text-[10px] uppercase tracking-widest text-signal">
          {scenario.counterpart} · prompt {(index % scenario.prompts.length) + 1}/{scenario.prompts.length}
        </p>
        <div className="flex items-center gap-1">
          {canSpeak && (
            <Button variant="ghost" size="sm" onClick={speak} aria-label="Read prompt aloud">
              <Volume2 className="h-3.5 w-3.5" />
            </Button>
          )}
          <Button variant="ghost" size="sm" onClick={onNext} aria-label="Next prompt">
            <SkipForward className="h-3.5 w-3.5" />
            {!compact && <span>Next</span>}
          </Button>
        </div>
      </div>
      <AnimatePresence mode="wait">
        <motion.p
          key={prompt}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          className={`leading-relaxed text-paper ${compact ? "text-sm" : "text-base"}`}
        >
          {prompt}
        </motion.p>
      </AnimatePresence>
      <div className="mt-3 flex items-start gap-2 text-xs text-slate">
        <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-signal" aria-hidden />
        <AnimatePresence mode="wait">
          <motion.span key={tip} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            {scenario.tips[tip]}
          </motion.span>
        </AnimatePresence>
      </div>
    </div>
  );
}
