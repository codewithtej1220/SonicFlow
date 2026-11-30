"use client";

interface LiveWaveformProps {
  levels: number[];      // 0-1 per bar, from the Web Audio API analyser
  isActive: boolean;
  className?: string;
}

/**
 * The signature visual — but now driven by real microphone data rather than
 * a CSS animation. When isActive=false the bars idle at a low level; when
 * recording they respond to the actual voice input.
 */
export function LiveWaveform({ levels, isActive, className = "" }: LiveWaveformProps) {
  return (
    <div
      className={`flex items-center justify-center gap-[3px] ${className}`}
      aria-label={isActive ? "Live audio level" : "Microphone inactive"}
      role="img"
    >
      {levels.map((level, i) => (
        <span
          key={i}
          className="rounded-full transition-all duration-75"
          style={{
            width: 3,
            height: `${Math.round(level * 100)}%`,
            minHeight: 4,
            backgroundColor: isActive
              ? `rgb(${255}, ${Math.round(159 + level * 30)}, ${Math.round(74 - level * 40)})`
              : "#262d3a",
            opacity: isActive ? 0.85 + level * 0.15 : 0.4,
          }}
        />
      ))}
    </div>
  );
}
