"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, RefreshCw, Timer } from "lucide-react";
import { DotField } from "@/components/sonicflow/identity";
import { Button } from "@/components/ui/button";
import { dailyPrompt, dayKey, startPractice } from "@/lib/practice";

export function DailyCard({ userId, completed }: { userId?: string; completed: boolean }) {
  const router = useRouter();
  const [offset, setOffset] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function start() {
    if (!userId || pending) return;
    setError("");
    setPending(true);
    try {
      router.push(await startPractice(userId, "casual_conversation", {
        daily: dayKey(new Date()),
        goal: { id: "daily", scenario: "casual_conversation", topic: dailyPrompt(offset), description: "", focus: "", minutes: 1, date: "" },
      }));
    } catch {
      setError("Couldn’t start right now. Try again in a moment.");
      setPending(false);
    }
  }

  return (
    <section className="sf-panel sf-rose-panel relative flex flex-col overflow-hidden p-5 sm:p-6" aria-labelledby="daily-title">
      <DotField className="bottom-4 right-4 h-8 w-20" />
      <div className="mb-4 flex items-center justify-between gap-2">
        <span className="grid size-10 place-items-center rounded-xl border border-ink-line bg-ink text-signal"><Timer size={19} aria-hidden /></span>
        {!completed && <Button type="button" variant="ghost" size="sm" data-quill-tour="swap" disabled={pending} onClick={() => setOffset((value) => value + 1)}><RefreshCw size={14} /> Swap prompt</Button>}
      </div>
      <h2 id="daily-title" className="font-display text-3xl">One-minute practice</h2>
      <p className="mt-1 break-words text-sm leading-relaxed text-slate" aria-live="polite" suppressHydrationWarning>{completed ? "You’ve done today’s challenge. Come back tomorrow for a new prompt." : dailyPrompt(offset)}</p>
      {completed ? <p className="mt-4 flex items-center gap-2 text-sm font-semibold text-pulse"><Check size={17} /> Done for today</p> : (
        <Button type="button" data-quill-tour="challenge" className="mt-5 self-start" onClick={start} disabled={!userId || pending}>{pending ? "Opening…" : "Start challenge"} <ArrowRight size={16} /></Button>
      )}
      {error && <p className="mt-2 text-sm text-flag" role="alert">{error}</p>}
    </section>
  );
}
