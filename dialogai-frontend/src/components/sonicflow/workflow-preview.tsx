"use client";

import { useId, useState } from "react";
import { ArrowUpRight, Mic, Sparkles, Target } from "lucide-react";
import { DotField } from "@/components/sonicflow/identity";
import { scenarioXp } from "@/lib/scenarios";

const steps = [
  { icon: Target, label: "Set a goal", title: "Say it in words you know.", text: "Say what you want to practise in any language Wispr Flow supports, or type a goal in your own words." },
  { icon: Mic, label: "Try it in English", title: "Start with one sentence.", text: "Say the first sentence of your talk at your own pace. Use the transcript to spot where you might pause." },
  { icon: Sparkles, label: "Learn and try again", title: "Use one tip from Quill.", text: "Take one small suggestion from Quill. Try the same talk again and compare what changed." },
];

const audioPeaks = [14, 22, 18, 34, 26, 52, 32, 44, 59, 21, 29, 43, 58, 39, 53, 24, 17, 28, 16, 10];

export function WorkflowPreview() {
  const [active, setActive] = useState(0);
  const id = useId();
  const step = steps[active];

  return (
    <div className="sf-workflow mt-8 grid items-stretch gap-4 md:grid-cols-[minmax(240px,.79fr)_minmax(0,1.21fr)]">
      <ol className="grid gap-2.5" aria-label="Practice steps">
        {steps.map(({ icon: Icon, label, title }, index) => (
          <li key={label}>
            <button type="button" className="sf-workflow-step flex w-full items-center gap-3 px-3.5 py-3 text-left sm:px-4" aria-pressed={index === active} aria-controls={id} onClick={() => setActive(index)}>
              <span className="sf-step-icon grid size-10 shrink-0 place-items-center rounded-xl"><Icon size={18} aria-hidden /></span>
              <span className="min-w-0 flex-1">
                <span className="sf-heading block text-base">{label}</span>
                <span className="mt-0.5 block text-xs leading-relaxed text-slate">{title}</span>
              </span>
              <ArrowUpRight className="sf-step-arrow shrink-0" size={17} aria-hidden />
            </button>
          </li>
        ))}
      </ol>
      <div id={id} className="sf-workflow-preview relative min-w-0 overflow-hidden p-4 sm:p-6" data-step={active} aria-live="polite">
        <DotField className="right-3 top-3 h-8 w-14 sm:w-24" />
        <div key={step.label} className="sf-sample relative">
          <p className="sf-kicker">Example · {step.label}</p>
          <p className="mt-2 max-w-lg text-sm leading-relaxed text-slate">{step.text}</p>
          {active === 0 && (
            <div className="sf-example-box mt-4 p-4">
              <p className="text-xs font-semibold text-slate">A learner’s goal in Hinglish</p>
              <p lang="hi-Latn" className="mt-2 font-medium leading-relaxed">“Friday ko mera seminar hai, solar energy pe, five minutes.”</p>
              <p className="mt-3 text-xs text-slate">Check the topic and time for your practice goal.</p>
              <div className="mt-2 flex flex-wrap gap-2 text-xs">
                {["Solar energy", "5 minutes", "Friday"].map((value) => <span key={value} className="sf-example-tag">{value}</span>)}
              </div>
            </div>
          )}
          {active === 1 && (
            <div className="sf-example-box mt-4 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="sf-heading text-xs">Live transcript</span>
                <span className="sf-example-tag text-xs">136 words/min</span>
              </div>
              <p className="mt-2 text-sm">“<mark className="sf-sample-filler">Um</mark>, today I’ll talk about solar energy.”</p>
              <div className="sf-sample-wave mt-2 flex h-9 items-center gap-1.5" aria-hidden="true">
                {audioPeaks.map((height, index) => <span key={index} style={{ height: `${height + 16}%`, animationDelay: `${index * 22}ms` }} />)}
              </div>
            </div>
          )}
          {active === 2 && (
            <div className="sf-example-box mt-4 grid grid-cols-[1fr_auto] items-center gap-3 p-4">
              <div>
                <p className="text-xs text-slate">Fillers per minute</p>
                <p className="sf-heading mt-1 text-2xl">5.2 <span className="text-signal">→</span> 3.4</p>
              </div>
              <svg viewBox="0 0 96 43" className="w-20 text-signal sm:w-24" fill="none" aria-hidden="true">
                <path d="M2 9h92M2 22h92M2 35h92" stroke="currentColor" strokeOpacity=".22" strokeDasharray="2 4" />
                <path className="sf-sample-plot" d="m4 7 29 14 27 1 30 14" pathLength="1" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <div className="col-span-2 border-t border-ink-line pt-2.5">
                <p className="text-xs font-semibold text-slate">Quill’s tip in Hinglish</p>
                <p lang="hi-Latn" className="mt-1 text-sm font-medium">Har point ke baad thoda ruk jao.</p>
                <p className="mt-1 text-sm text-slate">Pause briefly after each point.</p>
                <p className="mt-2 text-xs font-semibold text-signal">+{scenarioXp("presentation_practice")} XP for this analysed run</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
