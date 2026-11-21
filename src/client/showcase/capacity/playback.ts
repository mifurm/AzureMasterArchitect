import { centreIds, TIMELINE_STEP_SECONDS, type DayResult } from "../../../shared/ministry/capacity/queue-sim";

/** The map shows transfers from the last three 5-minute steps (15 simulated minutes) as live arcs. */
export const FLOW_WINDOW_STEPS = 3;

/** At most this many arcs are drawn per map, the strongest first, so a busy moment stays legible. */
export const MAX_ARCS = 10;

export interface FlowArc {
  from: number;
  to: number;
  count: number;
}

/** Everything one map needs to draw one 5-minute step of the simulated day. */
export interface MapFrame {
  /** Seats on duty per centre (index into `centreIds`). */
  seats: number[];
  /** Mean seats in service per centre. */
  busy: number[];
  /** Longest queue per centre within the step. */
  queue: number[];
  /** Longest total queue across the network at any instant within the step. */
  networkQueue: number;
  /** The strongest transfer flows of the last 15 minutes. */
  flows: FlowArc[];
  /** All transfers of the last 15 minutes, including flows too weak to draw. */
  transfers: number;
}

export type Pressure = "ok" | "busy" | "full";

/** Calm below three quarters of the seats, strained until every seat is taken, full once anyone waits. */
export const pressureOf = (busy: number, queue: number, seats: number): Pressure => {
  if (queue > 0 || busy >= seats - 0.01) return "full";
  return busy / seats >= 0.75 ? "busy" : "ok";
};

/** Cuts a detailed day into per-step frames so that playback only indexes arrays. */
export const prepareFrames = (day: DayResult): MapFrame[] => {
  const detail = day.detail;
  if (!detail) throw new Error("prepareFrames needs a day simulated with detail");
  const steps = detail.timeline.queue[0].length;
  const perStep = Array.from({ length: steps }, () => new Map<number, number>());
  for (const transfer of detail.transfers) {
    const step = Math.min(steps - 1, Math.floor(transfer.atSecond / TIMELINE_STEP_SECONDS));
    const key = transfer.from * centreIds.length + transfer.to;
    perStep[step].set(key, (perStep[step].get(key) ?? 0) + 1);
  }
  const stepsPerHour = 3_600 / TIMELINE_STEP_SECONDS;

  return Array.from({ length: steps }, (_, step) => {
    const queue = centreIds.map((_id, centre) => detail.timeline.queue[centre][step]);
    const flows = new Map<number, number>();
    for (let back = 0; back < FLOW_WINDOW_STEPS && step - back >= 0; back += 1) {
      for (const [key, count] of perStep[step - back]) flows.set(key, (flows.get(key) ?? 0) + count);
    }
    const arcs = [...flows]
      .map(([key, count]) => ({ from: Math.floor(key / centreIds.length), to: key % centreIds.length, count }))
      .sort((a, b) => b.count - a.count);
    return {
      seats: day.centres.map((centre) => centre.seats[Math.floor(step / stepsPerHour)]),
      busy: centreIds.map((_id, centre) => detail.timeline.busy[centre][step]),
      queue,
      networkQueue: detail.timeline.network[step],
      flows: arcs.slice(0, MAX_ARCS),
      transfers: arcs.reduce((sum, arc) => sum + arc.count, 0)
    };
  });
};

export const frameAt = (frames: readonly MapFrame[], secondsOfDay: number): MapFrame =>
  frames[Math.min(frames.length - 1, Math.max(0, Math.floor(secondsOfDay / TIMELINE_STEP_SECONDS)))];
