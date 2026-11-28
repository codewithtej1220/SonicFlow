"use client";

import { AnimatePresence, motion } from "framer-motion";
import { TriangleAlert, X } from "lucide-react";
import type { CoachAlert } from "@/lib/live-coach";
import { categoryMeta, severityStyle } from "@/lib/feedback-meta";

/**
 * Caution alerts overlaid on the bottom of the webcam feed — where the
 * speaker is already looking — so they can correct without breaking flow.
 */
export function CautionOverlay({ alerts, onDismiss }: { alerts: CoachAlert[]; onDismiss: (id: number) => void }) {
  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-3 flex flex-col items-center gap-2" aria-live="assertive">
      <AnimatePresence initial={false}>
        {alerts.map((a) => {
          const sev = severityStyle(a.severity);
          const Icon = a.severity === "warning" ? TriangleAlert : categoryMeta(a.category).icon;
          return (
            <motion.div
              key={a.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              className={`pointer-events-auto flex w-full max-w-md items-start gap-3 rounded-lg border ${sev.border} bg-ink/90 px-4 py-3 shadow-lg backdrop-blur`}
              role="alert"
            >
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${sev.text}`} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className={`text-sm font-medium ${sev.text}`}>{a.title}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-paper/85">{a.message}</p>
              </div>
              <button
                type="button"
                onClick={() => onDismiss(a.id)}
                className="shrink-0 rounded p-0.5 text-slate-dim hover:text-paper"
                aria-label="Dismiss alert"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
