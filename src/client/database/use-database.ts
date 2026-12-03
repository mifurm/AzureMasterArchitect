import { useCallback, useEffect, useRef, useState } from "react";
import type { DatabaseStatus } from "../../shared/types";
import { api, DatabaseStartError } from "../api";

/**
 * What the screen needs to know about saved-call storage, and how to start the database when it is stopped. The nightly stop
 * of the demonstration subscription takes the server down while the application keeps running (README, "When the database is
 * stopped"), and everything that saves or reads a call then answers 503.
 */
export type DatabasePhase = "unknown" | "ready" | "stopped" | "starting" | "reconnecting" | "blocked";

/** Why nothing can be started from here, while the phase is "blocked". */
export type DatabaseBlocker = "not-configured" | "not-permitted" | "unreachable" | "busy";

export interface DatabaseView {
  phase: DatabasePhase;
  blocker?: DatabaseBlocker;
  /** The last request to start did not go through. */
  failure?: DatabaseStartError["kind"];
  /** Whole seconds since this page asked for the start, while the server starts. */
  elapsed?: number;
  /** The database was down and is back, within the last few seconds. */
  recovered: boolean;
  start(): void;
}

export const phaseOf = (status: DatabaseStatus | undefined): Pick<DatabaseView, "phase" | "blocker"> => {
  if (!status) return { phase: "unknown" };
  if (status.database.status === "ok") return { phase: "ready" };
  const { configured, state, problem } = status.control;
  if (!configured) return { phase: "blocked", blocker: "not-configured" };
  if (problem) return { phase: "blocked", blocker: problem };
  if (state === "Stopped") return { phase: "stopped" };
  if (state === "Starting") return { phase: "starting" };
  // The server runs and the application has not reconnected yet; it tries again within half a minute.
  if (state === "Ready") return { phase: "reconnecting" };
  return { phase: "blocked", blocker: "busy" };
};

export const formatElapsed = (seconds: number): string => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;

export interface DatabaseOptions {
  /** Without it nothing is asked of the server; the workstation turns it on only while its own health check reports storage down. */
  enabled?: boolean;
  /** How often to look while the database is not reachable, and while it is. */
  fastMs?: number;
  slowMs?: number;
}

// Azure takes a moment to report a start it has accepted, and another replica may not remember it: a server still reported as
// stopped this soon after our request counts as starting.
const askedWindowMs = 60_000;
const recoveredShownMs = 8000;

export function useDatabase({ enabled = true, fastMs = 5000, slowMs = 30_000 }: DatabaseOptions = {}): DatabaseView {
  const [status, setStatus] = useState<DatabaseStatus>();
  const [asking, setAsking] = useState(false);
  const [askedAt, setAskedAt] = useState<number>();
  const [failure, setFailure] = useState<DatabaseStartError["kind"]>();
  const [recovered, setRecovered] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const refresh = useRef<() => void>(() => undefined);
  const inFlight = useRef(false);
  const wasDown = useRef(false);

  useEffect(() => {
    if (!enabled) {
      setStatus(undefined);
      setAskedAt(undefined);
      setFailure(undefined);
      return undefined;
    }
    let active = true;
    let sequence = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const check = async (): Promise<void> => {
      clearTimeout(timer);
      const mine = ++sequence;
      let next: DatabaseStatus | undefined;
      try {
        next = await api.database(controller.signal);
      } catch {
        // The application itself did not answer, or answered something that is not a status: nothing to offer, try again later.
        next = undefined;
      }
      if (!active || mine !== sequence || controller.signal.aborted) return;
      setStatus(next);
      timer = setTimeout(() => void check(), next?.database.status === "ok" || !next ? slowMs : fastMs);
    };
    refresh.current = () => void check();
    void check();
    return () => {
      active = false;
      controller.abort();
      clearTimeout(timer);
      refresh.current = () => undefined;
    };
  }, [enabled, fastMs, slowMs]);

  const base = phaseOf(status);

  useEffect(() => {
    // A failed start belongs to the outage it happened in.
    if (base.phase !== "stopped" && base.phase !== "blocked") setFailure(undefined);
    if (base.phase === "ready") {
      setAskedAt(undefined);
      if (wasDown.current) {
        wasDown.current = false;
        setRecovered(true);
        const timer = setTimeout(() => setRecovered(false), recoveredShownMs);
        return () => clearTimeout(timer);
      }
    } else if (base.phase !== "unknown" && !(base.phase === "blocked" && base.blocker === "not-configured")) {
      // Only an outage the screen has said something about is worth announcing the end of.
      wasDown.current = true;
      setRecovered(false);
    }
    return undefined;
  }, [base.phase]);

  useEffect(() => {
    if (askedAt === undefined) return undefined;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [askedAt]);

  const start = useCallback(() => {
    if (inFlight.current) return;
    inFlight.current = true;
    setAsking(true);
    setFailure(undefined);
    void (async () => {
      try {
        await api.startDatabase();
        const at = Date.now();
        setAskedAt(at);
        setNow(at);
      } catch (error) {
        setFailure(error instanceof DatabaseStartError ? error.kind : "failed");
      } finally {
        inFlight.current = false;
        setAsking(false);
        refresh.current();
      }
    })();
  }, []);

  const asked = askedAt !== undefined && now - askedAt < askedWindowMs;
  const phase = base.phase === "stopped" && (asking || asked) ? "starting" : base.phase;
  return {
    phase,
    blocker: base.blocker,
    failure: phase === "stopped" || phase === "blocked" ? failure : undefined,
    elapsed: phase === "starting" && askedAt !== undefined ? Math.max(0, Math.floor((now - askedAt) / 1000)) : undefined,
    recovered,
    start
  };
}
