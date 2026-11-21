import { actual2025, actualH12026, centres, illustrativeCentreWeights, type CentreInfo } from "../core/baseline.js";
import type { SourceRef } from "../core/provenance.js";
import { createRng } from "../core/rng.js";

/**
 * Discrete-event model of one day in the six-centre 112 network.
 *
 * Calls arrive as a non-homogeneous Poisson process, queue first-come-first-served at their home centre and are
 * handled by a seat plan that follows the demand profile with a lag. When the predicted wait at the home centre
 * exceeds `overflowAfterSeconds` the call moves to the centre that can answer it soonest, as the Agency's
 * networked operating model does ("after a certain waiting time the notification moves automatically to another
 * centre, to a free operator").
 *
 * Every random input is drawn up front (`generateDay`) and reused by the run without AI and the run with AI, so
 * that a difference between the two is caused by the AI parameters alone (common random numbers).
 */

export type CentreId = CentreInfo["id"];
export const centreIds: readonly CentreId[] = centres.map((centre) => centre.id);

const CENTRES = centreIds.length;
const HOURS = 24;
const HOUR_SECONDS = 3_600;
export const DAY_SECONDS = HOURS * HOUR_SECONDS;

const GRID_SECONDS = 10;
const GRID_POINTS = DAY_SECONDS / GRID_SECONDS + 1;
export const TIMELINE_STEP_SECONDS = 300;
export const TIMELINE_STEPS = DAY_SECONDS / TIMELINE_STEP_SECONDS;
const GRID_PER_STEP = TIMELINE_STEP_SECONDS / GRID_SECONDS;

const centreIndex = (id: CentreId): number => centreIds.indexOf(id);

/**
 * Relative demand per clock hour. ASSUMPTION: the Agency does not publish an hourly profile, so this is the
 * typical emergency-call shape: a night trough around 04:00 at about a third of the daily mean, a gradual morning
 * ramp (no hour more than 1.4 times the previous one), a broad daytime plateau and a late-afternoon peak at about
 * 1.4 times the mean. It is normalised to `hourlyShare` below.
 */
const rawHourlyDemand: readonly number[] = [
  0.66, 0.52, 0.43, 0.38, 0.36, 0.42, 0.58, 0.78, 0.98, 1.14, 1.26, 1.32,
  1.32, 1.3, 1.32, 1.35, 1.38, 1.38, 1.32, 1.22, 1.12, 1.02, 0.9, 0.76
];
const rawDemandTotal = rawHourlyDemand.reduce((sum, weight) => sum + weight, 0);

/** Share of the day's notifications that arrive in each clock hour. Sums to 1. */
export const hourlyShare: readonly number[] = rawHourlyDemand.map((weight) => weight / rawDemandTotal);

const catchmentShare: readonly number[] = centreIds.map((id) => illustrativeCentreWeights[id]);

/** Structural assumptions of the network model. None of these is fitted except through `FittedParameters`. */
export interface ModelAssumptions {
  /** Notifications on a normal day; the seat plan is sized for this volume and events add to it. */
  callsPerDay: number;
  /** Mean handling time per notification. ASSUMPTION from the case study; the Agency publishes no figure. */
  meanServiceSeconds: number;
  /** Coefficient of variation of the log-normal handling time. */
  serviceCv: number;
  /** Published productivity (H1 2026): notifications handled per operator-hour. Sizes the seat plan. */
  notificationsPerSeatHour: number;
  /** Whole hours by which the roster trails the demand profile. */
  seatLagHours: number;
  /** Fewest seats a centre keeps on duty in any hour. ASSUMPTION. */
  minSeatsPerCentre: number;
  /** Predicted home wait above which a call is transferred to another centre. */
  overflowAfterSeconds: number;
  /** Time a transfer adds before the call joins the other centre's queue. */
  transferPenaltySeconds: number;
  /** Share of notifications that do not belong to 112 (published, 2025). */
  nonBelongingShare: number;
}

/**
 * The two numbers `calibrate()` solves so that the baseline day reproduces the published 2025 answer times.
 * `pickupSeconds` is the constant ring/connect time added to every answer. `seatScale` multiplies the seat plan:
 * it absorbs what the model leaves out (breaks, wrap-up work, uneven rosters, clustered calls).
 */
export interface FittedParameters {
  pickupSeconds: number;
  seatScale: number;
}

export type NetworkModel = ModelAssumptions & FittedParameters;

export const defaultAssumptions: ModelAssumptions = {
  callsPerDay: actual2025.notificationsPerDay,
  meanServiceSeconds: 320,
  serviceCv: 0.6,
  notificationsPerSeatHour: actualH12026.notificationsPerOperatorHour,
  seatLagHours: 1,
  minSeatsPerCentre: 2,
  overflowAfterSeconds: 10,
  transferPenaltySeconds: 3,
  nonBelongingShare: actual2025.notBelongingToEmergencyNumber / actual2025.notifications
};

/**
 * What the AI assistant is hypothesised to do. All three are MODELLED hypotheses for the pilot to measure.
 *
 * `nonBelongingDeflection` is the share of the non-belonging notifications (19% of volume) that the assistant
 * resolves without an operator. Only the contained subset (silent, accidental and information-only calls) is
 * eligible, and the case-study hypothesis is that 30% of non-belonging calls fall in it, which removes about
 * 5.7% of all notifications from the operators' queue.
 */
