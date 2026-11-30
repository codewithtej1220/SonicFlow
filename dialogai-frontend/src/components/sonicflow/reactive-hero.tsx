"use client";

import type { PointerEvent, ReactNode } from "react";

export function ReactiveHero({ children }: { children: ReactNode }) {
  function moveLight(event: PointerEvent<HTMLElement>) {
    if (event.pointerType === "touch") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--pointer-x", `${event.clientX - bounds.left}px`);
    event.currentTarget.style.setProperty("--pointer-y", `${event.clientY - bounds.top}px`);
  }

  return <section className="sf-hero-band" onPointerMove={moveLight}>{children}</section>;
}
