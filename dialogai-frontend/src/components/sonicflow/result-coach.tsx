"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, RotateCcw, Volume2, Zap } from "lucide-react";
import { AccountQuill } from "@/components/sonicflow/account-quill";
import { QuillStage } from "@/components/sonicflow/identity";
import { badgeDetails } from "@/components/sonicflow/rewards";
import { Button } from "@/components/ui/button";
import { coachApi, type CoachFeedback, type CorrectedTranscript, type TranscriptComparison } from "@/lib/api";
import { useCoachLanguage, type CoachLanguage } from "@/lib/coach-language";
import { readJournal, startPractice, type PracticeContext } from "@/lib/practice";
import type { ScenarioType, SessionInsights } from "@/lib/types";
import { cn } from "@/lib/utils";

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

export function ResultCoach({ sessionId, userId, context, raw, fillers, pace, slips, source, xp }: {
  sessionId: string;
  userId?: string;
  context?: PracticeContext;
  raw: string;
  fillers?: number;
  pace?: number;
  slips?: number;
  source?: SessionInsights["transcript_source"];
  xp: number;
}) {
  const [language, setLanguage] = useCoachLanguage();
  const tr = (en: string, hi: string) => (language === "hi" ? hi : en);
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
      setSpeechNotice(tr("Audio playback isn’t available in this browser.", "इस ब्राउज़र में ऑडियो नहीं चल सकता।"));
      return;
    }
    const available = window.speechSynthesis.getVoices();
    const voice = available.find((entry) => entry.lang === (language === "hi" ? "hi-IN" : "en-IN"))
      ?? available.find((entry) => entry.lang.startsWith(language));
    if (language === "hi" && !voice) {
      setSpeechNotice("इस डिवाइस पर हिंदी आवाज़ उपलब्ध नहीं है। आप टिप यहां पढ़ सकते हैं।");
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

  const tip = feedback?.fix_text || (failed ? tr("Your detailed results are ready below. Quill’s tip couldn’t load just now.", "आपके नतीजे नीचे तैयार हैं। क्विल की टिप अभी नहीं दिख पा रही।") : feedback ? tr("Take a moment to look over your results and pick one thing to try again.", "अपने नतीजे देखें और अगली बार सुधारने के लिए एक चीज़ चुनें।") : tr("Finding one thing to try next…", "अगली बार के लिए एक टिप ढूंढ रहे हैं…"));
  const earned = feedback?.badges ?? [];

  return (
    <div lang={language} className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
      <QuillStage className="grid min-h-65 grid-cols-[32%_minmax(0,1fr)] items-center gap-2 p-4 sm:grid-cols-[36%_minmax(0,1fr)] sm:p-6">
        <AccountQuill className="w-full" />
        <div className="min-w-0">
          <div className="sf-bubble p-3 text-sm leading-relaxed sm:p-4">
            <h2 className="sf-handwritten text-3xl leading-none">{tr("Quill says", "क्विल कहता है")}</h2>
            <p className="mt-2">{tip}</p>
            {feedback?.try_sentence && <p className="mt-2 text-slate">{language === "hi" ? feedback.try_sentence : `“${feedback.try_sentence}”`}</p>}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <select aria-label={tr("Coaching language", "क्विल की भाषा")} value={language} onChange={(event) => setLanguage(event.target.value as CoachLanguage)} className="sf-chip bg-ink">
              <option value="en">English</option><option value="hi">हिन्दी</option>
            </select>
            {feedback?.fix_text && <Button variant="outline" size="sm" type="button" onClick={() => speak([feedback.fix_text, feedback.try_sentence].filter(Boolean).join(" "))}><Volume2 size={16} /> {tr("Hear tip", "टिप सुनें")}</Button>}
          </div>
          {speechNotice && <p className="mt-2 text-xs text-slate" role="status">{speechNotice}</p>}
        </div>
      </QuillStage>

      <section className="sf-panel p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-3xl">{tr("This attempt", "यह अभ्यास")}</h2>
          {xp > 0 && <p className="inline-flex items-center gap-1.5 rounded-full border border-ink-line px-3 py-1 text-sm font-semibold text-signal"><Zap size={14} aria-hidden /> +{xp} {tr("XP earned", "XP मिले")}</p>}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-ink-line bg-ink px-3 py-3"><span className="block text-xs text-slate">{tr("Fillers / min", "फ़िलर / मिनट")}</span><p className="mt-1 font-display text-3xl">{previous != null && fillers != null ? `${previous.toFixed(1)} → ${fillers.toFixed(1)}` : fillers?.toFixed(1) ?? "—"}</p></div>
          <div className="rounded-2xl border border-ink-line bg-ink px-3 py-3"><span className="block text-xs text-slate">{tr("Speaking pace", "बोलने की रफ़्तार")}</span><p className="mt-1 font-display text-3xl">{pace != null ? `${Math.round(pace)} ${tr("wpm", "शब्द/मिनट")}` : "—"}</p></div>
          {slips != null && <div className="col-span-2 rounded-2xl border border-ink-line bg-ink px-3 py-3"><span className="block text-xs text-slate">{tr("Hindi slips", "बीच में हिंदी आई")}</span><p className="mt-1 font-display text-3xl">{language === "hi" ? `${slips} बार` : slips}</p></div>}
        </div>
        {earned.length > 0 && <ul className="mt-4 flex flex-wrap gap-2" aria-label={tr("Badges earned this attempt", "इस अभ्यास में मिले बैज")}>{earned.map((badge) => <li key={badge} className="sf-chip text-pulse"><Check size={14} aria-hidden /> {(language === "hi" ? badgeTitlesHi[badge] : badgeDetails[badge]?.title) ?? badge}</li>)}</ul>}
        {context?.goal?.focus && <p className="mt-4 break-words text-sm text-slate">{tr("Your focus", "आपका फ़ोकस")} · {context.goal.focus}</p>}
        {feedback?.structure && Object.values(feedback.structure).some((value) => value != null) && (
          <div className="mt-4 border-t border-ink-line pt-3 text-sm"><h3 className="font-semibold">{tr("Talk structure", "बात की बनावट")}</h3><ul className="mt-2 grid gap-1 text-slate">
            {feedback.structure.points_up_front != null && <li>{feedback.structure.points_up_front ? "✓" : "○"} {tr("Main points up front", "मुख्य पॉइंट शुरू में बताए")}</li>}
            {feedback.structure.summary != null && <li>{feedback.structure.summary ? "✓" : "○"} {tr("Closing summary", "अंत में बात का सार बताया")}</li>}
          </ul></div>
        )}
      </section>

      {!!feedback?.bridges?.length && (
        <section className="sf-panel p-5 sm:p-6 lg:col-span-2">
          <h2 className="font-display text-3xl">{tr("Try it in English", "इसे अंग्रेज़ी में कहें")}</h2>
          <p className="mt-1 text-sm text-slate">{tr("You switched to Hindi in these lines, which lowers your Clarity score. Try them out loud in English.", "इन लाइनों में आपने हिंदी बोली, इसलिए आपका क्लैरिटी स्कोर कम हुआ। इन्हें अंग्रेज़ी में ज़ोर से बोलकर देखें।")}</p>
          {!feedback.keys.llm && feedback.bridges.some((bridge) => !bridge.english) && (
            <p className="mt-1 text-xs text-slate-dim">{tr("OPENAI_API_KEY not set, so full English versions are off. Use the word hints, where shown, to build each line yourself.", "AI की कुंजी सेट नहीं है, इसलिए पूरे अंग्रेज़ी वाक्य नहीं दिखेंगे। जहां शब्दों के अर्थ दिए हैं, उनकी मदद से वाक्य खुद बनाएं।")}</p>
          )}
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {feedback.bridges.map((bridge, index) => {
              const hints = Object.entries(bridge.hints).map(([word, meaning]) => `${word} → ${meaning}`).join(" · ");
              return <li key={index} className="rounded-2xl border border-ink-line bg-ink p-3 text-sm"><p className="break-words text-slate">{bridge.original}</p>{(bridge.english || hints) && <p className="mt-1 break-words">{bridge.english ?? hints}</p>}</li>;
            })}
          </ul>
        </section>
      )}
      {raw && <SaidVsMeant sessionId={sessionId} topic={context?.goal?.topic} raw={raw} source={source} language={language} />}
    </div>
  );
}

