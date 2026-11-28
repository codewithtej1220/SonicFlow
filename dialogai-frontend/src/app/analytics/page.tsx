"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ProtectedRoute } from "@/components/auth/protected-route";
import { DashboardNav } from "@/components/dashboard/nav";
import { TrendChart } from "@/components/analytics/trend-chart";
import { ScoreGauge } from "@/components/analytics/score-gauge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { analyticsApi } from "@/lib/api";
import { SCENARIOS, getScenario } from "@/lib/scenarios";
import type { SessionAnalytics } from "@/lib/types";

export default function AnalyticsHistoryPage() {
  const [history, setHistory] = useState<SessionAnalytics[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    analyticsApi.getHistory()
      .then(setHistory)
      .finally(() => setIsLoading(false));
  }, []);

  const scored = history.filter((s) => s.score !== null);
  // Hide sessions that were picked but never recorded.
  const listed = history.filter((s) => s.score || s.analysis_status || s.duration_seconds);
  const byScenario = SCENARIOS.map((sc) => {
    const runs = scored.filter((s) => s.scenario_type === sc.type);
    return {
      scenario: sc,
      count: runs.length,
      best: runs.length ? Math.max(...runs.map((r) => r.score!.overall_score)) : null,
      latest: runs.length ? runs[0].score!.overall_score : null,
      first: runs.length ? runs[runs.length - 1].score!.overall_score : null,
    };
  });

  // Averages across all scored sessions
  const avg = scored.length > 0 ? {
    overall: scored.reduce((a, s) => a + s.score!.overall_score, 0) / scored.length,
    clarity: scored.reduce((a, s) => a + s.score!.clarity_score, 0) / scored.length,
    confidence: scored.reduce((a, s) => a + s.score!.confidence_score, 0) / scored.length,
    engagement: scored.reduce((a, s) => a + s.score!.engagement_score, 0) / scored.length,
  } : null;

  return (
    <ProtectedRoute>
      <div className="min-h-screen bg-ink">
        <DashboardNav />

        <div className="mx-auto max-w-6xl px-6 py-10">
          <div className="mb-8 flex items-center justify-between">
            <div>
              <h1 className="font-display text-3xl text-paper">Progress history</h1>
              <p className="mt-1 text-sm text-slate">
                {scored.length} scored session{scored.length !== 1 ? "s" : ""}
              </p>
            </div>
            <Button variant="outline" size="sm" asChild>
              <Link href="/dashboard">← Dashboard</Link>
            </Button>
          </div>

          {isLoading && (
            <p className="text-sm text-slate-dim">Loading your history…</p>
          )}

          {!isLoading && history.length === 0 && (
            <Card>
              <CardContent className="py-16 text-center">
                <p className="text-slate-dim">No sessions yet.</p>
                <Button className="mt-4" asChild>
                  <Link href="/dashboard">Start your first session</Link>
                </Button>
              </CardContent>
            </Card>
          )}

          {!isLoading && history.length > 0 && (
            <div className="flex flex-col gap-8">

              {/* Overall averages */}
              {avg && (
                <Card>
                  <CardHeader>
                    <CardTitle>All-time averages</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="flex flex-wrap justify-around gap-6 py-2">
                      <ScoreGauge score={avg.overall} label="Overall" size="lg" />
                      <div className="flex flex-wrap justify-center gap-6">
                        <ScoreGauge score={avg.clarity} label="Clarity" />
                        <ScoreGauge score={avg.confidence} label="Confidence" />
                        <ScoreGauge score={avg.engagement} label="Engagement" />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Trend chart */}
              {scored.length >= 2 && (
                <Card>
                  <CardHeader><CardTitle>Score trend</CardTitle></CardHeader>
                  <CardContent>
                    <TrendChart history={history} />
                  </CardContent>
                </Card>
              )}

              {/* Per-scenario progress */}
              <Card>
                <CardHeader><CardTitle>By scenario</CardTitle></CardHeader>
                <CardContent>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    {byScenario.map(({ scenario, count, best, latest, first }) => (
                      <div key={scenario.type} className="rounded-lg border border-ink-line bg-ink px-4 py-3">
                        <p className="text-sm text-paper">{scenario.name}</p>
                        {count === 0 ? (
                          <Link href={`/dashboard?scenario=${scenario.type}`} className="mt-1 inline-block text-xs text-signal hover:underline">
                            Not tried yet — start →
                          </Link>
                        ) : (
                          <div className="mt-1 flex items-baseline gap-3 font-data text-xs text-slate">
                            <span>{count} run{count > 1 ? "s" : ""}</span>
                            <span>best <span className="text-paper">{Math.round(best!)}</span></span>
                            <span>latest <span className="text-paper">{Math.round(latest!)}</span></span>
                            {count > 1 && (
                              <span className={latest! - first! >= 0 ? "text-pulse" : "text-flag"}>
                                {latest! - first! >= 0 ? "+" : ""}{Math.round(latest! - first!)}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Session list */}
              <Card>
                <CardHeader><CardTitle>All sessions</CardTitle></CardHeader>
                <CardContent>
                  <div className="flex flex-col divide-y divide-ink-line">
                    {listed.map((session, i) => (
                      <motion.div
                        key={session.session_id}
                        initial={{ opacity: 0, x: -8 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{ delay: i * 0.04 }}
                        className="flex items-center justify-between py-4"
                      >
                        <div className="flex items-center gap-4">
                          <span className="font-data text-xs text-slate-dim w-8">
                            #{listed.length - i}
                          </span>
                          <div>
                            <p className="text-sm text-paper">
                              {session.scenario_type ? getScenario(session.scenario_type).name : "Session"}
                            </p>
                            <p className="text-xs text-slate">
                              {session.started_at ? new Date(session.started_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—"}
                              {" · "}
                              {session.feedback.length} feedback event{session.feedback.length !== 1 ? "s" : ""}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-4">
                          {session.score ? (
                            <div className="flex items-center gap-3">
                              <span className="font-data text-2xl text-paper">
                                {Math.round(session.score.overall_score)}
                              </span>
                              <span className="text-xs text-slate-dim">/100</span>
                            </div>
                          ) : (
                            <Badge variant={session.analysis_status === "failed" ? "flag" : "default"}>
                              {session.analysis_status === "failed" ? "Failed"
                                : session.analysis_status ? "Analysing" : "No recording"}
                            </Badge>
                          )}
                          <Button variant="outline" size="sm" asChild>
                            <Link href={`/analytics/${session.session_id}`}>View</Link>
                          </Button>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          )}
        </div>
      </div>
    </ProtectedRoute>
  );
}
