import type { ResilienceState, TurnResult } from "./contract.js";
import type { OperationalPlane } from "./topology.js";

/** Number of most recent responses the "Operational plane" badge is computed from. */
export const operationalWindow = 10;

export interface OperationalVerdict {
  /** "unknown" means there is no response to base a claim on: nothing is asserted without evidence. */
  status: "up" | "down" | "unknown";
  checked: number;
}

export const operationalPlaneVerdict = (responses: readonly OperationalPlane[]): OperationalVerdict => {
  if (responses.length === 0) return { status: "unknown", checked: 0 };
  const allUp = responses.every((plane) => plane.telephony === "up" && plane.erica === "up" && plane.dispatch === "up");
  return { status: allUp ? "up" : "down", checked: responses.length };
};

/** A turn is degraded when any stage ran but not nominally. Stages skipped by design do not count. */
export const isTurnDegraded = (turn: Pick<TurnResult, "stages">): boolean =>
  turn.stages.some((stage) => stage.status === "degraded" || stage.status === "failed");

export const anyFaultActive = (state: Pick<ResilienceState, "dependencies" | "wan">): boolean =>
  state.wan === "down" || state.dependencies.some((dependency) => dependency.mode !== "ok");

/**
 * Measured time-to-degrade and time-to-recover, derived only from server timestamps.
 * One "episode" runs from a fault injection to the first nominal turn after every fault is cleared.
 */
export interface FaultTimeline {
  injectedAt: number | null;
  /** Whether a call was live when the fault went in; without one the measurement would include idle time. */
  injectedLive: boolean;
  degradedAt: number | null;
  clearedAt: number | null;
  clearedLive: boolean;
  recoveredAt: number | null;
}

export const emptyTimeline: FaultTimeline = {
  injectedAt: null,
  injectedLive: false,
  degradedAt: null,
  clearedAt: null,
  clearedLive: false,
  recoveredAt: null
};

export type TimelineEvent =
  | { type: "faults"; at: number; active: boolean; callLive: boolean }
  | { type: "turn"; startedAt: number; completedAt: number; degraded: boolean };

export const advanceTimeline = (timeline: FaultTimeline, event: TimelineEvent): FaultTimeline => {
  if (event.type === "faults") {
    const episodeOpen = timeline.injectedAt !== null && timeline.clearedAt === null;
    if (event.active) {
      return episodeOpen ? timeline : { ...emptyTimeline, injectedAt: event.at, injectedLive: event.callLive };
    }
    return episodeOpen ? { ...timeline, clearedAt: event.at, clearedLive: event.callLive } : timeline;
  }
  if (timeline.injectedAt === null) return timeline;
  if (event.degraded) {
    return timeline.degradedAt === null && event.startedAt >= timeline.injectedAt
      ? { ...timeline, degradedAt: event.completedAt }
      : timeline;
  }
  const recovering =
    timeline.degradedAt !== null && timeline.clearedAt !== null && timeline.recoveredAt === null && event.startedAt >= timeline.clearedAt;
  return recovering ? { ...timeline, recoveredAt: event.completedAt } : timeline;
};

export const timeToDegradeMs = (timeline: FaultTimeline): number | null =>
  timeline.injectedLive && timeline.injectedAt !== null && timeline.degradedAt !== null ? timeline.degradedAt - timeline.injectedAt : null;

export const timeToRecoverMs = (timeline: FaultTimeline): number | null =>
  timeline.clearedLive && timeline.clearedAt !== null && timeline.recoveredAt !== null ? timeline.recoveredAt - timeline.clearedAt : null;
