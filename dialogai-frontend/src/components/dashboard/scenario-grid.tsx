"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Clock, LoaderCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api, ApiError } from "@/lib/api";
import { SCENARIOS } from "@/lib/scenarios";
import type { ScenarioType } from "@/lib/types";

const DIFFICULTY_VARIANT = { Starter: "pulse", Intermediate: "signal", Advanced: "flag" } as const;

export function ScenarioGrid({ onSessionStarted }: { onSessionStarted?: (id: string, type: ScenarioType) => void }) {
  const router = useRouter();
  const [pendingType, setPendingType] = useState<ScenarioType | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleStart(type: ScenarioType) {
    setError(null);
    setPendingType(type);
    try {
      // The session is only *created* here; it starts when recording begins,
      // so the pre-flight check doesn't count toward the session duration.
      const created = await api.createSession(type);
      if (onSessionStarted) {
        onSessionStarted(created.id, type);
      } else {
        router.push(`/session?session_id=${created.id}&scenario=${type}`);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't start session — try again.");
      setPendingType(null);
    }
  }

  return (
    <div>
      <div className="mb-6">
        <h2 className="font-display text-2xl text-paper">Choose a scenario</h2>
        <p className="mt-2 text-sm text-slate">
          Each scenario has its own prompts, pace targets, and scoring rubric. You&apos;ll get live caution alerts while
          you speak and a full AI breakdown afterwards.
        </p>
      </div>

      {error && (
        <p role="alert" className="mb-6 rounded-md border border-flag/30 bg-flag/10 px-4 py-3 text-sm text-flag">
          {error}
        </p>
      )}

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {SCENARIOS.map((s, i) => (
          <motion.div key={s.type} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
            <Card className="flex h-full flex-col transition-all hover:border-signal/40 hover:shadow-lg">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between gap-2">
                  <Badge variant={DIFFICULTY_VARIANT[s.difficulty]}>{s.difficulty}</Badge>
                  <span className="flex items-center gap-1 font-data text-[10px] text-slate-dim">
                    <Clock className="h-3 w-3" aria-hidden />
                    {Math.round(s.targetSeconds[0] / 60) || 1}–{Math.round(s.targetSeconds[1] / 60)} min
                  </span>
                </div>
                <CardTitle className="mt-2 text-xl leading-tight">{s.name}</CardTitle>
                <CardDescription className="text-sm leading-relaxed">{s.tagline}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-grow flex-col pt-0">
                <p className="mb-3 text-xs leading-relaxed text-slate">{s.description}</p>
                <div className="mb-4 flex flex-wrap gap-1.5">
                  {s.focus.map((f) => (
                    <span key={f} className="rounded-full border border-ink-line px-2 py-0.5 text-[10px] text-slate">{f}</span>
                  ))}
                </div>
                <p className="mb-4 text-xs italic leading-relaxed text-slate-dim">&ldquo;{s.prompts[0]}&rdquo;</p>
                <div className="mt-auto">
                  <Button size="sm" onClick={() => handleStart(s.type)} disabled={pendingType !== null} className="w-full">
                    {pendingType === s.type ? <><LoaderCircle className="h-3.5 w-3.5 animate-spin" /> Preparing…</> : "Practise this"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        ))}
      </div>
    </div>
  );
}
