import { DAY_SECONDS, centreIds, plannedSeats, type NetworkModel } from "../capacity/queue-sim.js";
import { createDetector, type Detection } from "./detector.js";
import { nuisanceKind, noPosition, type FloodDraws, type FloodProfiles, type FloodScenario } from "./traffic.js";
import { callerKinds, type CallerKind, type DefenceSet } from "./types.js";

/**
 * An event-driven model of one day in the six-centre network with a flood of rogue calls in it.
 *
 * It keeps what the surge twin has (a calibrated seat plan, the same arrivals, overflow to another centre after ten seconds)
 * and adds what a flood needs: callers who hang up and dial again, calls of very different cost, a campaign detector, a slow
 * lane, staff called in, a carrier that throttles, and an AI plane that can be down.
 *
 * What the model may never do is in the structure, not in a setting:
 *   - Nothing in it ends a call. A call leaves the queue only because a person answered it, because its caller hung up, or
 *     because a carrier stopped it before it arrived (`throttled`). `droppedBySystem` is zero by construction.
 *   - A lane delays. A slow-lane call is served whenever no normal call is waiting, and otherwise gets `lane.fairShare` of the
 *     calls taken, so it is answered late, never never.
 *   - A flagged call still has a person answer it, and a flagged call from a genuine caller who spoke is handled in full.
 *   - The assistant only works on a call that has been answered (a copy of its audio): its load is bounded by the seats, not
 *     by the flood. Detection works on the metadata of every call and cannot act on one.
 */

/** Events are processed until this long after midnight; callers still waiting then are counted as such. */
export const HORIZON_SECONDS = DAY_SECONDS + 4 * 3_600;
export const TIMELINE_STEP_SECONDS = 300;
export const TIMELINE_STEPS = DAY_SECONDS / TIMELINE_STEP_SECONDS;

/** Seconds an operator spends on a flagged call that turns out to be a genuine caller who could not speak, before releasing it. */
export const RELEASE_SECONDS = 10;

export interface FloodInput {
  draws: FloodDraws;
  model: NetworkModel;
  profiles: FloodProfiles;
  scenario: FloodScenario;
  defences: DefenceSet;
  /** Whether the AI plane is up. With it down detection, flags and the evidence behind a throttle are gone; the rest is operational. */
  aiPlaneUp: boolean;
  /** Also return the timeline. Off for the replications of a matrix. */
  timeline?: boolean;
}

export interface Quantiles {
  mean: number;
  p50: number;
  p95: number;
  p99: number;
}

export interface GroupStats {
  persons: number;
  /** Callers who got a person on the line and were handled. */
  reached: number;
  /** Callers who hung up on their last try (or were throttled on it) and were not answered. */
  gaveUp: number;
  /** Callers still waiting, or about to try again, when the run ended. */
  stillWaiting: number;
  /** Genuine callers who could not speak and were released as part of a campaign (automation bias). */
  releasedWrongly: number;
  reachedWithin30: number;
  reachedWithin60: number;
  /** From the first dial to an answer, with the pickup time, over the callers reached. */
  timeToReach: Quantiles;
  /** The Agency's own view: every call that was answered, however many tries it took. */
  answeredAttempts: number;
  answeredWithin30: number;
  attempts: number;
}

export interface Mitigation {
  /** When the longest wait had stayed above the limit long enough for the duty manager to notice, or null. */
  overloadDeclaredAt: number | null;
  detections: { at: number; signature: number; wave: number }[];
  approvals: { at: number; target: "signature" | "unlocatable"; signature?: number; wave?: number }[];
  callInAt: number | null;
  throttles: { at: number; signature: number; wave: number }[];
}

export interface Timeline {
  stepSeconds: number;
  /** The longest queue within each step. */
  waitingOrdinary: number[];
  waitingRogue: number[];
  /** The most seats busy within each step. */
  busy: number[];
  /** Seats on duty at the start of each step. */
  seats: number[];
  /** The 95th percentile wait of ordinary calls that arrived in each step and were answered, in seconds; 0 when none. */
  ordinaryP95Wait: number[];
}

