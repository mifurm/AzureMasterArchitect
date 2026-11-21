import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { CallScript, ScriptLine } from "../../../shared/ministry/core/scripts";
import type { ChaosAction, CorrectionResponse, ResilienceState, TransferResponse, TurnResult } from "../../../shared/ministry/resilience/contract";
import {
  advanceTimeline, anyFaultActive, emptyTimeline, isTurnDegraded, operationalPlaneVerdict, operationalWindow, timeToDegradeMs, timeToRecoverMs,
  type FaultTimeline, type OperationalVerdict
} from "../../../shared/ministry/resilience/evidence";
import type { CentreId } from "../../../shared/ministry/resilience/topology";
import type { RevealKind } from "../../../shared/ministry/core/scripts";
import { describeError, type ResilienceTransport } from "./transport";

export const startCentre: CentreId = "oulu";
export const overflowCentre: CentreId = "vaasa";

export type CallPhase = "idle" | "running" | "finished" | "stopped" | "interrupted";

/** "fast" sends a turn every `turnIntervalMs`; "realtime" keeps the timing of the script, so a call lasts as long as the real one. */
export type CallPace = "fast" | "realtime";

/** Time between the turn at `index` and the next one. */
export const turnGapMs = (script: CallScript, index: number, pace: CallPace, fastMs: number): number => {
  const next = script.lines[index + 1];
  return pace === "realtime" && next ? Math.max(0, next.startMs - script.lines[index].startMs) : fastMs;
};

export interface CallEntry {
  id: string;
  line: ScriptLine;
  turn: TurnResult;
}

export interface PullThePlugOptions {
  /** Minimum time between two streamed turns. */
  turnIntervalMs: number;
  /** Time between state refreshes; 0 disables polling. */
  pollIntervalMs: number;
}

export interface OverflowRequest {
  replicationLagMs: number;
  replicationLost: boolean;
}

