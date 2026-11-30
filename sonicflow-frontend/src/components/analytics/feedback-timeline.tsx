"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import type { FeedbackEvent } from "@/lib/types";
import { categoryMeta, formatClock, severityStyle } from "@/lib/feedback-meta";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "warning", label: "Cautions" },
  { id: "positive", label: "Strengths" },
  { id: "live", label: "Live alerts" },
] as const;

export function FeedbackTimeline({ events, onSeek }: { events: FeedbackEvent[]; onSeek?: (t: number) => void }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");

  if (events.length === 0) {
    return <p className="py-8 text-center text-sm text-slate-dim">No feedback events recorded for this session.</p>;
  }

  const shown = events.filter((e) =>
    filter === "all" ? true : filter === "live" ? e.source_module === "live_coach" : e.severity === filter,
  );

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-1.5" role="group" aria-label="Filter feedback">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" onClick={() => setFilter(f.id)} aria-pressed={filter === f.id}
            className={`rounded-full border px-2.5 py-1 text-xs ${filter === f.id ? "border-signal bg-signal/10 text-signal" : "border-ink-line text-slate hover:text-paper"}`}>
            {f.label}
          </button>
        ))}
      </div>
      <div className="relative max-h-[28rem] overflow-y-auto pl-6 pr-1">
        <div className="absolute bottom-2 left-2 top-2 w-px bg-ink-line" />
        <div className="flex flex-col gap-4">
          {shown.map((ev, i) => {
            const sev = severityStyle(ev.severity);
            const meta = categoryMeta(ev.category);
            const Icon = meta.icon;
            return (
              <motion.div key={ev.id} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: Math.min(i, 12) * 0.03 }} className="relative">
                <span className={`absolute -left-[18px] top-1.5 h-2.5 w-2.5 rounded-full border-2 border-ink ${sev.dot}`} />
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => onSeek?.(ev.timestamp_offset_seconds)} disabled={!onSeek || ev.timestamp_offset_seconds < 0.5}
                    className="font-data text-[11px] text-slate-dim enabled:hover:text-signal">
                    {ev.timestamp_offset_seconds < 0.5 ? "overall" : formatClock(ev.timestamp_offset_seconds)}
                  </button>
                  <span className="flex items-center gap-1 rounded border border-ink-line px-1.5 py-px font-data text-[10px] uppercase tracking-wide text-slate-dim">
                    <Icon className="h-3 w-3" aria-hidden /> {meta.label}
                  </span>
                  {ev.source_module === "live_coach" && <span className="font-data text-[10px] text-slate-dim">live</span>}
                </div>
                <p className={`mt-0.5 text-sm ${sev.text}`}>{ev.message}</p>
              </motion.div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
