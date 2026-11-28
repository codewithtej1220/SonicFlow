"use client";

import { motion } from "framer-motion";

interface ReportCardProps {
  summary: string;
  strengths: string;
  weaknesses: string;
  recommendations: string;
}

export function ReportCard({ summary, strengths, weaknesses, recommendations }: ReportCardProps) {
  const sections = [
    { label: "Summary", content: summary, accent: "border-signal/30 text-paper" },
    { label: "Strengths", content: strengths, accent: "border-pulse/30 text-pulse" },
    { label: "Areas to improve", content: weaknesses, accent: "border-flag/30 text-flag" },
    { label: "Recommendations", content: recommendations, accent: "border-signal/20 text-slate" },
  ];

  return (
    <div className="flex flex-col gap-4">
      {sections.map((s, i) => (
        <motion.div
          key={s.label}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.07 }}
          className={`rounded-lg border-l-2 bg-ink-raised px-5 py-4 ${s.accent}`}
        >
          <p className="mb-1 font-data text-[10px] uppercase tracking-widest text-slate-dim">
            {s.label}
          </p>
          <p className="text-sm leading-relaxed">{s.content}</p>
        </motion.div>
      ))}
    </div>
  );
}
