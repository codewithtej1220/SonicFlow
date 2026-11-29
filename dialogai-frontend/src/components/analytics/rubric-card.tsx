"use client";

import { motion } from "framer-motion";
import type { RubricItem } from "@/lib/types";

/** Scenario-specific marking (STAR, signposting, action items…) with evidence quotes. */
export function RubricCard({ items, goal }: { items: RubricItem[]; goal: string }) {
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-slate">{goal}</p>
      {items.map((r, i) => {
        const color = r.score >= 80 ? "var(--color-pulse)" : r.score >= 50 ? "#ff9f4a" : "#ff6b6b";
        return (
          <motion.div key={r.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
            <div className="mb-1 flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium text-paper">{r.label}</span>
              <span className="font-data text-sm" style={{ color }}>{Math.round(r.score)}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-ink-line">
              <div className="h-full rounded-full" style={{ width: `${r.score}%`, backgroundColor: color }} />
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-slate">{r.feedback}</p>
            {r.evidence && <p className="mt-1 border-l-2 border-ink-line pl-2 text-xs italic text-slate-dim">&ldquo;{r.evidence}&rdquo;</p>}
          </motion.div>
        );
      })}
    </div>
  );
}
