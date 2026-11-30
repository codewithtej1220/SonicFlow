"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { Quill } from "@/components/sonicflow/quill";
import { api } from "@/lib/api";
import type { CoachAlert } from "@/lib/live-coach";
import { quillGrowth } from "@/lib/quill";

const lastKnownRuns = new Map<string, number>();

export function AccountQuill({ className = "", cue }: { className?: string; cue?: CoachAlert }) {
  const userId = useAuth().user?.id;
  const [progress, setProgress] = useState<{ userId: string; runs: number }>();
  const avatar = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!userId) return;
    let current = true;
    api.listSessions()
      .then((sessions) => {
        const runs = sessions.filter((session) => session.analysis_status === "done").length;
        if (!current) return;
        lastKnownRuns.set(userId, runs);
        setProgress({ userId, runs });
      })
      .catch(() => {});
    return () => { current = false; };
  }, [userId]);

  const runs = progress?.userId === userId ? progress?.runs : lastKnownRuns.get(userId ?? "");
  const growth = quillGrowth(runs ?? 0);
  const cueId = cue?.id;

  useEffect(() => {
    if (cueId == null) return;
    for (const animation of avatar.current?.getAnimations() ?? []) {
      animation.currentTime = 0;
      animation.play();
    }
  }, [cueId]);

  return (
    <div ref={avatar} className={`sf-quill-reaction aspect-[480/448] ${className}`} data-reacting={cueId == null ? undefined : ""}>
      <Quill stage={growth.stage} alt={`Quill at the ${growth.current.name} stage`} className="w-full" />
    </div>
  );
}