const badgeTitlesHi: Record<string, string> = {
  filler_fighter: "फ़िलर पर काबू",
  steady_pace: "सही रफ़्तार",
  eye_contact_ace: "बढ़िया आई कॉन्टैक्ट",
  comeback: "ज़बरदस्त सुधार",
};

type ChangeKind = TranscriptComparison["parts"][number]["kind"];

const changeStyles: Partial<Record<ChangeKind, { label: Record<CoachLanguage, string>; className: string }>> = {
  filler: { label: { en: "Filler", hi: "फ़िलर" }, className: "rounded bg-flag/15 px-0.5 text-flag" },
  removed: { label: { en: "Removed", hi: "हटाया गया" }, className: "rounded bg-slate/15 px-0.5 text-slate line-through" },
  changed: { label: { en: "Changed", hi: "बदला गया" }, className: "rounded bg-signal/15 px-0.5 text-signal" },
  added: { label: { en: "Added", hi: "जोड़ा गया" }, className: "rounded bg-pulse/15 px-0.5 text-pulse" },
  punctuation: { label: { en: "Capitals or punctuation", hi: "बड़े अक्षर या विराम चिह्न" }, className: "underline decoration-dotted underline-offset-4" },
};

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const countWords = (texts: string[]) => texts.join(" ").split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;

