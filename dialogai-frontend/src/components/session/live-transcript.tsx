"use client";

import { useEffect, useRef } from "react";
import type { Utterance } from "@/hooks/use-live-speech";
import { isFillerKind, type DisfluencyKind } from "@/lib/filler-detector";

/** Rolling transcript with fillers (red) and hedges (amber) highlighted. */
export function LiveTranscript({ utterances, interim, supported, listening }: {
  utterances: Utterance[];
  interim: string;
  supported: boolean;
  listening: boolean;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [utterances.length, interim]);

  if (!supported) {
    return (
      <p className="text-xs text-slate-dim">
        Live transcript isn&apos;t available in this browser (use Chrome or Edge). Your full transcript appears in analytics.
      </p>
    );
  }

  return (
    <div className="max-h-40 overflow-y-auto pr-1 text-sm leading-relaxed" aria-live="polite">
      {utterances.length === 0 && !interim && (
        <p className="text-xs text-slate-dim">{listening ? "Listening…" : "Your words will appear here as you speak."}</p>
      )}
      {utterances.slice(-12).map((u) => (
        <span key={u.id}>{renderMarked(u)} </span>
      ))}
      {interim && <span className="text-slate-dim">{interim}</span>}
      <div ref={endRef} />
    </div>
  );
}

function renderMarked(u: Utterance) {
  const words = u.text.split(/\s+/);
  const kindAt = new Map<number, DisfluencyKind>();
  for (const m of u.marks) for (let k = m.index; k < m.index + m.length; k++) kindAt.set(k, m.kind);
  return words.map((w, i) => {
    const kind = kindAt.get(i);
    const cls = !kind ? "text-paper/85"
      : isFillerKind(kind) ? "rounded bg-flag/15 px-0.5 text-flag"
      : kind === "hedge" ? "rounded bg-signal/15 px-0.5 text-signal"
      : "text-slate underline decoration-dotted";
    return <span key={i} className={cls}>{w}{i < words.length - 1 ? " " : ""}</span>;
  });
}
