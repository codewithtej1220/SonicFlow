"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import { Download } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/protected-route";
import { useAuth } from "@/components/auth/auth-provider";
import { PracticeAgain, ResultCoach } from "@/components/sonicflow/result-coach";
import { readJournal, type PracticeContext } from "@/lib/practice";
import { DashboardNav } from "@/components/dashboard/nav";
import { ScoreRow } from "@/components/analytics/score-gauge";
import { SpeechStatsChart } from "@/components/analytics/speech-stats-chart";
import { SpeechBreakdown } from "@/components/analytics/speech-breakdown";
import { BodyLanguageCard, VoiceCard } from "@/components/analytics/delivery-cards";
import { FeedbackTimeline } from "@/components/analytics/feedback-timeline";
import { ReportCard } from "@/components/analytics/report-card";
import { TrendChart } from "@/components/analytics/trend-chart";
import { SessionVideoPlayer, type VideoPlayerHandle } from "@/components/analytics/session-video-player";
import { AICoach } from "@/components/analytics/ai-coach";
import { RubricCard } from "@/components/analytics/rubric-card";
import { TranscriptViewer } from "@/components/analytics/transcript-viewer";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from "@/components/ui/card";
import { analyticsApi, ApiError } from "@/lib/api";
import { earnedScenarioXp, getScenario } from "@/lib/scenarios";
import type { SessionAnalytics, SessionDetails } from "@/lib/types";

const POLL_INTERVAL_MS = 3000;
const MAX_FAILED_CHECKS = 20;   // about a minute, enough for the server to restart
type Status = "loading" | "polling" | "ready" | "failed" | "no_recording" | "error";

const fade = (delay = 0) => ({ initial: { opacity: 0, y: 12 }, animate: { opacity: 1, y: 0 }, transition: { delay } });

