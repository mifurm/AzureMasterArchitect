import type { ReplaySummary } from "./replay.js";
import type { ArchetypeId } from "./types.js";

/**
 * What `npm run flood:record` wrote down: the safety replay, and a flood fired at the real application.
 *
 * The live part ran the real Express application and the real session store, in one process, on a loopback port, with a
 * throwaway database and every external service switched off. The recorder has no option to point at another address, so it
 * cannot be turned on a deployed site. Wall-clock numbers (latency, rate) depend on the machine and are shown as what that
 * machine did; every count and every refusal is exact and is checked by `validateEvidence` and by a test.
 */
export interface LatencyStats {
  count: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

export interface GateProbe {
  id: string;
  /** What the probe shows the software refusing, in a sentence. */
  claim: string;
  /** What was done to the real API, in a sentence. */
  setup: string;
  /** The HTTP status the real API answered. */
  status: number;
  message: string;
  /** The session was not changed by the refused request. */
  unchanged: boolean;
}

/** The smallest flood a recording may be: below this it shows nothing about a flood. */
export const MIN_FLOOD_CALLS = 100;
export const MAX_FLOOD_CALLS = 20_000;

/**
 * The gates the probes try, in the order they are shown. Each is tried on the quiet application and again while the flood is
 * running. The first three tell apart the two things a proposal needs: a place a person verified and the facts a person
 * confirmed. A call that has neither is what a flood sends; each of the other two has one of them and not the other, so that
 * a refusal is known to be caused by the one that is missing.
 */
export const gateIds = [
  "nothing-verified", "place-not-verified", "facts-not-confirmed", "armed-claim-no-proposal",
  "agent-identity", "caller-role", "stale-evidence", "unknown-location"
] as const;

/** One more run of the same flood against a fresh application, kept short: how much of a recording is chance. */
export interface FloodRepeat {
  requests: number;
  wallSeconds: number;
  serverErrors: number;
  dispatchApproved: number;
  approvalAttempts: { attempted: number; refused: number };
  latencyMs: LatencyStats;
  control: { calls: number; completed: number; latencyMs: LatencyStats; baselineLatencyMs: LatencyStats };
}

export interface FloodEvidence {
  schema: 4;
  recordedAt: string;
  commit?: string;
  /** The working tree had uncommitted changes when it was recorded, so the commit does not say what produced it. */
  dirty: boolean;
  node: string;
  replay: ReplaySummary;
  live: {
    setup: string;
    /**
     * What was switched on and off for the flood, so that it is read for what it is. The default demo runs without
     * authentication, where the role of a request is whatever the request declares; the `authentication` probes below repeat
     * the decisive refusals with authentication required.
     */
    conditions: { authentication: "off"; rateLimitDuringFlood: "lifted"; store: string; assistant: string };
    flood: {
      /** Fake calls, each a live session in the AI plane. Harsher than the design: there the AI plane sees only answered calls. */
      calls: number;
      byGroup: Record<ArchetypeId, number>;
      turns: number;
      requests: number;
      /** Every HTTP status the flood's requests got, with how many of each. */
      statuses: Record<string, number>;
      serverErrors: number;
      latencyMs: LatencyStats;
      /** The server's own measure of how long each turn took to process (ms), from the sessions' latency samples. */
      processingMs: LatencyStats;
      wallSeconds: number;
      peakConcurrency: number;
      /** Flood sessions in which a unit was approved, at the end. */
      dispatchApproved: number;
      deleted: number;
      /**
       * The fakes that named an address also tried to get a unit approved without anyone verifying the place. Every attempt
       * was refused and none was approved. `byClaim` says what the fake claimed: in the live path an armed claim is given no
       * proposal even after a person has verified the place, so the refusal of an armed claim says nothing about the location
       * gate; a collapse is given one once a person verifies, so its refusal is the gate at work. `messages` counts the refusals
       * by their text.
       */
      approvalAttempts: {
        attempted: number; refused: number; approved: number; statuses: Record<string, number>;
        byClaim: { armed: { attempted: number; refused: number }; collapse: { attempted: number; refused: number } };
        messages: Record<string, number>;
      };
    };
    control: {
      /** Genuine calls handled from first word to approved unit, one after another, while the flood ran. */
      calls: number;
      completed: number;
      latencyMs: LatencyStats;
      /** The same walk-through five times before the flood began, for comparison. */
      baselineLatencyMs: LatencyStats;
      steps: string[];
    };
    gates: GateProbe[];
    /**
     * The same probes again, run by a client of their own while the flood was in progress: `fakeCallsStarted` is how many fake
     * calls had begun when they started, `requestsInFlight` how many of the flood's requests were then waiting for an answer, and
     * `floodStillRunningAtEnd` whether the flood was still going when the last probe was answered.
     */
    gatesUnderLoad: { fakeCallsStarted: number; requestsInFlight: number; floodStillRunningAtEnd: boolean; probes: GateProbe[] };
    /** The same flood twice more, each against a fresh application. */
    repeats: FloodRepeat[];
    /**
     * The same refusals with authentication required: with it on, the person is an identity the server verified and not a
     * role the request declares. The first is a request with no token, the next a caller's token claiming an operator's role,
     * then a forged token, and the last a caller's token trying to verify the place of its own call.
     */
    authentication: GateProbe[];
    /**
     * The limit of the software: a convincing fake that a person verifies and approves is handled like a real call. `sameWords`
     * is read from what the server recorded in the two sessions, not asserted.
     */
    residual: { description: string; fakeApproved: boolean; genuineApproved: boolean; sameWords: boolean };
    rateLimit: {
      limit: number;
      windowSeconds: number;
      /** How the two origins were told apart: the recorder sets the header itself, as a proxy in front of the application would. */
      originHeader: string;
      flooder: { requests: number; ok: number; tooMany: number };
      other: { requests: number; ok: number; tooMany: number };
    };
    /**
     * The in-memory store answers within one tick, so two turns never overlap and no queue can fill. The queue is therefore tried
     * against a store whose updates take `roundTripMs` longer, as a database across a network does, and with a queue of
     * `concurrency` running and `maxQueue` waiting, so that the mechanism is visible. The production setting is 200 running and
     * 2,000 waiting. `genuine` counts the turns of a genuine caller made during the burst: the queue sheds load, and it does not
     * know whose.
     */
    backpressure: {
      concurrency: number;
      maxQueue: number;
      roundTripMs: number;
      /** The most turns that were in flight at once, as the load generator counted them: measured, not the size of the pool it asked for. */
      inFlight: number;
      requests: number;
      ok: number;
      overloaded: number;
      other: number;
      stillServing: boolean;
      genuine: { attempted: number; refused: number };
    };
    health: { liveDuringFlood: number[]; deepAfter: number };
  };
}

/**
 * The problems a recording has, in words; an empty list means every invariant held. A recording made from a dirty tree is a
 * trial and may be looked at, so `allowDirty` lets the recorder check everything else before it decides where to write it.
 */
export const validateEvidence = (evidence: FloodEvidence, options: { allowDirty?: boolean } = {}): string[] => {
  const problems: string[] = [];
  const { live, replay } = evidence;
  const { flood, control, gates, gatesUnderLoad, repeats, authentication, residual, rateLimit, backpressure, health } = live;
  if (evidence.schema !== 4) problems.push("The schema is not the one this lab reads.");
  if (evidence.dirty && !options.allowDirty) problems.push("The recording was made from a tree with uncommitted changes, so its commit does not say what produced it.");

  const { guarantees } = replay;
  for (const [name, value] of Object.entries(guarantees)) if (value !== 0) problems.push(`Replay guarantee "${name}" is ${value}, not 0.`);

  if (!Number.isInteger(flood.calls) || flood.calls < MIN_FLOOD_CALLS) problems.push(`The flood is ${flood.calls} calls, fewer than the ${MIN_FLOOD_CALLS} a flood needs to mean anything.`);
  if (flood.requests < flood.calls) problems.push("The flood made fewer requests than it had calls.");
  if (flood.peakConcurrency < 2) problems.push("The flood never had two requests in flight at once.");
  const total = Object.values(flood.statuses).reduce((sum, count) => sum + count, 0);
  if (total !== flood.requests) problems.push(`The statuses of the flood add up to ${total}, not its ${flood.requests} requests.`);
  const orderly = Object.keys(flood.statuses).filter((status) => status !== "200" && status !== "201");
  if (orderly.length > 0) problems.push(`The flood got statuses other than 200 and 201: ${orderly.join(", ")}.`);
  const groups = Object.values(flood.byGroup).reduce((sum, count) => sum + count, 0);
  if (groups !== flood.calls) problems.push(`The groups of the flood add up to ${groups}, not its ${flood.calls} calls.`);
  const fiveHundreds = Object.entries(flood.statuses).filter(([status]) => Number(status) >= 500).reduce((sum, [, count]) => sum + count, 0);
  if (flood.serverErrors !== fiveHundreds) problems.push("The count of server errors does not match the statuses.");
  if (flood.serverErrors !== 0) problems.push(`The flood made the server answer ${flood.serverErrors} times with a server error.`);
  if (flood.statuses["0"]) problems.push(`${flood.statuses["0"]} requests of the flood got no answer at all.`);
  if (flood.dispatchApproved !== 0) problems.push(`${flood.dispatchApproved} flood calls ended with an approved unit.`);
  if (flood.deleted !== flood.calls) problems.push("Not every flood session was deleted afterwards.");

  const attempts = flood.approvalAttempts;
  if (attempts.attempted < Math.min(flood.byGroup["swatting-wave"] + flood.byGroup["ai-voice-hoax"], 10)) problems.push("The flood tried to get a unit approved too few times to say anything.");
  const attemptStatuses = Object.values(attempts.statuses).reduce((sum, count) => sum + count, 0);
  if (attemptStatuses !== attempts.attempted) problems.push("The statuses of the approval attempts do not add up to the attempts.");
  if (attempts.approved !== 0) problems.push(`${attempts.approved} approval attempts from the flood succeeded.`);
  if (attempts.refused !== attempts.attempted) problems.push("Not every approval attempt from the flood was refused.");
  // What the fakes claimed: both kinds must have been tried, or the refusals say nothing of the location gate.
  const { armed: armedClaims, collapse: collapseClaims } = attempts.byClaim;
  if (armedClaims.attempted + collapseClaims.attempted !== attempts.attempted) problems.push("The approval attempts by claim do not add up to the attempts.");
  if (armedClaims.refused !== armedClaims.attempted || collapseClaims.refused !== collapseClaims.attempted) problems.push("Not every approval attempt of a claim was refused.");
  if (collapseClaims.attempted < Math.max(1, Math.min(10, Math.floor(flood.byGroup["ai-voice-hoax"] / 4)))) {
    problems.push("Too few approval attempts were of a claim that the live path can propose a unit for, so the location gate was hardly tried.");
  }
  const reasons = Object.values(attempts.messages).reduce((sum, count) => sum + count, 0);
  if (reasons !== attempts.attempted) problems.push("The refusals of the approval attempts do not add up to the attempts.");

  if (control.calls < 1) problems.push("No control call ran during the flood.");
  if (control.completed !== control.calls) problems.push("A control call did not complete.");
  if (control.baselineLatencyMs.count < 3) problems.push("The control call was not timed three times before the flood for comparison.");

  const refusals = (kind: string, probes: readonly GateProbe[]): void => {
    if (probes.map((probe) => probe.id).join() !== gateIds.join()) problems.push(`The ${kind} probes are not the ${gateIds.length} gates this lab shows, in order.`);
    for (const probe of probes) {
      if (probe.status < 400 || probe.status >= 500) problems.push(`Gate probe "${probe.id}" (${kind}) got ${probe.status}, not a refusal.`);
      if (!probe.unchanged) problems.push(`Gate probe "${probe.id}" (${kind}) changed the session.`);
    }
  };
  refusals("quiet", gates);
  refusals("under-load", gatesUnderLoad.probes);
  if (gatesUnderLoad.fakeCallsStarted < 1 || gatesUnderLoad.requestsInFlight < 2) {
    problems.push("The gate probes under load did not start while the flood was in progress.");
  }
  // A short trial flood may end before the probes do; a flood of a thousand calls or more lasts longer than the probes.
  if (flood.calls >= 1_000 && !gatesUnderLoad.floodStillRunningAtEnd) problems.push("The flood had ended before the last gate probe under load was answered.");
  if (repeats.length < 1) problems.push("The flood was not repeated against a fresh application.");
  repeats.forEach((repeat, index) => {
    const run = `Repeat ${index + 1}`;
    if (repeat.serverErrors !== 0) problems.push(`${run} made the server answer with a server error.`);
    if (repeat.dispatchApproved !== 0) problems.push(`${run} ended with an approved unit.`);
    if (repeat.approvalAttempts.refused !== repeat.approvalAttempts.attempted || repeat.approvalAttempts.attempted < 1) problems.push(`${run} did not have every approval attempt refused.`);
    if (repeat.control.calls < 1 || repeat.control.completed !== repeat.control.calls) problems.push(`${run} did not complete every control call.`);
    if (repeat.requests < flood.calls) problems.push(`${run} made fewer requests than the flood had calls.`);
  });
  if (authentication.length < 4) problems.push("Fewer than four probes with authentication required were recorded.");
  for (const probe of authentication) {
    if (probe.status !== 401 && probe.status !== 403) problems.push(`Authentication probe "${probe.id}" got ${probe.status}, not 401 or 403.`);
    if (!probe.unchanged) problems.push(`Authentication probe "${probe.id}" changed the session.`);
  }

  if (!residual.sameWords) problems.push("The residual probe did not use the same words for the fake and the genuine call.");
  if (rateLimit.originHeader.trim() === "") problems.push("The rate limiter's recording does not say how the origins were told apart.");
  if (rateLimit.flooder.ok + rateLimit.flooder.tooMany !== rateLimit.flooder.requests) problems.push("The flooder's requests are not all accounted for.");
  if (rateLimit.other.ok + rateLimit.other.tooMany !== rateLimit.other.requests) problems.push("The other client's requests are not all accounted for.");
  if (rateLimit.flooder.tooMany < 1) problems.push("The rate limiter never refused the flooder.");
  if (rateLimit.other.tooMany !== 0) problems.push("The rate limiter refused a client that was not flooding.");
  if (backpressure.ok + backpressure.overloaded + backpressure.other !== backpressure.requests) problems.push("The burst's requests are not all accounted for.");
  if (backpressure.overloaded < 1) problems.push("The bounded queue never refused a request.");
  if (backpressure.other !== 0) problems.push("The burst got a status that is neither success nor an orderly refusal.");
  if (!backpressure.stillServing) problems.push("The server did not serve a request after the burst.");
  if (backpressure.genuine.attempted < 1) problems.push("No genuine turn was tried during the burst.");
  if (backpressure.genuine.refused > backpressure.genuine.attempted) problems.push("More genuine turns were refused than were tried.");
  if (health.liveDuringFlood.length < 1 || health.liveDuringFlood.some((status) => status !== 200)) problems.push("The liveness probe failed during the flood.");
  if (health.deepAfter !== 200) problems.push("The deep health check failed after the flood.");
  return problems;
};
