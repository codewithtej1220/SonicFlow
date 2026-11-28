"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, LoaderCircle, Mic, Video } from "lucide-react";
import { ProtectedRoute } from "@/components/auth/protected-route";
import { LiveWaveform } from "@/components/session/live-waveform";
import { WebcamPanel } from "@/components/session/webcam-panel";
import { CautionOverlay } from "@/components/session/caution-overlay";
import { LiveCoachPanel } from "@/components/session/live-coach-panel";
import { LiveTranscript } from "@/components/session/live-transcript";
import { PromptCard } from "@/components/session/prompt-card";
import { PreflightChecklist, buildChecks } from "@/components/session/preflight-checklist";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useMediaCapture } from "@/hooks/use-media-capture";
import { useLiveSpeech } from "@/hooks/use-live-speech";
import { useBodyAnalysis } from "@/hooks/use-body-analysis";
import { useLiveCoach } from "@/hooks/use-live-coach";
import { api, analyticsApi, ApiError } from "@/lib/api";
import { getScenario } from "@/lib/scenarios";
import { formatClock } from "@/lib/feedback-meta";
import type { CoachContext } from "@/lib/live-coach";

type Phase = "setup" | "preflight" | "countdown" | "recording" | "finishing" | "error";

const MIN_RECORDING_SECONDS = 5;

function SessionPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const scenario = getScenario(searchParams.get("scenario"));
  const sessionId = searchParams.get("session_id") ?? "";

  const [phase, setPhase] = useState<Phase>("setup");
  const [errorMsg, setErrorMsg] = useState("");
  const [finishStep, setFinishStep] = useState("");
  const [countdown, setCountdown] = useState(3);
  const [promptIdx, setPromptIdx] = useState(0);
  const [micHeard, setMicHeard] = useState(false);
  const [eyeRate, setEyeRate] = useState(0);

  const media = useMediaCapture();
  const speech = useLiveSpeech();
  const body = useBodyAnalysis();
  const coach = useLiveCoach();

  const eyeWindow = useRef<boolean[]>([]);
  const ending = useRef(false);

  // --- Mic check: wait until we've heard the user speak in pre-flight ---
  useEffect(() => {
    if (!micHeard && media.volume > 0.12) setMicHeard(true);
  }, [media.volume, micHeard]);

  // --- Warn before leaving mid-recording ---
  useEffect(() => {
    if (phase !== "recording") return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [phase]);

  // --- Session-level eye contact for the panel ---
  useEffect(() => {
    if (phase !== "recording") return;
    const id = window.setInterval(() => setEyeRate(body.sessionStats().eyeContactRate), 2000);
    return () => window.clearInterval(id);
  }, [phase, body]);

  const enableDevices = useCallback(async () => {
    if (!sessionId) {
      setErrorMsg("No session ID. Go back and choose a scenario.");
      setPhase("error");
      return;
    }
    const ok = await media.startPreview();
    if (!ok) return;
    setPhase("preflight");
  }, [media, sessionId]);

  // Start CV once the preview video is mounted and playing.
  useEffect(() => {
    if (phase !== "preflight" || !media.hasVideo || body.status !== "idle") return;
    const el = media.videoRef.current;
    if (el) body.start(el);
  }, [phase, media.hasVideo, media.videoRef, body]);

  const getContext = useCallback((): CoachContext => {
    const live = media.hasVideo && body.status === "ready" ? body.read() : null;
    const s = speech.read();
    const a = media.readAudio();
    if (live) {
      eyeWindow.current.push(live.facePresent && live.eyeContact);
      if (eyeWindow.current.length > 120) eyeWindow.current.shift();
    }
    const ew = eyeWindow.current;
    return {
      t: media.getElapsed(),
      body: live,
      poseAvailable: body.poseAvailable,
      wpm: s.wpm,
      wpmRange: scenario.wpmRange,
      fillers: s.fillers,
      hedges: s.hedges,
      fillerTolerancePerMin: scenario.fillerTolerancePerMin,
      speechSupported: speech.supported,
      volume: a.volume,
      isSpeaking: a.isSpeaking,
      silenceSeconds: a.silenceSeconds,
      recentEyeContact: ew.length ? ew.filter(Boolean).length / ew.length : 0,
    };
  }, [body, media, scenario, speech]);

  const beginRecording = useCallback(async () => {
    try {
      await api.startSession(sessionId);
    } catch (err) {
      // 409 = already active (e.g. page refresh) — fine to continue.
      if (!(err instanceof ApiError && err.status === 409)) {
        setErrorMsg(err instanceof Error ? `Couldn't start the session: ${err.message}` : "Couldn't start the session.");
        setPhase("error");
        return;
      }
    }
    eyeWindow.current = [];
    speech.reset();
    media.startRecording();
    speech.start(media.getElapsed);
    if (media.hasVideo && body.status === "ready") body.beginStreaming(sessionId, media.getElapsed);
    coach.start(sessionId, getContext);
    setPhase("recording");
  }, [body, coach, getContext, media, sessionId, speech]);

  const startCountdown = useCallback(() => {
    setPhase("countdown");
    setCountdown(3);
    let n = 3;
    const id = window.setInterval(() => {
      n -= 1;
      if (n <= 0) {
        window.clearInterval(id);
        beginRecording();
      } else {
        setCountdown(n);
      }
    }, 1000);
  }, [beginRecording]);

  const finish = useCallback(async () => {
    if (ending.current) return;
    ending.current = true;
    setPhase("finishing");
    const seconds = media.getElapsed();

    setFinishStep("Saving live feedback…");
    speech.stop();
    await Promise.all([coach.stop(), body.endStreaming()]);
    body.stop();

    setFinishStep("Finalising recording…");
    const recording = await media.stopRecording();

    setFinishStep("Ending session…");
    try {
      await api.endSession(sessionId);
    } catch (err) {
      setErrorMsg(`Failed to end session: ${err instanceof Error ? err.message : "unknown error"}`);
      setPhase("error");
      return;
    }

    if (!recording.audio || recording.audio.size < 1000 || seconds < MIN_RECORDING_SECONDS) {
      router.push(`/analytics/${sessionId}`);
      return;
    }

    setFinishStep("Uploading for AI analysis…");
    try {
      const res = await analyticsApi.uploadAudio(sessionId, recording.audio, recording.video);
      if (!res.ok) {
        const detail = await res.text().catch(() => res.statusText);
        throw new Error(`${res.status} ${detail}`);
      }
      setFinishStep("Analysis started — opening your results…");
      router.push(`/analytics/${sessionId}`);
    } catch (err) {
      setErrorMsg(`Upload failed: ${err instanceof Error ? err.message : "unknown error"}. Your session was saved.`);
      setPhase("error");
    }
  }, [body, coach, media, router, sessionId, speech]);

  const checks = useMemo(() => buildChecks({
    hasVideo: media.hasVideo,
    modelStatus: body.status,
    poseAvailable: body.poseAvailable,
    live: body.live,
    micHeard,
    speechSupported: speech.supported,
  }), [media.hasVideo, body.status, body.poseAvailable, body.live, micHeard, speech.supported]);

  const recording = phase === "recording";
  const [tLo, tHi] = scenario.targetSeconds;
  const elapsed = media.elapsed;
  const timeTone = elapsed < tLo ? "text-paper" : elapsed <= tHi ? "text-pulse" : "text-signal";
  const bodyEnabled = media.hasVideo && body.status === "ready";

  return (
    <ProtectedRoute>
      <div className="flex min-h-screen flex-col bg-ink lg:h-screen lg:overflow-hidden">
        {/* Top bar */}
        <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-ink-line px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {!recording && phase !== "finishing" && (
              <Button variant="ghost" size="sm" asChild>
                <Link href="/dashboard" aria-label="Back to dashboard"><ArrowLeft className="h-4 w-4" /></Link>
              </Button>
            )}
            <span className="hidden font-display text-xl italic text-paper sm:inline">DialogAI</span>
            <Badge variant={recording ? "signal" : "default"}>{scenario.name}</Badge>
          </div>
          <div className="flex items-center gap-4">
            <div className="flex flex-col items-end">
              <div className="flex items-center gap-2">
                <span className={`font-data text-3xl tabular-nums ${timeTone}`}>{formatClock(elapsed)}</span>
                {recording && <span className="h-2 w-2 animate-pulse rounded-full bg-flag" />}
              </div>
              <span className="font-data text-[10px] text-slate-dim">target {formatClock(tLo)}–{formatClock(tHi)}</span>
            </div>
            {phase === "preflight" && (
              <Button size="lg" onClick={startCountdown}>Start recording</Button>
            )}
            {recording && (
              <Button size="lg" variant="destructive" onClick={finish}>End &amp; analyse</Button>
            )}
            {phase === "finishing" && (
              <Button size="lg" disabled><LoaderCircle className="h-4 w-4 animate-spin" />{finishStep}</Button>
            )}
          </div>
        </header>

        <div className="grid flex-1 lg:grid-cols-[1fr_360px] lg:overflow-hidden">
          {/* Main column */}
          <main className="flex flex-col gap-4 p-4 sm:p-6 lg:overflow-y-auto">
            {phase === "setup" && (
              <SetupCard
                scenarioName={scenario.name}
                description={scenario.description}
                focus={scenario.focus}
                onEnable={enableDevices}
                requesting={media.status === "requesting"}
                error={media.error}
              />
            )}

            {phase !== "setup" && (
              <div className="relative">
                <WebcamPanel
                  videoRef={media.videoRef}
                  isActive={media.status === "ready" || media.status === "recording"}
                  hasVideo={media.hasVideo}
                  isRecording={recording}
                  live={bodyEnabled ? body.live : null}
                  showGuide={phase === "preflight" || phase === "countdown"}
                >
                  {recording && <CautionOverlay alerts={coach.active} onDismiss={coach.dismiss} />}
                  <AnimatePresence>
                    {phase === "countdown" && (
                      <motion.div
                        key={countdown}
                        initial={{ opacity: 0, scale: 1.4 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.8 }}
                        className="absolute inset-0 flex items-center justify-center bg-ink/40"
                      >
                        <span className="font-display text-8xl text-paper">{countdown}</span>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </WebcamPanel>
                {media.error && media.status !== "denied" && (
                  <p className="mt-2 text-xs text-signal">{media.error}</p>
                )}
              </div>
            )}

            {phase !== "setup" && (
              <div className="flex h-16 items-center rounded-xl border border-ink-line bg-ink-raised px-4">
                <LiveWaveform levels={media.levels} isActive={media.status === "ready" || recording} className="h-10 w-full" />
              </div>
            )}

            {(phase === "preflight" || phase === "countdown" || recording) && (
              <PromptCard
                scenario={scenario}
                index={promptIdx}
                onNext={() => setPromptIdx((i) => i + 1)}
                compact={recording}
              />
            )}

            {recording && (
              <div className="rounded-xl border border-ink-line bg-ink-raised px-5 py-4">
                <p className="mb-2 font-data text-[10px] uppercase tracking-widest text-slate-dim">
                  Live transcript <span className="normal-case tracking-normal">· <span className="text-flag">fillers</span> · <span className="text-signal">hedges</span></span>
                </p>
                <LiveTranscript utterances={speech.utterances} interim={speech.interim} supported={speech.supported} listening={speech.listening} />
                {speech.error && <p className="mt-2 text-xs text-signal">{speech.error}</p>}
              </div>
            )}

            {phase === "error" && (
              <div className="rounded-xl border border-flag/30 bg-flag/10 px-6 py-4 text-sm text-flag">
                <p>{errorMsg}</p>
                <div className="mt-3 flex gap-2">
                  <Button size="sm" variant="secondary" asChild><Link href="/dashboard">Back to dashboard</Link></Button>
                  {sessionId && <Button size="sm" variant="outline" asChild><Link href={`/analytics/${sessionId}`}>View session</Link></Button>}
                </div>
              </div>
            )}
          </main>

          {/* Sidebar */}
          <aside className="flex flex-col border-t border-ink-line bg-ink-raised lg:overflow-hidden lg:border-l lg:border-t-0">
            <div className="flex shrink-0 items-center justify-between border-b border-ink-line px-5 py-3.5">
              <span className="text-sm font-medium text-paper">{phase === "preflight" || phase === "setup" ? "Pre-flight check" : "Live coach"}</span>
              {recording && <span className="flex items-center gap-1.5 font-data text-[10px] uppercase text-pulse"><span className="h-1.5 w-1.5 rounded-full bg-pulse" />on</span>}
            </div>
            <div className="flex-1 p-5 lg:overflow-y-auto">
              {phase === "setup" && (
                <p className="text-sm text-slate">Turn on your camera and microphone to run the pre-flight check.</p>
              )}
              {phase === "preflight" && (
                <div className="flex flex-col gap-5">
                  <PreflightChecklist checks={checks} />
                  {bodyEnabled && (
                    <Button variant="outline" size="sm" onClick={body.calibrate}>
                      Recalibrate (look at the lens, sit upright)
                    </Button>
                  )}
                  <p className="text-xs leading-relaxed text-slate-dim">
                    Video and audio are analysed in your browser during the session; the recording is uploaded to your
                    DialogAI server for transcription afterwards.
                  </p>
                </div>
              )}
              {(recording || phase === "countdown" || phase === "finishing") && (
                <LiveCoachPanel
                  isRecording={recording}
                  elapsed={elapsed}
                  wpm={speech.wpm}
                  wpmRange={scenario.wpmRange}
                  volume={media.volume}
                  isSpeaking={media.isSpeaking}
                  fillers={speech.fillers}
                  fillerBreakdown={speech.fillerBreakdown}
                  hedgeCount={speech.hedges.length}
                  speechSupported={speech.supported}
                  body={bodyEnabled ? body.live : null}
                  bodyEnabled={bodyEnabled}
                  poseAvailable={body.poseAvailable}
                  eyeContactRate={eyeRate}
                  alerts={coach.alerts}
                />
              )}
            </div>
          </aside>
        </div>
      </div>
    </ProtectedRoute>
  );
}

function SetupCard({ scenarioName, description, focus, onEnable, requesting, error }: {
  scenarioName: string;
  description: string;
  focus: string[];
  onEnable: () => void;
  requesting: boolean;
  error: string | null;
}) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
      className="mx-auto mt-4 w-full max-w-xl rounded-2xl border border-ink-line bg-ink-raised p-8 text-center">
      <h1 className="font-display text-3xl text-paper">{scenarioName}</h1>
      <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-slate">{description}</p>
      <div className="mt-4 flex flex-wrap justify-center gap-2">
        {focus.map((f) => <Badge key={f} variant="pulse">{f}</Badge>)}
      </div>
      <div className="mt-8 flex justify-center gap-6 text-slate-dim">
        <span className="flex items-center gap-2 text-xs"><Video className="h-4 w-4" /> Camera</span>
        <span className="flex items-center gap-2 text-xs"><Mic className="h-4 w-4" /> Microphone</span>
      </div>
      <Button size="lg" className="mt-6" onClick={onEnable} disabled={requesting}>
        {requesting ? <><LoaderCircle className="h-4 w-4 animate-spin" /> Waiting for permission…</> : "Turn on camera & mic"}
      </Button>
      {error && <p role="alert" className="mt-4 text-sm text-flag">{error}</p>}
    </motion.div>
  );
}

export default function SessionPage() {
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center bg-ink"><p className="font-data text-sm text-slate">Loading session…</p></div>}>
      <SessionPageInner />
    </Suspense>
  );
}