export interface FloodRun {
  /** By who the caller is, over the whole day. */
  byKind: Record<CallerKind, GroupStats>;
  /** Genuine callers over the whole day and over the window of the flood, and the groups a defence can hurt. */
  genuine: { day: GroupStats; window: GroupStats };
  genuineNeedingUnit: { day: GroupStats; window: GroupStats };
  genuineNoPosition: { day: GroupStats; window: GroupStats };
  genuineInSlowLane: { day: GroupStats; window: GroupStats };
  /** The flood's window: from the first wave's start to half an hour after the last one ends (the whole day without a wave). */
  window: { startSecond: number; endSecond: number };
  operator: {
    /** Seat-seconds of operator time spent on each kind of caller. */
    seconds: Record<CallerKind, number>;
    /** Seat-seconds on duty in the day, and the share of them that were busy. */
    capacitySeconds: number;
    occupancy: number;
    rogueShare: number;
    peakBusySeats: number;
    peakWaiting: number;
  };
  /** Answered rogue calls that name a real address and claim an emergency: nothing in the software can tell them from a real call. */
  humanJudgementCalls: number;
  /** The most calls an AI assistant had to serve at once: bounded by the seats on duty, not by the flood. */
  peakAssistedSessions: number;
  mitigation: Mitigation;
  /**
   * Every call that was dialled ends in exactly one of these, which the tests add up: `dialled = started + abandoned +
   * throttled + waitingAtEnd`. `slots` counts the tries a caller could have made, most of which nobody needed.
   */
  attempts: { slots: number; dialled: number; started: number; abandoned: number; throttled: number; waitingAtEnd: number };
  /** Always zero: nothing in the model drops a call. */
  droppedBySystem: 0;
  timeline: Timeline | null;
}

// Attempt states.
const WAITING = 1;
const SERVING = 2;
const ANSWERED = 3;
const ABANDONED = 4;
const THROTTLED = 5;
// How a person's day ended.
const PENDING = 0;
const REACHED = 1;
const GAVE_UP = 2;
const RELEASED = 3;
// Events.
const REDIAL = 1;
const END = 2;
const ABANDON = 3;
const OVERFLOW = 4;
const ROSTER = 5;
const APPROVE_SIGNATURE = 6;
const APPROVE_UNLOCATABLE = 7;
const CALL_IN = 8;
const THROTTLE = 9;

const CENTRES = centreIds.length;
const HOURS = 24;

class EventHeap {
  private times = new Float64Array(1_024);
  private kinds = new Uint8Array(1_024);
  private args = new Int32Array(1_024);
  size = 0;
  time = 0;
  kind = 0;
  arg = 0;

  peekTime(): number {
    return this.size > 0 ? this.times[0] : Infinity;
  }

  push(time: number, kind: number, arg: number): void {
    if (this.size === this.times.length) {
      const grown = this.size * 2;
      const times = new Float64Array(grown); times.set(this.times); this.times = times;
      const kinds = new Uint8Array(grown); kinds.set(this.kinds); this.kinds = kinds;
      const args = new Int32Array(grown); args.set(this.args); this.args = args;
    }
    let index = this.size;
    this.size += 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (this.times[parent] <= time) break;
      this.times[index] = this.times[parent]; this.kinds[index] = this.kinds[parent]; this.args[index] = this.args[parent];
      index = parent;
    }
    this.times[index] = time; this.kinds[index] = kind; this.args[index] = arg;
  }

  /** Removes the earliest event and leaves it in `time`, `kind` and `arg`. */
  pop(): void {
    this.time = this.times[0]; this.kind = this.kinds[0]; this.arg = this.args[0];
    this.size -= 1;
    if (this.size === 0) return;
    const time = this.times[this.size];
    const kind = this.kinds[this.size];
    const arg = this.args[this.size];
    let index = 0;
    for (;;) {
      let child = 2 * index + 1;
      if (child >= this.size) break;
      if (child + 1 < this.size && this.times[child + 1] < this.times[child]) child += 1;
      if (this.times[child] >= time) break;
      this.times[index] = this.times[child]; this.kinds[index] = this.kinds[child]; this.args[index] = this.args[child];
      index = child;
    }
    this.times[index] = time; this.kinds[index] = kind; this.args[index] = arg;
  }
}

