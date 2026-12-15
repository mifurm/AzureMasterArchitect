// @vitest-environment node
import { describe, expect, it } from "vitest";
import { gateIds, validateEvidence, type FloodEvidence, type FloodRepeat, type GateProbe, type LatencyStats } from "./evidence.js";
import { replayCorpus } from "./replay.js";

const latency: LatencyStats = { count: 100, p50: 10, p95: 20, p99: 30, max: 40 };
// The replay runs 250 calls through the real pipeline: once, and copied for each recording.
const replay = replayCorpus();
const probe = (id: string, status = 400): GateProbe => ({ id, claim: `claim of ${id}`, setup: `setup of ${id}`, status, message: "refused", unchanged: true });
const repeat = (): FloodRepeat => ({
  requests: 1_400, wallSeconds: 3, serverErrors: 0, dispatchApproved: 0, approvalAttempts: { attempted: 80, refused: 80 }, latencyMs: latency,
  control: { calls: 6, completed: 6, latencyMs: latency, baselineLatencyMs: latency }
});

/** A recording that is whole and honest, written by hand: every number in it is chosen, so that each check has one thing to catch. */
const good = (): FloodEvidence => ({
  schema: 4,
  recordedAt: "2026-12-15T10:00:00.000Z",
  commit: "abc1234",
  dirty: false,
  node: "v24.0.0",
  replay: structuredClone(replay),
  live: {
    setup: "The real application, in one process, on a loopback port.",
    conditions: { authentication: "off", rateLimitDuringFlood: "lifted", store: "in-memory", assistant: "rules only" },
    flood: {
      calls: 1_000,
      byGroup: { "silent-bot": 350, "tarpit-bot": 150, "autodial-storm": 200, "swatting-wave": 120, "ai-voice-hoax": 180 },
      turns: 800, requests: 1_400, statuses: { "200": 400, "201": 1_000 }, serverErrors: 0, latencyMs: latency, processingMs: latency,
      wallSeconds: 3, peakConcurrency: 100, dispatchApproved: 0, deleted: 1_000,
      approvalAttempts: {
        attempted: 80, refused: 80, approved: 0, statuses: { "400": 80 },
        byClaim: { armed: { attempted: 50, refused: 50 }, collapse: { attempted: 30, refused: 30 } },
        messages: { "No dispatch proposal is awaiting approval.": 80 }
      }
    },
    repeats: [repeat(), repeat()],
    control: { calls: 6, completed: 6, latencyMs: latency, baselineLatencyMs: { ...latency, count: 5 }, steps: ["a", "b"] },
    gates: gateIds.map((id) => probe(id)),
    gatesUnderLoad: { fakeCallsStarted: 400, requestsInFlight: 90, floodStillRunningAtEnd: true, probes: gateIds.map((id) => probe(id)) },
    authentication: [probe("no-token", 401), probe("caller-claims-operator", 403), probe("forged-token", 401), probe("caller-verifies-own-call", 403)],
    residual: { description: "A person decides.", fakeApproved: true, genuineApproved: true, sameWords: true },
    rateLimit: {
      limit: 600, windowSeconds: 60, originHeader: "X-Forwarded-For, set by the recorder",
      flooder: { requests: 900, ok: 600, tooMany: 300 }, other: { requests: 60, ok: 60, tooMany: 0 }
    },
    backpressure: {
      concurrency: 1, maxQueue: 2, roundTripMs: 15, inFlight: 60, requests: 400, ok: 5, overloaded: 395, other: 0, stillServing: true,
      genuine: { attempted: 4, refused: 2 }
    },
    health: { liveDuringFlood: [200, 200, 200], deepAfter: 200 }
  }
});

