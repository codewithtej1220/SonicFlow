import { useId } from "react";
import Link from "next/link";

export function Wordmark({ href = "/" }: { href?: string | null }) {
  const name = <>Sonic<span className="sf-wordmark-flow">Flow</span></>;

  return href
    ? <Link href={href} className="sf-wordmark" aria-label="SonicFlow home">{name}</Link>
    : <span className="sf-wordmark">{name}</span>;
}

export function DotField({ className = "" }: { className?: string }) {
  return <span className={`sf-dots pointer-events-none absolute ${className}`} aria-hidden="true" />;
}

export { Quill } from "@/components/sonicflow/quill";

const upperRibbon = "M414 104C493 104 527 69 518 14C511 -21 475 -44 440 -39";
const lowerRibbon = "M-58 279C2 268 54 311 61 375C68 430 108 465 162 465C207 465 241 435 245 404";
const edgeRibbon = "M609 430C564 407 566 359 594 323C616 295 653 284 692 286";

export function QuillStage({ className = "", children }: { className?: string; children: React.ReactNode }) {
  const id = useId();
  const pearl = `url(#${id}-pearl)`;
  return (
    <div className={`sf-stage relative overflow-hidden rounded-[2rem] border border-ink-line ${className}`}>
      <svg viewBox="0 0 600 500" preserveAspectRatio="xMidYMid slice" className="sf-orbits" aria-hidden="true">
        <defs>
          <linearGradient id={`${id}-pearl`} gradientUnits="userSpaceOnUse" x1="25" y1="502" x2="592" y2="27" spreadMethod="reflect">
            <stop offset="0" stopColor="var(--sf-ribbon-deep, #a88cf6)" /><stop offset=".115" stopColor="var(--sf-ribbon-blue, #bfc5ff)" />
            <stop offset=".22" stopColor="var(--sf-ribbon-ice, #b4f0f2)" /><stop offset=".32" stopColor="var(--sf-ribbon-pearl, #f8caee)" />
            <stop offset=".4" stopColor="var(--sf-ribbon-blue, #d4b5fa)" /><stop offset=".54" stopColor="var(--sf-ribbon-ice, #a0dff8)" />
            <stop offset=".66" stopColor="var(--sf-ribbon-pearl, #fbd4ef)" /><stop offset=".75" stopColor="var(--sf-ribbon-deep, #b4a0f4)" />
            <stop offset=".86" stopColor="var(--sf-ribbon-ice, #b5ebf5)" /><stop offset="1" stopColor="var(--sf-ribbon-pearl, #facce9)" />
          </linearGradient>
          <linearGradient id={`${id}-sheen`} gradientTransform="rotate(39 .5 .5)">
            <stop offset="0" stopColor="#fff1f9" stopOpacity="0" />
            <stop offset=".2" stopColor="#fff1f9" stopOpacity=".45" />
            <stop offset=".25" stopColor="#edf9ff" stopOpacity=".06" />
            <stop offset=".45" stopColor="#fff2f9" stopOpacity=".21" />
            <stop offset=".51" stopColor="#f9f3ff" stopOpacity=".52" />
            <stop offset=".56" stopColor="#fff" stopOpacity="0" />
            <stop offset=".71" stopColor="#faecff" stopOpacity=".3" />
            <stop offset=".77" stopColor="#dffaff" stopOpacity=".1" />
            <stop offset="1" stopColor="#fff1f9" stopOpacity="0" />
          </linearGradient>
          <mask id={`${id}-ribbon-mask`}>
            <g fill="none" stroke="white">
              <path d={upperRibbon} strokeWidth="50" />
              <path d={lowerRibbon} strokeWidth="49" />
              <path d={edgeRibbon} strokeWidth="37" />
            </g>
          </mask>
        </defs>
        <g className="sf-ribbon">
          <g fill="none" stroke={pearl} strokeLinejoin="round">
            <path d={upperRibbon} strokeWidth="50" />
            <path d={lowerRibbon} strokeWidth="49" />
            <path d={edgeRibbon} strokeWidth="37" opacity=".53" />
          </g>
          <rect width="600" height="500" fill={`url(#${id}-sheen)`} mask={`url(#${id}-ribbon-mask)`} />
          <path d="M414 79C476 79 499 59 494 20M-48 303C-1 296 32 327 37 379C44 445 92 489 162 489C217 489 266 448 269 406" fill="none" stroke="#f8e8ff" strokeOpacity=".52" strokeWidth="1.25" />
        </g>
      </svg>
      <DotField className="right-[8%] top-[15%] h-11 w-16" />
      <DotField className="bottom-[12%] left-[9%] h-8 w-14" />
      {children}
    </div>
  );
}
