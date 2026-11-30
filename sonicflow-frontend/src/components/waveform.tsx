interface WaveformProps {
  bars?: number;
  className?: string;
  color?: "signal" | "pulse";
}

/**
 * The page's signature element: a row of bars that read as a live audio
 * meter. Each bar animates on a slightly different delay/duration so the
 * row never looks mechanically uniform, which is what makes it read as
 * "alive" rather than as a generic loading spinner.
 */
export function Waveform({ bars = 24, className = "", color = "signal" }: WaveformProps) {
  const barColor = color === "signal" ? "bg-signal" : "bg-pulse";

  return (
    <div className={`flex items-center gap-[3px] ${className}`} aria-hidden="true">
      {Array.from({ length: bars }).map((_, i) => {
        const duration = 1.0 + ((i * 37) % 9) / 10; // 1.0s - 1.9s, deterministic pseudo-variance
        const delay = ((i * 53) % 14) / 10; // 0 - 1.3s
        return (
          <span
            key={i}
            className={`waveform-bar w-[3px] rounded-full ${barColor}`}
            style={{
              height: "100%",
              animationDuration: `${duration}s`,
              animationDelay: `${delay}s`,
            }}
          />
        );
      })}
    </div>
  );
}
