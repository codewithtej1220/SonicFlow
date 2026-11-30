"use client";

import { useCallback, useEffect, useRef, useState } from "react";

export interface WebcamState {
  isActive: boolean;
  isPermissionDenied: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  startWebcam: () => Promise<void>;
  stopWebcam: () => void;
}

export function useWebcam(): WebcamState {
  const [isActive, setIsActive] = useState(false);
  const [isPermissionDenied, setIsPermissionDenied] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const startWebcam = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setIsActive(true);
    } catch {
      setIsPermissionDenied(true);
    }
  }, []);

  const stopWebcam = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    if (videoRef.current) videoRef.current.srcObject = null;
    streamRef.current = null;
    setIsActive(false);
  }, []);

  useEffect(() => () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
  }, []);

  return { isActive, isPermissionDenied, videoRef, startWebcam, stopWebcam };
}
