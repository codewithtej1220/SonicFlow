"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, RotateCcw, Volume2, Zap } from "lucide-react";
import { AccountQuill } from "@/components/sonicflow/account-quill";
import { QuillStage } from "@/components/sonicflow/identity";
import { badgeDetails } from "@/components/sonicflow/rewards";
import { Button } from "@/components/ui/button";
import { coachApi, type CoachFeedback, type TranscriptComparison } from "@/lib/api";
import { readJournal, startPractice, type PracticeContext } from "@/lib/practice";
import type { ScenarioType } from "@/lib/types";

export function PracticeAgain({ userId, scenario, context, label = "Practise again" }: { userId: string; scenario: ScenarioType; context?: PracticeContext; label?: string }) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function retry() {
    if (pending) return;
    setError("");
    setPending(true);
    try {
      router.push(await startPractice(userId, scenario, context ?? {}));
    } catch {
      setError("Couldn’t start another session. Try again.");
      setPending(false);
    }
  }

  return (
    <div>
      <Button type="button" onClick={retry} disabled={pending}><RotateCcw size={16} aria-hidden /> {pending ? "Opening…" : label}</Button>
      {error && <p className="mt-2 text-xs text-flag" role="alert">{error}</p>}
    </div>
  );
}

export function ResultCoach({ sessionId, userId, context, raw, fillers, pace, xp }: {
  sessionId: string;
  userId?: string;
  context?: PracticeContext;
  raw: string;
  fillers?: number;
  pace?: number;
  xp: number;
}) {
  const [language, setLanguage] = useState<"en" | "hi">("en");
  const [feedback, setFeedback] = useState<CoachFeedback>();
  const [failed, setFailed] = useState(false);
  const [speechNotice, setSpeechNotice] = useState("");
  const [previous, setPrevious] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setFailed(false);
    setFeedback(undefined);
    setSpeechNotice("");
    coachApi.feedback(sessionId, language)
      .then((data) => { if (active) setFeedback(data); })
      .catch(() => { if (active) setFailed(true); });
    return () => {
      active = false;
      window.speechSynthesis?.cancel();
    };
  }, [sessionId, language]);

  const goalId = context?.goal?.id;
  useEffect(() => {
    setPrevious(null);
    if (!userId || !goalId || goalId === "daily") return;
    let active = true;
    const journal = readJournal(userId);
    coachApi.progress().then(({ attempts }) => {
      const index = attempts.findIndex((attempt) => attempt.session_id === sessionId);
      if (!active || index === -1) return;
      const last = attempts.slice(0, index).findLast((attempt) => journal.sessions[attempt.session_id]?.goal?.id === goalId && attempt.fillers_per_min != null);
      setPrevious(last?.fillers_per_min ?? null);
    }).catch(() => {});
    return () => { active = false; };
  }, [goalId, sessionId, userId]);

  function speak(text: string) {
    if (!window.speechSynthesis) {
      setSpeechNotice("Audio playback isn’t available in this browser.");
      return;
    }
    const available = window.speechSynthesis.getVoices();
    const voice = available.find((entry) => entry.lang === (language === "hi" ? "hi-IN" : "en-IN"))
      ?? available.find((entry) => entry.lang.startsWith(language));
    if (language === "hi" && !voice) {
      setSpeechNotice("A Hindi voice isn’t installed. You can read the tip here or switch to English audio.");
      return;
    }
    setSpeechNotice("");
    window.speechSynthesis.cancel();
    const speech = new SpeechSynthesisUtterance(text);
    speech.lang = language === "hi" ? "hi-IN" : "en-IN";
    if (voice) speech.voice = voice;
    speech.rate = 0.9;
    window.speechSynthesis.speak(speech);
  }

  const tip = feedback?.fix_text || (failed ? "Your detailed results are ready below. Quill’s tip couldn’t load just now." : feedback ? "Take a moment to look over your results and pick one thing to try again." : "Finding one thing to try next…");
  const earned = feedback?.badges ?? [];

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <QuillStage className="grid min-h-65 grid-cols-[32%_minmax(0,1fr)] items-center gap-2 p-4 sm:grid-cols-[36%_minmax(0,1fr)] sm:p-6">
        <AccountQuill className="w-full" />
        <div className="min-w-0">
          <div className="sf-bubble p-3 text-sm leading-relaxed sm:p-4">
            <h2 className="sf-handwritten text-3xl leading-none">Quill says</h2>
            <p className="mt-2">{tip}</p>
            {feedback?.try_sentence && <p className="mt-2 text-slate">“{feedback.try_sentence}”</p>}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select aria-label="Coaching language" value={language} onChange={(event) => setLanguage(event.target.value as "en" | "hi")} className="sf-chip bg-ink">
              <option value="en">English</option><option value="hi">हिन्दी</option>
            </select>
            {feedback?.fix_text && <Button variant="outline" size="sm" type="button" onClick={() => speak([feedback.fix_text, feedback.try_sentence].filter(Boolean).join(" "))}><Volume2 size={16} /> Hear tip</Button>}
          </div>
          {speechNotice && <p className="mt-2 text-xs text-slate" role="status">{speechNotice}</p>}
        </div>
      </QuillStage>

      <section className="sf-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-3xl">This attempt</h2>
          {xp > 0 && <p className="inline-flex items-center gap-1.5 rounded-full border border-ink-line px-3 py-1 text-sm font-semibold text-signal"><Zap size={14} aria-hidden /> +{xp} XP earned</p>}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-ink-line bg-ink px-3 py-3"><span className="block text-xs text-slate">Fillers / min</span><p className="mt-1 font-display text-3xl">{previous != null && fillers != null ? `${previous.toFixed(1)} → ${fillers.toFixed(1)}` : fillers?.toFixed(1) ?? "—"}</p></div>
          <div className="rounded-2xl border border-ink-line bg-ink px-3 py-3"><span className="block text-xs text-slate">Speaking pace</span><p className="mt-1 font-display text-3xl">{pace != null ? `${Math.round(pace)} wpm` : "—"}</p></div>
        </div>
        {earned.length > 0 && <ul className="mt-4 flex flex-wrap gap-2" aria-label="Badges earned this attempt">{earned.map((badge) => <li key={badge} className="sf-chip text-pulse"><Check size={14} aria-hidden /> {badgeDetails[badge]?.title ?? badge}</li>)}</ul>}
        {context?.goal?.focus && <p className="mt-4 break-words text-sm text-slate">Your focus · {context.goal.focus}</p>}
        {feedback?.structure && Object.values(feedback.structure).some((value) => value != null) && (
          <div className="mt-4 border-t border-ink-line pt-3 text-sm"><h3 className="font-semibold">Talk structure</h3><ul className="mt-2 grid gap-1 text-slate">
            {feedback.structure.points_up_front != null && <li>{feedback.structure.points_up_front ? "✓" : "○"} Main points up front</li>}
            {feedback.structure.summary != null && <li>{feedback.structure.summary ? "✓" : "○"} Closing summary</li>}
          </ul></div>
        )}
      </section>

      {!!feedback?.bridges?.length && (
        <section className="sf-panel p-5 sm:p-6 lg:col-span-2">
          <h2 className="font-display text-3xl">Try it in English</h2>
          <p className="mt-1 text-sm text-slate">Try these lines out loud in English during your next run.</p>
          {!feedback.keys.llm && feedback.bridges.some((bridge) => !bridge.english) && (
            <p className="mt-1 text-xs text-slate-dim">OPENAI_API_KEY not set, so full English versions are off. Use the word hints, where shown, to build each line yourself.</p>
          )}
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {feedback.bridges.map((bridge, index) => {
              const hints = Object.entries(bridge.hints).map(([word, meaning]) => `${word} → ${meaning}`).join(" · ");
              return <li key={index} className="rounded-2xl border border-ink-line bg-ink p-3 text-sm"><p className="break-words text-slate">{bridge.original}</p>{(bridge.english || hints) && <p className="mt-1 break-words">{bridge.english ?? hints}</p>}</li>;
            })}
          </ul>
        </section>
      )}
      {raw && <SaidVsMeant sessionId={sessionId} topic={context?.goal?.topic} raw={raw} />}
    </div>
  );
}

