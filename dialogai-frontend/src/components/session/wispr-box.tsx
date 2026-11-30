"use client";

import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import type { CoachLanguage } from "@/lib/coach-language";

export type Transcriber = "wispr" | "shruti";

/** Choose what writes the transcript, with the Wispr Flow settings that keep Hindi and fillers. */
export function TranscriberChoice({ value, onChange, language }: { value: Transcriber; onChange: (value: Transcriber) => void; language: CoachLanguage }) {
  const tr = (en: string, hi: string) => (language === "hi" ? hi : en);
  const options: { id: Transcriber; title: string; text: string }[] = [
    { id: "wispr", title: tr("Wispr Flow (recommended)", "Wispr Flow (बेहतर विकल्प)"), text: tr("Needs the Wispr Flow app and internet. Shruti takes over if its text is missing or clearly incomplete.", "इसके लिए Wispr Flow ऐप और इंटरनेट चाहिए। टेक्स्ट न मिले या साफ़ तौर पर अधूरा हो, तो Shruti काम करेगा।") },
    { id: "shruti", title: tr("Shruti (offline)", "Shruti (ऑफ़लाइन)"), text: tr("Runs inside SonicFlow. Nothing to set up.", "SonicFlow के अंदर चलता है। कोई सेटिंग नहीं चाहिए।") },
  ];
  return (
    <fieldset lang={language}>
      <legend className="text-sm font-semibold">{tr("Who writes your transcript?", "आपकी बात कौन लिखे?")}</legend>
      <div className="mt-2 grid gap-2">
        {options.map((option) => (
          <label key={option.id} className={`flex cursor-pointer gap-3 rounded-2xl border p-3 text-sm ${value === option.id ? "border-signal bg-signal/8" : "border-ink-line"}`}>
            <input type="radio" name="transcriber" className="mt-1" checked={value === option.id} onChange={() => onChange(option.id)} />
            <span><span className="font-semibold">{option.title}</span><span className="mt-0.5 block text-xs text-slate">{option.text}</span></span>
          </label>
        ))}
      </div>
      {value === "wispr" && (
        <div className="mt-3 text-xs leading-relaxed text-slate">
          <p className="font-semibold text-paper">{tr("Set this once in Wispr Flow:", "Wispr Flow में एक बार यह सेट करें:")}</p>
          <ul className="mt-1 list-disc space-y-1 pl-4">
            <li>{tr("In Settings → General → Languages, turn Auto-detect off and choose Hinglish. This writes Hindi in English letters.", "Settings → General → Languages में Auto-detect बंद करें और Hinglish चुनें। इससे हिंदी के शब्द अंग्रेज़ी अक्षरों में लिखे जाते हैं।")}</li>
            <li>{tr("In Style → Auto cleanup, choose None, or your fillers will be removed before they’re counted.", "Style → Auto cleanup में None चुनें, नहीं तो फ़िलर गिने जाने से पहले ही हट जाएंगे।")}</li>
          </ul>
        </div>
      )}
    </fieldset>
  );
}

/** Wispr Flow types into this box. It stays mounted while finishing, so text that arrives late isn't lost. */
export function WisprBox({ value, onChange, step, language, onAnalyse, onUseShruti }: {
  value: string;
  onChange: (value: string) => void;
  step: "recording" | "confirm" | "busy";
  language: CoachLanguage;
  onAnalyse: () => void;
  onUseShruti: () => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const tr = (en: string, hi: string) => (language === "hi" ? hi : en);

  useEffect(() => {
    if (step !== "busy") box.current?.focus({ preventScroll: step === "recording" });
  }, [step]);

  return (
    <section className={`sf-panel px-5 py-4 ${step === "confirm" ? "order-first" : ""}`} lang={language}>
      <label htmlFor="wispr-text" className="font-display text-2xl">{step === "confirm" ? tr("Your words from Wispr Flow", "Wispr Flow से आपकी बात") : "Wispr Flow"}</label>
      <p id="wispr-help" className="mt-1 text-sm text-slate" role="status">
        {step === "confirm"
          ? tr("Stop Wispr Flow if it’s still listening. When your words appear here, select Analyse.", "अगर Wispr Flow अब भी सुन रहा है, तो उसे बंद करें। यहां आपकी बात दिखने पर ‘विश्लेषण करें’ चुनें।")
          : tr("Click in this box, start Wispr Flow in hands-free mode and speak. Your words appear when you stop it.", "इस बॉक्स में क्लिक करें, Wispr Flow को हैंड्स-फ़्री मोड में शुरू करें और बोलें। इसे बंद करने पर आपकी बात यहां दिखेगी।")}
      </p>
      <textarea ref={box} id="wispr-text" aria-describedby="wispr-help" className="sf-field mt-3 min-h-24 resize-y" rows={step === "confirm" ? 8 : 3}
        value={value} maxLength={100000} onChange={(event) => onChange(event.target.value)} />
      {step === "confirm" && (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button type="button" onClick={onAnalyse} disabled={!value.trim()}>{tr("Analyse", "विश्लेषण करें")}</Button>
          <Button type="button" variant="outline" onClick={onUseShruti}>{tr("Use Shruti instead", "Shruti का इस्तेमाल करें")}</Button>
        </div>
      )}
    </section>
  );
}
