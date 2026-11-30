"use client";

/**
 * One camera+microphone stream for the whole practice session.
 *
 * The same MediaStream feeds:
 *   - the webcam preview <video> (and through it, MediaPipe analysis)
 *   - a Web Audio analyser for the live waveform, volume, and speaking state
 *   - an audio-only MediaRecorder (uploaded for transcription and timing)
 *   - an audio+video MediaRecorder (uploaded for playback with markers)
 *
 * Opening the devices once (instead of once per consumer) avoids "device in
 * use" failures on Windows and keeps audio, video, and live-analysis
 * timestamps on the same clock: `getElapsed()` is seconds since recording
 * started, which is also t=0 of both recordings.
 */

import { useCallback, useEffect, useRef, useState } from "react";

export type MediaStatus = "idle" | "requesting" | "ready" | "recording" | "denied" | "error";

export interface Recording {
  audio: Blob | null;
  video: Blob | null;
}

export interface MediaCaptureState {
  status: MediaStatus;
  error: string | null;
  hasVideo: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  levels: number[];
  /** Smoothed input level 0-1 (RMS, perceptually scaled). */
  volume: number;
  isSpeaking: boolean;
  /** Seconds of continuous silence while recording. */
  silenceSeconds: number;
  elapsed: number;
  startPreview: (withVideo?: boolean) => Promise<boolean>;
  startRecording: () => void;
  stopRecording: () => Promise<Recording>;
  release: () => void;
  getElapsed: () => number;
  /** Instantaneous values for the live coach (no re-render needed). */
  readAudio: () => { volume: number; isSpeaking: boolean; silenceSeconds: number };
}

const NUM_BARS = 28;
const SPEAKING_THRESHOLD = 0.08;

function pickMime(candidates: string[]): string | undefined {
  if (typeof MediaRecorder === "undefined") return undefined;
  return candidates.find((m) => MediaRecorder.isTypeSupported(m));
}

