"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowLeft, ChevronDown, LoaderCircle, Mic, Video } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { Wordmark } from "@/components/sonicflow/identity";
import { readJournal, type PracticeContext } from "@/lib/practice";
import { ProtectedRoute } from "@/components/auth/protected-route";
import { LiveWaveform } from "@/components/session/live-waveform";
import { WebcamPanel } from "@/components/session/webcam-panel";
import { PracticeCoach } from "@/components/session/practice-coach";
import { LiveCoachPanel } from "@/components/session/live-coach-panel";
import { LiveTranscript } from "@/components/session/live-transcript";
import { TranscriberChoice, WisprBox, type Transcriber } from "@/components/session/wispr-box";
import { PromptCard } from "@/components/session/prompt-card";
import { PreflightChecklist, buildChecks } from "@/components/session/preflight-checklist";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useMediaCapture } from "@/hooks/use-media-capture";
import { useLiveSpeech } from "@/hooks/use-live-speech";
import { useBodyAnalysis } from "@/hooks/use-body-analysis";
import { useLiveCoach } from "@/hooks/use-live-coach";
import { api, analyticsApi, ApiError } from "@/lib/api";
import { useCoachLanguage } from "@/lib/coach-language";
import { getScenario } from "@/lib/scenarios";
import { formatClock } from "@/lib/feedback-meta";
import type { CoachContext } from "@/lib/live-coach";

type Phase = "setup" | "preflight" | "countdown" | "recording" | "finishing" | "transcript" | "error";

const MIN_RECORDING_SECONDS = 5;
const TRANSCRIBER_KEY = "sonicflow-transcriber";

function SessionPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const scenario = getScenario(searchParams.get("scenario"));
  const sessionId = searchParams.get("session_id") ?? "";
  const { user } = useAuth();
  const userId = user?.id;
  const reduceMotion = useReducedMotion();
  const [context, setContext] = useState<PracticeContext>();
  const [showMetrics, setShowMetrics] = useState(true);

  useEffect(() => {
    if (userId) setContext(readJournal(userId).sessions[sessionId]);
  }, [userId, sessionId]);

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
  const [language, setLanguage] = useCoachLanguage();
  const coach = useLiveCoach(language);
  const tr = (en: string, hi: string) => (language === "hi" ? hi : en);

  const [transcriber, setTranscriber] = useState<Transcriber>("wispr");
  const [wisprText, setWisprText] = useState("");
  // The recording, kept until the server has it so a failed upload can be tried again.
  const pending = useRef<Awaited<ReturnType<typeof media.stopRecording>> | null>(null);
  const uploadText = useRef("");
  const uploading = useRef(false);
  const ended = useRef(false);
  const countdownTimer = useRef(0);
  const mounted = useRef(true);

  // Leaving during the countdown must not turn the microphone on afterwards.
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      window.clearInterval(countdownTimer.current);
    };
  }, []);

  useEffect(() => {
    try {
      if (localStorage.getItem(TRANSCRIBER_KEY) === "shruti") setTranscriber("shruti");
    } catch {}
  }, []);

  const chooseTranscriber = (next: Transcriber) => {
    setTranscriber(next);
    try {
      localStorage.setItem(TRANSCRIBER_KEY, next);
    } catch {}
  };

  const eyeWindow = useRef<boolean[]>([]);
  const ending = useRef(false);

  // --- Mic check: wait until we've heard the user speak in pre-flight ---
  useEffect(() => {
    if (!micHeard && media.volume > 0.12) setMicHeard(true);
  }, [media.volume, micHeard]);

  // --- Warn before leaving mid-recording ---
  useEffect(() => {
    if (phase !== "recording" && phase !== "transcript" && phase !== "finishing" && !(phase === "error" && pending.current)) return;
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

  const enableDevices = useCallback(async (withVideo: boolean) => {
    if (!sessionId) {
      setErrorMsg("No session ID. Go back and choose a scenario.");
      setPhase("error");
      return;
    }
    const ok = await media.startPreview(withVideo);
    if (!ok) return;
    setPhase("preflight");
  }, [media, sessionId]);

  // Start CV once the preview video is mounted and playing.
  useEffect(() => {
    if (phase !== "preflight" || !media.hasVideo || body.status !== "idle") return;
    const el = media.videoRef.current;
    if (el) body.start(el);
  }, [phase, media.hasVideo, media.videoRef, body]);

  // The coach keeps the first getContext it's given, but the camera models can finish loading mid-talk.
  const bodyNow = useRef(body);
  bodyNow.current = body;

  const getContext = useCallback((): CoachContext => {
    const body = bodyNow.current;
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
  }, [media, scenario, speech]);

  const beginRecording = useCallback(async () => {
    try {
      await api.startSession(sessionId);
    } catch (err) {
      // 409 = already active (e.g. page refresh), which is fine, or already finished (e.g. the Back
      // button). A finished session can't be saved again, so stop before the student records it.
      const conflict = err instanceof ApiError && err.status === 409;
      const active = conflict && await api.getSession(sessionId).then((s) => s.status === "active", () => false);
      if (!active) {
        media.release();
        setErrorMsg(conflict ? "This practice is already finished. Go back to the dashboard to start a new one."
          : err instanceof Error ? `Couldn't start the session: ${err.message}` : "Couldn't start the session.");
        setPhase("error");
        return;
      }
    }
    if (!mounted.current) return;
    eyeWindow.current = [];
    speech.reset();
    media.startRecording();
    speech.start(media.getElapsed);
    if (media.hasVideo) body.beginStreaming(sessionId, media.getElapsed);   // samples start once the models are ready
    coach.start(sessionId, getContext);
    setPhase("recording");
  }, [body, coach, getContext, media, sessionId, speech]);

  const startCountdown = useCallback(() => {
    setPhase("countdown");
    setCountdown(3);
    let n = 3;
    countdownTimer.current = window.setInterval(() => {
      n -= 1;
      if (n <= 0) {
        window.clearInterval(countdownTimer.current);
        beginRecording();
      } else {
        setCountdown(n);
      }
    }, 1000);
  }, [beginRecording]);

  const endSession = useCallback(async () => {
    if (ended.current) return;
    try {
      await api.endSession(sessionId);
    } catch (err) {
      // If only the reply was lost, the session has already ended.
      const conflict = err instanceof ApiError && err.status === 409;
      if (!conflict || (await api.getSession(sessionId)).status !== "completed") throw err;
    }
    ended.current = true;
  }, [sessionId]);

  const upload = useCallback(async (text: string) => {
    const recording = pending.current;
    if (!recording?.audio || uploading.current) return;
    uploading.current = true;
    uploadText.current = text;
    setPhase("finishing");
    setFinishStep("Uploading for AI analysis…");
    try {
      await endSession();
      const res = await analyticsApi.uploadAudio(sessionId, recording.audio, recording.video, text.trim());
      if (!res.ok) {
        const detail = await res.text().catch(() => res.statusText);
        throw new Error(`${res.status} ${detail}`);
      }
      pending.current = null;
      setFinishStep("Analysis started — opening your results…");
      router.push(`/analytics/${sessionId}`);
    } catch (err) {
      setErrorMsg(`Your recording couldn’t be uploaded (${err instanceof Error ? err.message : "unknown error"}). It’s still on this page, so try again before you leave.`);
      setPhase("error");
    } finally {
      uploading.current = false;
    }
  }, [endSession, router, sessionId]);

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
    await endSession().catch(() => {});   // upload() tries again, so a blip here can't lose the recording

    if (!recording.audio || recording.audio.size < 1000 || seconds < MIN_RECORDING_SECONDS) {
      router.push(`/analytics/${sessionId}`);
      return;
    }

    pending.current = recording;
    // Wispr Flow only types once it's stopped, so wait for its words before uploading.
    if (transcriber === "wispr") setPhase("transcript");
    else await upload("");
  }, [body, coach, endSession, media, router, sessionId, speech, transcriber, upload]);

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
  const target = context?.goal?.minutes ? context.goal.minutes * 60 : null;
  const elapsed = media.elapsed;
  const timeTone = target ? (elapsed >= target ? "text-pulse" : "text-paper") : elapsed < tLo ? "text-paper" : elapsed <= tHi ? "text-pulse" : "text-signal";
  const bodyEnabled = media.hasVideo && body.status === "ready";
  const latestCue = recording ? coach.active[0] : undefined;
  const cue = latestCue ? coach.active.find((alert) => alert.t === latestCue.t && alert.severity === "warning") ?? latestCue : undefined;

  return (
    <ProtectedRoute>
      <div className="flex min-h-screen flex-col">
        {/* Top bar */}
        <header className="sf-nav sticky top-0 z-20 shrink-0 border-b border-ink-line">
          <div className="sf-shell flex flex-wrap items-center justify-between gap-3 py-3">
          <div className="flex min-w-0 flex-wrap items-center gap-3">
            {!recording && phase !== "finishing" && phase !== "transcript" && (
              <Button variant="ghost" size="sm" asChild>
                <Link href="/dashboard" aria-label="Back to dashboard"><ArrowLeft className="h-4 w-4" /></Link>
              </Button>
            )}
            {recording || phase === "finishing" || phase === "transcript" ? <Wordmark href={null} /> : <Wordmark href="/dashboard" />}
            {recording && <Badge variant="flag"><span className="mr-1.5 inline-block size-1.5 rounded-full bg-flag" />Recording</Badge>}
          </div>
          <div className="flex items-center gap-4">
            <div className="flex flex-col items-end">
              <div className="flex items-center gap-2">
                <span className={`font-data text-3xl tabular-nums ${timeTone}`}>{formatClock(elapsed)}</span>
                {recording && <span className="h-2 w-2 animate-pulse rounded-full bg-flag" />}
              </div>
              <span className="font-data text-[10px] text-slate-dim">{target ? `goal ${formatClock(target)}` : `target ${formatClock(tLo)}–${formatClock(tHi)}`}</span>
            </div>
            {phase === "preflight" && (
              <Button size="lg" onClick={startCountdown}>Start recording</Button>
            )}
            {recording && (
              <Button size="lg" variant="destructive" onClick={finish}>Finish practice</Button>
            )}
            {phase === "finishing" && (
              <Button size="lg" disabled><LoaderCircle className="h-4 w-4 animate-spin" />{finishStep}</Button>
            )}
          </div>
          </div>
        </header>

        <div className="sf-shell grid flex-1 content-start items-start gap-5 pt-6 pb-32 sm:pb-48 lg:grid-cols-[minmax(0,1.65fr)_minmax(280px,1fr)] lg:pt-9">
          <main className="flex min-w-0 flex-col gap-4">
            {phase === "setup" && (
              <SetupCard
                scenarioName={context?.goal?.topic ?? scenario.name}
                description={context?.goal?.description || scenario.description}
                focus={context?.goal?.focus ? [context.goal.focus] : scenario.focus}
                onEnable={enableDevices}
                requesting={media.status === "requesting"}
                error={media.error}
              />
            )}

            {phase !== "setup" && (
              <section className={`sf-panel p-4 sm:px-5 ${recording ? "order-first" : ""}`}>
                <p className="sf-kicker">{scenario.name}</p>
                <h1 className="mt-1 break-words font-display text-3xl">{context?.goal?.topic ?? "Your practice run"}</h1>
                {context?.goal?.focus && <p className="mt-1 break-words text-sm text-slate">Focus · {context.goal.focus}</p>}
              </section>
            )}

            {phase !== "setup" && (media.hasVideo || phase === "countdown") && (
              <div className={`relative ${recording ? "order-last" : ""}`}>
                <WebcamPanel
                  videoRef={media.videoRef}
                  isActive={media.status === "ready" || media.status === "recording"}
                  hasVideo={media.hasVideo}
                  isRecording={recording}
                  live={bodyEnabled ? body.live : null}
                  showGuide={phase === "preflight" || phase === "countdown"}
                >
                  <AnimatePresence>
                    {phase === "countdown" && (
                      <motion.div
                        key={countdown}
                        initial={reduceMotion ? false : { opacity: 0, scale: 1.4 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={reduceMotion ? undefined : { opacity: 0, scale: 0.8 }}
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
              <div className="sf-panel flex h-16 items-center px-4">
                <LiveWaveform levels={media.levels} isActive={media.status === "ready" || recording} className="h-10 w-full" />
              </div>
            )}

            {transcriber === "wispr" && (recording || phase === "finishing" || phase === "transcript") && (
              <WisprBox
                value={wisprText}
                onChange={setWisprText}
                step={recording ? "recording" : phase === "transcript" ? "confirm" : "busy"}
                language={language}
                onAnalyse={() => upload(wisprText)}
                onUseShruti={() => upload("")}
              />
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
              <div className="sf-panel px-5 py-4">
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
                <div className="mt-3 flex flex-wrap gap-2">
                  {pending.current && <Button size="sm" onClick={() => upload(uploadText.current)}>Try again</Button>}
                  <Button size="sm" variant="secondary" asChild><Link href="/dashboard">Back to dashboard</Link></Button>
                  {sessionId && <Button size="sm" variant="outline" asChild><Link href={`/analytics/${sessionId}`}>View session</Link></Button>}
                </div>
              </div>
            )}
          </main>

          <aside aria-label="Practice metrics" className="min-w-0">
            <div className="sf-panel">
            <div className="flex items-center justify-between gap-2 border-b border-ink-line px-5 py-3">
              <h2 className="font-display text-2xl">{phase === "preflight" || phase === "setup" ? "Ready check" : "Live metrics"}</h2>
              {recording && <Button type="button" variant="ghost" size="sm" aria-expanded={showMetrics} aria-controls="practice-metrics" onClick={() => setShowMetrics(!showMetrics)}>{showMetrics ? "Hide" : "Show"} <ChevronDown size={16} /></Button>}
            </div>
            <div className="p-5" id="practice-metrics" hidden={recording && !showMetrics}>
              {phase === "setup" && (
                <p className="text-sm text-slate">Choose microphone only or turn on your camera for optional body-language feedback.</p>
              )}
              {phase === "preflight" && (
                <div className="flex flex-col gap-5">
                  <label className="grid gap-1 text-sm font-semibold">{tr("Quill’s language", "क्विल की भाषा")}
                    <select className="sf-field font-normal" value={language} onChange={(event) => setLanguage(event.target.value as typeof language)}>
                      <option value="en">English</option><option value="hi">हिन्दी</option>
                    </select>
                  </label>
                  <TranscriberChoice value={transcriber} onChange={chooseTranscriber} language={language} />
                  <PreflightChecklist checks={checks} />
                  {bodyEnabled && (
                    <Button variant="outline" size="sm" onClick={body.calibrate}>
                      Recalibrate (look at the lens, sit upright)
                    </Button>
                  )}
                  <p className="text-xs leading-relaxed text-slate-dim" lang={language}>
                    {tr(
                      "Your browser provides the live transcript. If you choose Wispr Flow, its app also processes your voice online. Audio is sent to SonicFlow for analysis after practice. If you use your camera, video is uploaded for replay.",
                      "लाइव ट्रांसक्रिप्ट आपका ब्राउज़र बनाता है। Wispr Flow चुनने पर उसका ऐप भी आपकी आवाज़ को ऑनलाइन प्रोसेस करता है। अभ्यास के बाद ऑडियो विश्लेषण के लिए SonicFlow को भेजा जाता है। कैमरा इस्तेमाल करने पर वीडियो भी अपलोड होता है, ताकि आप उसे दोबारा देख सकें।",
                    )}
                  </p>
                </div>
              )}
              {(recording || phase === "countdown" || phase === "finishing" || phase === "transcript") && (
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
            </div>
          </aside>
        </div>
        <PracticeCoach cue={cue} onDismiss={coach.dismiss} language={language} encouragement={phase === "transcript" ? tr("Nice work! Check your words, then we’ll look at your results.", "बहुत अच्छे! अपनी बात देख लें, फिर हम नतीजे देखेंगे।") : undefined} />
      </div>
    </ProtectedRoute>
  );
}

function SetupCard({ scenarioName, description, focus, onEnable, requesting, error }: {
  scenarioName: string;
  description: string;
  focus: string[];
  onEnable: (withVideo: boolean) => void;
  requesting: boolean;
  error: string | null;
}) {
  return (
    <div className="sf-panel w-full p-5 sm:p-8">
      <p className="sf-kicker">Before you begin</p>
      <h1 className="sf-section-title mt-3 break-words">{scenarioName}</h1>
      <p className="mt-3 max-w-lg break-words text-sm leading-relaxed text-slate">{description}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        {focus.map((f) => <Badge key={f} variant="pulse">{f}</Badge>)}
      </div>
      <div className="mt-7 flex flex-wrap gap-2">
        <Button onClick={() => onEnable(false)} disabled={requesting}><Mic size={17} /> {requesting ? "Waiting for permission…" : "Use microphone only"}</Button>
        <Button variant="outline" onClick={() => onEnable(true)} disabled={requesting}><Video size={17} /> Turn on camera &amp; mic</Button>
      </div>
      {error && <p role="alert" className="mt-4 text-sm text-flag">{error}</p>}
    </div>
  );
}

export default function SessionPage() {
  return (
    <Suspense fallback={<div className="flex h-screen items-center justify-center bg-ink"><p className="font-data text-sm text-slate">Loading session…</p></div>}>
      <SessionPageInner />
    </Suspense>
  );
}
