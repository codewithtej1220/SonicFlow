"use client";

import { useState } from "react";
import { ArrowDown, AudioLines, Eye, LockKeyhole, RotateCcw, Timer } from "lucide-react";
import { Quill, QuillStage } from "@/components/sonicflow/identity";
import type { PracticeBadge } from "@/lib/api";
import { quillGrowth, quillStages } from "@/lib/quill";

export const badgeDetails = {
  filler_fighter: { title: "Filler Fighter", rule: "Speak with fewer than 3 fillers per minute.", icon: AudioLines },
  steady_pace: { title: "Steady Pace", rule: "Average between 120 and 160 words per minute.", icon: Timer },
  eye_contact_ace: { title: "Eye Contact Ace", rule: "Reach 70% eye contact in a practice with camera feedback.", icon: Eye },
  comeback: { title: "Comeback", rule: "Use at least 30% fewer fillers per minute than your previous attempt in the same practice format.", icon: RotateCcw },
} satisfies Record<PracticeBadge, { title: string; rule: string; icon: typeof Timer }>;

export function BadgeShelf({ earned }: { earned: ReadonlySet<PracticeBadge> }) {
  const [selected, setSelected] = useState<PracticeBadge>("filler_fighter");

  return (
    <section className="sf-panel p-5 sm:p-6" aria-labelledby="badge-title">
      <h2 id="badge-title" className="font-display text-3xl">Your badges</h2>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 xl:grid-cols-2">
        {(Object.keys(badgeDetails) as PracticeBadge[]).map((id) => {
          const { icon: Icon, title } = badgeDetails[id];
          const unlocked = earned.has(id);
          return (
            <button type="button" key={id} aria-pressed={selected === id} aria-label={`${title}, ${unlocked ? "earned" : "locked"}`} onClick={() => setSelected(id)} className={`grid min-w-0 justify-items-center gap-2 rounded-2xl border px-1.5 py-3 text-center text-xs ${selected === id ? "border-signal bg-signal/8" : "border-ink-line hover:bg-ink"}`}>
              <span className={`grid size-10 place-items-center rounded-full ${unlocked ? "sf-button-primary" : "border border-dashed border-ink-line text-slate-dim"}`}>{unlocked ? <Icon size={18} /> : <LockKeyhole size={16} />}</span>
              {title}
            </button>
          );
        })}
      </div>
      <p className="mt-4 min-h-10 text-sm text-slate" role="status"><span className="font-semibold text-paper">{earned.has(selected) ? "Earned. " : "To unlock. "}</span>{badgeDetails[selected].rule}</p>
    </section>
  );
}

export function GrowthCard({ runs }: { runs: number }) {
  const { stage, current, next } = quillGrowth(runs);
  const target = next?.runs ?? current.runs;
  return (
    <QuillStage className="grid min-h-43 grid-cols-[36%_minmax(0,1fr)] items-center gap-2 p-3 sm:grid-cols-[34%_minmax(0,1fr)] sm:p-5">
      <Quill stage={stage} className="w-full max-w-42 justify-self-center" />
      <div className="pr-2">
        <p className="sf-kicker">Stage {stage} of {quillStages.length}</p>
        <h2 className="mt-1 font-display text-3xl">Quill · {current.name}</h2>
        <p className="mt-2 text-sm text-slate">{next ? `${target - runs} more ${target - runs === 1 ? "run" : "runs"} to reach ${next.name}.` : "Quill is stage-ready. Keep practising at your own pace."}</p>
        <progress className="sf-track mt-4" aria-label="Runs toward next Quill stage" value={runs} max={target} />
        <a href="#quill-stages" className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-signal hover:underline">See all stages <ArrowDown size={13} aria-hidden /></a>
      </div>
    </QuillStage>
  );
}