function SaidVsMeant({ sessionId, topic, raw }: { sessionId: string; topic?: string; raw: string }) {
  const [clean, setClean] = useState("");
  const [excerpt, setExcerpt] = useState("");
  const [result, setResult] = useState<TranscriptComparison>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function compare(event: React.FormEvent) {
    event.preventDefault();
    if (!clean.trim() || busy) return;
    setError("");
    setResult(undefined);
    setBusy(true);
    try {
      const comparison = await coachApi.compare(sessionId, clean.trim(), topic, excerpt.trim() || undefined);
      if (!comparison.raw_words) setError("There are no spoken words to compare.");
      else setResult(comparison);
    } catch {
      setError("The comparison couldn’t load. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="sf-panel p-5 sm:p-6 lg:col-span-2">
      <summary className="cursor-pointer font-display text-2xl">Compare what you said and meant</summary>
      <form onSubmit={compare} className="mt-4">
        <p className="text-sm text-slate">Dictate a clean version into the text box with Wispr Flow, paste it, or type it. To compare a single sentence, enter the matching words from the recording.</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div><p className="mb-2 text-sm font-semibold">From the recording</p><p className="max-h-32 overflow-auto rounded-xl border border-ink-line bg-ink p-3 text-sm text-slate">{raw}</p></div>
          <label className="grid content-start gap-2 text-sm font-semibold">What you meant
            <textarea className="sf-field min-h-32 resize-y font-normal" value={clean} maxLength={20000} onChange={(event) => { setClean(event.target.value); setResult(undefined); }} disabled={busy} required />
          </label>
        </div>
        <label className="mt-3 grid gap-2 text-sm">Matching excerpt from the recording (optional)
          <input className="sf-field" value={excerpt} maxLength={20000} onChange={(event) => { setExcerpt(event.target.value); setResult(undefined); }} disabled={busy} />
        </label>
        <Button className="mt-4" type="submit" disabled={busy || !clean.trim()}>{busy ? "Comparing…" : "Compare transcripts"}</Button>
        {error && <p className="mt-3 text-sm text-flag" role="alert">{error}</p>}
        {result && <div className="mt-4 rounded-xl border border-ink-line p-4" role="status">
          <p className="font-semibold">{result.gap_percent}% transcript gap{result.saved ? " · saved to progress" : ""}</p>
          {result.changes.length > 0 && <ul className="mt-2 grid gap-1 text-sm">{result.changes.map((change, index) => <li key={index}><del className="text-flag">{change.raw || "—"}</del> <span aria-hidden>→</span> <span className="text-pulse">{change.clean || "—"}</span></li>)}</ul>}
        </div>}
      </form>
    </details>
  );
}