type CountLabel = (parts: TranscriptComparison["parts"]) => string;

const countLabels: Partial<Record<ChangeKind, Record<CoachLanguage, CountLabel>>> = {
  filler: { en: (parts) => plural(parts.length, "filler"), hi: (parts) => `फ़िलर: ${parts.length}` },
  removed: { en: (parts) => `${plural(countWords(parts.map((part) => part.said)), "word")} removed`, hi: (parts) => `हटाए गए शब्द: ${countWords(parts.map((part) => part.said))}` },
  changed: { en: (parts) => plural(parts.length, "wording change"), hi: (parts) => `शब्दों में बदलाव: ${parts.length}` },
  added: { en: (parts) => `${plural(countWords(parts.map((part) => part.meant)), "word")} added`, hi: (parts) => `जोड़े गए शब्द: ${countWords(parts.map((part) => part.meant))}` },
  punctuation: { en: (parts) => plural(parts.length, "capital or punctuation change"), hi: (parts) => `बड़े अक्षर या विराम चिह्न के बदलाव: ${parts.length}` },
};

function ChangeRow({ part, language }: { part: TranscriptComparison["parts"][number]; language: CoachLanguage }) {
  const tr = (en: string, hi: string) => (language === "hi" ? hi : en);
  const said = part.said.trim();
  const meant = part.meant.trim();
  return (
    <li className="grid gap-x-3 gap-y-0.5 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <span className="text-xs text-slate">{changeStyles[part.kind]?.label[language]}</span>
      <span className="min-w-0 break-words">
        {part.kind === "filler" && said === meant ? <>{said} <span className="text-slate">({tr("left in", "रखा गया")})</span></>
          : !meant ? <>{said} <span className="text-slate">({tr("removed", "हटाया गया")})</span></>
          : !said ? meant
          : <>{said} <span aria-hidden>→</span><span className="sr-only">{tr("became", "से बदलकर")}</span> {meant}</>}
      </span>
    </li>
  );
}

function MarkedText({ parts, side, label, language }: { parts: TranscriptComparison["parts"]; side: "said" | "meant"; label: string; language: CoachLanguage }) {
  return (
    <p className="max-h-80 min-h-48 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-ink-line bg-ink p-3 text-sm leading-relaxed" tabIndex={0} aria-label={label}>
      {parts.map((part, index) => {
        const text = part[side];
        // A filler is only marked where it was said.
        const style = side === "meant" && part.kind === "filler" ? undefined : changeStyles[part.kind];
        if (!text || !style) return <span key={index}>{text}</span>;
        const words = text.trimEnd();
        const Tag = side === "meant" ? "ins" : part.meant ? "mark" : "del";
        return <span key={index}><Tag title={style.label[language]} className={cn("bg-transparent text-inherit no-underline", style.className)}><span className="sr-only">{style.label[language]}: </span>{words}</Tag>{text.slice(words.length)}</span>;
      })}
    </p>
  );
}

