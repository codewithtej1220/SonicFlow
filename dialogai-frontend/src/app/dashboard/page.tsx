"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { ScenarioGrid } from "@/components/dashboard/scenario-grid";
import { SessionsList } from "@/components/dashboard/sessions-list";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import type { CommunicationSession, ScenarioType } from "@/lib/types";

// useSearchParams needs a Suspense boundary, or the production build fails to prerender this page.
export default function DashboardPage() {
  return (
    <Suspense>
      <Dashboard />
    </Suspense>
  );
}

function Dashboard() {
  const { user } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const scenario = searchParams.get("scenario") as ScenarioType | null;
  
  const [sessions, setSessions] = useState<CommunicationSession[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isStartingScenario, setIsStartingScenario] = useState(false);

  useEffect(() => {
    api.listSessions()
      .then(setSessions)
      .finally(() => setIsLoading(false));
  }, []);

  // Auto-start scenario if provided in URL
  useEffect(() => {
    if (scenario && !isStartingScenario) {
      setIsStartingScenario(true);
      api.createSession(scenario)
        .then((created) => {
          router.push(`/session?session_id=${created.id}&scenario=${scenario}`);
        })
        .catch((err) => {
          console.error("Failed to auto-start scenario:", err);
          setIsStartingScenario(false);
          // Remove scenario param on error so user can manually select
          router.replace("/dashboard");
        });
    }
  }, [scenario, router, isStartingScenario]);

  function upsertSession(updated: CommunicationSession) {
    setSessions((prev) => {
      const exists = prev.some((s) => s.id === updated.id);
      if (exists) return prev.map((s) => (s.id === updated.id ? updated : s));
      return [updated, ...prev];
    });
  }

  const completedCount = sessions.filter((s) => s.status === "completed").length;

  // Show loading state while auto-starting scenario
  if (isStartingScenario) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-signal border-r-transparent mb-4"></div>
          <p className="text-paper text-lg">Starting your session...</p>
          <p className="text-slate text-sm mt-2">Please wait</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-12">
      <div className="flex items-start justify-between">
        <div>
          <h1 className="font-display text-3xl text-paper">
            Welcome back, {user?.full_name?.split(" ")[0]}.
          </h1>
          <p className="mt-1 text-slate">
            {completedCount > 0
              ? `${completedCount} session${completedCount !== 1 ? "s" : ""} completed. Keep going.`
              : "Pick a scenario below to start your first session."}
          </p>
        </div>
        {completedCount > 0 && (
          <Button variant="outline" size="sm" asChild>
            <Link href="/analytics">View progress →</Link>
          </Button>
        )}
      </div>

      <ScenarioGrid />

      <div>
        <div className="flex items-center justify-between mb-6">
          <h2 className="font-display text-2xl text-paper">Recent sessions</h2>
          {sessions.length > 3 && (
            <Button variant="ghost" size="sm" asChild>
              <Link href="/analytics">See all</Link>
            </Button>
          )}
        </div>
        {isLoading ? (
          <p className="text-sm text-slate">Loading…</p>
        ) : (
          <SessionsList
            sessions={sessions.slice(0, 5)}
            onSessionUpdated={upsertSession}
          />
        )}
      </div>
    </div>
  );
}
