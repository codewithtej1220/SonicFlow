"use client";

/**
 * Live transcript + filler/pace tracking via the browser's Web Speech API.
 *
 * Supported in Chrome and Edge (which send audio to their cloud speech
 * service — the UI says so). Elsewhere `supported` is false and the session
 * still works; fillers are then counted only in the post-session analysis.
 *
 * Note: browser recognisers usually drop "um"/"uh", so live counts focus on
 * verbal fillers ("like", "you know", "basically"…). Whisper, primed to keep
 * disfluencies, catches the vocal ones after the session.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { detectDisfluencies, isFillerKind, type Disfluency } from "@/lib/filler-detector";

export interface Utterance {
  id: number;
  text: string;
  t: number;
  marks: Disfluency[];
}

export interface FillerHit {
  word: string;
  kind: Disfluency["kind"];
  t: number;
}

export interface LiveSpeechState {
  supported: boolean;
  listening: boolean;
  error: string | null;
  utterances: Utterance[];
  interim: string;
  wordCount: number;
  fillers: FillerHit[];
  hedges: FillerHit[];
  fillerBreakdown: Record<string, number>;
  /** Rolling words per minute over the last 12 s (0 until enough data). */
  wpm: number;
  start: (getElapsed: () => number) => void;
  stop: () => void;
  reset: () => void;
  /** Instantaneous snapshot for the live coach. */
  read: () => { wpm: number; fillers: FillerHit[]; hedges: FillerHit[]; lastWordAt: number };
}

const WPM_WINDOW = 12;
const WPM_REFRESH_MS = 500;