export interface PullThePlug {
  state: ResilienceState | null;
  /** Client clock at the moment `state` arrived, for the live cooldown countdown. */
  receivedAt: number;
  error: string | null;
  phase: CallPhase;
  callId: string | null;
  centre: CentreId;
  entries: CallEntry[];
  verdict: OperationalVerdict;
  timeline: FaultTimeline;
  timeToDegradeMs: number | null;
  timeToRecoverMs: number | null;
  transfer: TransferResponse | null;
  corrections: CorrectionResponse[];
  chaos(action: ChaosAction): Promise<void>;
  startCall(script: CallScript, pace: CallPace): void;
  stopCall(): void;
  overflow(request: OverflowRequest): Promise<void>;
  correct(kind: RevealKind, value: string): Promise<void>;
}

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function usePullThePlug(transport: ResilienceTransport, { turnIntervalMs, pollIntervalMs }: PullThePlugOptions): PullThePlug {
  const [state, setState] = useState<ResilienceState | null>(null);
  const [receivedAt, setReceivedAt] = useState(0);
  const [stateError, setStateError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [phase, setPhase] = useState<CallPhase>("idle");
  const [callId, setCallId] = useState<string | null>(null);
  const [centre, setCentre] = useState<CentreId>(startCentre);
  const [entries, setEntries] = useState<CallEntry[]>([]);
  const [timeline, setTimeline] = useState<FaultTimeline>(emptyTimeline);
  const [transfer, setTransfer] = useState<TransferResponse | null>(null);
  const [corrections, setCorrections] = useState<CorrectionResponse[]>([]);
  const [lastTurnFailed, setLastTurnFailed] = useState(false);

  /** Mutable call context read by the streaming loop, which outlives any single render. */
  const live = useRef<{ token: number; phase: CallPhase; centre: CentreId; callId: string | null }>({
    token: 0, phase: "idle", centre: startCentre, callId: null
  });

  const changePhase = useCallback((next: CallPhase) => {
    live.current.phase = next;
    setPhase(next);
  }, []);

  const applyState = useCallback((next: ResilienceState) => {
    setState(next);
    setReceivedAt(Date.now());
    setTimeline((previous) => advanceTimeline(previous, { type: "faults", at: next.at, active: anyFaultActive(next), callLive: live.current.phase === "running" }));
  }, []);

  const refresh = useCallback(async (isCurrent: () => boolean = () => true) => {
    try {
      const next = await transport.getState();
      if (!isCurrent()) return;
      applyState(next);
      setStateError(null);
    } catch (cause) {
      if (isCurrent()) setStateError(describeError(cause));
    }
  }, [transport, applyState]);

  useEffect(() => {
    let active = true;
    const isCurrent = () => active;
    void refresh(isCurrent);
    const timer = pollIntervalMs > 0 ? setInterval(() => void refresh(isCurrent), pollIntervalMs) : undefined;
    return () => {
      active = false;
      if (timer !== undefined) clearInterval(timer);
    };
  }, [refresh, pollIntervalMs]);

  useEffect(() => {
    const context = live.current;
    return () => {
      context.token += 1;
    };
  }, []);

  const chaos = useCallback(async (action: ChaosAction) => {
    try {
      applyState(await transport.setChaos(action));
      setActionError(null);
    } catch (cause) {
      setActionError(describeError(cause));
    }
  }, [transport, applyState]);

  const startCall = useCallback((script: CallScript, pace: CallPace) => {
    const context = live.current;
    const token = context.token + 1;
    context.token = token;
    const id = `SYN-${Date.now().toString(36)}-${token}`;
    context.callId = id;
    context.centre = startCentre;
    setCallId(id);
    setCentre(startCentre);
    setEntries([]);
    setTransfer(null);
    setCorrections([]);
    setLastTurnFailed(false);
    setActionError(null);
    changePhase("running");

    void (async () => {
      for (const [index, line] of script.lines.entries()) {
        if (context.token !== token) return;
        const sentAt = Date.now();
        try {
          const turn = await transport.sendTurn({ callId: id, centre: context.centre, text: line.text, lang: line.lang, speaker: line.speaker });
          if (context.token !== token) return;
          setEntries((previous) => [...previous, { id: `${id}:${previous.length}`, line, turn }]);
          setTimeline((previous) => advanceTimeline(previous, {
            type: "turn", startedAt: turn.startedAt, completedAt: turn.completedAt, degraded: isTurnDegraded(turn)
          }));
          setLastTurnFailed(false);
          void refresh(() => context.token === token);
        } catch (cause) {
          if (context.token !== token) return;
          setActionError(describeError(cause));
          setLastTurnFailed(true);
          changePhase("interrupted");
          return;
        }
        await wait(Math.max(0, turnGapMs(script, index, pace, turnIntervalMs) - (Date.now() - sentAt)));
      }
      if (context.token === token) changePhase("finished");
    })();
  }, [transport, turnIntervalMs, refresh, changePhase]);

  const stopCall = useCallback(() => {
    live.current.token += 1;
    changePhase("stopped");
  }, [changePhase]);

  const overflow = useCallback(async (request: OverflowRequest) => {
    const id = live.current.callId;
    if (!id) return;
    try {
      const response = await transport.transfer({ callId: id, toCentre: overflowCentre, ...request });
      live.current.centre = overflowCentre;
      setCentre(overflowCentre);
      setTransfer(response);
      setActionError(null);
      void refresh();
    } catch (cause) {
      setActionError(describeError(cause));
    }
  }, [transport, refresh]);

  const correct = useCallback(async (kind: RevealKind, value: string) => {
    const id = live.current.callId;
    if (!id) return;
    try {
      const response = await transport.correct({ callId: id, kind, value });
      setCorrections((previous) => [...previous, response]);
      setActionError(null);
    } catch (cause) {
      setActionError(describeError(cause));
    }
  }, [transport]);

  const verdict = useMemo<OperationalVerdict>(() => {
    if (lastTurnFailed) return { status: "unknown", checked: 0 };
    const responses = entries.slice(-operationalWindow).map((entry) => entry.turn.operationalPlane);
    if (state) responses.push(state.operationalPlane);
    return operationalPlaneVerdict(responses);
  }, [entries, state, lastTurnFailed]);

  return {
    state, receivedAt, error: actionError ?? stateError, phase, callId, centre, entries, verdict, timeline,
    timeToDegradeMs: timeToDegradeMs(timeline), timeToRecoverMs: timeToRecoverMs(timeline),
    transfer, corrections, chaos, startCall, stopCall, overflow, correct
  };
}

/** A clock that ticks only while `active`, so that countdowns stay live without re-rendering an idle lab. */
export function useTicker(active: boolean, everyMs = 100): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [active, everyMs]);
  return now;
}
