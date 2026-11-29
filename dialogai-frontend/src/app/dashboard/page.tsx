"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, ChartNoAxesColumnIncreasing } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { ScenarioGrid } from "@/components/dashboard/scenario-grid";
import { SessionsList } from "@/components/dashboard/sessions-list";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { Quill, QuillStage } from "@/components/sonicflow/identity";
import { PracticeAgain } from "@/components/sonicflow/result-coach";
import { DailyCard } from "@/components/sonicflow/daily-card";
import { quillGrowth } from "@/lib/quill";
import { dayKey, readJournal, type PracticeGoal } from "@/lib/practice";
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
  const [sessionError, setSessionError] = useState(false);
  const [goal, setGoal] = useState<PracticeGoal>();
  const [dailyDone, setDailyDone] = useState(false);

  useEffect(() => {
    api.listSessions()
      .then(setSessions)
      .catch(() => setSessionError(true))
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    if (!user?.id) return;
    const journal = readJournal(user.id);
    setGoal(journal.goals[0]);
    const today = dayKey(new Date());
    setDailyDone(sessions.some((entry) => entry.analysis_status === "done" && journal.sessions[entry.id]?.daily === today));
  }, [sessions, user?.id]);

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

  const completedCount = sessions.filter((s) => s.analysis_status === "done").length;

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
    <div className="flex flex-col gap-9 lg:gap-12">
      <section className="grid items-stretch gap-5 lg:grid-cols-[1.45fr_1fr]">
        <QuillStage className="grid min-h-[290px] items-center gap-x-2 px-5 py-7 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,.75fr)] sm:px-8 lg:min-h-[320px] lg:px-9">
          <div className="min-w-0">
            <p className="sf-kicker">{user?.full_name ? `Welcome, ${user.full_name.split(" ")[0]}` : "Your practice space"}</p>
            <h1 className="mt-3 max-w-lg text-[clamp(2.25rem,4.2vw,3.55rem)] leading-[1.02]">What are you practising today?</h1>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate">A seminar, a tricky interview answer, or something of your own.</p>
            <Button asChild className="mt-5"><Link href="/goals">Start a practice <ArrowRight size={16} /></Link></Button>
          </div>
          <div className="mt-3 flex min-w-0 items-center gap-3 sm:mt-0 sm:flex-col sm:gap-0">
            <Quill stage={quillGrowth(completedCount).stage} className="w-24 shrink-0 sm:w-full sm:max-w-[200px]" />
            <div className="sf-bubble px-3 py-2 text-xs leading-relaxed"><span className="sf-handwritten block text-xl leading-none">Quill says</span> One small run is a good start.</div>
          </div>
        </QuillStage>
        <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <DailyCard userId={user?.id} completed={dailyDone} />
          <section className="sf-panel flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="min-w-0">
              <p className="sf-kicker">{goal ? "Latest goal" : "Practice history"}</p>
              <h2 className="mt-1 break-words font-display text-2xl">{goal?.topic ?? `${completedCount} analysed ${completedCount === 1 ? "run" : "runs"}`}</h2>
            </div>
            {goal && user ? <PracticeAgain userId={user.id} scenario={goal.scenario} context={{ goal }} /> : (
              <Button asChild variant="outline" size="sm"><Link href="/analytics">Progress <ChartNoAxesColumnIncreasing size={15} /></Link></Button>
            )}
          </section>
        </div>
      </section>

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
        ) : sessionError ? (
          <p className="text-sm text-flag" role="status">Couldn’t load your recent sessions. Refresh to try again.</p>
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
