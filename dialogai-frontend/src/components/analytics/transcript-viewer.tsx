"use client";

import type { InsightTranscriptSegment } from "@/lib/types";
import { formatClock } from "@/lib/feedback-meta";

const MARK_CLASS: Record<string, string> = {
  vocal: "rounded bg-flag/15 px-0.5 text-flag",
  verbal: "rounded bg-flag/15 px-0.5 text-flag",
  vague: "rounded bg-flag/15 px-0.5 text-flag",
  hedge: "rounded bg-signal/15 px-0.5 text-signal",
  repetition: "text-slate underline decoration-dotted",
  unclear: "text-slate-dim italic",
  hindi: "rounded bg-pulse/15 px-0.5 text-pulse",
};

/** Full transcript with disfluencies highlighted; timestamps seek the video. */
export function TranscriptViewer({ segments, onSeek }: { segments: InsightTranscriptSegment[]; onSeek?: (t: number) => void }) {
  if (segments.length === 0) {
    return <p className="py-6 text-center text-sm text-slate-dim">No transcript available.</p>;
  }
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-3 text-[11px] text-slate">
        <span><span className="rounded bg-flag/15 px-1 text-flag">filler</span></span>
        <span><span className="rounded bg-signal/15 px-1 text-signal">hedge</span></span>
        <span><span className="underline decoration-dotted">repeat</span></span>
        <span><span className="rounded bg-pulse/15 px-1 text-pulse">Hindi</span></span>
        <span><span className="italic text-slate-dim">unclear (not scored)</span></span>
      </div>
      <div className="max-h-96 overflow-y-auto pr-2">
        {segments.map((seg, i) => {
          const words = seg.text.split(/\s+/);
          const kindAt = new Map<number, string>();
          for (const m of seg.marks) for (let k = m.index; k < m.index + m.length; k++) kindAt.set(k, m.kind);
          return (
            <div key={i} className="group flex gap-3 py-1.5">
              <button
                type="button"
                onClick={() => onSeek?.(seg.start)}
                disabled={!onSeek}
                className="shrink-0 pt-0.5 font-data text-[11px] text-slate-dim hover:text-signal disabled:hover:text-slate-dim"
                aria-label={`Jump to ${formatClock(seg.start)}`}
              >
                {formatClock(seg.start)}
              </button>
              <p className="text-sm leading-relaxed text-paper/90">
                {words.map((w, j) => {
                  const kind = kindAt.get(j);
                  return (
                    <span key={j} className={kind ? MARK_CLASS[kind] : undefined}>
                      {w}{j < words.length - 1 ? " " : ""}
                    </span>
                  );
                })}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
