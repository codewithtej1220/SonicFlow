"use client";

import { useEffect, useRef, useState } from "react";

interface Recognition extends EventTarget {
  lang: string;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export function useDictation(onText: (text: string) => void, language: string) {
  const active = useRef<Recognition | null>(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => () => {
    const recognition = active.current;
    if (recognition) {
      recognition.onend = recognition.onresult = recognition.onerror = null;
      recognition.abort();
      active.current = null;
    }
  }, []);

  function toggle() {
    if (active.current) {
      active.current.stop();
      return;
    }
    setError("");
    const browser = window as Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const SpeechRecognition = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setError("Voice input isn’t available in this browser. You can type or dictate into the text box with your device.");
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = language;
    recognition.onresult = (event) => {
      const text = Array.from(event.results, (result) => result[0]?.transcript ?? "").join(" ").trim();
      if (text) onText(text);
    };
    recognition.onerror = () => setError("Quill couldn’t pick that up. Check microphone access, try again, or type your goal.");
    recognition.onend = () => {
      active.current = null;
      setListening(false);
    };

    try {
      recognition.start();
      active.current = recognition;
      setListening(true);
    } catch {
      setError("The microphone couldn’t start. Try again or type your goal.");
    }
  }

  return { error, listening, toggle };
}