export interface AiParams {
  /** Share of handling time removed on every call the assistant supports. */
  handlingReduction: number;
  nonBelongingDeflection: number;
  /** Probability that the assistant is up for a given call. */
  aiAvailability: number;
}

export const defaultAi: AiParams = { handlingReduction: 0.15, nonBelongingDeflection: 0.3, aiAvailability: 0.99 };

/** A rate multiplier over a window of the day, for the whole network or one centre (a storm). */
export interface SurgeEvent {
  multiplier: number;
  startHour: number;
  durationHours: number;
  focusCentre?: CentreId;
}

/** `extraCalls` additional notifications arriving uniformly within `withinMinutes` (an alert-triggered spike). */
export interface BurstEvent {
  extraCalls: number;
  startHour: number;
  withinMinutes: number;
  focusCentre?: CentreId;
}

export interface Scenario {
  /** Share of the planned seats lost to sick leave (0..0.9). */
  sickLeave: number;
  surges: readonly SurgeEvent[];
  bursts: readonly BurstEvent[];
}

export const normalDay: Scenario = { sickLeave: 0, surges: [], bursts: [] };

/** Every random input of one simulated day. Reused unchanged by the run without AI and the run with AI. */
export interface DayDraws {
  count: number;
  /** Arrival second since 00:00, ascending. */
  time: Float64Array;
  /** Index into `centreIds`. */
  home: Uint8Array;
  /** Unit-mean log-normal handling-time multiplier. */
  service: Float64Array;
  /** 1 when the notification does not belong to 112. */
  nonBelonging: Uint8Array;
  /** Uniform: the assistant is up for this call when this is below `aiAvailability`. */
  aiUp: Float64Array;
  /** Uniform: a non-belonging call is deflected when this is below `nonBelongingDeflection`. */
  deflect: Float64Array;
  /** Uniform per centre and hour: unbiased rounding of seats lost to sick leave. */
  seatRounding: Float64Array;
}

const assertFraction = (value: number, name: string, max = 1): void => {
  if (!Number.isFinite(value) || value < 0 || value > max) throw new RangeError(`${name} must be between 0 and ${max}`);
};

const assertHour = (value: number, name: string): void => {
  if (!Number.isFinite(value) || value < 0 || value >= HOURS) throw new RangeError(`${name} must be an hour in [0, 24)`);
};

export const assertScenario = (scenario: Scenario): void => {
  assertFraction(scenario.sickLeave, "sickLeave", 0.9);
  for (const surge of scenario.surges) {
    if (!Number.isFinite(surge.multiplier) || surge.multiplier < 0) throw new RangeError("surge multiplier must be >= 0");
    assertHour(surge.startHour, "surge startHour");
    if (!Number.isFinite(surge.durationHours) || surge.durationHours <= 0) throw new RangeError("surge durationHours must be > 0");
  }
  for (const burst of scenario.bursts) {
    if (!Number.isInteger(burst.extraCalls) || burst.extraCalls < 0) throw new RangeError("burst extraCalls must be a whole number >= 0");
    assertHour(burst.startHour, "burst startHour");
    if (!Number.isFinite(burst.withinMinutes) || burst.withinMinutes <= 0) throw new RangeError("burst withinMinutes must be > 0");
  }
};

export const assertAi = (ai: AiParams): void => {
  assertFraction(ai.handlingReduction, "handlingReduction", 0.95);
  assertFraction(ai.nonBelongingDeflection, "nonBelongingDeflection");
  assertFraction(ai.aiAvailability, "aiAvailability");
};

const assertAssumptions = (assumptions: ModelAssumptions): void => {
  if (!(assumptions.callsPerDay > 0)) throw new RangeError("callsPerDay must be > 0");
  if (!(assumptions.meanServiceSeconds > 0)) throw new RangeError("meanServiceSeconds must be > 0");
  if (!(assumptions.serviceCv > 0)) throw new RangeError("serviceCv must be > 0");
  if (!(assumptions.notificationsPerSeatHour > 0)) throw new RangeError("notificationsPerSeatHour must be > 0");
  if (!Number.isInteger(assumptions.seatLagHours) || assumptions.seatLagHours < 0) throw new RangeError("seatLagHours must be a whole number >= 0");
  if (!Number.isInteger(assumptions.minSeatsPerCentre) || assumptions.minSeatsPerCentre < 1) throw new RangeError("minSeatsPerCentre must be >= 1");
  assertFraction(assumptions.nonBelongingShare, "nonBelongingShare");
};

const surgeBreakpoints = (events: readonly SurgeEvent[]): number[] => {
  const edges = new Set<number>();
  for (let hour = 0; hour <= HOURS; hour += 1) edges.add(hour);
  for (const surge of events) {
    edges.add(Math.min(HOURS, surge.startHour));
    edges.add(Math.min(HOURS, surge.startHour + surge.durationHours));
  }
  return [...edges].sort((a, b) => a - b);
};

/**
 * Draws one day. Arrivals use one random stream per centre and clock hour, so for the same seed a surge or storm
 * changes only the hours and centres it covers and leaves every other arrival exactly as on a normal day.
 */
