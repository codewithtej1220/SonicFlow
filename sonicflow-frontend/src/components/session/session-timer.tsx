interface SessionTimerProps {
  seconds: number;
  isRunning: boolean;
}

export function SessionTimer({ seconds, isRunning }: SessionTimerProps) {
  const m = String(Math.floor(seconds / 60)).padStart(2, "0");
  const s = String(seconds % 60).padStart(2, "0");
  return (
    <div className="flex items-center gap-2">
      <span className="font-data text-4xl tabular-nums text-paper">
        {m}:{s}
      </span>
      {isRunning && (
        <span className="h-2 w-2 rounded-full bg-flag animate-pulse" />
      )}
    </div>
  );
}
