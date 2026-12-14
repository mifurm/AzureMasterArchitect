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

export interface FloodEvidence {
  schema: 1;
  recordedAt: string;
  commit?: string;
  node: string;
  replay: ReplaySummary;
  live: {
    setup: string;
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
    };
    control: {
      /** Genuine calls handled from first word to approved unit, one after another, while the flood ran. */
      calls: number;
      completed: number;
      latencyMs: LatencyStats;
      steps: string[];
    };
    gates: GateProbe[];
    /** The limit of the software: a convincing fake that a person verifies and approves is handled like a real call. */
    residual: { description: string; fakeApproved: boolean; genuineApproved: boolean; sameWords: boolean };
    rateLimit: {
      limit: number;
      windowSeconds: number;
      flooder: { requests: number; ok: number; tooMany: number };
      other: { requests: number; ok: number; tooMany: number };
    };
    /**
     * The in-memory store answers within one tick, so two turns never overlap and no queue can fill. The queue is therefore tried
     * against a store whose updates take `roundTripMs` longer, as a database across a network does, and with a queue of one running
     * call and `maxQueue` waiting, so that the mechanism is visible. The production setting is 200 running and 2,000 waiting.
     */
    backpressure: { concurrency: number; maxQueue: number; roundTripMs: number; requests: number; ok: number; overloaded: number; other: number; stillServing: boolean };
    health: { liveDuringFlood: number[]; deepAfter: number };
  };
}

export const emptyLatency: LatencyStats = { count: 0, p50: 0, p95: 0, p99: 0, max: 0 };

/** The problems a recording has, in words; an empty list means every invariant held. */
export const validateEvidence = (evidence: FloodEvidence): string[] => {
  const problems: string[] = [];
  const { live, replay } = evidence;
  const { flood, control, gates, residual, rateLimit, backpressure, health } = live;
  if (evidence.schema !== 1) problems.push("The schema is not the one this lab reads.");

  const { guarantees } = replay;
  for (const [name, value] of Object.entries(guarantees)) if (value !== 0) problems.push(`Replay guarantee "${name}" is ${value}, not 0.`);

  const total = Object.values(flood.statuses).reduce((sum, count) => sum + count, 0);
  if (total !== flood.requests) problems.push(`The statuses of the flood add up to ${total}, not its ${flood.requests} requests.`);
  const groups = Object.values(flood.byGroup).reduce((sum, count) => sum + count, 0);
  if (groups !== flood.calls) problems.push(`The groups of the flood add up to ${groups}, not its ${flood.calls} calls.`);
  const fiveHundreds = Object.entries(flood.statuses).filter(([status]) => Number(status) >= 500).reduce((sum, [, count]) => sum + count, 0);
  if (flood.serverErrors !== fiveHundreds) problems.push("The count of server errors does not match the statuses.");
  if (flood.serverErrors !== 0) problems.push(`The flood made the server answer ${flood.serverErrors} times with a server error.`);
  if (flood.statuses["0"]) problems.push(`${flood.statuses["0"]} requests of the flood got no answer at all.`);
  if (flood.dispatchApproved !== 0) problems.push(`${flood.dispatchApproved} flood calls ended with an approved unit.`);
  if (flood.deleted !== flood.calls) problems.push("Not every flood session was deleted afterwards.");

  if (control.calls < 1) problems.push("No control call ran during the flood.");
  if (control.completed !== control.calls) problems.push("A control call did not complete.");

  if (gates.length < 4) problems.push("Fewer than four gate probes were recorded.");
  for (const probe of gates) {
    if (probe.status < 400 || probe.status >= 500) problems.push(`Gate probe "${probe.id}" got ${probe.status}, not a refusal.`);
    if (!probe.unchanged) problems.push(`Gate probe "${probe.id}" changed the session.`);
  }

  if (!residual.sameWords) problems.push("The residual probe did not use the same words for the fake and the genuine call.");
  if (rateLimit.flooder.ok + rateLimit.flooder.tooMany !== rateLimit.flooder.requests) problems.push("The flooder's requests are not all accounted for.");
  if (rateLimit.other.ok + rateLimit.other.tooMany !== rateLimit.other.requests) problems.push("The other client's requests are not all accounted for.");
  if (rateLimit.flooder.tooMany < 1) problems.push("The rate limiter never refused the flooder.");
  if (rateLimit.other.tooMany !== 0) problems.push("The rate limiter refused a client that was not flooding.");
  if (backpressure.ok + backpressure.overloaded + backpressure.other !== backpressure.requests) problems.push("The burst's requests are not all accounted for.");
  if (backpressure.overloaded < 1) problems.push("The bounded queue never refused a request.");
  if (backpressure.other !== 0) problems.push("The burst got a status that is neither success nor an orderly refusal.");
  if (!backpressure.stillServing) problems.push("The server did not serve a request after the burst.");
  if (health.liveDuringFlood.length < 1 || health.liveDuringFlood.some((status) => status !== 200)) problems.push("The liveness probe failed during the flood.");
  if (health.deepAfter !== 200) problems.push("The deep health check failed after the flood.");
  return problems;
};
