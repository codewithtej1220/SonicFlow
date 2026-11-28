"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { API_URL, getAccessToken } from "@/lib/api";
import { categoryMeta, formatClock, severityStyle } from "@/lib/feedback-meta";
import type { FeedbackEvent } from "@/lib/types";

export interface VideoPlayerHandle {
  seek: (t: number) => void;
}

interface SessionVideoPlayerProps {
  sessionId: string;
  feedbackEvents: FeedbackEvent[];
  duration: number;
}

const GROUPS = [
  { id: "all", label: "All" },
  { id: "speech", label: "Speech" },
  { id: "voice", label: "Voice" },
  { id: "body", label: "Body language" },
  { id: "content", label: "Content" },
] as const;

export const SessionVideoPlayer = forwardRef<VideoPlayerHandle, SessionVideoPlayerProps>(
  function SessionVideoPlayer({ sessionId, feedbackEvents, duration: fallbackDuration }, ref) {
    const videoRef = useRef<HTMLVideoElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const [src, setSrc] = useState<string | null>(null);
    const [state, setState] = useState<"loading" | "ready" | "unavailable">("loading");
    const [isPlaying, setIsPlaying] = useState(false);
    const [isMuted, setIsMuted] = useState(false);
    const [currentTime, setCurrentTime] = useState(0);
    const [duration, setDuration] = useState(fallbackDuration);
    const [group, setGroup] = useState<(typeof GROUPS)[number]["id"]>("all");

    useImperativeHandle(ref, () => ({
      seek: (t: number) => {
        const v = videoRef.current;
        if (!v) return;
        v.currentTime = Math.max(0, t - 1);
        containerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
        v.play().catch(() => {});
      },
    }), []);

    useEffect(() => {
      let url: string | null = null;
      let cancelled = false;
      (async () => {
        try {
          const token = getAccessToken();
          if (!token) throw new Error("no token");
          const res = await fetch(`${API_URL}/feedback/video/${sessionId}`, { headers: { Authorization: `Bearer ${token}` } });
          if (!res.ok) throw new Error(String(res.status));
          url = URL.createObjectURL(await res.blob());
          if (!cancelled) setSrc(url);
        } catch {
          if (!cancelled) setState("unavailable");
        }
      })();
      return () => {
        cancelled = true;
        if (url) URL.revokeObjectURL(url);
      };
    }, [sessionId]);

    useEffect(() => {
      const v = videoRef.current;
      if (!v || !src) return;
      const onMeta = () => {
        // MediaRecorder WebM files have no duration header (duration = Infinity).
        // Seeking far past the end forces the browser to compute it.
        if (!Number.isFinite(v.duration)) {
          const fix = () => {
            v.removeEventListener("timeupdate", fix);
            if (Number.isFinite(v.duration)) setDuration(v.duration);
            v.currentTime = 0;
          };
          v.addEventListener("timeupdate", fix);
          v.currentTime = 1e7;
        } else {
          setDuration(v.duration);
        }
        setState("ready");
      };
      const onTime = () => setCurrentTime(v.currentTime);
      const onPlay = () => setIsPlaying(true);
      const onPause = () => setIsPlaying(false);
      const onError = () => setState("unavailable");
      v.addEventListener("loadedmetadata", onMeta);
      v.addEventListener("timeupdate", onTime);
      v.addEventListener("play", onPlay);
      v.addEventListener("pause", onPause);
      v.addEventListener("error", onError);
      return () => {
        v.removeEventListener("loadedmetadata", onMeta);
        v.removeEventListener("timeupdate", onTime);
        v.removeEventListener("play", onPlay);
        v.removeEventListener("pause", onPause);
        v.removeEventListener("error", onError);
      };
    }, [src]);

    // Only timestamped events make sense as markers (t=0 events are session-wide summaries).
    const markers = useMemo(
      () => feedbackEvents
        .filter((e) => e.timestamp_offset_seconds > 0.5)
        .filter((e) => group === "all" || categoryMeta(e.category).group === group),
      [feedbackEvents, group],
    );
    const active = markers.filter((e) => currentTime >= e.timestamp_offset_seconds - 0.5 && currentTime - e.timestamp_offset_seconds < 4);
    const total = Math.max(duration || 0, 1);

    const togglePlay = () => {
      const v = videoRef.current;
      if (!v) return;
      if (v.paused) v.play().catch(() => {});
      else v.pause();
    };
    const seekTo = (t: number) => { if (videoRef.current) videoRef.current.currentTime = t; };

    if (state === "unavailable") {
      return (
        <Card>
          <CardHeader><CardTitle>Session recording</CardTitle></CardHeader>
          <CardContent>
            <div className="flex h-40 items-center justify-center rounded-lg bg-ink text-sm text-slate-dim">
              Video recording not available for this session.
            </div>
          </CardContent>
        </Card>
      );
    }

    return (
      <Card ref={containerRef}>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>Session recording</CardTitle>
              <p className="mt-1 text-sm text-slate">Markers show where feedback happened — click one to jump there.</p>
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter markers">
              {GROUPS.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setGroup(g.id)}
                  aria-pressed={group === g.id}
                  className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                    group === g.id ? "border-signal bg-signal/10 text-signal" : "border-ink-line text-slate hover:text-paper"
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="relative overflow-hidden rounded-lg bg-black">
            <video
              ref={videoRef}
              src={src ?? undefined}
              className="aspect-video h-auto w-full scale-x-[-1]"
              playsInline
              preload="metadata"
              onClick={togglePlay}
            />
            {state === "loading" && (
              <div className="absolute inset-0 flex items-center justify-center text-sm text-slate">Loading recording…</div>
            )}
          </div>

          {/* Controls + marker track */}
          <div className="flex items-center gap-3">
            <Button size="sm" variant="ghost" onClick={togglePlay} aria-label={isPlaying ? "Pause" : "Play"}>
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </Button>
            <Button size="sm" variant="ghost" aria-label={isMuted ? "Unmute" : "Mute"}
              onClick={() => { const v = videoRef.current; if (v) { v.muted = !v.muted; setIsMuted(v.muted); } }}>
              {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
            </Button>
            <div className="relative flex-1 py-3">
              <div className="relative h-1.5 rounded-full bg-ink-line">
                <div className="absolute inset-y-0 left-0 rounded-full bg-paper/40" style={{ width: `${Math.min(currentTime / total, 1) * 100}%` }} />
                {markers.map((e) => {
                  const sev = severityStyle(e.severity);
                  return (
                    <button
                      key={e.id}
                      type="button"
                      onClick={() => seekTo(Math.max(0, e.timestamp_offset_seconds - 1))}
                      title={`${formatClock(e.timestamp_offset_seconds)} · ${e.message}`}
                      aria-label={`Jump to ${categoryMeta(e.category).label} at ${formatClock(e.timestamp_offset_seconds)}`}
                      className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink-raised ${sev.dot} transition-transform hover:scale-150`}
                      style={{ left: `${Math.min(e.timestamp_offset_seconds / total, 1) * 100}%` }}
                    />
                  );
                })}
              </div>
              <input
                type="range" min={0} max={total} step={0.1} value={Math.min(currentTime, total)}
                onChange={(ev) => seekTo(parseFloat(ev.target.value))}
                className="absolute inset-x-0 top-1/2 h-4 -translate-y-1/2 cursor-pointer opacity-0"
                aria-label="Seek"
              />
            </div>
            <span className="font-data text-xs text-slate">{formatClock(currentTime)} / {formatClock(total)}</span>
          </div>

          <div className="min-h-[3rem]">
            {active.length > 0 ? active.slice(0, 2).map((e) => {
              const sev = severityStyle(e.severity);
              const Icon = categoryMeta(e.category).icon;
              return (
                <div key={e.id} className={`mb-2 flex items-start gap-2 rounded-lg border ${sev.border} ${sev.bg} px-3 py-2 text-sm`}>
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${sev.text}`} aria-hidden />
                  <span className="font-data text-xs text-slate-dim">{formatClock(e.timestamp_offset_seconds)}</span>
                  <p className="flex-1 text-paper/90">{e.message}</p>
                </div>
              );
            }) : (
              <p className="text-xs text-slate-dim">{markers.length} marker{markers.length === 1 ? "" : "s"} in this view.</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-dim">
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-flag" /> Caution</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-signal" /> Tip</span>
            <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-pulse" /> Strength</span>
          </div>
        </CardContent>
      </Card>
    );
  },
);
