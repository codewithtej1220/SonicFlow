"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, BarChart3, Check, Flame, Timer } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ProtectedRoute } from "@/components/auth/protected-route";
import { useAuth } from "@/components/auth/auth-provider";
import { TrendChart } from "@/components/analytics/trend-chart";
import { DashboardNav } from "@/components/dashboard/nav";
import { DotField } from "@/components/sonicflow/identity";
import { DailyCard } from "@/components/sonicflow/daily-card";
import { QuillStages } from "@/components/sonicflow/quill-stages";
import { BadgeShelf, GrowthCard } from "@/components/sonicflow/rewards";
import { Button } from "@/components/ui/button";
import { analyticsApi, coachApi, type PracticeAttempt } from "@/lib/api";
import { dayKey, readJournal } from "@/lib/practice";
import { getScenario, SCENARIOS } from "@/lib/scenarios";
import type { SessionAnalytics } from "@/lib/types";

const metrics = [
  { key: "fillers_per_min", label: "Fillers / min", unit: "fillers/min", precision: 1 },
  { key: "wpm", label: "Pace", unit: "wpm", precision: 0 },
  { key: "slips_per_min", label: "Hindi slips / min", unit: "slips/min", precision: 1 },
  { key: "gap_percent", label: "Transcript gap", unit: "%", precision: 0 },
] as const;
type Metric = (typeof metrics)[number];

export default function AnalyticsHistoryPage() {
  return <ProtectedRoute><DashboardNav /><ProgressDashboard /></ProtectedRoute>;
}

