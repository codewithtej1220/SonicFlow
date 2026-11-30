"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Clock, LoaderCircle, Zap } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import { SCENARIOS, scenarioXp } from "@/lib/scenarios";
import type { ScenarioType } from "@/lib/types";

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
          Rehearse the kind of conversation you have coming up. Each scenario gives you a realistic prompt and feedback on the skills that matter in that setting.
        </p>
      </div>

      {error && (
        <p role="alert" className="mb-6 rounded-md border border-flag/30 bg-flag/10 px-4 py-3 text-sm text-flag">
          {error}
        </p>
      )}

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {SCENARIOS.map((s) => (
          <Card key={s.type} className="flex h-full flex-col transition-all hover:border-signal/40 hover:shadow-lg">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between gap-2">
                <span className="sf-scenario-level" data-difficulty={s.difficulty}>{s.difficulty}</span>
                <span className="flex shrink-0 items-center gap-1 text-xs text-slate-dim">
                  <Clock className="h-3 w-3" aria-hidden />
                  {Math.round(s.targetSeconds[0] / 60) || 1}–{Math.round(s.targetSeconds[1] / 60)} min
                </span>
              </div>
              <CardTitle className="mt-2 text-xl leading-tight">{s.name}</CardTitle>
              <CardDescription className="text-sm leading-relaxed">{s.tagline}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-grow flex-col pt-0">
              <div className="mb-4 border-t border-ink-line pt-3">
                <p className="text-xs font-semibold text-paper">Why practise this?</p>
                <p className="mt-1 text-sm leading-relaxed text-slate">{s.why}</p>
              </div>
              <div className="mb-4 flex flex-wrap gap-1.5">
                {s.focus.map((f) => (
                  <span key={f} className="rounded-full border border-ink-line px-2 py-0.5 text-[10px] text-slate">{f}</span>
                ))}
              </div>
              <p className="mb-4 text-xs italic leading-relaxed text-slate-dim">&ldquo;{s.prompts[0]}&rdquo;</p>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-signal" aria-label={`${scenarioXp(s.type)} XP per analysed run`}><Zap size={14} aria-hidden /> +{scenarioXp(s.type)} XP</span>
                <Button size="sm" data-quill-tour="scenario" onClick={() => handleStart(s.type)} disabled={pendingType !== null} aria-label={`Practise ${s.name}`}>
                  {pendingType === s.type ? <><LoaderCircle className="h-3.5 w-3.5 animate-spin" /> Preparing…</> : "Practise this"}
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
