"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, Target, Zap } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { ScenarioGrid } from "@/components/dashboard/scenario-grid";
import { QuillTour } from "@/components/dashboard/quill-tour";
import { SessionsList } from "@/components/dashboard/sessions-list";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { Quill, QuillStage } from "@/components/sonicflow/identity";
import { PracticeAgain } from "@/components/sonicflow/result-coach";
import { DailyCard } from "@/components/sonicflow/daily-card";
import { quillGrowth } from "@/lib/quill";
import { dayKey, readJournal } from "@/lib/practice";
import { earnedScenarioXp, getScenario } from "@/lib/scenarios";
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
  const autoStarted = useRef(false);
  const [sessionError, setSessionError] = useState(false);
  const [journal, setJournal] = useState<ReturnType<typeof readJournal>>();

  useEffect(() => {
    api.listSessions()
      .then(setSessions)
      .catch(() => setSessionError(true))
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    if (user?.id) setJournal(readJournal(user.id));
  }, [user?.id]);

  // Auto-start scenario if provided in URL
  useEffect(() => {
    if (scenario && !autoStarted.current) {
      autoStarted.current = true;
      setIsStartingScenario(true);
      api.createSession(scenario)
        .then((created) => {
          router.replace(`/session?session_id=${created.id}&scenario=${scenario}`);
        })
        .catch((err) => {
          console.error("Failed to auto-start scenario:", err);
          setIsStartingScenario(false);
          // Remove scenario param on error so user can manually select
          router.replace("/dashboard");
        });
    }
  }, [scenario, router]);

  function upsertSession(updated: CommunicationSession) {
    setSessions((prev) => {
      const exists = prev.some((s) => s.id === updated.id);
      if (exists) return prev.map((s) => (s.id === updated.id ? updated : s));
      return [updated, ...prev];
    });
  }

  const completed = sessions.filter((session) => session.analysis_status === "done");
  const completedCount = completed.length;
  const today = dayKey(new Date());
  const dailyDone = completed.some((entry) => journal?.sessions[entry.id]?.daily === today);
  const xpByGoal = new Map<string, number>();
  let totalXp = 0;
  for (const session of completed) {
    const xp = earnedScenarioXp(session.scenario_type, session.analysis_status);
    totalXp += xp;
    const goalId = journal?.sessions[session.id]?.goal?.id;
    if (goalId) xpByGoal.set(goalId, (xpByGoal.get(goalId) ?? 0) + xp);
  }
  const goals = journal?.goals ?? [];
  const showXp = !isLoading && !sessionError;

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
    <div data-quill-dashboard className="flex flex-col gap-9 lg:gap-12">
      <section className="grid items-stretch gap-5 lg:grid-cols-[1.45fr_1fr]">
        <QuillStage className="grid min-h-[290px] items-center gap-x-2 px-5 py-7 sm:grid-cols-[minmax(0,1.4fr)_minmax(0,.75fr)] sm:px-8 lg:min-h-[320px] lg:px-9">
          <div className="min-w-0">
            <p className="sf-kicker">{user?.full_name ? `Welcome, ${user.full_name.split(" ")[0]}` : "Your practice space"}</p>
            <h1 className="mt-3 max-w-lg text-[clamp(2.25rem,4.2vw,3.55rem)] leading-[1.02]">What are you practising today?</h1>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate">A seminar, a tricky interview answer, or something of your own.</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button asChild variant={showXp && completedCount === 0 ? "outline" : "default"}><Link data-quill-tour="start" href="/goals">Start a practice <ArrowRight size={16} /></Link></Button>
              {user && <QuillTour key={user.id} userId={user.id} autoStart={!scenario && !isLoading} stage={quillGrowth(completedCount).stage} prominent={showXp && completedCount === 0} />}
            </div>
          </div>
          <div className="mt-3 flex min-w-0 items-center gap-3 sm:mt-0 sm:flex-col sm:gap-0">
            <Quill stage={quillGrowth(completedCount).stage} className="w-24 shrink-0 sm:w-full sm:max-w-[200px]" />
            <div className="sf-bubble px-3 py-2 text-xs leading-relaxed"><span className="sf-handwritten block text-xl leading-none">Quill says</span> One small run is a good start.</div>
          </div>
        </QuillStage>
        <div className="grid min-w-0 gap-4 sm:grid-cols-2 lg:grid-cols-1">
          <DailyCard userId={user?.id} completed={dailyDone} />
          <section className="sf-panel sf-sky-panel flex flex-wrap items-center justify-between gap-4 p-5" aria-labelledby="earned-xp">
            <div>
              <h2 id="earned-xp" className="flex items-center gap-2 text-sm text-signal"><Zap size={16} aria-hidden /> XP earned</h2>
              <p className="mt-1 text-3xl font-bold tracking-tight">{showXp ? totalXp.toLocaleString() : "—"} <span className="text-base">XP</span></p>
              <p className="mt-1 text-xs text-slate">{showXp ? `From ${completedCount} analysed ${completedCount === 1 ? "run" : "runs"}` : isLoading ? "Loading practice history…" : "Practice history unavailable"}</p>
            </div>
            <Button asChild variant="outline" size="sm"><Link href="/analytics">Progress <ArrowRight size={14} /></Link></Button>
          </section>
        </div>
      </section>

      <section className="sf-panel p-5 sm:p-6" aria-labelledby="dashboard-goals">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="dashboard-goals" className="flex items-center gap-2 text-2xl"><Target className="text-signal" size={22} aria-hidden /> Your goals</h2>
          <Button asChild variant="outline" size="sm"><Link href="/goals">{goals.length ? "Manage goals" : "Set a goal"} <ArrowRight size={14} /></Link></Button>
        </div>
        {goals.length ? (
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {goals.map((goal) => (
              <li key={goal.id} className="sf-plum-panel flex min-w-0 flex-col rounded-2xl border border-ink-line p-4">
                <h3 className="break-words text-lg">{goal.topic}</h3>
                <p className="mt-1 text-xs text-slate">{getScenario(goal.scenario).name}{goal.minutes ? ` · ${goal.minutes} min` : ""}</p>
                {goal.focus && <p className="mt-2 break-words text-sm text-slate">{goal.focus}</p>}
                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-4">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-signal"><Zap size={14} aria-hidden /> {showXp ? `${(xpByGoal.get(goal.id) ?? 0).toLocaleString()} XP earned` : "— XP"}</span>
                  {user && <PracticeAgain userId={user.id} scenario={goal.scenario} context={{ goal }} label="Practise" />}
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-slate">Save a goal to practise it from here and track the XP you earn for it.</p>}
      </section>

      <ScenarioGrid />

      <div>
        <div className="flex items-center justify-between mb-6">
          <h2 data-quill-tour="history" className="font-display text-2xl text-paper">Recent sessions</h2>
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
