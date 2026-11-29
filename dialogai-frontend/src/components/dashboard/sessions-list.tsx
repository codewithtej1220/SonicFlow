"use client";

import { useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { api, ApiError } from "@/lib/api";
import { getScenario } from "@/lib/scenarios";
import type { CommunicationSession, SessionStatus } from "@/lib/types";

const STATUS_VARIANT: Record<SessionStatus, "default" | "signal" | "pulse" | "flag"> = {
  created: "default",
  active: "signal",
  completed: "pulse",
  abandoned: "flag",
};

function formatDuration(seconds: number | null): string {
  if (seconds === null) return "—";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "numeric", month: "short", hour: "2-digit", minute: "2-digit",
  });
}

export function SessionsList({
  sessions,
  onSessionUpdated,
}: {
  sessions: CommunicationSession[];
  onSessionUpdated: (session: CommunicationSession) => void;
}) {
  const [endingId, setEndingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleEnd(sessionId: string) {
    setError(null);
    setEndingId(sessionId);
    try {
      const ended = await api.endSession(sessionId);
      onSessionUpdated(ended);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't end session.");
    } finally {
      setEndingId(null);
    }
  }

  if (sessions.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-slate">
          No sessions yet. Pick a scenario above to start your first one.
        </CardContent>
      </Card>
    );
  }

  return (
    <div>
      {error && (
        <p role="alert" className="mb-4 rounded-md border border-flag/30 bg-flag/10 px-3 py-2 text-sm text-flag">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-2">
        {sessions.map((s) => (
          <Card key={s.id}>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
              <div className="flex min-w-0 items-center gap-2 sm:gap-4">
                <Badge variant={STATUS_VARIANT[s.status]}>{s.status === "created" ? "not started" : s.status}</Badge>
                <div>
                  <p className="break-words text-sm text-paper">{s.scenario_type ? getScenario(s.scenario_type).name : "Session"}</p>
                  <p className="text-xs text-slate">{formatDate(s.created_at)}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-data text-sm text-slate">{formatDuration(s.duration_seconds)}</span>
                {s.status === "created" && s.scenario_type && (
                  <Button size="sm" variant="secondary" asChild>
                    <Link href={`/session?session_id=${s.id}&scenario=${s.scenario_type}`}>Resume</Link>
                  </Button>
                )}
                {s.status === "active" && (
                  <Button size="sm" variant="secondary" disabled={endingId === s.id} onClick={() => handleEnd(s.id)}>
                    {endingId === s.id ? "Ending…" : "End"}
                  </Button>
                )}
                {s.status === "completed" && (
                  <Button size="sm" variant="outline" asChild>
                    <Link href={`/analytics/${s.id}`}>Analytics →</Link>
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
