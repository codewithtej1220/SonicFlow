"use client";

import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";

export function ThemeToggle() {
  const [light, setLight] = useState(false);
  useEffect(() => setLight(document.documentElement.dataset.theme === "light"), []);

  function toggle() {
    const theme = light ? "dark" : "light";
    document.documentElement.dataset.theme = theme;
    try { localStorage.setItem("sonicflow-theme", theme); } catch {}
    setLight(!light);
  }

  return <button type="button" data-quill-tour="theme" onClick={toggle} className="grid size-10 place-items-center rounded-full border border-ink-line text-paper hover:bg-ink-raised" aria-label={light ? "Switch to dark theme" : "Switch to light theme"} title={light ? "Dark theme" : "Light theme"}>{light ? <Moon size={17} /> : <Sun size={17} />}</button>;
}