function SaidVsMeant({ sessionId, topic, raw, source, language }: {
  sessionId: string;
  topic?: string;
  raw: string;
  source?: SessionInsights["transcript_source"];
  language: CoachLanguage;
}) {
  const tr = (en: string, hi: string) => (language === "hi" ? hi : en);
  const [opened, setOpened] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [corrected, setCorrected] = useState<CorrectedTranscript>();
  const [loadFailed, setLoadFailed] = useState(false);
  const [clean, setClean] = useState("");
  const [result, setResult] = useState<TranscriptComparison>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"" | "empty" | "failed">("");

  // Corrected only once the section is opened, so an AI call is never made for nothing.
  useEffect(() => {
    if (!opened) return;
    let active = true;
    setLoadFailed(false);
    setCorrected(undefined);
    setResult(undefined);
    setError("");
    coachApi.corrected(sessionId)
      .then((data) => { if (active) { setCorrected(data); setClean(data.text); } })
      .catch(() => { if (active) setLoadFailed(true); });
    return () => { active = false; };
  }, [opened, attempt, sessionId]);

  async function compare(event: React.FormEvent) {
    event.preventDefault();
    if (!clean.trim() || busy) return;
    setError("");
    setBusy(true);
    try {
      const comparison = await coachApi.compare(sessionId, clean.trim(), topic);
      if (!comparison.raw_words) setError("empty");
      else setResult(comparison);
    } catch {
      setError("failed");
    } finally {
      setBusy(false);
    }
  }

  const loading = opened && !corrected && !loadFailed;
  const changes = result?.parts.filter((part) => part.kind !== "same") ?? [];
  const kinds = (Object.keys(changeStyles) as ChangeKind[]).filter((kind) => changes.some((part) => part.kind === kind));

  return (
    <details className="sf-panel p-5 sm:p-6 lg:col-span-2" onToggle={(event) => { if (event.currentTarget.open) setOpened(true); }}>
      <summary className="cursor-pointer font-display text-2xl">{tr("Compare what you said and meant", "आपने क्या कहा और क्या कहना चाहते थे")}</summary>
      <form onSubmit={compare} className="mt-4">
        <p className="text-sm text-slate">{tr("The first box is the transcript of your recording. The second is the same talk, corrected for you. Select Compare to see every change. To adjust the corrected version first, type in the box or use Wispr Flow.", "पहले बॉक्स में आपकी रिकॉर्डिंग का टेक्स्ट है। दूसरे में वही बात सुधारकर लिखी गई है। हर बदलाव देखने के लिए ‘तुलना करें’ चुनें। पहले सुधारा हुआ टेक्स्ट बदलना हो, तो बॉक्स में टाइप करें या Wispr Flow से बोलें।")}</p>
        {source && (
          <p className="mt-1 text-xs text-slate-dim">
            {source === "wispr"
              ? tr("Transcribed by Wispr Flow. If its Auto cleanup wasn’t set to None, some fillers may be missing.", "यह टेक्स्ट Wispr Flow ने लिखा है। अगर उसमें Auto cleanup को None पर नहीं रखा था, तो कुछ फ़िलर छूट सकते हैं।")
              : tr("Transcribed offline by Shruti. Punctuation comes from your pauses.", "यह टेक्स्ट Shruti ने ऑफ़लाइन लिखा है। विराम चिह्न आपके रुकने के हिसाब से लगे हैं।")}
          </p>
        )}
        {corrected?.source === "rules" && (
          <p className="mt-1 text-xs text-slate-dim">
            {tr(
              `${corrected.keys.llm ? "AI correction isn’t available right now" : "OPENAI_API_KEY not set"}, so only fillers, repeats, a/an, capitals and basic punctuation are corrected. Misheard words and other grammar may still need fixing.`,
              `${corrected.keys.llm ? "AI सुधार अभी उपलब्ध नहीं है" : "AI की कुंजी सेट नहीं है"}, इसलिए सिर्फ़ फ़िलर, दोहराए गए शब्द, a/an, बड़े अक्षर और ज़रूरी विराम चिह्न ठीक किए गए हैं। ग़लत सुने गए शब्द और व्याकरण की बाक़ी ग़लतियां शायद खुद ठीक करनी पड़ें।`,
            )}
          </p>
        )}
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="min-w-0"><h3 className="mb-2 text-sm font-semibold">{tr("What you said", "आपने क्या कहा")}</h3>
            {result ? <MarkedText parts={result.parts} side="said" language={language} label={tr("What you said, with changes marked", "आपने क्या कहा, बदलावों के निशान के साथ")} /> : <p className="max-h-80 min-h-48 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-ink-line bg-ink p-3 text-sm leading-relaxed text-slate" tabIndex={0} aria-label={tr("What you said", "आपने क्या कहा")}>{raw}</p>}
          </div>
          <div className="min-w-0"><h3 className="mb-2 text-sm font-semibold" id="what-you-meant">{tr("What you meant", "आप क्या कहना चाहते थे")}</h3>
            {result ? <MarkedText parts={result.parts} side="meant" language={language} label={tr("What you meant, with changes marked", "आप क्या कहना चाहते थे, बदलावों के निशान के साथ")} /> : (
              <textarea className="sf-field min-h-48 w-full resize-y text-sm leading-relaxed" aria-labelledby="what-you-meant" rows={8} value={clean} maxLength={100000} placeholder={loading ? tr("Correcting your words…", "आपकी बात सुधारी जा रही है…") : ""} onChange={(event) => setClean(event.target.value)} disabled={busy || loading} required />
            )}
          </div>
        </div>
        {loadFailed && <div className="mt-3 flex flex-wrap items-center gap-3"><p className="text-sm text-flag" role="alert">{tr("The corrected version couldn’t load.", "सुधारा हुआ टेक्स्ट नहीं दिख पाया।")}</p><Button variant="outline" size="sm" type="button" onClick={() => setAttempt((count) => count + 1)} disabled={busy}>{tr("Try again", "फिर से कोशिश करें")}</Button></div>}
        <div className="mt-4" role="status">
          {result && <>
            <p className="font-semibold">{tr(`${result.gap_percent}% of your spoken words were removed or changed`, `आपके बोले गए ${result.gap_percent}% शब्द हटाए या बदले गए`)}{result.saved ? tr(" · saved to progress", " · प्रोग्रेस में सेव हो गया") : ""}</p>
            {kinds.length > 0
              ? <ul className="mt-2 flex flex-wrap gap-3 text-xs" aria-label={tr("Number of each change", "हर तरह के बदलाव की गिनती")}>{kinds.map((kind) => <li key={kind}><span className={cn(changeStyles[kind]?.className, kind === "removed" && "no-underline")}>{countLabels[kind]?.[language](changes.filter((part) => part.kind === kind))}</span></li>)}</ul>
              : <p className="mt-1 text-sm text-slate">{tr("No changes between the two.", "दोनों टेक्स्ट में कोई अंतर नहीं है।")}</p>}
          </>}
        </div>
        {changes.length > 0 && (
          <div className="mt-4">
            <h3 className="mb-2 text-sm font-semibold" id="change-list">{tr("Every change, in order", "सारे बदलाव, क्रम से")}</h3>
            <ol className="max-h-80 divide-y divide-ink-line overflow-auto rounded-xl border border-ink-line bg-ink px-3 text-sm" tabIndex={0} aria-labelledby="change-list">
              {changes.map((part, index) => <ChangeRow key={index} part={part} language={language} />)}
            </ol>
          </div>
        )}
        {result
          ? <Button key="edit" className="mt-4" variant="outline" type="button" onClick={() => setResult(undefined)}>{tr("Edit what you meant", "सुधारा हुआ टेक्स्ट बदलें")}</Button>
          : <Button key="compare" className="mt-4" type="submit" disabled={busy || loading || !clean.trim()}>{busy ? tr("Comparing…", "तुलना हो रही है…") : tr("Compare", "तुलना करें")}</Button>}
        {error && <p className="mt-3 text-sm text-flag" role="alert">{error === "empty" ? tr("There are no spoken words to compare.", "तुलना करने के लिए कोई बोला गया शब्द नहीं है।") : tr("The comparison couldn’t load. Try again in a moment.", "तुलना नहीं हो पाई। थोड़ी देर में फिर कोशिश करें।")}</p>}
      </form>
    </details>
  );
}