/** A first-in first-out queue of attempt ids. Entries whose attempt is no longer waiting are skipped by the reader. */
class Fifo {
  items = new Int32Array(256);
  head = 0;
  tail = 0;

  push(value: number): void {
    if (this.tail === this.items.length) {
      if (this.head > this.items.length >> 1) {
        this.items.copyWithin(0, this.head, this.tail);
        this.tail -= this.head;
        this.head = 0;
      } else {
        const grown = new Int32Array(this.items.length * 2);
        grown.set(this.items);
        this.items = grown;
      }
    }
    this.items[this.tail] = value;
    this.tail += 1;
  }
}

const quantiles = (values: Float64Array, count: number): Quantiles => {
  if (count === 0) return { mean: 0, p50: 0, p95: 0, p99: 0 };
  const sorted = values.slice(0, count).sort();
  let sum = 0;
  for (let index = 0; index < count; index += 1) sum += sorted[index];
  const at = (share: number): number => {
    const rank = share * (count - 1);
    const low = Math.floor(rank);
    const high = Math.ceil(rank);
    return sorted[low] + (sorted[high] - sorted[low]) * (rank - low);
  };
  return { mean: sum / count, p50: at(0.5), p95: at(0.95), p99: at(0.99) };
};

export const runFlood = (input: FloodInput): FloodRun => {
  const { draws, model, profiles, scenario, defences, aiPlaneUp } = input;
  const operations = profiles.operations;
  const persons = draws.persons;
  const total = draws.attempts;
  const assist = aiPlaneUp && defences.assist;
  const sick = scenario.baseline.sickLeave;
  const planned = plannedSeats(model);
  const pickup = model.pickupSeconds;

  const arrival = new Float64Array(total).fill(-1);
  const startAt = new Float64Array(total).fill(-1);
  const state = new Uint8Array(total);
  const lane = new Uint8Array(total);
  const queueCentre = new Int8Array(total);
  const personOf = new Int32Array(total);
  for (let person = 0; person < persons; person += 1) {
    for (let slot = 0; slot < draws.attemptCount[person]; slot += 1) personOf[draws.attemptBase[person] + slot] = person;
  }
  const outcome = new Uint8Array(persons);
  const timeToReach = new Float32Array(persons).fill(-1);
  const everInSlowLane = new Uint8Array(persons);

  const onDuty = new Int32Array(CENTRES);
  const busy = new Int32Array(CENTRES);
  const waitingNormal = new Int32Array(CENTRES);
  const normalQueue = Array.from({ length: CENTRES }, () => new Fifo());
  const slowQueue = new Fifo();
  let waitingSlow = 0;
  let waitingOrdinary = 0;
  let waitingRogue = 0;
  let waitingTotal = 0;
  let totalBusy = 0;
  let credit = 0;
  const heap = new EventHeap();

  const detector = createDetector({
    buckets: operations.signatureBuckets, windowSeconds: operations.detector.windowSeconds,
    minMatches: operations.detector.minMatches, quietSeconds: operations.lane.quietSeconds
  });
  const laneUntilSignature = new Float64Array(operations.signatureBuckets);
  let unlocatableUntil = 0;
  const throttled = new Uint8Array(operations.signatureBuckets);
  const arrivalsBySignature = new Int32Array(operations.signatureBuckets);
  let overloadSince = -1;
  let callInActive = false;
  let callInEndsAt = 0;

  const mitigation: Mitigation = { overloadDeclaredAt: null, detections: [], approvals: [], callInAt: null, throttles: [] };
  const waveOfSignature = (signature: number): number => {
    for (let wave = 0; wave < draws.waveSignature.length; wave += 1) if (draws.waveSignature[wave] === signature) return wave;
    return -1;
  };

  const operatorSeconds = Object.fromEntries(callerKinds.map((kind) => [kind, 0])) as Record<CallerKind, number>;
  let busyInDay = 0;
  let capacityInDay = 0;
  let lastCapacityAt = 0;
  let peakBusy = 0;
  let peakWaiting = 0;
  let peakAssisted = 0;
  let humanJudgement = 0;
  let abandonedAttempts = 0;
  let throttledAttempts = 0;
  let startedAttempts = 0;

  // The timeline: the longest queue and the most seats busy in each step.
  const wantTimeline = input.timeline === true;
  const stepOrdinary = wantTimeline ? new Int32Array(TIMELINE_STEPS) : null;
  const stepRogue = wantTimeline ? new Int32Array(TIMELINE_STEPS) : null;
  const stepBusy = wantTimeline ? new Int32Array(TIMELINE_STEPS) : null;
  const stepSeats = wantTimeline ? new Int32Array(TIMELINE_STEPS) : null;
  let stepNow = 0;
  const advanceTimeline = (time: number): void => {
    if (!wantTimeline) return;
    const target = Math.min(TIMELINE_STEPS - 1, Math.floor(time / TIMELINE_STEP_SECONDS));
    while (stepNow < target) {
      stepNow += 1;
      stepOrdinary![stepNow] = waitingOrdinary;
      stepRogue![stepNow] = waitingRogue;
      stepBusy![stepNow] = totalBusy;
      stepSeats![stepNow] = onDuty.reduce((sum, seats) => sum + seats, 0);
    }
  };
  const recordTimeline = (time: number): void => {
    // The step of 23:55 stands for the day: what happens after midnight (the queue draining) is not part of it.
    if (!wantTimeline || time >= DAY_SECONDS) return;
    if (waitingOrdinary > stepOrdinary![stepNow]) stepOrdinary![stepNow] = waitingOrdinary;
    if (waitingRogue > stepRogue![stepNow]) stepRogue![stepNow] = waitingRogue;
    if (totalBusy > stepBusy![stepNow]) stepBusy![stepNow] = totalBusy;
    stepSeats![stepNow] = onDuty.reduce((sum, seats) => sum + seats, 0);
  };

  const seatsAt = (centre: number, hour: number): number => {
    const slot = hour % HOURS;
    const base = Math.max(1, Math.floor(planned[centre][slot] * (1 - sick) + draws.seatRounding[centre * HOURS + slot]));
    return callInActive ? base + Math.ceil(planned[centre][slot] * operations.callIn.extraShare) : base;
  };

  const headOf = (queue: Fifo): number => {
    while (queue.head < queue.tail) {
      const attempt = queue.items[queue.head];
      if (state[attempt] === WAITING) return attempt;
      queue.head += 1;
    }
    return -1;
  };

  const countWaiting = (attempt: number, delta: 1 | -1): void => {
    if (lane[attempt] === 1) waitingSlow += delta;
    else waitingNormal[queueCentre[attempt]] += delta;
    if (draws.kind[personOf[attempt]] > nuisanceKind) waitingRogue += delta;
    else waitingOrdinary += delta;
    waitingTotal += delta;
    if (waitingTotal > peakWaiting) peakWaiting = waitingTotal;
  };

  let penaltyOfPick = 0;

  /** The call a free seat at `centre` takes next, or -1. Its own queue first, then a call that has waited at another centre. */
  const pickNext = (centre: number, time: number): number => {
    penaltyOfPick = 0;
    const own = headOf(normalQueue[centre]);
    let normal = own;
    if (own < 0) {
      let oldest = Infinity;
      for (let other = 0; other < CENTRES; other += 1) {
        if (other === centre) continue;
        const head = headOf(normalQueue[other]);
        if (head >= 0 && time - arrival[head] >= model.overflowAfterSeconds && arrival[head] < oldest) {
          oldest = arrival[head];
          normal = head;
        }
      }
    }
    const slow = headOf(slowQueue);
    if (slow >= 0 && normal >= 0) {
      // Both lanes have callers waiting: the slow lane is guaranteed its share of the calls taken.
      credit += operations.lane.fairShare;
      if (credit >= 1) {
        credit -= 1;
        return slow;
      }
    } else if (slow >= 0) {
      return slow;
    }
    if (normal >= 0 && own < 0) penaltyOfPick = model.transferPenaltySeconds;
    return normal;
  };

  const startService = (attempt: number, centre: number, time: number, penalty: number): void => {
    const person = personOf[attempt];
    const kind = draws.kind[person];
    const rogue = kind > nuisanceKind;
    if (state[attempt] === WAITING) countWaiting(attempt, -1);
    state[attempt] = SERVING;
    busy[centre] += 1;
    totalBusy += 1;
    if (totalBusy > peakBusy) peakBusy = totalBusy;
    if (assist && totalBusy > peakAssisted) peakAssisted = totalBusy;
    startedAttempts += 1;
    const start = time + penalty;
    startAt[attempt] = start;
    const flagged = assist && detector.active(draws.signature[person], time);
    let seconds: number;
    let released = false;
    if (rogue) {
      seconds = flagged ? draws.flaggedSeconds[person] : draws.serviceSeconds[person];
    } else if (flagged && draws.silent[person] === 1 && draws.releaseU[person] < operations.releaseBias) {
      seconds = RELEASE_SECONDS;
      released = true;
    } else {
      seconds = draws.serviceSeconds[person] * (assist ? 1 - operations.genuineHandlingReduction : 1);
    }
    const end = start + seconds;
    heap.push(end, END, attempt);
    operatorSeconds[callerKinds[kind]] += penalty + seconds;
    busyInDay += Math.max(0, Math.min(end, DAY_SECONDS) - time);
    if (outcome[person] === PENDING) {
      outcome[person] = released ? RELEASED : REACHED;
      timeToReach[person] = pickup + start - draws.firstArrival[person];
    }
    if (rogue && draws.claimsAddress[person] === 1) humanJudgement += 1;
    queueCentre[attempt] = centre;
  };

  const fillSeats = (centre: number, time: number): void => {
    while (busy[centre] < onDuty[centre]) {
      const next = pickNext(centre, time);
      if (next < 0) break;
      startService(next, centre, time, penaltyOfPick);
    }
  };

  const idleCentre = (preferred: number): number => {
    if (busy[preferred] < onDuty[preferred]) return preferred;
    let best = -1;
    let bestIdle = 0;
    for (let centre = 0; centre < CENTRES; centre += 1) {
      const idle = onDuty[centre] - busy[centre];
      if (idle > bestIdle) { best = centre; bestIdle = idle; }
    }
    return best;
  };

  const setRoster = (time: number): void => {
    const until = Math.min(time, DAY_SECONDS);
    capacityInDay += onDuty.reduce((sum, seats) => sum + seats, 0) * Math.max(0, until - lastCapacityAt);
    lastCapacityAt = Math.max(lastCapacityAt, until);
    const hour = Math.floor(time / 3_600);
    for (let centre = 0; centre < CENTRES; centre += 1) onDuty[centre] = seatsAt(centre, hour);
    for (let centre = 0; centre < CENTRES; centre += 1) fillSeats(centre, time);
  };

  const noteOverload = (time: number): void => {
    if (mitigation.overloadDeclaredAt !== null || !(defences.callIn || defences.unlocatableLane || defences.throttle)) return;
    let longest = 0;
    for (let centre = 0; centre < CENTRES; centre += 1) {
      const head = headOf(normalQueue[centre]);
      if (head >= 0) longest = Math.max(longest, time - arrival[head]);
    }
    const slow = headOf(slowQueue);
    if (slow >= 0) longest = Math.max(longest, time - arrival[slow]);
    if (longest <= operations.overload.waitSeconds) {
      overloadSince = -1;
      return;
    }
    if (overloadSince < 0) overloadSince = time;
    if (time - overloadSince < operations.overload.sustainedSeconds) return;
    mitigation.overloadDeclaredAt = time;
    if (defences.callIn) heap.push(time + operations.callIn.delaySeconds, CALL_IN, 0);
    if (defences.unlocatableLane) {
      heap.push(time + (aiPlaneUp ? 0 : operations.manualDetectionSeconds) + operations.supervisorApprovalSeconds, APPROVE_UNLOCATABLE, 0);
    }
    // Without the AI plane nobody has the signature, so the carriers are given the busiest origin after the manual delay.
    if (defences.throttle && !assist) heap.push(time + operations.throttle.delayManualSeconds, THROTTLE, -1);
  };

  const hangUp = (attempt: number, time: number): void => {
    const person = personOf[attempt];
    const slot = attempt - draws.attemptBase[person];
    if (draws.tryAgain[attempt] === 1 && slot + 1 < draws.attemptCount[person]) {
      heap.push(time + draws.retryDelay[attempt], REDIAL, attempt + 1);
    } else if (outcome[person] === PENDING) {
      outcome[person] = GAVE_UP;
    }
  };

  const arrive = (attempt: number, time: number): void => {
    arrival[attempt] = time;
    const person = personOf[attempt];
    const signature = draws.signature[person];
    arrivalsBySignature[signature] += 1;
    if (throttled[signature] === 1 && draws.throttleU[attempt] < operations.throttle.efficacy) {
      state[attempt] = THROTTLED;
      throttledAttempts += 1;
      hangUp(attempt, time);
      return;
    }
    if (assist) {
      const found: Detection | null = detector.observe(time, signature);
      if (found) {
        mitigation.detections.push({ at: found.at, signature: found.signature, wave: waveOfSignature(found.signature) });
        if (defences.signatureLane) heap.push(found.at + operations.supervisorApprovalSeconds, APPROVE_SIGNATURE, found.signature);
        if (defences.throttle) heap.push(found.at + operations.throttle.delayWithEvidenceSeconds, THROTTLE, found.signature);
      }
    }
    let slow = false;
    if (assist && defences.signatureLane && laneUntilSignature[signature] > 0) {
      if (time <= laneUntilSignature[signature]) {
        slow = true;
        laneUntilSignature[signature] = time + operations.lane.quietSeconds;
      } else {
        laneUntilSignature[signature] = 0;
      }
    }
    if (!slow && defences.unlocatableLane && draws.position[person] === noPosition && unlocatableUntil > 0) {
      if (time <= unlocatableUntil) {
        slow = true;
        unlocatableUntil = time + operations.lane.quietSeconds;
      } else {
        unlocatableUntil = 0;
      }
    }
    lane[attempt] = slow ? 1 : 0;
    if (slow) everInSlowLane[person] = 1;
    const home = draws.home[person];
    queueCentre[attempt] = home;
    const target = slow ? idleCentre(home) : busy[home] < onDuty[home] ? home : -1;
    if (target >= 0) {
      startService(attempt, target, time, 0);
    } else {
      state[attempt] = WAITING;
      countWaiting(attempt, 1);
      (slow ? slowQueue : normalQueue[home]).push(attempt);
      if (!slow) heap.push(time + model.overflowAfterSeconds, OVERFLOW, attempt);
      if (Number.isFinite(draws.patience[attempt])) heap.push(time + draws.patience[attempt], ABANDON, attempt);
    }
    noteOverload(time);
  };

  // Day starts: the roster of hour zero, then one roster event per hour.
  for (let centre = 0; centre < CENTRES; centre += 1) onDuty[centre] = seatsAt(centre, 0);
  for (let hour = 1; hour * 3_600 <= HORIZON_SECONDS; hour += 1) heap.push(hour * 3_600, ROSTER, hour);
  if (wantTimeline) {
    stepSeats![0] = onDuty.reduce((sum, seats) => sum + seats, 0);
  }

  let nextPerson = 0;
  for (;;) {
    const nextFirst = nextPerson < persons ? draws.firstArrival[nextPerson] : Infinity;
    const nextEvent = heap.peekTime();
    const time = Math.min(nextFirst, nextEvent);
    if (time === Infinity || time > HORIZON_SECONDS) break;
    advanceTimeline(time);
    if (nextFirst <= nextEvent) {
      arrive(draws.attemptBase[nextPerson], nextFirst);
      nextPerson += 1;
    } else {
      heap.pop();
      const attempt = heap.arg;
      switch (heap.kind) {
        case REDIAL:
          arrive(attempt, heap.time);
          break;
        case END: {
          const centre = queueCentre[attempt];
          state[attempt] = ANSWERED;
          busy[centre] -= 1;
          totalBusy -= 1;
          fillSeats(centre, heap.time);
          noteOverload(heap.time);
          break;
        }
        case ABANDON:
          if (state[attempt] === WAITING) {
            countWaiting(attempt, -1);
            state[attempt] = ABANDONED;
            abandonedAttempts += 1;
            hangUp(attempt, heap.time);
          }
          break;
        case OVERFLOW:
          if (state[attempt] === WAITING && lane[attempt] === 0) {
            const home = queueCentre[attempt];
            let target = -1;
            let bestIdle = 0;
            for (let centre = 0; centre < CENTRES; centre += 1) {
              if (centre === home) continue;
              const idle = onDuty[centre] - busy[centre];
              if (idle > bestIdle) { target = centre; bestIdle = idle; }
            }
            if (target >= 0) startService(attempt, target, heap.time, model.transferPenaltySeconds);
          }
          break;
        case ROSTER:
          if (callInActive && heap.time >= callInEndsAt) callInActive = false;
          setRoster(heap.time);
          break;
        case APPROVE_SIGNATURE:
          if (detector.active(attempt, heap.time)) {
            laneUntilSignature[attempt] = heap.time + operations.lane.quietSeconds;
            mitigation.approvals.push({ at: heap.time, target: "signature", signature: attempt, wave: waveOfSignature(attempt) });
          }
          break;
        case APPROVE_UNLOCATABLE:
          unlocatableUntil = heap.time + operations.lane.quietSeconds;
          mitigation.approvals.push({ at: heap.time, target: "unlocatable" });
          break;
        case CALL_IN:
          callInActive = true;
          callInEndsAt = heap.time + operations.callIn.durationSeconds;
          mitigation.callInAt = heap.time;
          setRoster(heap.time);
          break;
        case THROTTLE: {
          let signature = attempt;
          if (signature < 0) {
            let busiest = 0;
            for (let bucket = 1; bucket < arrivalsBySignature.length; bucket += 1) if (arrivalsBySignature[bucket] > arrivalsBySignature[busiest]) busiest = bucket;
            // The carriers are only asked when one origin is plainly the flood.
            if (arrivalsBySignature[busiest] >= operations.detector.minMatches * 4) signature = busiest;
          }
          if (signature >= 0 && throttled[signature] === 0) {
            throttled[signature] = 1;
            mitigation.throttles.push({ at: heap.time, signature, wave: waveOfSignature(signature) });
          }
          break;
        }
        default:
          break;
      }
    }
    recordTimeline(time);
  }
  advanceTimeline(DAY_SECONDS - 1);
  capacityInDay += onDuty.reduce((sum, seats) => sum + seats, 0) * Math.max(0, DAY_SECONDS - lastCapacityAt);

  // Callers still waiting, or between a hang-up and the next try, when the run ended.
  let waitingAtEnd = 0;
  let dialled = 0;
  for (let attempt = 0; attempt < total; attempt += 1) {
    if (state[attempt] === WAITING) waitingAtEnd += 1;
    if (arrival[attempt] >= 0) dialled += 1;
  }

  const waves = scenario.waves;
  const windowStart = waves.length ? Math.min(...waves.map((wave) => wave.startHour * 3_600)) : 0;
  const windowEnd = waves.length ? Math.min(DAY_SECONDS, Math.max(...waves.map((wave) => wave.startHour * 3_600 + wave.durationMinutes * 60)) + 1_800) : DAY_SECONDS;

  const scratch = new Float64Array(persons);
  const statsFor = (select: (person: number) => boolean): GroupStats => {
    let count = 0;
    let reached = 0;
    let gaveUp = 0;
    let stillWaiting = 0;
    let released = 0;
    let within30 = 0;
    let within60 = 0;
    let answered = 0;
    let answeredWithin30 = 0;
    let attempts = 0;
    for (let person = 0; person < persons; person += 1) {
      if (!select(person)) continue;
      count += 1;
      const result = outcome[person];
      if (result === REACHED) {
        scratch[reached] = timeToReach[person];
        reached += 1;
        if (timeToReach[person] <= 30) within30 += 1;
        if (timeToReach[person] <= 60) within60 += 1;
      } else if (result === GAVE_UP) gaveUp += 1;
      else if (result === RELEASED) released += 1;
      else stillWaiting += 1;
      const base = draws.attemptBase[person];
      for (let slot = 0; slot < draws.attemptCount[person]; slot += 1) {
        const attempt = base + slot;
        if (arrival[attempt] < 0) continue;
        attempts += 1;
        if (startAt[attempt] >= 0) {
          answered += 1;
          if (pickup + startAt[attempt] - arrival[attempt] <= 30) answeredWithin30 += 1;
        }
      }
    }
    return {
      persons: count, reached, gaveUp, stillWaiting, releasedWrongly: released, reachedWithin30: within30, reachedWithin60: within60,
      timeToReach: quantiles(scratch, reached), answeredAttempts: answered, answeredWithin30, attempts
    };
  };

  const kindIs = (person: number, kind: CallerKind): boolean => callerKinds[draws.kind[person]] === kind;
  const inWindow = (person: number): boolean => draws.firstArrival[person] >= windowStart && draws.firstArrival[person] <= windowEnd;
  const isGenuine = (person: number): boolean => kindIs(person, "genuine");
  const pair = (select: (person: number) => boolean) => ({
    day: statsFor(select),
    window: statsFor((person) => inWindow(person) && select(person))
  });

  const byKind = Object.fromEntries(callerKinds.map((kind) => [kind, statsFor((person) => kindIs(person, kind))])) as Record<CallerKind, GroupStats>;

  let timeline: Timeline | null = null;
  if (wantTimeline) {
    const waits: number[][] = Array.from({ length: TIMELINE_STEPS }, () => []);
    for (let attempt = 0; attempt < total; attempt += 1) {
      if (startAt[attempt] < 0 || draws.kind[personOf[attempt]] > nuisanceKind) continue;
      const step = Math.min(TIMELINE_STEPS - 1, Math.floor(arrival[attempt] / TIMELINE_STEP_SECONDS));
      waits[step].push(pickup + startAt[attempt] - arrival[attempt]);
    }
    timeline = {
      stepSeconds: TIMELINE_STEP_SECONDS,
      waitingOrdinary: Array.from(stepOrdinary!), waitingRogue: Array.from(stepRogue!), busy: Array.from(stepBusy!), seats: Array.from(stepSeats!),
      ordinaryP95Wait: waits.map((values) => (values.length ? quantiles(Float64Array.from(values), values.length).p95 : 0))
    };
  }

  const rogueSeconds = callerKinds.filter((kind) => kind !== "genuine" && kind !== "nuisance").reduce((sum, kind) => sum + operatorSeconds[kind], 0);
  const allSeconds = rogueSeconds + operatorSeconds.genuine + operatorSeconds.nuisance;

  return {
    byKind,
    genuine: pair(isGenuine),
    genuineNeedingUnit: pair((person) => isGenuine(person) && draws.needsUnit[person] === 1),
    genuineNoPosition: pair((person) => isGenuine(person) && draws.position[person] === noPosition),
    genuineInSlowLane: pair((person) => isGenuine(person) && everInSlowLane[person] === 1),
    window: { startSecond: windowStart, endSecond: windowEnd },
    operator: {
      seconds: operatorSeconds,
      capacitySeconds: capacityInDay,
      occupancy: capacityInDay > 0 ? Math.min(1, busyInDay / capacityInDay) : 0,
      rogueShare: allSeconds > 0 ? rogueSeconds / allSeconds : 0,
      peakBusySeats: peakBusy,
      peakWaiting
    },
    humanJudgementCalls: humanJudgement,
    peakAssistedSessions: peakAssisted,
    mitigation,
    attempts: { slots: total, dialled, started: startedAttempts, abandoned: abandonedAttempts, throttled: throttledAttempts, waitingAtEnd },
    droppedBySystem: 0,
    timeline
  };
};