function ProgressDashboard() {
  const { user } = useAuth();
  const userId = user?.id;
  const [history, setHistory] = useState<SessionAnalytics[]>([]);
  const [attempts, setAttempts] = useState<PracticeAttempt[]>([]);
  const [journal, setJournal] = useState<ReturnType<typeof readJournal>>();
  const [loading, setLoading] = useState(true);
  const [historyError, setHistoryError] = useState(false);
  const [progressError, setProgressError] = useState(false);
  const [request, setRequest] = useState(0);
  const [filter, setFilter] = useState("");
  const [metric, setMetric] = useState<Metric>(metrics[0]);

  useEffect(() => {
    if (!userId) return;
    let active = true;
    setJournal(readJournal(userId));
    setLoading(true);
    setHistoryError(false);
    setProgressError(false);
    Promise.allSettled([analyticsApi.getHistory(), coachApi.progress()]).then(([historyResult, progressResult]) => {
      if (!active) return;
      if (historyResult.status === "fulfilled") setHistory(historyResult.value);
      else setHistoryError(true);
      if (progressResult.status === "fulfilled") setAttempts(progressResult.value.attempts);
      else setProgressError(true);
      setLoading(false);
    });
    return () => { active = false; };
  }, [userId, request]);

  const scored = history.filter((session) => session.score);
  const average = scored.length ? Math.round(scored.reduce((sum, session) => sum + session.score!.overall_score, 0) / scored.length) : null;
  const listed = history.filter((session) => session.score || session.analysis_status || session.duration_seconds);
  const earned = new Set(attempts.flatMap((attempt) => attempt.badges ?? []));
  const finishedDays = new Set(attempts.flatMap((attempt) => {
    const date = attempt.finished_at ?? attempt.date;
    return date ? [dayKey(new Date(date))] : [];
  }));
  const today = new Date();
  const todayKey = dayKey(today);
  const todayDone = attempts.some((attempt) => journal?.sessions[attempt.session_id]?.daily === todayKey);
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = new Date(today);
    date.setDate(date.getDate() - 6 + i);
    return { key: dayKey(date), label: date.toLocaleDateString(undefined, { weekday: "short" }), done: finishedDays.has(dayKey(date)) };
  });
  const cursor = new Date(today);
  if (!finishedDays.has(todayKey)) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (finishedDays.has(dayKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }

  const topics = journal?.goals.filter((goal) => attempts.some((attempt) => journal.sessions[attempt.session_id]?.goal?.id === goal.id)) ?? [];
  const selected = filter ? attempts.filter((attempt) => journal?.sessions[attempt.session_id]?.goal?.id === filter) : attempts;
  const graph = selected.map((attempt, i) => ({ n: i + 1, value: attempt[metric.key] == null ? null : Number(attempt[metric.key]?.toFixed(metric.precision)) }));
  const recent = graph.filter(({ value }) => value != null && Number.isFinite(value)).at(-1)?.value;
  const runCount = progressError ? scored.length : attempts.length;

  return (
    <main className="sf-shell py-8 lg:py-12">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="sf-kicker">Statistics and rewards</p>
          <h1 className="sf-display mt-3">Your progress.</h1>
          <p className="mt-3 text-slate">See how your speaking changes with practice.</p>
        </div>
        <Button asChild><Link href="/goals">Start a practice <ArrowRight size={16} /></Link></Button>
      </header>

      {loading && <p className="mt-7 text-sm text-slate" role="status">Loading your progress…</p>}
      {(historyError || progressError) && <div className="mt-6 flex flex-wrap items-center gap-3 text-sm text-flag" role="status">Some progress data couldn’t load. <Button type="button" variant="outline" size="sm" onClick={() => setRequest((value) => value + 1)}>Try again</Button></div>}

      <div className="mt-7 grid grid-cols-3 gap-2 sm:gap-4">
        {[
          { label: "Analysed runs", value: loading || (historyError && progressError) ? "—" : runCount, icon: Timer },
          { label: "Average score", value: average === null ? "—" : `${average}/100`, icon: BarChart3 },
          { label: "Day streak", value: loading || progressError ? "—" : streak, icon: Flame },
        ].map(({ icon: Icon, label, value }) => (
          <div key={label} className="sf-panel min-w-0 p-3 sm:p-5">
            <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate sm:text-sm"><Icon size={16} className="text-signal" aria-hidden /> {label}</div>
            <p className="mt-2 font-display text-3xl sm:text-5xl">{value}</p>
          </div>
        ))}
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <div className="grid min-w-0 gap-5">
          <section className="sf-panel sf-sky-panel relative overflow-hidden p-4 sm:p-6" aria-labelledby="chart-title">
            <DotField className="right-4 top-3 h-8 w-16" />
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div><h2 id="chart-title" className="font-display text-3xl">Speaking trends</h2><p className="mt-1 text-sm text-slate">{recent == null ? "Compare your attempts." : `Latest: ${recent} ${metric.unit}`}</p></div>
              <label className="grid max-w-full gap-1 text-xs text-slate">Talk
                <select aria-label="Talk" className="sf-field max-w-[270px]" value={filter} onChange={(event) => setFilter(event.target.value)}>
                  <option value="">All practice</option>
                  {topics.map((goal) => <option key={goal.id} value={goal.id}>{goal.topic}</option>)}
                </select>
              </label>
            </div>
            <div className="my-5 flex flex-wrap gap-2">
              {metrics.map((item) => <button type="button" key={item.key} className="sf-chip" aria-pressed={metric.key === item.key} onClick={() => setMetric(item)}>{item.label}</button>)}
            </div>
            {recent == null ? (
              <div className="grid min-h-52 place-items-center rounded-2xl border border-dashed border-ink-line p-6 text-center text-sm text-slate">{loading ? "Loading attempts…" : progressError ? "Speaking trends are temporarily unavailable." : "There’s no data for this metric yet."}</div>
            ) : (
              <div className="h-57 w-full min-w-0">
                <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                  <LineChart data={graph} margin={{ top: 14, right: 16, left: -22, bottom: 5 }}>
                    <CartesianGrid vertical={false} stroke="var(--color-ink-line)" strokeDasharray="4 5" />
                    <XAxis dataKey="n" tickFormatter={(n: number) => `#${n}`} stroke="var(--color-slate-dim)" fontSize={11} />
                    <YAxis domain={[0, "auto"]} stroke="var(--color-slate-dim)" fontSize={11} />
                    <Tooltip cursor={{ stroke: "var(--color-slate-dim)" }} labelFormatter={(n) => `Attempt ${n}`} contentStyle={{ background: "var(--color-ink-raised)", borderColor: "var(--color-ink-line)", borderRadius: 12 }} />
                    <Line name={metric.label} dataKey="value" stroke="var(--color-signal)" strokeWidth={2.5} dot={{ r: 4, stroke: "var(--color-signal)", fill: "var(--color-ink)" }} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </section>

          {scored.length > 0 && (
            <details className="sf-panel p-5 sm:p-6">
              <summary className="cursor-pointer font-display text-3xl">Score breakdown</summary>
              <div className="mt-4 grid grid-cols-3 gap-2">
                {(["clarity", "confidence", "engagement"] as const).map((key) => (
                  <div className="rounded-2xl border border-ink-line bg-ink p-2.5 sm:p-4" key={key}>
                    <p className="text-xs capitalize text-slate">{key}</p>
                    <p className="mt-1 font-display text-3xl">{Math.round(scored.reduce((sum, entry) => sum + entry.score![`${key}_score`], 0) / scored.length)}/100</p>
                  </div>
                ))}
              </div>
              <div className="mt-5"><TrendChart history={history} /></div>
              <h3 className="mt-5 font-display text-2xl">By practice format</h3>
              <ul className="mt-2 divide-y divide-ink-line">
                {SCENARIOS.map((scenario) => {
                  const runs = scored.filter((entry) => entry.scenario_type === scenario.type);
                  if (!runs.length) return null;
                  const best = Math.round(Math.max(...runs.map((entry) => entry.score!.overall_score)));
                  return <li key={scenario.type} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span>{scenario.name}</span><span className="text-slate">{runs.length} {runs.length === 1 ? "run" : "runs"} · Best {best}/100</span></li>;
                })}
              </ul>
            </details>
          )}

          <section className="sf-panel p-5 sm:p-6" aria-labelledby="history-title">
            <h2 id="history-title" className="font-display text-3xl">Session history</h2>
            {listed.length === 0 ? <p className="mt-3 text-sm text-slate">{loading ? "Loading sessions…" : historyError ? "Session history is temporarily unavailable." : "Your practice sessions will appear here."}</p> : (
              <ul className="mt-3 divide-y divide-ink-line">
                {listed.map((session) => (
                  <li key={session.session_id} className="flex items-center justify-between gap-2 py-3">
                    <div className="min-w-0">
                      <p className="break-words text-sm">{journal?.sessions[session.session_id]?.goal?.topic ?? session.scenario_name ?? getScenario(session.scenario_type).name}</p>
                      <p className="mt-1 text-xs text-slate">{session.started_at && new Date(session.started_at).toLocaleDateString(undefined, { dateStyle: "medium" })}{session.score ? ` · ${Math.round(session.score.overall_score)}/100` : session.analysis_status === "failed" ? " · Analysis failed" : ""}</p>
                    </div>
                    <Button asChild variant="outline" size="sm"><Link href={`/analytics/${session.session_id}`}>View <ArrowRight size={13} /></Link></Button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <aside className="grid min-w-0 gap-5">
          <GrowthCard runs={runCount} />
          {!progressError && <BadgeShelf earned={earned} />}
          <section className="sf-panel p-5 sm:p-6" aria-labelledby="week-title">
            <h2 id="week-title" className="font-display text-3xl">Last seven days</h2>
            <ul className="mt-4 grid grid-cols-7 gap-1 text-center">
              {week.map((day) => <li key={day.key} className="grid justify-items-center gap-1.5 text-[10px] text-slate" aria-label={`${day.key}: ${day.done ? "practised" : "no analysed practice"}`}><span className={`grid size-7 place-items-center rounded-full border border-ink-line ${day.done ? "sf-button-primary" : "bg-ink"}`}>{day.done && <Check size={13} aria-hidden />}</span>{day.label}</li>)}
            </ul>
          </section>
          <DailyCard userId={userId} completed={todayDone} />
        </aside>
      </div>
      <div className="mt-10 lg:mt-14">
        <QuillStages runs={loading || (historyError && progressError) ? undefined : runCount} />
      </div>
    </main>
  );
}
