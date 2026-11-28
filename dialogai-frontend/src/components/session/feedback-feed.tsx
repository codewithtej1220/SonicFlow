"use client";

import { motion, AnimatePresence } from "framer-motion";
import type { LiveFeedbackMessage } from "@/lib/types";

const SEVERITY_STYLE: Record<string, string> = {
  warning: "border-flag/40 bg-flag/10 text-flag",
  positive: "border-pulse/40 bg-pulse/10 text-pulse",
  info: "border-ink-line bg-ink-raised text-slate",
};

const CATEGORY_ICON: Record<string, string> = {
  filler_words: "💬",
  speaking_pace: "⏱",
  clarity: "✦",
  eye_contact: "👁",
  knowledge_gap: "◎",
  general: "✓",
};

export function FeedbackFeed({ events }: { events: LiveFeedbackMessage[] }) {
  return (
    <div className="flex flex-col gap-2 overflow-hidden">
      <AnimatePresence initial={false}>
        {events.map((ev, i) => (
          <motion.div
            key={`${ev.category}-${ev.timestamp_offset}-${i}`}
            initial={{ opacity: 0, x: 24, scale: 0.97 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -16 }}
            transition={{ type: "spring", stiffness: 400, damping: 30 }}
            className={`rounded-lg border px-4 py-3 text-sm ${SEVERITY_STYLE[ev.severity] ?? SEVERITY_STYLE.info}`}
          >
            <span className="mr-2">{CATEGORY_ICON[ev.category] ?? "·"}</span>
            {ev.message}
          </motion.div>
        ))}
      </AnimatePresence>

      {events.length === 0 && (
        <p className="py-8 text-center text-sm text-slate-dim">
          Feedback will appear here as you speak.
        </p>
      )}
    </div>
  );
}