function updateWordTimes(previous: number[], count: number, end: number): number[] {
  const retained = previous.slice(0, count);
  const added = count - retained.length;
  const start = Math.max(retained.at(-1) ?? 0, end - Math.min(added / 2.5, 8));
  return [...retained, ...Array.from({ length: added }, (_, i) => start + ((end - start) * (i + 1)) / added)];
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyRecognition = any;

function getRecognitionCtor(): (new () => AnyRecognition) | null {
  if (typeof window === "undefined") return null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const w = window as any;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function useLiveSpeech(): LiveSpeechState {
  const [supported, setSupported] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [utterances, setUtterances] = useState<Utterance[]>([]);
  const [interim, setInterim] = useState("");
  const [wordCount, setWordCount] = useState(0);
  const [fillers, setFillers] = useState<FillerHit[]>([]);
  const [hedges, setHedges] = useState<FillerHit[]>([]);
  const [wpm, setWpm] = useState(0);

  const recRef = useRef<AnyRecognition>(null);
  const wantRef = useRef(false);
  const getElapsedRef = useRef<() => number>(() => 0);
  const wordTimes = useRef<number[]>([]);
  const interimWordTimes = useRef<number[]>([]);
  const fillersRef = useRef<FillerHit[]>([]);
  const hedgesRef = useRef<FillerHit[]>([]);
  const wpmRef = useRef(0);
  const idRef = useRef(0);
  const wpmTimer = useRef(0);

  useEffect(() => setSupported(getRecognitionCtor() !== null), []);

  const computeWpm = useCallback(() => {
    const now = getElapsedRef.current();
    const span = Math.min(WPM_WINDOW, now);
    if (span < 8) return 0;
    const cutoff = now - span;
    const recent = wordTimes.current.filter((t) => t >= cutoff).length
      + interimWordTimes.current.filter((t) => t >= cutoff).length;
    return Math.round((recent / span) * 60);
  }, []);

  const handleFinal = useCallback((text: string, provisionalTimes: number[]) => {
    const clean = text.trim();
    if (!clean) return;
    const t = getElapsedRef.current();
    const words = clean.split(/\s+/);
    wordTimes.current.push(...updateWordTimes(provisionalTimes, words.length, t));

    const marks = detectDisfluencies(clean);
    const newFillers = marks.filter((m) => isFillerKind(m.kind)).map((m) => ({ word: m.word, kind: m.kind, t }));
    const newHedges = marks.filter((m) => m.kind === "hedge").map((m) => ({ word: m.word, kind: m.kind, t }));
    fillersRef.current = [...fillersRef.current, ...newFillers];
    hedgesRef.current = [...hedgesRef.current, ...newHedges];

    setUtterances((prev) => [...prev.slice(-60), { id: ++idRef.current, text: clean, t, marks }]);
    setWordCount(wordTimes.current.length);
    if (newFillers.length) setFillers(fillersRef.current);
    if (newHedges.length) setHedges(hedgesRef.current);
  }, []);

  const start = useCallback((getElapsed: () => number) => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) return;
    getElapsedRef.current = getElapsed;
    wantRef.current = true;

    const rec: AnyRecognition = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = navigator.language || "en-US";
    rec.maxAlternatives = 1;

    rec.onresult = (event: AnyRecognition) => {
      const interimParts = [];
      let provisionalTimes = interimWordTimes.current;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) {
          handleFinal(res[0].transcript, provisionalTimes);
          provisionalTimes = [];
        } else {
          interimParts.push(res[0].transcript);
        }
      }
      const pending = interimParts.join(" ").trim();
      interimWordTimes.current = updateWordTimes(provisionalTimes, pending ? pending.split(/\s+/).length : 0, getElapsedRef.current());
      setInterim(pending);
    };
    rec.onerror = (event: AnyRecognition) => {
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        wantRef.current = false;
        setError("Live transcript is blocked by the browser. Your recording is still analysed after the session.");
      } else if (event.error === "network") {
        setError("Live transcript lost its connection; retrying…");
      }
    };
    rec.onend = () => {
      interimWordTimes.current = [];
      // Chrome ends continuous recognition after silence or ~60 s; keep it alive.
      if (wantRef.current) {
        try { rec.start(); } catch { /* already starting */ }
      } else {
        setListening(false);
      }
    };

    try {
      rec.start();
      recRef.current = rec;
      setListening(true);
      setError(null);
    } catch (err) {
      console.warn("Speech recognition failed to start:", err);
    }

    window.clearInterval(wpmTimer.current);
    wpmTimer.current = window.setInterval(() => {
      wpmRef.current = computeWpm();
      setWpm(wpmRef.current);
    }, WPM_REFRESH_MS);
  }, [computeWpm, handleFinal]);

  const stop = useCallback(() => {
    wantRef.current = false;
    window.clearInterval(wpmTimer.current);
    try { recRef.current?.stop(); } catch { /* not running */ }
    recRef.current = null;
    interimWordTimes.current = [];
    setListening(false);
    setInterim("");
  }, []);

  const reset = useCallback(() => {
    wordTimes.current = [];
    interimWordTimes.current = [];
    fillersRef.current = [];
    hedgesRef.current = [];
    wpmRef.current = 0;
    setUtterances([]);
    setFillers([]);
    setHedges([]);
    setWordCount(0);
    setWpm(0);
  }, []);

  useEffect(() => () => {
    wantRef.current = false;
    window.clearInterval(wpmTimer.current);
    try { recRef.current?.abort?.(); } catch { /* ignore */ }
  }, []);

  const read = useCallback(() => ({
    wpm: wpmRef.current,
    fillers: fillersRef.current,
    hedges: hedgesRef.current,
    lastWordAt: wordTimes.current.length ? wordTimes.current[wordTimes.current.length - 1] : -1,
  }), []);

  const fillerBreakdown = fillers.reduce<Record<string, number>>((acc, f) => {
    acc[f.word] = (acc[f.word] ?? 0) + 1;
    return acc;
  }, {});

  return {
    supported, listening, error, utterances, interim, wordCount, fillers, hedges, fillerBreakdown, wpm,
    start, stop, reset, read,
  };
}