export const generateDay = (seed: number | string, assumptions: ModelAssumptions, scenario: Scenario = normalDay): DayDraws => {
  assertAssumptions(assumptions);
  assertScenario(scenario);
  const times: number[] = [];
  const homes: number[] = [];

  centreIds.forEach((id, centre) => {
    const events = scenario.surges.filter((surge) => surge.focusCentre === undefined || surge.focusCentre === id);
    const edges = surgeBreakpoints(events);
    let streamHour = -1;
    let rng = createRng(`${seed}:arrivals:${id}`);
    for (let edge = 0; edge + 1 < edges.length; edge += 1) {
      const from = edges[edge];
      const to = edges[edge + 1];
      if (Math.floor(from) !== streamHour) {
        streamHour = Math.floor(from);
        rng = createRng(`${seed}:arrivals:${id}:${streamHour}`);
      }
      const middle = (from + to) / 2;
      let rate = assumptions.callsPerDay * catchmentShare[centre] * hourlyShare[Math.min(HOURS - 1, Math.floor(middle))];
      for (const surge of events) {
        if (middle >= surge.startHour && middle < surge.startHour + surge.durationHours) rate *= surge.multiplier;
      }
      if (!(rate > 0)) continue;
      const meanGap = HOUR_SECONDS / rate;
      const limit = to * HOUR_SECONDS;
      let time = from * HOUR_SECONDS + rng.exponential(meanGap);
      while (time < limit) {
        times.push(time);
        homes.push(centre);
        time += rng.exponential(meanGap);
      }
    }
  });

  scenario.bursts.forEach((burst, index) => {
    const rng = createRng(`${seed}:burst:${index}`);
    const focus = burst.focusCentre === undefined ? -1 : centreIndex(burst.focusCentre);
    for (let call = 0; call < burst.extraCalls; call += 1) {
      times.push(burst.startHour * HOUR_SECONDS + rng.next() * burst.withinMinutes * 60);
      if (focus >= 0) {
        homes.push(focus);
        continue;
      }
      let pick = rng.next();
      let centre = 0;
      while (centre < CENTRES - 1 && pick >= catchmentShare[centre]) {
        pick -= catchmentShare[centre];
        centre += 1;
      }
      homes.push(centre);
    }
  });

  const count = times.length;
  const order = Array.from({ length: count }, (_, index) => index).sort((a, b) => times[a] - times[b]);
  const draws: DayDraws = {
    count,
    time: new Float64Array(count),
    home: new Uint8Array(count),
    service: new Float64Array(count),
    nonBelonging: new Uint8Array(count),
    aiUp: new Float64Array(count),
    deflect: new Float64Array(count),
    seatRounding: new Float64Array(CENTRES * HOURS)
  };
  const attributes = createRng(`${seed}:attributes`);
  for (let index = 0; index < count; index += 1) {
    draws.time[index] = times[order[index]];
    draws.home[index] = homes[order[index]];
    draws.service[index] = attributes.lognormal(1, assumptions.serviceCv);
    draws.nonBelonging[index] = attributes.next() < assumptions.nonBelongingShare ? 1 : 0;
    draws.aiUp[index] = attributes.next();
    draws.deflect[index] = attributes.next();
  }
  const roster = createRng(`${seed}:roster`);
  for (let cell = 0; cell < draws.seatRounding.length; cell += 1) draws.seatRounding[cell] = roster.next();
  return draws;
};

/**
 * The planned seats per centre and clock hour (integer, before sick leave).
 *
 * Why it is sized this way: the Agency's published productivity is 7.3 notifications per operator-hour (H1 2026),
 * i.e. 3,600 / 7.3 = 493 s of operator time per notification, all work included. With the assumed 320 s of
 * handling per notification the average occupancy of an on-duty seat is therefore 320 / 493 = 65%; the rest is
 * waiting for calls, breaks and wrap-up. So a centre that expects `r` notifications in an hour keeps `r / 7.3`
 * seats on duty, times the fitted `seatScale` (about 1 at the default 320 s of handling). The roster follows the demand
 * profile with a lag of `seatLagHours`, because shifts are set from the earlier hour's load.
 */
export const plannedSeats = (model: NetworkModel): number[][] =>
  centreIds.map((_, centre) => Array.from({ length: HOURS }, (__, hour) => {
    const lagged = (((hour - model.seatLagHours) % HOURS) + HOURS) % HOURS;
    const callsPerHour = model.callsPerDay * catchmentShare[centre] * hourlyShare[lagged];
    return Math.max(model.minSeatsPerCentre, Math.round((model.seatScale * callsPerHour) / model.notificationsPerSeatHour));
  }));

/** Average seat occupancy the published throughput implies for a given handling time (65% at 320 s). */
export const impliedOccupancy = (model: ModelAssumptions): number =>
  (model.meanServiceSeconds * model.notificationsPerSeatHour) / HOUR_SECONDS;

const availableSeats = (model: NetworkModel, sickLeave: number, rounding: Float64Array): Int32Array => {
  const plan = plannedSeats(model);
  const seats = new Int32Array(CENTRES * HOURS);
  for (let centre = 0; centre < CENTRES; centre += 1) {
    for (let hour = 0; hour < HOURS; hour += 1) {
      const cell = centre * HOURS + hour;
      // Unbiased rounding: the expected number of seats lost is exactly sickLeave * plan.
      seats[cell] = Math.max(1, Math.floor(plan[centre][hour] * (1 - sickLeave) + rounding[cell]));
    }
  }
  return seats;
};