export default function SessionAnalyticsPage() {
  const { sessionId } = useParams<{ sessionId: string }>();
  const { user } = useAuth();
  const userId = user?.id;
  const [context, setContext] = useState<PracticeContext>();

  useEffect(() => {
    if (userId) setContext(readJournal(userId).sessions[sessionId]);
  }, [userId, sessionId]);
  const [data, setData] = useState<SessionAnalytics | null>(null);
  const [details, setDetails] = useState<SessionDetails | null>(null);
  const [history, setHistory] = useState<SessionAnalytics[]>([]);
  const [status, setStatus] = useState<Status>("loading");
  const [pollCount, setPollCount] = useState(0);
  const [downloadError, setDownloadError] = useState("");
  const player = useRef<VideoPlayerHandle>(null);

  const load = useCallback(async (): Promise<boolean> => {
    const d = await analyticsApi.getSession(sessionId);
    setData(d);
    if (d.score && d.analysis_status !== "pending" && d.analysis_status !== "processing") {
      setStatus("ready");
      const [det, hist] = await Promise.all([
        analyticsApi.getDetails(sessionId).catch(() => null),
        analyticsApi.getHistory().catch(() => []),
      ]);
      setDetails(det);
      setHistory(hist);
      return true;
    }
    if (d.analysis_status === "failed") { setStatus("failed"); return true; }
    if (!d.analysis_status && !d.score) { setStatus("no_recording"); return true; }
    setStatus("polling");
    return false;
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId || !userId) return;
    let timer = 0;
    let stopped = false;
    let failures = 0;
    const run = async () => {
      try {
        const done = await load();
        failures = 0;
        if (!done && !stopped) {
          setPollCount((n) => n + 1);
          timer = window.setTimeout(run, POLL_INTERVAL_MS);
        }
      } catch (err) {
        if (stopped) return;
        failures += 1;
        const final = err instanceof ApiError && err.status < 500;   // not found, not yours or logged out
        if (final || failures > MAX_FAILED_CHECKS) setStatus("error");
        else timer = window.setTimeout(run, POLL_INTERVAL_MS);
      }
    };
    run();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, [sessionId, load, userId]);

  async function download(kind: "PDF" | "CSV") {
    setDownloadError("");
    try {
      await (kind === "PDF" ? analyticsApi.downloadPDF(sessionId) : analyticsApi.downloadCSV(sessionId));
    } catch {
      setDownloadError(`The ${kind} couldn’t download. Try again in a moment.`);
    }
  }

  const seek = useCallback((t: number) => player.current?.seek(t), []);
  const ins = details?.insights ?? null;
  const report = details?.report;
  const scenario = getScenario(data?.scenario_type);
  const elapsedPolling = pollCount * (POLL_INTERVAL_MS / 1000);

  return (
    <ProtectedRoute>
      <div className="min-h-screen">
        <DashboardNav />

        <div className="sf-shell py-8 lg:py-12">
          {/* Header */}
          <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="font-data text-xs uppercase tracking-widest text-signal">{data?.scenario_name ?? "Session"}</p>
              <h1 className="sf-section-title mt-2 max-w-3xl break-words">{context?.goal?.topic ?? "Your practice results."}</h1>
              <p className="mt-1 text-sm text-slate-dim">
                {data?.started_at ? new Date(data.started_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : `${sessionId.slice(0, 8)}…`}
                {data?.duration_seconds ? ` · ${Math.floor(data.duration_seconds / 60)}m ${data.duration_seconds % 60}s` : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" size="sm" asChild><Link href="/dashboard">← Dashboard</Link></Button>
              <Button variant="outline" size="sm" asChild><Link href="/analytics">History</Link></Button>
              {data?.scenario_type && userId && <PracticeAgain userId={userId} scenario={data.scenario_type} context={context} />}
              {status === "ready" && (
                <>
                  <Button variant="secondary" size="sm" onClick={() => download("CSV")}><Download className="h-3.5 w-3.5" /> CSV</Button>
                  <Button size="sm" onClick={() => download("PDF")}><Download className="h-3.5 w-3.5" /> PDF</Button>
                </>
              )}
              {downloadError && <p className="w-full text-sm text-flag" role="alert">{downloadError}</p>}
            </div>
          </div>

          {status === "loading" && <Banner message="Loading your session…" />}
          {status === "polling" && (
            <Banner
              message={data?.analysis_status === "pending" ? "Recording received — analysis is queued…" : "Analysing: transcribing speech, measuring voice, body language, and content…"}
              sub={elapsedPolling > 90
                ? "This is taking a while. The first analysis after SonicFlow starts can take longer while the speech model loads."
                : "Usually 15–60 seconds depending on session length. Results appear automatically."}
            />
          )}
          {status === "failed" && (
            <Notice tone="flag" title="Analysis couldn't complete" body={data?.analysis_error ?? "Something went wrong while analysing this session."} />
          )}
          {status === "no_recording" && (
            <Notice tone="signal" title="No recording was analysed"
              body="The session ended before enough audio was captured (sessions need at least a few seconds of speech). Start a new session to get feedback." />
          )}
          {status === "error" && (
            <Notice tone="flag" title="Couldn't load this session" body="Try refreshing, or go back to the dashboard." />
          )}

          {status === "ready" && data?.score && (
            <div className="flex flex-col gap-6">
              <ResultCoach sessionId={sessionId} userId={userId} context={context}
                raw={ins?.transcript.map((segment) => segment.text).join(" ") ?? ""}
                slips={ins?.speech.slips_per_minute != null ? ins.speech.bridges?.length ?? 0 : undefined} source={ins?.transcript_source}
                fillers={ins?.speech.fillers_per_minute} pace={data.score.words_per_minute}
                xp={earnedScenarioXp(data.scenario_type, data.analysis_status)} />
              <details className="sf-panel p-4 sm:p-6">
              <summary className="cursor-pointer font-display text-3xl">See session details</summary>
              <div className="mt-5 flex flex-col gap-6">
              <motion.div {...fade()}>
                <Card>
                  <CardHeader><CardTitle>Scores</CardTitle></CardHeader>
                  <CardContent>
                    <ScoreRow scores={{
                      overall: data.score.overall_score,
                      clarity: data.score.clarity_score,
                      confidence: data.score.confidence_score,
                      engagement: data.score.engagement_score,
                      bodyLanguage: data.score.body_language_score,
                      content: data.score.content_score,
                    }} />
                  </CardContent>
                </Card>
              </motion.div>

              {ins && (
                <motion.div {...fade(0.05)}>
                  <Card>
                    <CardHeader>
                      <CardTitle>AI coach</CardTitle>
                      <CardDescription>Your own sentences, rewritten — press play to hear a model delivery.</CardDescription>
                    </CardHeader>
                    <CardContent>
                      <AICoach summary={ins.coach_summary || report?.summary || ""} rewrites={ins.rewrites} drills={ins.drills}
                        source={ins.nlp_source} onSeek={data.has_video ? seek : undefined} />
                    </CardContent>
                  </Card>
                </motion.div>
              )}

              {data.has_video && (
                <motion.div {...fade(0.1)}>
                  <SessionVideoPlayer ref={player} sessionId={sessionId} feedbackEvents={data.feedback} duration={data.duration_seconds || 60} />
                </motion.div>
              )}

              <motion.div {...fade(0.12)}>
                <Card>
                  <CardHeader><CardTitle>Speech</CardTitle><CardDescription>Fillers, hedging, pauses, and pace.</CardDescription></CardHeader>
                  <CardContent>
                    {ins ? <SpeechBreakdown insights={ins} /> : <SpeechStatsChart fillerCount={data.score.filler_word_count} wpm={data.score.words_per_minute} />}
                  </CardContent>
                </Card>
              </motion.div>

              {ins && (ins.voice || ins.body) && (
                <div className="grid gap-6 lg:grid-cols-2">
                  {ins.voice && (
                    <motion.div {...fade(0.14)}>
                      <Card className="h-full">
                        <CardHeader><CardTitle>Voice</CardTitle><CardDescription>Measured from your recording&apos;s pitch and volume.</CardDescription></CardHeader>
                        <CardContent><VoiceCard voice={ins.voice} /></CardContent>
                      </Card>
                    </motion.div>
                  )}
                  {ins.body && (
                    <motion.div {...fade(0.16)} className={ins.voice ? "" : "lg:col-span-2"}>
                      <Card className="h-full">
                        <CardHeader><CardTitle>Body language</CardTitle><CardDescription>Eye contact, head movement, posture, and hands.</CardDescription></CardHeader>
                        <CardContent><BodyLanguageCard body={ins.body} timeline={ins.engagement_timeline} /></CardContent>
                      </Card>
                    </motion.div>
                  )}
                </div>
              )}

              {ins && (
                <div className="grid gap-6 lg:grid-cols-2">
                  {ins.rubric.length > 0 && (
                    <motion.div {...fade(0.18)}>
                      <Card className="h-full">
                        <CardHeader><CardTitle>{scenario.name} rubric</CardTitle></CardHeader>
                        <CardContent><RubricCard items={ins.rubric} goal={ins.scenario.goal} /></CardContent>
                      </Card>
                    </motion.div>
                  )}
                  <motion.div {...fade(0.2)}>
                    <Card className="h-full">
                      <CardHeader><CardTitle>Transcript</CardTitle></CardHeader>
                      <CardContent><TranscriptViewer segments={ins.transcript} onSeek={data.has_video ? seek : undefined} /></CardContent>
                    </Card>
                  </motion.div>
                </div>
              )}

              <div className="grid gap-6 lg:grid-cols-2">
                <motion.div {...fade(0.22)}>
                  <Card className="h-full">
                    <CardHeader><CardTitle>Feedback timeline</CardTitle></CardHeader>
                    <CardContent><FeedbackTimeline events={data.feedback} onSeek={data.has_video ? seek : undefined} /></CardContent>
                  </Card>
                </motion.div>
                {report && (
                  <motion.div {...fade(0.24)}>
                    <Card className="h-full">
                      <CardHeader><CardTitle>Session report</CardTitle></CardHeader>
                      <CardContent>
                        <ReportCard summary={report.summary ?? "—"} strengths={report.strengths ?? "—"}
                          weaknesses={report.weaknesses ?? "—"} recommendations={report.recommendations ?? "—"} />
                      </CardContent>
                    </Card>
                  </motion.div>
                )}
              </div>

              {history.filter((h) => h.score).length >= 2 && (
                <motion.div {...fade(0.26)}>
                  <Card>
                    <CardHeader><CardTitle>Progress trend</CardTitle></CardHeader>
                    <CardContent><TrendChart history={history} /></CardContent>
                  </Card>
                </motion.div>
              )}
              </div>
              </details>
            </div>
          )}
        </div>
      </div>
    </ProtectedRoute>
  );
}

function Banner({ message, sub }: { message: string; sub?: string }) {
  return (
    <div className="mb-8 flex items-start gap-4 rounded-xl border border-signal/20 bg-signal/5 px-6 py-5" role="status">
      <span className="mt-1.5 h-2 w-2 shrink-0 animate-pulse rounded-full bg-signal" />
      <div>
        <p className="text-sm text-paper">{message}</p>
        {sub && <p className="mt-1 text-xs text-slate">{sub}</p>}
      </div>
    </div>
  );
}

function Notice({ tone, title, body }: { tone: "flag" | "signal"; title: string; body: string }) {
  const cls = tone === "flag" ? "border-flag/30 bg-flag/10 text-flag" : "border-signal/30 bg-signal/10 text-signal";
  return (
    <div className={`mb-8 rounded-xl border px-6 py-5 ${cls}`} role="alert">
      <p className="font-medium">{title}</p>
      <p className="mt-1 text-sm text-paper/80">{body}</p>
      <Button size="sm" variant="secondary" className="mt-4" asChild><Link href="/dashboard">Start a new session</Link></Button>
    </div>
  );
}
