"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Mic, Pencil, Square, Volume2 } from "lucide-react";
import { useAuth } from "@/components/auth/auth-provider";
import { ProtectedRoute } from "@/components/auth/protected-route";
import { DashboardNav } from "@/components/dashboard/nav";
import { AccountQuill } from "@/components/sonicflow/account-quill";
import { DotField, QuillStage } from "@/components/sonicflow/identity";
import { Button } from "@/components/ui/button";
import { useDictation } from "@/hooks/use-dictation";
import { coachApi } from "@/lib/api";
import { dayKey, readJournal, saveGoal, startPractice, type PracticeGoal } from "@/lib/practice";
import { SCENARIOS } from "@/lib/scenarios";
import type { ScenarioType } from "@/lib/types";

const emptyGoal: Omit<PracticeGoal, "id"> = { topic: "", description: "", focus: "", scenario: "presentation_practice", minutes: null, date: "" };
const focusSuggestions = ["Pause between points", "Slow down", "Open with a clear point"];

export default function GoalsPage() {
  return (
    <ProtectedRoute>
      <DashboardNav />
      <Goals />
    </ProtectedRoute>
  );
}

function Goals() {
  const { user } = useAuth();
  const userId = user?.id;
  const router = useRouter();
  const [draft, setDraft] = useState(emptyGoal);
  const [editing, setEditing] = useState<string>();
  const [goals, setGoals] = useState<PracticeGoal[]>([]);
  const [language, setLanguage] = useState("en-IN");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const dictation = useDictation((text) => setDraft((value) => ({ ...value, description: [value.description.trim(), text].filter(Boolean).join(" ").slice(0, 500) })), language);

  useEffect(() => {
    if (userId) setGoals(readJournal(userId).goals);
    return () => { window.speechSynthesis?.cancel(); };
  }, [userId]);

  async function suggest() {
    const text = draft.description.trim();
    if (!text || pending) return;
    setPending(true);
    setError("");
    setNotice("");
    try {
      const parsed = await coachApi.parseSetup(text, dayKey(new Date()));
      setDraft((current) => ({
        ...current,
        topic: parsed.topic ?? (current.topic || text.slice(0, 120)),
        minutes: parsed.minutes && parsed.minutes > 0 ? parsed.minutes : current.minutes,
        date: parsed.date ?? current.date,
        scenario: parsed.scenario_type ?? current.scenario,
      }));
      setNotice("Review the details below and change anything you like.");
    } catch {
      setDraft((current) => ({ ...current, topic: current.topic || text.slice(0, 120) }));
      setNotice("Quill couldn’t suggest details right now. You can still review and save your goal.");
    } finally {
      setPending(false);
    }
  }

  async function submit(start: boolean) {
    if (!userId || pending) return;
    setError("");
    setNotice("");
    const topic = draft.topic.trim() || draft.description.trim().slice(0, 120);
    if (!topic) {
      setError("Say or type what you’d like to practise first.");
      return;
    }
    if (draft.minutes !== null && (!Number.isInteger(draft.minutes) || draft.minutes < 1 || draft.minutes > 99)) {
      setError("Choose a whole number from 1 to 99 minutes, or leave the duration blank.");
      return;
    }
    const goal = { ...draft, topic, id: editing ?? crypto.randomUUID() };
    setPending(true);
    try {
      setGoals(saveGoal(userId, goal));
      setEditing(goal.id);
      if (start) router.push(await startPractice(userId, goal.scenario, { goal }));
      else setNotice("Goal saved. You can come back to practise whenever you like.");
    } catch {
      setError("Couldn’t finish that action. Check your connection and browser storage, then try again.");
    } finally {
      setPending(false);
    }
  }

  function loadGoal(goal: PracticeGoal) {
    setDraft(goal);
    setEditing(goal.id);
    setNotice("");
    setError("");
    document.getElementById("goal-description")?.focus();
  }

  function readGoal() {
    if (!("speechSynthesis" in window)) {
      setNotice("Read aloud isn’t available in this browser.");
      return;
    }
    window.speechSynthesis.cancel();
    const details = [draft.topic.trim() || draft.description.trim(), draft.minutes ? `${draft.minutes} minutes` : "", draft.date ? new Date(`${draft.date}T12:00:00`).toLocaleDateString(language, { dateStyle: "long" }) : "", draft.focus.trim()].filter(Boolean);
    const speech = new SpeechSynthesisUtterance(details.join(". "));
    speech.lang = language;
    window.speechSynthesis.speak(speech);
  }

  return (
    <main className="sf-shell py-8 lg:py-12">
      <p className="sf-kicker">Goals</p>
      <h1 className="sf-display mt-3">Set up your talk.</h1>
      <p className="mt-3 max-w-xl text-slate">Tell Quill what you’re preparing for, in your own words.</p>
      <div className="mt-8 grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,.85fr)]">
        <form className="sf-panel space-y-6 p-5 sm:p-7" onSubmit={(event) => { event.preventDefault(); void submit(true); }}>
          <div>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
              <label htmlFor="goal-description" className="sf-heading text-[1.5rem] sm:text-[1.8rem]">What are you practising?</label>
              <div className="flex flex-wrap items-center gap-2">
                <select className="sf-chip bg-ink" aria-label="Browser microphone language" value={language} onChange={(event) => setLanguage(event.target.value)} disabled={dictation.listening}>
                  <option value="en-IN">English</option><option value="hi-IN">हिन्दी</option>
                </select>
                <Button type="button" variant={dictation.listening ? "destructive" : "outline"} onClick={dictation.toggle} aria-pressed={dictation.listening} disabled={pending}>
                  {dictation.listening ? <Square size={16} /> : <Mic size={16} />}
                  {dictation.listening ? "Stop listening" : "Speak"}
                </Button>
              </div>
            </div>
            <textarea className="sf-field min-h-28 resize-y" id="goal-description" value={draft.description} maxLength={500} disabled={pending} onChange={(event) => setDraft({ ...draft, description: event.target.value })} placeholder="I have a five-minute seminar on solar energy on Friday." />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs leading-relaxed text-slate">{dictation.listening ? "Listening through your browser…" : "Type your goal or dictate it right here in any language Wispr Flow supports. You can fill in the goal details below."}</p>
              <Button type="button" variant="ghost" size="sm" disabled={!draft.description.trim() || pending || dictation.listening} onClick={suggest}>Suggest details <ArrowRight size={14} /></Button>
            </div>
            {dictation.error && <p className="mt-2 text-sm text-flag" role="status">{dictation.error}</p>}
          </div>

          <div className="grid gap-4 border-t border-ink-line pt-5 sm:grid-cols-2">
            <label className="grid gap-2 text-sm">Topic
              <input className="sf-field" maxLength={120} value={draft.topic} onChange={(event) => setDraft({ ...draft, topic: event.target.value })} placeholder="Give this talk a name" />
            </label>
            <label className="grid gap-2 text-sm">Practice format
              <select className="sf-field" value={draft.scenario} onChange={(event) => setDraft({ ...draft, scenario: event.target.value as ScenarioType })}>
                {SCENARIOS.map((scenario) => <option key={scenario.type} value={scenario.type}>{scenario.name}</option>)}
              </select>
            </label>
            <label className="grid gap-2 text-sm">Duration in minutes <span className="sr-only">optional</span>
              <input type="number" className="sf-field" min={1} max={99} step={1} value={draft.minutes ?? ""} onChange={(event) => setDraft({ ...draft, minutes: event.target.value ? Number(event.target.value) : null })} placeholder="Optional" />
            </label>
            <label className="grid gap-2 text-sm">Practice date <span className="sr-only">optional</span>
              <input type="date" className="sf-field min-w-0" value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} />
            </label>
          </div>

          <div>
            <label htmlFor="goal-focus" className="text-sm">One thing to work on</label>
            <input id="goal-focus" className="sf-field mt-2" maxLength={180} value={draft.focus} onChange={(event) => setDraft({ ...draft, focus: event.target.value })} placeholder="Write your own focus" />
            <div className="mt-3 flex flex-wrap gap-2">
              {focusSuggestions.map((focus) => <button key={focus} className="sf-chip" type="button" aria-pressed={draft.focus === focus} onClick={() => setDraft({ ...draft, focus })}>{focus}</button>)}
            </div>
          </div>

          {error && <p className="text-sm text-flag" role="alert">{error}</p>}
          {notice && <p className="text-sm text-pulse" role="status">{notice}</p>}
          <div className="flex flex-wrap items-center gap-2 border-t border-ink-line pt-5">
            <Button type="submit" disabled={pending || dictation.listening}>{pending ? "One moment…" : "Start practice"} <ArrowRight size={16} /></Button>
            <Button type="button" variant="outline" disabled={pending || dictation.listening} onClick={() => submit(false)}>Save goal</Button>
            <Button type="button" variant="ghost" disabled={dictation.listening || !draft.topic.trim() && !draft.description.trim()} onClick={readGoal}><Volume2 size={17} /> Read aloud</Button>
          </div>
        </form>
        <aside className="grid min-w-0 gap-5">
          <QuillStage className="flex min-h-48 items-center justify-center gap-0 p-4">
            <AccountQuill className="w-[43%] max-w-[170px] shrink-0" />
            <div className="sf-bubble max-w-55 p-3 sm:p-4">
              <p className="sf-handwritten text-2xl">Quill says</p>
              <p className="text-sm leading-relaxed">Start with the topic, then tell me how long you want to speak.</p>
            </div>
          </QuillStage>
          <section className="sf-panel sf-plum-panel relative overflow-hidden p-5 sm:p-6" aria-labelledby="saved-goals">
            <DotField className="right-3 top-3 h-8 w-16" />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id="saved-goals" className="font-display text-3xl">Saved goals</h2>
              {editing && <Button type="button" variant="ghost" size="sm" disabled={pending || dictation.listening} onClick={() => { setEditing(undefined); setDraft(emptyGoal); setNotice(""); setError(""); document.getElementById("goal-description")?.focus(); }}>New goal</Button>}
            </div>
            {goals.length === 0 ? <p className="mt-3 text-sm text-slate">Your talks will appear here when you save them.</p> : (
              <ul className="mt-3 divide-y divide-ink-line">
                {goals.map((goal) => (
                  <li key={goal.id} className="flex items-center gap-3 py-3">
                    <span className="min-w-0 flex-1 break-words text-sm">{goal.topic}</span>
                    <button type="button" className="sf-chip shrink-0" aria-label={`Edit ${goal.topic}`} onClick={() => loadGoal(goal)} disabled={pending || dictation.listening}><Pencil size={14} /> Edit</button>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-4 text-xs text-slate-dim">Goals are saved to your account on this browser.</p>
          </section>
        </aside>
      </div>
    </main>
  );
}
