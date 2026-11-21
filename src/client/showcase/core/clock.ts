import { useCallback, useEffect, useRef, useState } from "react";

export interface SimClock {
  /** Simulated milliseconds since reset. */
  nowMs: number;
  running: boolean;
  speed: number;
  start(): void;
  pause(): void;
  toggle(): void;
  reset(): void;
  seek(ms: number): void;
  setSpeed(speed: number): void;
}

/**
 * A simulation clock that advances at `speed` times real time while running.
 * It stops by itself at `endMs` (when given). It uses a coarse interval so it behaves
 * deterministically under fake timers.
 */
export function useSimClock(options: { endMs?: number; tickMs?: number; initialSpeed?: number; onEnd?: () => void } = {}): SimClock {
  const { endMs, tickMs = 50, initialSpeed = 1, onEnd } = options;
  const [nowMs, setNowMs] = useState(0);
  const [running, setRunning] = useState(false);
  const [speed, setSpeedState] = useState(initialSpeed);
  const nowRef = useRef(0);
  const endCallback = useRef(onEnd);
  endCallback.current = onEnd;

  useEffect(() => {
    if (!running) return undefined;
    let last = Date.now();
    const timer = setInterval(() => {
      const current = Date.now();
      const elapsed = current - last;
      last = current;
      const next = nowRef.current + elapsed * speed;
      if (endMs !== undefined && next >= endMs) {
        clearInterval(timer);
        nowRef.current = endMs;
        setNowMs(endMs);
        setRunning(false);
        endCallback.current?.();
        return;
      }
      nowRef.current = next;
      setNowMs(next);
    }, tickMs);
    return () => clearInterval(timer);
  }, [running, speed, endMs, tickMs]);

  const start = useCallback(() => setRunning(true), []);
  const pause = useCallback(() => setRunning(false), []);
  const toggle = useCallback(() => setRunning((value) => !value), []);
  const reset = useCallback(() => { setRunning(false); nowRef.current = 0; setNowMs(0); }, []);
  const seek = useCallback((ms: number) => {
    const bounded = Math.max(0, endMs === undefined ? ms : Math.min(ms, endMs));
    nowRef.current = bounded;
    setNowMs(bounded);
  }, [endMs]);
  const setSpeed = useCallback((value: number) => setSpeedState(value), []);
  return { nowMs, running, speed, start, pause, toggle, reset, seek, setSpeed };
}

export const formatClock = (ms: number, tenths = false): string => {
  const total = Math.max(0, ms) / 1000;
  const minutes = Math.floor(total / 60);
  const seconds = Math.floor(total % 60);
  const base = `${minutes}:${String(seconds).padStart(2, "0")}`;
  return tenths ? `${base}.${Math.floor((total * 10) % 10)}` : base;
};

/** m:ss rounded to the nearest second, for figures that are compared with each other (an elapsed clock floors instead). */
export const formatDuration = (ms: number): string => {
  const whole = Math.round(Math.max(0, ms) / 1000);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

export const formatSeconds = (ms: number): string => `${(ms / 1000).toFixed(ms >= 100_000 ? 0 : 1)} s`;
