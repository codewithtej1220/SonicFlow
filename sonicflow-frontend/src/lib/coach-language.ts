import { useCallback, useEffect, useState } from "react";

export type CoachLanguage = "en" | "hi";

const KEY = "sonicflow-coach-language";

/** Quill's language, remembered so practice and results use the same one. */
export function useCoachLanguage(): [CoachLanguage, (language: CoachLanguage) => void] {
  const [language, setLanguage] = useState<CoachLanguage>("en");

  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === "hi") setLanguage("hi");
    } catch {}
  }, []);

  const save = useCallback((next: CoachLanguage) => {
    setLanguage(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {}
  }, []);

  return [language, save];
}