interface CoreRun {
  /** Centre that answered the call, or -1 when the assistant resolved it without an operator. */
  served: Int8Array;
  /** When the call joined the serving centre's queue (arrival, plus the transfer penalty if it moved). */
  queuedAt: Float64Array;
  start: Float64Array;
  end: Float64Array;
  transferred: Uint8Array;
  seats: Int32Array;
  deflected: number;
  workSeconds: number;
}

const runCore = (draws: DayDraws, model: NetworkModel, sickLeave: number, ai: AiParams | null): CoreRun => {
  const seats = availableSeats(model, sickLeave, draws.seatRounding);
  const freeAt: Float64Array[] = [];
  for (let centre = 0; centre < CENTRES; centre += 1) {
    let widest = 1;
    for (let hour = 0; hour < HOURS; hour += 1) widest = Math.max(widest, seats[centre * HOURS + hour]);
    freeAt.push(new Float64Array(widest));
  }

  let probedSlot = 0;
  let probedIdle = 0;
  // Earliest moment a call joining `centre` at `at` can start. The roster repeats daily; seat k is on duty in an
  // hour when k is below that hour's seat count. Committing every call on arrival gives exact first-come-first-served.
  const earliest = (centre: number, at: number): number => {
    const free = freeAt[centre];
    const row = centre * HOURS;
    let best = Infinity;
    let bestSlot = 0;
    let idle = 0;
    for (let slot = 0; slot < free.length; slot += 1) {
      let ready = free[slot] > at ? free[slot] : at;
      const hour = Math.floor(ready / HOUR_SECONDS);
      if (slot >= seats[row + (hour % HOURS)]) {
        ready = Infinity;
        for (let ahead = 1; ahead < HOURS; ahead += 1) {
          if (slot < seats[row + ((hour + ahead) % HOURS)]) {
            ready = (hour + ahead) * HOUR_SECONDS;
            break;
          }
        }
      } else if (ready === at) {
        idle += 1;
      }
      if (ready < best) {
        best = ready;
        bestSlot = slot;
      }
    }
    probedSlot = bestSlot;
    probedIdle = idle;
    return best;
  };

  const count = draws.count;
  const run: CoreRun = {
    served: new Int8Array(count),
    queuedAt: new Float64Array(count),
    start: new Float64Array(count),
    end: new Float64Array(count),
    transferred: new Uint8Array(count),
    seats,
    deflected: 0,
    workSeconds: 0
  };

  for (let call = 0; call < count; call += 1) {
    const arrival = draws.time[call];
    const home = draws.home[call];
    const assistant = ai !== null && draws.aiUp[call] < ai.aiAvailability ? ai : null;
    if (assistant && draws.nonBelonging[call] === 1 && draws.deflect[call] < assistant.nonBelongingDeflection) {
      run.served[call] = -1;
      run.queuedAt[call] = arrival;
      run.start[call] = arrival;
      run.end[call] = arrival;
      run.deflected += 1;
      continue;
    }
    const service = model.meanServiceSeconds * draws.service[call] * (assistant ? 1 - assistant.handlingReduction : 1);

    let centre = home;
    let start = earliest(home, arrival);
    let slot = probedSlot;
    let queuedAt = arrival;
    if (start - arrival > model.overflowAfterSeconds) {
      const arrivalElsewhere = arrival + model.transferPenaltySeconds;
      let bestCentre = -1;
      let bestStart = Infinity;
      let bestSlot = 0;
      let bestIdle = -1;
      for (let other = 0; other < CENTRES; other += 1) {
        if (other === home) continue;
        const candidate = earliest(other, arrivalElsewhere);
        if (candidate < bestStart || (candidate === bestStart && probedIdle > bestIdle)) {
          bestCentre = other;
          bestStart = candidate;
          bestSlot = probedSlot;
          bestIdle = probedIdle;
        }
      }
      if (bestStart < start) {
        centre = bestCentre;
        start = bestStart;
        slot = bestSlot;
        queuedAt = arrivalElsewhere;
        run.transferred[call] = 1;
      }
    }
    const end = start + service;
    freeAt[centre][slot] = end;
    run.served[call] = centre;
    run.queuedAt[call] = queuedAt;
    run.start[call] = start;
    run.end[call] = end;
    run.workSeconds += service;
  }
  return run;
};

export interface CentreDay {
  id: CentreId;
  /** Calls with this home centre that needed an operator. */
  offered: number;
  /** Calls answered by this centre's operators, including transfers in. */
  answered: number;
  transferredOut: number;
  transferredIn: number;
  /** Seats on duty per clock hour after sick leave. */
  seats: number[];
  /** Busy share of the seats on duty per clock hour, capped at 1 (a seat can finish a call after its hour ends). */
  utilisation: number[];
  /** Most calls waiting at any instant of the day (10 s resolution). */
  peakQueue: number;
}

export interface Timeline {
  stepSeconds: number;
  /** Per centre: the longest queue within each step. */
  queue: number[][];
  /** Whole network: the longest total queue at any instant within each step. */
  network: number[];
  /** Per centre: the mean number of seats in service during each step. */
  busy: number[][];
}