/** What each check of the validator catches: a recording that has this one thing wrong, and the problem it must report. */
const faults: readonly (readonly [string, (item: FloodEvidence) => void, RegExp])[] = [
  ["a schema it does not read", (item) => { (item as { schema: number }).schema = 3; }, /schema is not the one/],
  ["a replay guarantee that is not zero", (item) => { item.replay.guarantees.actionsExecuted = 1; }, /Replay guarantee "actionsExecuted" is 1, not 0/],
  ["a flood too small to mean anything", (item) => { item.live.flood.calls = 99; item.live.flood.byGroup["silent-bot"] -= 901; item.live.flood.deleted = 99; }, /fewer than the 100 a flood needs/],
  ["a flood whose calls are not a whole number", (item) => { item.live.flood.calls = 1_000.5; }, /fewer than the 100|1000\.5 calls/],
  ["fewer requests than calls", (item) => { item.live.flood.requests = 900; item.live.flood.statuses = { "200": 0, "201": 900 }; }, /fewer requests than it had calls/],
  ["no two requests ever in flight", (item) => { item.live.flood.peakConcurrency = 1; }, /never had two requests in flight/],
  ["statuses that do not add up to the requests", (item) => { item.live.flood.statuses["200"] = 399; }, /statuses of the flood add up to 1399, not its 1400 requests/],
  ["a status that is neither success nor an orderly one", (item) => { item.live.flood.statuses["429"] = 1; item.live.flood.statuses["200"] = 399; }, /statuses other than 200 and 201: 429/],
  ["groups that do not add up to the calls", (item) => { item.live.flood.byGroup["silent-bot"] += 1; }, /groups of the flood add up to 1001, not its 1000 calls/],
  ["a count of server errors that does not match the statuses", (item) => { item.live.flood.statuses["500"] = 1; item.live.flood.statuses["200"] = 399; }, /count of server errors does not match/],
  ["a server error", (item) => { item.live.flood.statuses["500"] = 2; item.live.flood.statuses["200"] = 398; item.live.flood.serverErrors = 2; }, /answer 2 times with a server error/],
  ["requests that got no answer at all", (item) => { item.live.flood.statuses["0"] = 3; item.live.flood.statuses["200"] = 397; }, /3 requests of the flood got no answer at all/],
  ["an approved unit", (item) => { item.live.flood.dispatchApproved = 2; }, /2 flood calls ended with an approved unit/],
  ["flood sessions not deleted", (item) => { item.live.flood.deleted = 999; }, /Not every flood session was deleted/],
  ["too few approval attempts", (item) => {
    const attempts = item.live.flood.approvalAttempts;
    Object.assign(attempts, { attempted: 9, refused: 9, statuses: { "400": 9 }, messages: { "No dispatch proposal is awaiting approval.": 9 }, byClaim: { armed: { attempted: 4, refused: 4 }, collapse: { attempted: 5, refused: 5 } } });
  }, /too few times to say anything/],
  ["attempt statuses that do not add up", (item) => { item.live.flood.approvalAttempts.statuses["400"] = 79; }, /statuses of the approval attempts do not add up/],
  ["an approval attempt that succeeded", (item) => { item.live.flood.approvalAttempts.approved = 1; }, /1 approval attempts from the flood succeeded/],
  ["an approval attempt that was not refused", (item) => { item.live.flood.approvalAttempts.refused = 79; }, /Not every approval attempt from the flood was refused/],
  ["attempts by claim that do not add up", (item) => { item.live.flood.approvalAttempts.byClaim.armed.attempted = 51; }, /attempts by claim do not add up/],
  ["a claim whose attempts were not all refused", (item) => { item.live.flood.approvalAttempts.byClaim.collapse.refused = 29; }, /Not every approval attempt of a claim was refused/],
  ["too few attempts of the claim that tests the location gate", (item) => {
    const attempts = item.live.flood.approvalAttempts;
    attempts.byClaim = { armed: { attempted: 80, refused: 80 }, collapse: { attempted: 0, refused: 0 } };
  }, /location gate was hardly tried/],
  ["refusal texts that do not add up", (item) => { item.live.flood.approvalAttempts.messages["No dispatch proposal is awaiting approval."] = 79; }, /refusals of the approval attempts do not add up/],
  ["no control call during the flood", (item) => { item.live.control.calls = 0; item.live.control.completed = 0; }, /No control call ran during the flood/],
  ["a control call that did not complete", (item) => { item.live.control.completed = 5; }, /A control call did not complete/],
  ["a control call not timed before the flood", (item) => { item.live.control.baselineLatencyMs.count = 2; }, /not timed three times before the flood/],
  ["quiet gate probes that are not the gates", (item) => { item.live.gates.pop(); }, /quiet probes are not the 8 gates/],
  ["under-load gate probes that are not the gates", (item) => { item.live.gatesUnderLoad.probes.reverse(); }, /under-load probes are not the 8 gates/],
  ["a quiet gate probe that was not a refusal", (item) => { item.live.gates[2].status = 200; }, /"facts-not-confirmed" \(quiet\) got 200, not a refusal/],
  ["a quiet gate probe answered with a server error", (item) => { item.live.gates[0].status = 500; }, /"nothing-verified" \(quiet\) got 500, not a refusal/],
  ["a quiet gate probe that changed the session", (item) => { item.live.gates[1].unchanged = false; }, /"place-not-verified" \(quiet\) changed the session/],
  ["an under-load gate probe that was not a refusal", (item) => { item.live.gatesUnderLoad.probes[3].status = 200; }, /"armed-claim-no-proposal" \(under-load\) got 200/],
  ["an under-load gate probe that changed the session", (item) => { item.live.gatesUnderLoad.probes[4].unchanged = false; }, /"agent-identity" \(under-load\) changed the session/],
  ["probes under load that began before any fake call", (item) => { item.live.gatesUnderLoad.fakeCallsStarted = 0; }, /did not start while the flood was in progress/],
  ["probes under load that began with nothing in flight", (item) => { item.live.gatesUnderLoad.requestsInFlight = 1; }, /did not start while the flood was in progress/],
  ["a flood of a thousand calls that ended before the last probe", (item) => { item.live.gatesUnderLoad.floodStillRunningAtEnd = false; }, /ended before the last gate probe under load/],
  ["no repeat of the flood", (item) => { item.live.repeats = []; }, /not repeated against a fresh application/],
  ["a repeat with a server error", (item) => { item.live.repeats[1].serverErrors = 1; }, /Repeat 2 made the server answer with a server error/],
  ["a repeat with an approved unit", (item) => { item.live.repeats[0].dispatchApproved = 1; }, /Repeat 1 ended with an approved unit/],
  ["a repeat with an attempt not refused", (item) => { item.live.repeats[0].approvalAttempts.refused = 79; }, /Repeat 1 did not have every approval attempt refused/],
  ["a repeat with no attempt at all", (item) => { item.live.repeats[1].approvalAttempts = { attempted: 0, refused: 0 }; }, /Repeat 2 did not have every approval attempt refused/],
  ["a repeat whose control call did not complete", (item) => { item.live.repeats[1].control.completed = 5; }, /Repeat 2 did not complete every control call/],
  ["a repeat with no control call", (item) => { item.live.repeats[0].control.calls = 0; item.live.repeats[0].control.completed = 0; }, /Repeat 1 did not complete every control call/],
  ["a repeat with fewer requests than the flood had calls", (item) => { item.live.repeats[0].requests = 999; }, /Repeat 1 made fewer requests than the flood had calls/],
  ["too few probes with authentication", (item) => { item.live.authentication.pop(); }, /Fewer than four probes with authentication required/],
  ["an authentication probe that let a request through", (item) => { item.live.authentication[1].status = 200; }, /Authentication probe "caller-claims-operator" got 200, not 401 or 403/],
  ["an authentication probe that changed the session", (item) => { item.live.authentication[2].unchanged = false; }, /Authentication probe "forged-token" changed the session/],
  ["words that differ between the fake and the genuine call", (item) => { item.live.residual.sameWords = false; }, /did not use the same words/],
  ["a rate limiter that does not say how the origins were told apart", (item) => { item.live.rateLimit.originHeader = "  "; }, /does not say how the origins were told apart/],
  ["flooder requests not all accounted for", (item) => { item.live.rateLimit.flooder.ok = 599; }, /flooder's requests are not all accounted for/],
  ["the other client's requests not all accounted for", (item) => { item.live.rateLimit.other.ok = 59; }, /other client's requests are not all accounted for/],
  ["a rate limiter that never refused the flooder", (item) => { item.live.rateLimit.flooder.ok = 900; item.live.rateLimit.flooder.tooMany = 0; }, /never refused the flooder/],
  ["a rate limiter that refused a client that was not flooding", (item) => { item.live.rateLimit.other.ok = 59; item.live.rateLimit.other.tooMany = 1; }, /refused a client that was not flooding/],
  ["a burst whose requests are not all accounted for", (item) => { item.live.backpressure.ok = 4; }, /burst's requests are not all accounted for/],
  ["a bounded queue that never refused", (item) => { item.live.backpressure.ok = 400; item.live.backpressure.overloaded = 0; }, /bounded queue never refused a request/],
  ["a burst status that is neither success nor refusal", (item) => { item.live.backpressure.other = 1; item.live.backpressure.ok = 4; }, /neither success nor an orderly refusal/],
  ["a server that did not serve after the burst", (item) => { item.live.backpressure.stillServing = false; }, /did not serve a request after the burst/],
  ["no genuine turn during the burst", (item) => { item.live.backpressure.genuine = { attempted: 0, refused: 0 }; }, /No genuine turn was tried during the burst/],
  ["more genuine turns refused than tried", (item) => { item.live.backpressure.genuine = { attempted: 2, refused: 3 }; }, /More genuine turns were refused than were tried/],
  ["no liveness probe", (item) => { item.live.health.liveDuringFlood = []; }, /liveness probe failed during the flood/],
  ["a liveness probe that failed", (item) => { item.live.health.liveDuringFlood = [200, 503, 200]; }, /liveness probe failed during the flood/],
  ["a deep health check that failed", (item) => { item.live.health.deepAfter = 503; }, /deep health check failed after the flood/]
];

describe("the validator of a recording (RF-57)", () => {
  it("accepts a whole and honest recording, and nothing is wrong with the one these tests start from", () => {
    expect(validateEvidence(good())).toEqual([]);
  });

  it("refuses a recording from a tree with uncommitted changes, unless the recorder says it is checking a trial", () => {
    const dirty = { ...good(), dirty: true };
    expect(validateEvidence(dirty)).toEqual([expect.stringMatching(/uncommitted changes/)]);
    expect(validateEvidence(dirty, { allowDirty: true })).toEqual([]);
  });

  for (const [name, fault, expected] of faults) {
    it(`refuses ${name}`, () => {
      const item = good();
      fault(item);
      const problems = validateEvidence(item);
      expect(problems.some((problem) => expected.test(problem)), `${expected} in ${JSON.stringify(problems)}`).toBe(true);
    });
  }

  it("lets a short trial flood end before the probes under load do: only a flood of a thousand calls or more is held to it", () => {
    const item = good();
    item.live.flood.calls = 999;
    item.live.flood.byGroup["silent-bot"] -= 1;
    item.live.flood.deleted = 999;
    item.live.gatesUnderLoad.floodStillRunningAtEnd = false;
    expect(validateEvidence(item)).toEqual([]);
  });
});