export function useMediaCapture(): MediaCaptureState {
  const [status, setStatus] = useState<MediaStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [hasVideo, setHasVideo] = useState(false);
  const [levels, setLevels] = useState<number[]>(() => Array(NUM_BARS).fill(0.06));
  const [volume, setVolume] = useState(0);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [silenceSeconds, setSilenceSeconds] = useState(0);
  const [elapsed, setElapsed] = useState(0);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef(0);
  const audioRecRef = useRef<MediaRecorder | null>(null);
  const videoRecRef = useRef<MediaRecorder | null>(null);
  const audioChunks = useRef<Blob[]>([]);
  const videoChunks = useRef<Blob[]>([]);
  const t0Ref = useRef<number | null>(null);
  const timerRef = useRef<number>(0);
  const audioLive = useRef({ volume: 0, isSpeaking: false, silenceSeconds: 0, lastVoice: 0 });
  const lastUiUpdate = useRef(0);

  const getElapsed = useCallback(
    () => (t0Ref.current === null ? 0 : (performance.now() - t0Ref.current) / 1000),
    []
  );

  const meter = useCallback(() => {
    const analyser = analyserRef.current;
    if (!analyser) return;
    const freq = new Uint8Array(analyser.frequencyBinCount);
    const time = new Uint8Array(analyser.fftSize);
    analyser.getByteFrequencyData(freq);
    analyser.getByteTimeDomainData(time);

    let sum = 0;
    for (let i = 0; i < time.length; i++) {
      const v = (time[i] - 128) / 128;
      sum += v * v;
    }
    const rms = Math.sqrt(sum / time.length);
    // Perceptual scaling: speech RMS is typically 0.02-0.3.
    const level = Math.min(1, Math.sqrt(rms) * 1.6);
    const live = audioLive.current;
    live.volume = live.volume * 0.8 + level * 0.2;
    const now = performance.now();
    const speaking = live.volume > SPEAKING_THRESHOLD;
    if (speaking || live.lastVoice === 0) live.lastVoice = now;
    live.isSpeaking = speaking;
    live.silenceSeconds = t0Ref.current === null ? 0 : (now - live.lastVoice) / 1000;

    if (now - lastUiUpdate.current > 60) {
      lastUiUpdate.current = now;
      const voice = freq.slice(0, Math.floor(freq.length / 2));
      const step = Math.max(1, Math.floor(voice.length / NUM_BARS));
      setLevels(
        Array.from({ length: NUM_BARS }, (_, i) => {
          const slice = voice.slice(i * step, (i + 1) * step);
          const avg = slice.reduce((s, v) => s + v, 0) / (slice.length || 1);
          return Math.max(0.06, avg / 255);
        })
      );
      setVolume(live.volume);
      setIsSpeaking(speaking);
      setSilenceSeconds(live.silenceSeconds);
    }
    rafRef.current = requestAnimationFrame(meter);
  }, []);

  const attachVideo = useCallback(async () => {
    const el = videoRef.current;
    const stream = streamRef.current;
    if (!el || !stream || el.srcObject === stream) return;
    el.srcObject = stream;
    try {
      await el.play();
    } catch {
      /* autoplay can be interrupted by a re-render; the muted element retries on its own */
    }
  }, []);

  const startPreview = useCallback(async (withVideo = true): Promise<boolean> => {
    if (streamRef.current) return true;
    setStatus("requesting");
    setError(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: withVideo ? { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" } : false,
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      setHasVideo(withVideo);
    } catch (err) {
      const name = (err as DOMException)?.name;
      if (name === "NotAllowedError" || name === "SecurityError" || !withVideo) {
        setStatus(name === "NotAllowedError" || name === "SecurityError" ? "denied" : "error");
        setError(withVideo ? "Camera or microphone access was blocked. You can try microphone only." : "Couldn’t access your microphone. Check browser permissions and try again.");
        return false;
      }
      // No camera (or it's busy) — fall back to microphone only.
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        setHasVideo(false);
        setError("Camera unavailable — continuing with audio only. Body-language feedback will be skipped.");
      } catch (err2) {
        const n2 = (err2 as DOMException)?.name;
        setStatus(n2 === "NotAllowedError" ? "denied" : "error");
        setError(n2 === "NotFoundError"
          ? "No microphone found. Connect one and try again."
          : "Couldn't access your microphone. Close other apps using it and try again.");
        return false;
      }
    }

    streamRef.current = stream;
    const ctx = new AudioContext();
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.7;
    ctx.createMediaStreamSource(stream).connect(analyser);
    audioCtxRef.current = ctx;
    analyserRef.current = analyser;
    rafRef.current = requestAnimationFrame(meter);

    await attachVideo();
    setStatus("ready");
    return true;
  }, [attachVideo, meter]);

  // The <video> may mount after the stream exists (e.g. phase change).
  useEffect(() => {
    if (status === "ready" || status === "recording") attachVideo();
  });

  const startRecording = useCallback(() => {
    const stream = streamRef.current;
    if (!stream) return;

    audioChunks.current = [];
    videoChunks.current = [];

    const audioMime = pickMime(["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4"]);
    const audioRec = new MediaRecorder(new MediaStream(stream.getAudioTracks()), audioMime ? { mimeType: audioMime } : undefined);
    audioRec.ondataavailable = (e) => e.data.size > 0 && audioChunks.current.push(e.data);
    audioRecRef.current = audioRec;

    if (stream.getVideoTracks().length > 0) {
      const videoMime = pickMime(["video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"]);
      try {
        const videoRec = new MediaRecorder(stream, {
          ...(videoMime ? { mimeType: videoMime } : {}),
          videoBitsPerSecond: 1_500_000,
        });
        videoRec.ondataavailable = (e) => e.data.size > 0 && videoChunks.current.push(e.data);
        videoRecRef.current = videoRec;
      } catch (err) {
        console.warn("Video recording unavailable, continuing with audio only:", err);
      }
    }

    t0Ref.current = performance.now();
    audioLive.current.lastVoice = performance.now();
    audioRec.start(1000);
    videoRecRef.current?.start(1000);
    setElapsed(0);
    timerRef.current = window.setInterval(() => setElapsed(Math.floor(getElapsed())), 250);
    setStatus("recording");
  }, [getElapsed]);

  const stopRecorder = (rec: MediaRecorder | null, chunks: Blob[]): Promise<Blob | null> =>
    new Promise((resolve) => {
      if (!rec || rec.state === "inactive") {
        resolve(chunks.length ? new Blob(chunks, { type: rec?.mimeType || "audio/webm" }) : null);
        return;
      }
      const timeout = window.setTimeout(() => resolve(chunks.length ? new Blob(chunks, { type: rec.mimeType }) : null), 4000);
      rec.onstop = () => {
        window.clearTimeout(timeout);
        resolve(chunks.length ? new Blob(chunks, { type: rec.mimeType }) : null);
      };
      rec.stop();
    });

  const release = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    window.clearInterval(timerRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    const ctx = audioCtxRef.current;
    if (ctx && ctx.state !== "closed") ctx.close().catch(() => {});
    audioCtxRef.current = null;
    analyserRef.current = null;
    setLevels(Array(NUM_BARS).fill(0.06));
    setVolume(0);
    setIsSpeaking(false);
  }, []);

  const stopRecording = useCallback(async (): Promise<Recording> => {
    window.clearInterval(timerRef.current);
    const [audio, video] = await Promise.all([
      stopRecorder(audioRecRef.current, audioChunks.current),
      stopRecorder(videoRecRef.current, videoChunks.current),
    ]);
    audioRecRef.current = null;
    videoRecRef.current = null;
    t0Ref.current = null;
    release();
    setStatus("idle");
    return { audio, video };
  }, [release]);

  useEffect(() => () => release(), [release]);

  const readAudio = useCallback(() => {
    const { volume: v, isSpeaking: s, silenceSeconds: sil } = audioLive.current;
    return { volume: v, isSpeaking: s, silenceSeconds: sil };
  }, []);

  return {
    status, error, hasVideo, videoRef, levels, volume, isSpeaking, silenceSeconds, elapsed,
    startPreview, startRecording, stopRecording, release, getElapsed, readAudio,
  };
}
