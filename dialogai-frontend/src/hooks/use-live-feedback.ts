"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createFeedbackSocket } from "@/lib/api";
import type { LiveFeedbackMessage } from "@/lib/types";

export interface LiveFeedbackState {
  events: LiveFeedbackMessage[];
  isConnected: boolean;
  connect: (sessionId: string) => void;
  disconnect: () => void;
}

export function useLiveFeedback(): LiveFeedbackState {
  const [events, setEvents] = useState<LiveFeedbackMessage[]>([]);
  const [isConnected, setIsConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  const connect = useCallback((sessionId: string) => {
    if (wsRef.current) wsRef.current.close();

    const ws = createFeedbackSocket(sessionId);
    wsRef.current = ws;

    ws.onopen = () => setIsConnected(true);

    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data) as LiveFeedbackMessage;
        setEvents((prev) => [msg, ...prev].slice(0, 20)); // keep last 20
      } catch {
        // ignore malformed messages
      }
    };

    ws.onclose = () => setIsConnected(false);
    ws.onerror = () => setIsConnected(false);
  }, []);

  const disconnect = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    setIsConnected(false);
  }, []);

  useEffect(() => () => wsRef.current?.close(), []);

  return { events, isConnected, connect, disconnect };
}
