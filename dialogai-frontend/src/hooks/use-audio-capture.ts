"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface AudioCaptureState {
  isRecording: boolean;
  isPermissionDenied: boolean;
  levels: number[];           // 24 bar heights, 0-1, for the live waveform
  durationSeconds: number;
  startRecording: () => Promise<void>;
  stopRecording: () => Promise<{ audio: Blob | null; video: Blob | null }>;
}

const NUM_BARS = 24;
const FFT_SIZE = 256;

export function useAudioCapture(): AudioCaptureState {
  const [isRecording, setIsRecording] = useState(false);
  const [isPermissionDenied, setIsPermissionDenied] = useState(false);
  const [levels, setLevels] = useState<number[]>(Array(NUM_BARS).fill(0.1));
  const [durationSeconds, setDurationSeconds] = useState(0);

  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number>(0);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const startTimeRef = useRef<number>(0);

  // NEW: Video recording refs
  const videoRecorderRef = useRef<MediaRecorder | null>(null);
  const videoChunksRef = useRef<Blob[]>([]);
  const videoStreamRef = useRef<MediaStream | null>(null);

  // Animate the waveform bars from the analyser's frequency data
  const animateLevels = useCallback(() => {
    if (!analyserRef.current) return;
    const buf = new Uint8Array(analyserRef.current.frequencyBinCount);
    analyserRef.current.getByteFrequencyData(buf);

    // Map FFT bins → NUM_BARS, using the lower half (voice frequencies)
    const voiceBins = buf.slice(0, buf.length / 2);
    const step = Math.floor(voiceBins.length / NUM_BARS);
    const bars = Array.from({ length: NUM_BARS }, (_, i) => {
      const slice = voiceBins.slice(i * step, (i + 1) * step);
      const avg = slice.reduce((s, v) => s + v, 0) / slice.length;
      return Math.max(0.08, avg / 255);  // floor at 0.08 so idle bars are visible
    });

    setLevels(bars);
    animFrameRef.current = requestAnimationFrame(animateLevels);
  }, []);

  const startRecording = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      streamRef.current = stream;

      // Web Audio API analyser for real-time level metering
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = FFT_SIZE;
      analyser.smoothingTimeConstant = 0.75;
      ctx.createMediaStreamSource(stream).connect(analyser);
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;

      // MediaRecorder for the actual audio blob
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "audio/webm";
      const recorder = new MediaRecorder(stream, { mimeType: mime });
      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.start(1000);  // collect chunks every second
      recorderRef.current = recorder;

      // NEW: Start video recording from webcam (for playback in analytics)
      try {
        const videoStream = await navigator.mediaDevices.getUserMedia({ 
          video: { width: 1280, height: 720 }, 
          audio: true 
        });
        videoStreamRef.current = videoStream;
        
        const videoMime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9,opus")
          ? "video/webm;codecs=vp9,opus"
          : MediaRecorder.isTypeSupported("video/webm;codecs=vp8,opus")
          ? "video/webm;codecs=vp8,opus"
          : "video/webm";
        
        const videoRecorder = new MediaRecorder(videoStream, { mimeType: videoMime });
        videoChunksRef.current = [];
        videoRecorder.ondataavailable = (e) => {
          if (e.data.size > 0) videoChunksRef.current.push(e.data);
        };
        videoRecorder.start(1000);
        videoRecorderRef.current = videoRecorder;
      } catch (err) {
        console.warn("Video recording failed, continuing with audio only:", err);
      }

      startTimeRef.current = Date.now();
      setIsRecording(true);
      setDurationSeconds(0);

      timerRef.current = setInterval(() => {
        setDurationSeconds(Math.floor((Date.now() - startTimeRef.current) / 1000));
      }, 1000);

      animFrameRef.current = requestAnimationFrame(animateLevels);
    } catch {
      setIsPermissionDenied(true);
    }
  }, [animateLevels]);

  const stopRecording = useCallback(async (): Promise<{ audio: Blob | null; video: Blob | null }> => {
    return new Promise((resolve) => {
      cancelAnimationFrame(animFrameRef.current);
      if (timerRef.current) clearInterval(timerRef.current);
      setLevels(Array(NUM_BARS).fill(0.05));

      const recorder = recorderRef.current;
      const videoRecorder = videoRecorderRef.current;
      
      let audioBlob: Blob | null = null;
      let videoBlob: Blob | null = null;
      let audioStopped = false;
      let videoStopped = !videoRecorder; // If no video recorder, consider it stopped

      const checkComplete = () => {
        if (audioStopped && videoStopped) {
          resolve({ audio: audioBlob, video: videoBlob });
        }
      };

      // Stop audio recorder
      if (recorder) {
        recorder.onstop = () => {
          audioBlob = new Blob(chunksRef.current, { type: recorder.mimeType });
          chunksRef.current = [];
          audioStopped = true;
          checkComplete();
        };
        recorder.stop();
        streamRef.current?.getTracks().forEach((t) => t.stop());
      } else {
        audioStopped = true;
      }

      // Stop video recorder
      if (videoRecorder) {
        videoRecorder.onstop = () => {
          videoBlob = new Blob(videoChunksRef.current, { type: videoRecorder.mimeType });
          videoChunksRef.current = [];
          videoStopped = true;
          checkComplete();
        };
        videoRecorder.stop();
        videoStreamRef.current?.getTracks().forEach((t) => t.stop());
      }
      
      // Safely close AudioContext only if it's not already closed
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        audioCtxRef.current.close().catch(() => {
          // Ignore close errors - context may already be closing
        });
      }
      audioCtxRef.current = null;
      
      recorderRef.current = null;
      videoRecorderRef.current = null;
      streamRef.current = null;
      videoStreamRef.current = null;
      setIsRecording(false);

      // Timeout fallback
      setTimeout(() => {
        if (!audioStopped || !videoStopped) {
          resolve({ audio: audioBlob, video: videoBlob });
        }
      }, 3000);
    });
  }, []);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      cancelAnimationFrame(animFrameRef.current);
      if (timerRef.current) clearInterval(timerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      videoStreamRef.current?.getTracks().forEach((t) => t.stop());
      
      // Safely close AudioContext on unmount
      if (audioCtxRef.current && audioCtxRef.current.state !== "closed") {
        audioCtxRef.current.close().catch(() => {
          // Ignore errors during cleanup
        });
      }
    };
  }, []);

  return {
    isRecording,
    isPermissionDenied,
    levels,
    durationSeconds,
    startRecording,
    stopRecording,
  };
}
