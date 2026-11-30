"use client";

/**
 * Runs the LiveCoach rules every 500 ms against the latest speech, audio,
 * and body snapshots; keeps the alert history for the UI; and persists
 * alerts to /cv/events/{sessionId} so they show up as markers on the
 * recording afterwards.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { liveApi } from "@/lib/api";
import type { CoachLanguage } from "@/lib/coach-language";
import { LiveCoach, type CoachAlert, type CoachContext } from "@/lib/live-coach";

const TICK_MS = 500;
const FLUSH_MS = 5000;

export interface LiveCoachState {
  alerts: CoachAlert[];
  /** Alerts currently on screen (auto-expire). */
  active: CoachAlert[];
  start: (sessionId: string, getContext: () => CoachContext) => void;
  stop: () => Promise<void>;
  dismiss: (id: number) => void;
}

export function useLiveCoach(language: CoachLanguage): LiveCoachState {
  const [alerts, setAlerts] = useState<CoachAlert[]>([]);
  const [active, setActive] = useState<CoachAlert[]>([]);
  const coach = useRef(new LiveCoach());
  const tickRef = useRef(0);
  const flushRef = useRef(0);
  const queue = useRef<CoachAlert[]>([]);
  const sessionRef = useRef<string | null>(null);
  const expiry = useRef(new Map<number, number>());

  const flush = useCallback(async () => {
    const sid = sessionRef.current;
    const batch = queue.current.splice(0);
    if (!sid || batch.length === 0) return;
    try {
      await liveApi.postEvents(sid, batch.map((a) => ({
        category: a.category,
        severity: a.severity,
        message: a.reportText.slice(0, 300),
        timestamp_offset_seconds: Math.max(0, +a.t.toFixed(1)),
      })));
    } catch {
      /* best-effort; alerts are also shown live */
    }
  }, []);

  const start = useCallback((sessionId: string, getContext: () => CoachContext) => {
    sessionRef.current = sessionId;
    coach.current.reset();
    setAlerts([]);
    setActive([]);
    window.clearInterval(tickRef.current);
    window.clearInterval(flushRef.current);

    tickRef.current = window.setInterval(() => {
      const now = performance.now();
      const fired = coach.current.evaluate(getContext(), now, language);
      if (fired.length) {
        queue.current.push(...fired);
        setAlerts((prev) => [...fired, ...prev].slice(0, 80));
        fired.forEach((a) => expiry.current.set(a.id, now + (a.severity === "warning" ? 5000 : 4000)));
        setActive((prev) => {
          // A newer warning replaces older ones; keep at most 2 on screen.
          const keep = fired.some((a) => a.severity === "warning") ? prev.filter((p) => p.severity !== "warning") : prev;
          return [...fired, ...keep].slice(0, 2);
        });
      }
      setActive((prev) => {
        const next = prev.filter((a) => (expiry.current.get(a.id) ?? 0) > now);
        return next.length === prev.length ? prev : next;
      });
    }, TICK_MS);

    flushRef.current = window.setInterval(flush, FLUSH_MS);
  }, [flush, language]);

  const stop = useCallback(async () => {
    window.clearInterval(tickRef.current);
    window.clearInterval(flushRef.current);
    setActive([]);
    await flush();
    sessionRef.current = null;
  }, [flush]);

  const dismiss = useCallback((id: number) => setActive((prev) => prev.filter((a) => a.id !== id)), []);

  useEffect(() => () => {
    window.clearInterval(tickRef.current);
    window.clearInterval(flushRef.current);
  }, []);

  return { alerts, active, start, stop, dismiss };
}
