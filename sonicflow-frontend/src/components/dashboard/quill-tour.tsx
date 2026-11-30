"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { ArrowRight, X } from "lucide-react";
import { Quill } from "@/components/sonicflow/quill";
import { Button } from "@/components/ui/button";

const stops = [
  { target: "practice", title: "Practice", text: "This brings you back to your dashboard, where you can choose what to practise." },
  { target: "goals", title: "Goals", text: "Type or dictate what you’re preparing for, then save it or start a run." },
  { target: "progress", title: "Progress", text: "See past results, speaking trends, XP, and the stages you’ve unlocked with Quill." },
  { target: "admin", title: "Admin", text: "Administrators can view account and session activity here." },
  { target: "theme", title: "Theme", text: "Switch between light and dark themes whenever you like." },
  { target: "logout", title: "Log out", text: "Sign out here when you’re done, especially on a shared device." },
  { target: "start", title: "Start a practice", text: "Start with a topic of your own, such as a seminar or an interview answer." },
  { target: "swap", title: "Swap prompt", text: "Want a different one-minute topic? Pick another prompt here." },
  { target: "challenge", title: "Start challenge", text: "Try a one-minute practice run using the prompt on this card." },
  { target: "scenario", title: "Practise this", text: "Scenario cards open a run with a prompt and coaching tailored to that situation." },
  { target: "history", title: "Recent sessions", text: "Open a finished run from here to review feedback and download its report." },
];

type Stop = (typeof stops)[number];

function findTarget(stop: Stop) {
  return document.querySelector<HTMLElement>(`[data-quill-tour="${stop.target}"]`);
}

export function QuillTour({ userId, autoStart, stage, prominent }: {
  userId: string;
  autoStart: boolean;
  stage: number;
  prominent: boolean;
}) {
  const key = `sonicflow-quill-tour:${userId}`;
  const [available, setAvailable] = useState<Stop[]>([]);
  const [index, setIndex] = useState(0);
  const openedAutomatically = useRef(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const stop = available[index];

  const begin = useCallback(() => {
    setAvailable(stops.filter(findTarget));
    setIndex(0);
  }, []);

  useEffect(() => {
    if (!autoStart || openedAutomatically.current) return;
    openedAutomatically.current = true;
    try {
      if (!localStorage.getItem(key)) begin();
    } catch {
      // The manual tour remains available when browser storage is blocked.
    }
  }, [autoStart, begin, key]);

  function remember() {
    try { localStorage.setItem(key, "seen"); } catch {}
  }

  function close() {
    remember();
    setAvailable([]);
    launcher.current?.focus();
  }

  useEffect(() => {
    if (!stop) return;
    const target = findTarget(stop);
    if (target) {
      target.dataset.quillTourCurrent = "";
      target.scrollIntoView({ block: "center", behavior: "instant" });
    }
    heading.current?.focus({ preventScroll: true });
    return () => { target?.removeAttribute("data-quill-tour-current"); };
  }, [stop]);

  return (
    <>
      <Button ref={launcher} variant={prominent ? "default" : "outline"} onClick={begin}>Take the Quill tour</Button>
      {stop && createPortal(
        <section aria-label="Quill dashboard tour" data-quill-tour-panel className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-lg rounded-3xl border border-signal-dim bg-ink-raised p-4 shadow-xl sm:bottom-6 sm:p-5"
          onKeyDown={(event) => { if (event.key === "Escape") close(); }}>
          <div className="flex items-start gap-3">
            <Quill stage={stage} className="w-14 shrink-0 sm:w-20" />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-slate">Dashboard tour · {index + 1} of {available.length}</p>
              <h2 ref={heading} tabIndex={-1} className="mt-1 text-lg">{stop.title}</h2>
              <p className="mt-1 text-sm text-slate">{stop.text}</p>
            </div>
            <Button variant="ghost" size="sm" className="size-9 shrink-0 px-0" aria-label="Skip dashboard tour" onClick={close}><X size={18} /></Button>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
            {index > 0 && <Button variant="ghost" size="sm" onClick={() => setIndex(index - 1)}>Back</Button>}
            <Button asChild size="sm" variant={index < available.length - 1 ? "outline" : "default"}>
              <Link href="/demo" onClick={remember}>Try a sample run <ArrowRight size={14} /></Link>
            </Button>
            {index < available.length - 1 && <Button size="sm" onClick={() => setIndex(index + 1)}>Next</Button>}
          </div>
        </section>,
        document.body
      )}
    </>
  );
}