export interface TransferEvent {
  atSecond: number;
  from: number;
  to: number;
}

/** Per-call log of the run, as parallel arrays aligned with the draws. */
export interface CallLog {
  arrival: Float64Array;
  queuedAt: Float64Array;
  start: Float64Array;
  end: Float64Array;
  home: Uint8Array;
  /** Serving centre index, or -1 when resolved without an operator. */
  served: Int8Array;
  transferred: Uint8Array;
}

export interface DayDetail {
  timeline: Timeline;
  transfers: TransferEvent[];
  calls: CallLog;
}

/** Answer-time statistics count only calls that reached an operator; AI-resolved calls are reported separately. */
export interface DayResult {
  arrivals: number;
  answered: number;
  deflected: number;
  meanAnswerSeconds: number;
  p50AnswerSeconds: number;
  p95AnswerSeconds: number;
  p99AnswerSeconds: number;
  /** Percent (0..100) of operator-answered calls answered within 30 s. */
  within30Percent: number;
  /** Share (0..1) of operator-answered calls that waited more than 60 s. */
  over60Share: number;
  /** Share (0..1) of operator-answered calls served by a centre other than their home centre. */
  overflowShare: number;
  /** Most calls waiting anywhere in the network at one instant. */
  peakQueue: number;
  peakQueueAtSecond: number;
  /** Calls still waiting at 24:00. */
  backlogAtMidnight: number;
  /** Operator handling seconds delivered. */
  workSeconds: number;
  /** Busy seat-seconds over seat-seconds on duty. */
  occupancy: number;
  centres: CentreDay[];
  detail?: DayDetail;
}

