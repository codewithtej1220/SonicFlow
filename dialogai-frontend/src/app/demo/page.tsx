"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Mic, RotateCcw, Video, Zap } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { PracticeCoach } from "@/components/session/practice-coach";
import { QuillStage, Wordmark } from "@/components/sonicflow/identity";
import { ThemeToggle } from "@/components/sonicflow/theme-toggle";
import { Button } from "@/components/ui/button";
import type { CoachAlert } from "@/lib/live-coach";
import { earnedScenarioXp, getScenario } from "@/lib/scenarios";

const scenario = getScenario("presentation_practice");
const samplePace = 182;
const steps = ["Goal", "Setup", "Practice", "Review"] as const;
type Step = (typeof steps)[number];
const sampleGoal = "Mujhe solar energy par ek short presentation deni hai.";

export default function DemoPage() {
  const { user } = useAuth();
  const [step, setStep] = useState<Step>("Goal");
  const [goalInput, setGoalInput] = useState<"typed" | "spoken">();
  const [showDetails, setShowDetails] = useState(false);
  const [saved, setSaved] = useState(false);
  const [camera, setCamera] = useState<boolean>();
  const [countdown, setCountdown] = useState<number>();
  const [seconds, setSeconds] = useState(0);
  const [showMetrics, setShowMetrics] = useState(true);
  const [tipReplay, setTipReplay] = useState(0);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const preview = useRef<HTMLDivElement>(null);
  const shouldFocus = useRef(false);

  useEffect(() => {
    if (shouldFocus.current) stepHeading.current?.focus();
  }, [step]);

  function goTo(next: Step) {
    shouldFocus.current = true;
    setStep(next);
  }

  useEffect(() => {
    if (countdown == null) return;
    const timer = window.setTimeout(() => {
      if (countdown > 1) setCountdown(countdown - 1);
      else {
        setCountdown(undefined);
        setSeconds(0);
        shouldFocus.current = true;
        setStep("Practice");
      }
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  useEffect(() => {
    if (step !== "Practice" || seconds >= 8) return;
    const timer = window.setTimeout(() => setSeconds(seconds + 1), 1000);
    return () => window.clearTimeout(timer);
  }, [step, seconds]);

  const tipId = step === "Practice" && seconds >= 4 ? tipReplay + 1 : undefined;
  useEffect(() => {
    if (tipId != null) preview.current?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [tipId]);

  function restart() {
    setGoalInput(undefined);
    setShowDetails(false);
    setSaved(false);
    setCamera(undefined);
    setShowMetrics(true);
    setTipReplay(0);
    goTo("Goal");
  }

  const tip: CoachAlert | undefined = tipId != null ? {
    id: tipId, ruleId: "too_fast", reportText: "", category: "speaking_pace", severity: "warning",
    title: "Slow down", message: "Leave a short pause after your first point. Give your listener a moment to follow.", t: 0,
  } : undefined;
  const xp = earnedScenarioXp(scenario.type, "done");

  return (
    <>
      <header className="sf-nav">
        <nav className="sf-shell flex min-h-18 items-center justify-between gap-3" aria-label="Demo navigation">
          <Wordmark href={user ? "/dashboard" : "/"} />
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm"><Link href={user ? "/dashboard" : "/"}><ArrowLeft size={15} />{user ? "Dashboard" : "Home"}</Link></Button>
            <ThemeToggle />
          </div>
        </nav>
      </header>
      <main className="sf-shell py-8 sm:py-12">
        <h1 className="sf-display">Practise with Quill</h1>
        <p className="mt-3 max-w-xl text-slate">Try a sample run from goal to feedback. No camera, microphone, or recording is needed.</p>

        <ol aria-label="Demo progress" className="mt-6 flex flex-wrap gap-2">
          {steps.map((item) => (
            <li key={item} aria-current={step === item ? "step" : undefined}
              className={`rounded-full border px-3 py-1.5 text-sm ${step === item ? "border-signal text-signal" : "border-ink-line text-slate"}`}>
              {item}
            </li>
          ))}
        </ol>

        <div className="mt-4 grid items-stretch gap-4 lg:grid-cols-[1.15fr_1fr]">
          <section className="sf-panel flex min-w-0 flex-col gap-4 p-5 sm:p-7" aria-labelledby="demo-step-heading">
            {step === "Goal" && (
              <>
                <h2 id="demo-step-heading" ref={stepHeading} tabIndex={-1} className="text-2xl sm:text-3xl">Start with a goal</h2>
                <p className="text-sm text-slate">On the Goals page you can type or dictate in the language you use at home. Try either button to load the same Hinglish example.</p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" aria-pressed={goalInput === "typed"} onClick={() => setGoalInput("typed")}>Use a typed goal</Button>
                  <Button variant="outline" aria-pressed={goalInput === "spoken"} onClick={() => setGoalInput("spoken")}><Mic size={16} /> Speak <span className="sr-only">(simulate dictation)</span></Button>
                </div>
                {goalInput && <blockquote className="sf-example-box px-4 py-3 text-sm leading-relaxed">{sampleGoal}</blockquote>}
                {showDetails ? (
                  <>
                    <dl className="sf-example-box grid gap-2 px-4 py-3 text-sm sm:grid-cols-2">
                      <div><dt className="text-slate">Topic</dt><dd>Solar energy</dd></div>
                      <div><dt className="text-slate">Practice format</dt><dd>{scenario.name}</dd></div>
                    </dl>
                    <div className="flex flex-wrap gap-2">
                      <Button onClick={() => goTo("Setup")}>Start practice <ArrowRight size={17} /></Button>
                      <Button variant="outline" onClick={() => setSaved(true)}>Save goal</Button>
                    </div>
                    {saved && <p className="text-sm text-slate" role="status">A real saved goal appears on your dashboard. This is a sample.</p>}
                  </>
                ) : (
                  <Button className="self-start" disabled={!goalInput} onClick={() => setShowDetails(true)}>Suggest details <ArrowRight size={17} /></Button>
                )}
              </>
            )}
            {step === "Setup" && (
              <>
                <h2 id="demo-step-heading" ref={stepHeading} tabIndex={-1} className="text-2xl sm:text-3xl">Get ready to record</h2>
                <p className="text-sm text-slate">In a real run, the microphone lets Quill coach your voice and pace. The camera adds eye contact and body-language feedback.</p>
                <div className="flex flex-wrap gap-2">
                  <Button variant="outline" aria-pressed={camera === false} disabled={countdown != null} onClick={() => setCamera(false)}><Mic size={16} /> Use microphone only</Button>
                  <Button variant="outline" aria-pressed={camera === true} disabled={countdown != null} onClick={() => setCamera(true)}><Video size={16} /> Turn on camera &amp; mic</Button>
                </div>
                {camera != null && <p className="sf-example-box px-4 py-3 text-sm" role="status">Ready check · {camera ? "Camera and microphone" : "Microphone"} simulated.</p>}
                <Button className="self-start" disabled={camera == null || countdown != null} onClick={() => setCountdown(3)}>
                  {countdown == null ? "Start recording" : `Starting in ${countdown}…`}
                </Button>
              </>
            )}
            {step === "Practice" && (
              <>
                <h2 id="demo-step-heading" ref={stepHeading} tabIndex={-1} className="text-2xl sm:text-3xl">See a live correction</h2>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-signal tabular-nums">Sample recording · 00:0{seconds}</p>
                  <Button size="sm" variant="ghost" aria-expanded={showMetrics} aria-controls="demo-metrics" onClick={() => setShowMetrics(!showMetrics)}>{showMetrics ? "Hide" : "Show"} metrics</Button>
                </div>
                <div id="demo-metrics" hidden={!showMetrics} className="sf-example-box px-4 py-3 text-sm">
                  <p className="font-semibold">Sample speaking pace</p>
                  <p className="mt-1 text-signal tabular-nums">{tip ? samplePace : 138} wpm <span className="text-slate">· Target {scenario.wpmRange.join("–")}</span></p>
                </div>
                <p className="text-sm text-slate">{seconds >= 2 ? "Sample transcript · Today I’ll explain how solar energy works." : "The sample transcript will appear here as the run begins."}</p>
                <div className="mt-auto flex flex-wrap gap-2">
                  <Button disabled={!tip} onClick={() => goTo("Review")}>Finish practice <ArrowRight size={17} /></Button>
                  {tip && <Button variant="outline" onClick={() => setTipReplay((id) => id + 1)}>Replay the tip</Button>}
                </div>
              </>
            )}
            {step === "Review" && (
              <>
                <h2 id="demo-step-heading" ref={stepHeading} tabIndex={-1} className="text-2xl sm:text-3xl">Try one change next time</h2>
                <p className="text-sm text-slate">Quill suggests a short pause after your opening sentence so each point is easier to follow.</p>
                <p className="sf-example-box px-4 py-3 text-sm leading-relaxed">“Today I’ll explain how solar energy works.” <em className="text-signal">Pause.</em> “First, let’s look at how panels turn sunlight into electricity.”</p>
                <details className="sf-example-box px-4 py-3 text-sm">
                  <summary className="cursor-pointer">See session details</summary>
                  <p className="mt-2 text-slate">A real result includes your scores, transcript, and speaking pace. Use PDF to download the report.</p>
                </details>
                <p className="flex items-start gap-2 text-sm text-slate"><Zap size={16} className="mt-0.5 shrink-0 text-signal" aria-hidden /> This scenario earns {xp} XP after a real run is analysed.</p>
                <div className="mt-auto flex flex-wrap gap-2">
                  <Button asChild><Link href={user ? "/goals" : "/register"}>{user ? "Set my practice goal" : "Create an account"} <ArrowRight size={17} /></Link></Button>
                  <Button variant="outline" onClick={restart}><RotateCcw size={16} /> Restart demo</Button>
                </div>
              </>
            )}
          </section>
          <div ref={preview}>
            <QuillStage className="flex h-full min-h-44 items-center px-4 py-5 sm:min-h-54 sm:px-6">
              <PracticeCoach inline cue={tip} encouragement={
                step === "Goal" ? "Tell me what you want to talk about. We’ll start there."
                  : step === "Setup" ? "Pick how you’d like to practise, then start the sample recording."
                  : step === "Practice" ? "When a tip comes in, I’ll show it right here."
                  : "One small change is plenty for your next try."
              } />
            </QuillStage>
          </div>
        </div>
      </main>
    </>
  );
}