const sortedPercentile = (sorted: Float64Array, p: number): number => {
  const rank = (p / 100) * (sorted.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
};

const summarise = (draws: DayDraws, model: NetworkModel, core: CoreRun, detail: boolean): DayResult => {
  const { served, queuedAt, start, end, transferred, seats } = core;
  const answered = draws.count - core.deflected;
  const answers = new Float64Array(answered);
  const stride = GRID_POINTS + 1;
  const queueDiff = new Int32Array(CENTRES * stride);
  const busyDiff = new Int32Array(CENTRES * stride);
  const busySeconds = new Float64Array(CENTRES * HOURS);
  const offered = new Int32Array(CENTRES);
  const answeredBy = new Int32Array(CENTRES);
  const out = new Int32Array(CENTRES);
  const into = new Int32Array(CENTRES);
  const transfers: TransferEvent[] = [];
  let sum = 0;
  let within30 = 0;
  let over60 = 0;
  let overflowed = 0;
  let backlog = 0;
  let busyTotal = 0;
  let cursor = 0;

  for (let call = 0; call < draws.count; call += 1) {
    const centre = served[call];
    if (centre < 0) continue;
    const home = draws.home[call];
    const answer = model.pickupSeconds + start[call] - draws.time[call];
    answers[cursor] = answer;
    cursor += 1;
    sum += answer;
    if (answer <= 30) within30 += 1;
    if (answer > 60) over60 += 1;
    offered[home] += 1;
    answeredBy[centre] += 1;
    if (transferred[call] === 1) {
      overflowed += 1;
      out[home] += 1;
      into[centre] += 1;
      if (detail) transfers.push({ atSecond: draws.time[call], from: home, to: centre });
    }
    if (start[call] > DAY_SECONDS) backlog += 1;

    const queueFrom = Math.ceil(queuedAt[call] / GRID_SECONDS);
    const queueTo = Math.min(GRID_POINTS, Math.ceil(start[call] / GRID_SECONDS));
    if (queueTo > queueFrom) {
      queueDiff[centre * stride + queueFrom] += 1;
      queueDiff[centre * stride + queueTo] -= 1;
    }
    const busyFrom = Math.min(GRID_POINTS, Math.ceil(start[call] / GRID_SECONDS));
    const busyTo = Math.min(GRID_POINTS, Math.ceil(end[call] / GRID_SECONDS));
    if (busyTo > busyFrom) {
      busyDiff[centre * stride + busyFrom] += 1;
      busyDiff[centre * stride + busyTo] -= 1;
    }
    const until = Math.min(end[call], DAY_SECONDS);
    for (let hour = Math.floor(start[call] / HOUR_SECONDS); hour < HOURS && hour * HOUR_SECONDS < until; hour += 1) {
      const overlap = Math.min(until, (hour + 1) * HOUR_SECONDS) - Math.max(start[call], hour * HOUR_SECONDS);
      busySeconds[centre * HOURS + hour] += overlap;
      busyTotal += overlap;
    }
  }

  answers.sort();

  const queueSeries: Int32Array[] = [];
  const busySeries: Int32Array[] = [];
  const peakByCentre = new Int32Array(CENTRES);
  const totalQueue = new Int32Array(GRID_POINTS);
  for (let centre = 0; centre < CENTRES; centre += 1) {
    const queue = new Int32Array(GRID_POINTS);
    const busy = new Int32Array(GRID_POINTS);
    let queueRunning = 0;
    let busyRunning = 0;
    for (let point = 0; point < GRID_POINTS; point += 1) {
      queueRunning += queueDiff[centre * stride + point];
      busyRunning += busyDiff[centre * stride + point];
      queue[point] = queueRunning;
      busy[point] = busyRunning;
      totalQueue[point] += queueRunning;
      if (queueRunning > peakByCentre[centre]) peakByCentre[centre] = queueRunning;
    }
    queueSeries.push(queue);
    busySeries.push(busy);
  }
  let peakQueue = 0;
  let peakAt = 0;
  for (let point = 0; point < GRID_POINTS; point += 1) {
    if (totalQueue[point] > peakQueue) {
      peakQueue = totalQueue[point];
      peakAt = point * GRID_SECONDS;
    }
  }

  let seatSeconds = 0;
  const centreDays: CentreDay[] = centreIds.map((id, centre) => {
    const seatRow = Array.from(seats.subarray(centre * HOURS, (centre + 1) * HOURS));
    seatSeconds += seatRow.reduce((total, count) => total + count * HOUR_SECONDS, 0);
    return {
      id,
      offered: offered[centre],
      answered: answeredBy[centre],
      transferredOut: out[centre],
      transferredIn: into[centre],
      seats: seatRow,
      utilisation: seatRow.map((count, hour) => Math.min(1, busySeconds[centre * HOURS + hour] / (count * HOUR_SECONDS))),
      peakQueue: peakByCentre[centre]
    };
  });

  const result: DayResult = {
    arrivals: draws.count,
    answered,
    deflected: core.deflected,
    meanAnswerSeconds: answered ? sum / answered : 0,
    p50AnswerSeconds: answered ? sortedPercentile(answers, 50) : 0,
    p95AnswerSeconds: answered ? sortedPercentile(answers, 95) : 0,
    p99AnswerSeconds: answered ? sortedPercentile(answers, 99) : 0,
    within30Percent: answered ? (within30 / answered) * 100 : 100,
    over60Share: answered ? over60 / answered : 0,
    overflowShare: answered ? overflowed / answered : 0,
    peakQueue,
    peakQueueAtSecond: peakAt,
    backlogAtMidnight: backlog,
    workSeconds: core.workSeconds,
    occupancy: seatSeconds ? busyTotal / seatSeconds : 0,
    centres: centreDays
  };

  if (detail) {
    const queue: number[][] = [];
    const busy: number[][] = [];
    for (let centre = 0; centre < CENTRES; centre += 1) {
      const queueSteps: number[] = [];
      const busySteps: number[] = [];
      for (let step = 0; step < TIMELINE_STEPS; step += 1) {
        let longest = 0;
        let busyInStep = 0;
        for (let offset = 0; offset < GRID_PER_STEP; offset += 1) {
          const point = step * GRID_PER_STEP + offset;
          if (queueSeries[centre][point] > longest) longest = queueSeries[centre][point];
          busyInStep += busySeries[centre][point];
        }
        queueSteps.push(longest);
        busySteps.push(busyInStep / GRID_PER_STEP);
      }
      queue.push(queueSteps);
      busy.push(busySteps);
    }
    const network = Array.from({ length: TIMELINE_STEPS }, (_, step) => {
      let longest = 0;
      for (let offset = 0; offset < GRID_PER_STEP; offset += 1) longest = Math.max(longest, totalQueue[step * GRID_PER_STEP + offset]);
      return longest;
    });
    network[TIMELINE_STEPS - 1] = Math.max(network[TIMELINE_STEPS - 1], totalQueue[GRID_POINTS - 1]);
    result.detail = {
      timeline: { stepSeconds: TIMELINE_STEP_SECONDS, queue, network, busy },
      transfers,
      calls: { arrival: draws.time, queuedAt, start, end, home: draws.home, served, transferred }
    };
  }
  return result;
};

/**
 * Simulates one day. `ai` null is the day without assistance. `detail` adds the timeline, the transfer events and
 * the per-call log used for animation and tests.
 */
export const simulateDay = (
  draws: DayDraws,
  model: NetworkModel,
  scenario: Scenario,
  ai: AiParams | null,
  detail = false
): DayResult => {
  assertScenario(scenario);
  if (ai) assertAi(ai);
  return summarise(draws, model, runCore(draws, model, scenario.sickLeave, ai), detail);
};

// --- Statistics across replications -----------------------------------------------------------

const studentT95 = [
  Number.NaN, 12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228,
  2.201, 2.179, 2.16, 2.145, 2.131, 2.12, 2.11, 2.101, 2.093, 2.086,
  2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042
];

/** Two-sided 95% Student-t critical value; a Cornish-Fisher expansion beyond the tabulated degrees of freedom. */
export const tCritical95 = (degreesOfFreedom: number): number => {
  if (degreesOfFreedom < 1) return Number.NaN;
  if (degreesOfFreedom < studentT95.length) return studentT95[Math.floor(degreesOfFreedom)];
  return 1.959964 + 2.3724 / degreesOfFreedom + 2.8226 / (degreesOfFreedom * degreesOfFreedom);
};

export interface Interval {
  mean: number;
  /** 95% confidence interval of the mean across replications. */
  low: number;
  high: number;
  sd: number;
  n: number;
}

export const intervalOf = (values: readonly number[]): Interval => {
  const n = values.length;
  const mean = values.reduce((sum, value) => sum + value, 0) / n;
  if (n < 2) return { mean, low: mean, high: mean, sd: 0, n };
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / (n - 1);
  const sd = Math.sqrt(variance);
  const margin = (tCritical95(n - 1) * sd) / Math.sqrt(n);
  return { mean, low: mean - margin, high: mean + margin, sd, n };
};

export const kpiKeys = [
  "meanAnswerSeconds", "p50AnswerSeconds", "p95AnswerSeconds", "p99AnswerSeconds", "within30Percent",
  "over60Share", "overflowShare", "deflectedShare", "peakQueue", "backlogAtMidnight", "occupancy"
] as const;
export type KpiKey = (typeof kpiKeys)[number];
export type KpiSummary = Record<KpiKey, Interval>;

const kpiValues = (day: DayResult): Record<KpiKey, number> => ({
  meanAnswerSeconds: day.meanAnswerSeconds,
  p50AnswerSeconds: day.p50AnswerSeconds,
  p95AnswerSeconds: day.p95AnswerSeconds,
  p99AnswerSeconds: day.p99AnswerSeconds,
  within30Percent: day.within30Percent,
  over60Share: day.over60Share,
  overflowShare: day.overflowShare,
  deflectedShare: day.arrivals ? day.deflected / day.arrivals : 0,
  peakQueue: day.peakQueue,
  backlogAtMidnight: day.backlogAtMidnight,
  occupancy: day.occupancy
});

const summariseKpis = (rows: readonly Record<KpiKey, number>[]): KpiSummary =>
  Object.fromEntries(kpiKeys.map((key) => [key, intervalOf(rows.map((row) => row[key]))])) as KpiSummary;

export interface ReplicationOptions {
  seed: number | string;
  reps: number;
  /** Defaults to the calibrated default model. */
  model?: NetworkModel;
  scenario?: Scenario;
  ai?: AiParams;
}

export interface ReplicationSummary {
  seed: number | string;
  reps: number;
  model: NetworkModel;
  scenario: Scenario;
  ai: AiParams;
  baseline: KpiSummary;
  assisted: KpiSummary;
  /** Paired difference per replication (assisted minus baseline); common random numbers make it low-noise. */
  difference: KpiSummary;
  /** Share of operator handling seconds the assistant removed, per replication. */
  workloadReduction: Interval;
  /** The replication with the median baseline mean answer time, with the full timeline for animation. */
  representative: { replication: number; baseline: DayResult; assisted: DayResult };
}

/** Runs `reps` independent days, each twice (without and with AI) on identical random draws. */
export const simulateReplications = (options: ReplicationOptions): ReplicationSummary => {
  const { seed, reps } = options;
  if (!Number.isInteger(reps) || reps < 1) throw new RangeError("reps must be a positive whole number");
  const model = options.model ?? calibratedModel();
  const scenario = options.scenario ?? normalDay;
  const ai = options.ai ?? defaultAi;
  assertAi(ai);

  const baselineRows: Record<KpiKey, number>[] = [];
  const assistedRows: Record<KpiKey, number>[] = [];
  const reductions: number[] = [];
  const drawsFor = (replication: number) => generateDay(`${seed}:rep${replication}`, model, scenario);

  for (let replication = 0; replication < reps; replication += 1) {
    const draws = drawsFor(replication);
    const baseline = simulateDay(draws, model, scenario, null);
    const assisted = simulateDay(draws, model, scenario, ai);
    baselineRows.push(kpiValues(baseline));
    assistedRows.push(kpiValues(assisted));
    reductions.push(baseline.workSeconds > 0 ? 1 - assisted.workSeconds / baseline.workSeconds : 0);
  }

  const differenceRows = baselineRows.map((row, index) =>
    Object.fromEntries(kpiKeys.map((key) => [key, assistedRows[index][key] - row[key]])) as Record<KpiKey, number>);

  const ranked = baselineRows
    .map((row, index) => ({ index, value: row.meanAnswerSeconds }))
    .sort((a, b) => a.value - b.value);
  const replication = ranked[Math.floor((reps - 1) / 2)].index;
  const draws = drawsFor(replication);

  return {
    seed,
    reps,
    model,
    scenario,
    ai,
    baseline: summariseKpis(baselineRows),
    assisted: summariseKpis(assistedRows),
    difference: summariseKpis(differenceRows),
    workloadReduction: intervalOf(reductions),
    representative: {
      replication,
      baseline: simulateDay(draws, model, scenario, null, true),
      assisted: simulateDay(draws, model, scenario, ai, true)
    }
  };
};

export interface BaselineOptions {
  seed: number | string;
  reps: number;
  model: NetworkModel;
  scenario?: Scenario;
}

/** The day without AI over `reps` independent replications; used to check a fitted model on days it was not fitted to. */
export const simulateBaseline = (options: BaselineOptions): KpiSummary => {
  const { seed, reps, model } = options;
  if (!Number.isInteger(reps) || reps < 1) throw new RangeError("reps must be a positive whole number");
  const scenario = options.scenario ?? normalDay;
  const rows = Array.from({ length: reps }, (_, replication) =>
    kpiValues(simulateDay(generateDay(`${seed}:rep${replication}`, model, scenario), model, scenario, null)));
  return summariseKpis(rows);
};

// --- Calibration ------------------------------------------------------------------------------

/** The only two figures the model is fitted to: the published 2025 answer-time results. */
export const calibrationTargets = {
  meanAnswerSeconds: actual2025.meanAnswerSeconds,
  within30Percent: actual2025.answeredWithin30sPercent
} as const;

/**
 * Not fitted. The Agency reports that 13% of 2024 notifications were handled through the networked operation
 * (also 13% in 2023), so the baseline overflow share is an out-of-sample check on the overflow rule.
 */
export const publishedNetworkedShare2024: { share: number; source: SourceRef } = {
  share: 0.13,
  source: {
    label: "112.fi: Hätänumero 112 tilastojen valossa (11 Feb 2025)",
    url: "https://112.fi/en/-/statistics-on-the-emergency-number-112?languageId=fi_FI",
    date: "2025-02-11"
  }
};

export interface Calibration extends FittedParameters {
  targets: { meanAnswerSeconds: number; within30Percent: number };
  /** What the fitted baseline day produces on the calibration sample. */
  achieved: { meanAnswerSeconds: number; within30Percent: number; overflowShare: number; occupancy: number };
  replications: number;
  seed: string;
  converged: boolean;
}

export interface CalibrationOptions {
  reps?: number;
  seed?: string;
}

/**
 * Fits `pickupSeconds` and `seatScale` so that the baseline day (no events, no sick leave, no AI) reproduces the
 * published 6 s mean answer time and 98% answered within 30 s. The mean fixes the pickup time in closed form for any
 * seat scale; the 30-second share then fixes the seat scale by bisection (more seats, fewer long waits).
 */
export const calibrate = (assumptions: ModelAssumptions = defaultAssumptions, options: CalibrationOptions = {}): Calibration => {
  const reps = options.reps ?? 30;
  const seed = options.seed ?? "calibration:2025";
  const sample = Array.from({ length: reps }, (_, replication) => generateDay(`${seed}:${replication}`, assumptions, normalDay));
  const target = calibrationTargets;

  const evaluate = (seatScale: number) => {
    const model: NetworkModel = { ...assumptions, seatScale, pickupSeconds: 0 };
    const waits: number[] = [];
    for (const draws of sample) {
      const run = runCore(draws, model, 0, null);
      for (let call = 0; call < draws.count; call += 1) waits.push(run.start[call] - draws.time[call]);
    }
    const meanWait = waits.reduce((sum, wait) => sum + wait, 0) / waits.length;
    const pickupSeconds = target.meanAnswerSeconds - meanWait;
    const limit = 30 - pickupSeconds;
    let within = 0;
    if (pickupSeconds >= 0) {
      for (const wait of waits) if (wait <= limit) within += 1;
    }
    return { seatScale, pickupSeconds, within: (within / waits.length) * 100 };
  };

  let low = 0.3;
  let high = 2;
  let best = evaluate((low + high) / 2);
  let fit = best;
  for (let step = 0; step < 12 && Math.abs(fit.within - target.within30Percent) > 0.1; step += 1) {
    if (fit.within < target.within30Percent) low = fit.seatScale;
    else high = fit.seatScale;
    fit = evaluate((low + high) / 2);
    if (Math.abs(fit.within - target.within30Percent) < Math.abs(best.within - target.within30Percent)) best = fit;
  }

  const model: NetworkModel = { ...assumptions, seatScale: best.seatScale, pickupSeconds: Math.max(0, best.pickupSeconds) };
  const days = sample.map((draws) => simulateDay(draws, model, normalDay, null));
  const average = (pick: (day: DayResult) => number) => days.reduce((sum, day) => sum + pick(day), 0) / days.length;
  return {
    pickupSeconds: model.pickupSeconds,
    seatScale: model.seatScale,
    targets: { ...target },
    achieved: {
      meanAnswerSeconds: average((day) => day.meanAnswerSeconds),
      within30Percent: average((day) => day.within30Percent),
      overflowShare: average((day) => day.overflowShare),
      occupancy: average((day) => day.occupancy)
    },
    replications: reps,
    seed,
    converged: best.pickupSeconds >= 0 && Math.abs(best.within - target.within30Percent) <= 0.5
  };
};

const calibrationCache = new Map<string, Calibration>();

/** `calibrate()` memoised by its inputs, so the fit is paid once per set of assumptions. */
export const calibrateCached = (assumptions: ModelAssumptions = defaultAssumptions, options: CalibrationOptions = {}): Calibration => {
  const key = JSON.stringify([assumptions, options.reps ?? null, options.seed ?? null]);
  let calibration = calibrationCache.get(key);
  if (!calibration) {
    calibration = calibrate(assumptions, options);
    calibrationCache.set(key, calibration);
  }
  return calibration;
};

export const applyCalibration = (assumptions: ModelAssumptions, calibration: FittedParameters): NetworkModel => ({
  ...assumptions,
  pickupSeconds: calibration.pickupSeconds,
  seatScale: calibration.seatScale
});

/** The network model for the given assumptions, fitted to the published 2025 answer times. */
export const calibratedModel = (assumptions: ModelAssumptions = defaultAssumptions): NetworkModel =>
  applyCalibration(assumptions, calibrateCached(assumptions));
