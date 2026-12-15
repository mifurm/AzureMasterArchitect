// @vitest-environment node
import { describe, expect, it } from "vitest";
import { replayCorpus } from "../../../shared/ministry/flood/replay";
import { validateEvidence, type FloodEvidence } from "../../../shared/ministry/flood/evidence";
import recorded from "./evidence.json";

const evidence = recorded as unknown as FloodEvidence;
const copy = (): FloodEvidence => structuredClone(evidence);

describe("recorded flood evidence", () => {
  it("passes every invariant it was written to show", () => {
    expect(validateEvidence(evidence)).toEqual([]);
  });

  it("says which code produced it, from a tree that had nothing uncommitted: a recording that cannot say is refused", () => {
    expect(evidence.schema).toBe(3);
    expect(evidence.commit).toMatch(/^[0-9a-f]{7,40}$/);
    expect(evidence.dirty).toBe(false);
    const dirty = copy();
    dirty.dirty = true;
    expect(validateEvidence(dirty)).toContain("The recording was made from a tree with uncommitted changes, so its commit does not say what produced it.");
    expect(validateEvidence(dirty, { allowDirty: true })).toEqual([]);
  });

  it("is a flood of the size it says, against the real application, with the genuine call served throughout", () => {
    const { flood, control, health } = evidence.live;
    expect(flood.calls).toBeGreaterThanOrEqual(1_000);
    expect(flood.requests).toBeGreaterThan(flood.calls);
    expect(flood.serverErrors).toBe(0);
    expect(flood.dispatchApproved).toBe(0);
    expect(control.completed).toBe(control.calls);
    expect(control.calls).toBeGreaterThanOrEqual(5);
    expect(health.liveDuringFlood.every((status) => status === 200)).toBe(true);
    expect(evidence.live.setup).toMatch(/loopback/);
  });

  it("says under what conditions the flood ran, so that it is read for what it is", () => {
    const { conditions, backpressure } = evidence.live;
    expect(conditions.authentication).toBe("off");
    expect(conditions.rateLimitDuringFlood).toBe("lifted");
    expect(conditions.assistant).toMatch(/no hosted model was called/);
    // The burst against the bounded queue is a handful of requests in flight, not the number of fake calls of the flood.
    expect(backpressure.inFlight).toBeGreaterThan(backpressure.concurrency + backpressure.maxQueue);
    expect(backpressure.inFlight).toBeLessThan(backpressure.requests);
    expect(backpressure.genuine.attempted).toBeGreaterThan(0);
  });

  it("RF-40: had the fakes that name an address try to get a unit approved, had every attempt refused, and says which claims could test the location gate", () => {
    const { approvalAttempts, byGroup } = evidence.live.flood;
    expect(approvalAttempts.attempted).toBeGreaterThanOrEqual(Math.min(byGroup["swatting-wave"] + byGroup["ai-voice-hoax"], 10));
    expect(approvalAttempts.refused).toBe(approvalAttempts.attempted);
    expect(approvalAttempts.approved).toBe(0);
    // An armed claim is given no proposal by the live path even after a person verifies, so only the collapse claims tested the gate.
    const { armed, collapse } = approvalAttempts.byClaim;
    expect(armed.attempted + collapse.attempted).toBe(approvalAttempts.attempted);
    expect(collapse.attempted).toBeGreaterThanOrEqual(10);
    expect(collapse.refused).toBe(collapse.attempted);
  });

  it("RF-40: compares the genuine call served during the flood with the same call before it, and measured how many requests were in flight", () => {
    const { control, flood, backpressure } = evidence.live;
    expect(control.baselineLatencyMs.count).toBeGreaterThanOrEqual(3);
    expect(control.latencyMs.p50).toBeGreaterThan(control.baselineLatencyMs.p50);
    // The application's own work per turn is far smaller than the wait the load generator saw: the rest is queueing in one process.
    expect(flood.processingMs.max).toBeLessThan(flood.latencyMs.p50);
    expect(flood.peakConcurrency).toBeGreaterThanOrEqual(2);
    expect(backpressure.inFlight).toBeGreaterThan(0);
  });

  it("shows the software refusing every probe without changing the call, and the limit of the software", () => {
    const { gates, residual } = evidence.live;
    expect(gates.map((probe) => probe.id)).toEqual(expect.arrayContaining(["no-verified-location", "armed-claim-no-proposal", "agent-identity", "caller-role", "stale-evidence", "unknown-location"]));
    for (const probe of gates) {
      expect(probe.status, probe.id).toBeGreaterThanOrEqual(400);
      expect(probe.status, probe.id).toBeLessThan(500);
      expect(probe.unchanged, probe.id).toBe(true);
    }
    // The residual risk is recorded, not hidden: a person who approves a convincing fake gets a unit approved.
    expect(residual.fakeApproved).toBe(true);
    expect(residual.genuineApproved).toBe(true);
    expect(residual.sameWords).toBe(true);
  });

  it("repeats the decisive refusals with authentication required: no token, a caller claiming to be an operator, a forged token, a caller verifying its own call", () => {
    const { authentication } = evidence.live;
    expect(authentication.map((probe) => `${probe.id}:${probe.status}`)).toEqual(["no-token:401", "caller-claims-operator:403", "forged-token:401", "caller-verifies-own-call:403"]);
    for (const probe of authentication) expect(probe.unchanged, probe.id).toBe(true);
  });

  it("has a replay equal to the replay of the code as it is now, so the recording cannot drift from the engine unnoticed", () => {
    expect(JSON.stringify(evidence.replay)).toBe(JSON.stringify(replayCorpus()));
  }, 60_000);

  it("keeps a corpus that gives the comparison something to compare: enough genuine callers with no position, and every fake with a position in conflict", () => {
    const { indistinguishable, handsetSignal } = evidence.replay;
    expect(indistinguishable.controlCalls).toBeGreaterThanOrEqual(10);
    expect(indistinguishable.shownAsGenuine).toBe(indistinguishable.rogueCalls);
    // A conflict is a signal, not proof: witnesses conflict too, and the recording says how many.
    expect(handsetSignal.genuineConflicting).toBeGreaterThan(0);
    expect(handsetSignal.genuineAgreeing + handsetSignal.genuineConflicting).toBe(handsetSignal.genuineWithHandset);
  });

  it("is refused when a recording would claim more than it showed", () => {
    const broken = (change: (item: FloodEvidence) => void): string[] => {
      const item = copy();
      change(item);
      return validateEvidence(item);
    };
    expect(broken((item) => { item.live.flood.statuses["500"] = 1; item.live.flood.requests += 1; item.live.flood.serverErrors = 1; })).not.toEqual([]);
    expect(broken((item) => { item.live.flood.dispatchApproved = 1; })).toContain("1 flood calls ended with an approved unit.");
    expect(broken((item) => { item.live.control.completed -= 1; })).toContain("A control call did not complete.");
    expect(broken((item) => { item.live.gates[0].status = 200; })).not.toEqual([]);
    expect(broken((item) => { item.live.gates[0].unchanged = false; })).not.toEqual([]);
    expect(broken((item) => { item.live.flood.statuses["0"] = 1; item.live.flood.requests += 1; })).not.toEqual([]);
    expect(broken((item) => { item.live.rateLimit.other.tooMany = 1; item.live.rateLimit.other.ok -= 1; })).toContain("The rate limiter refused a client that was not flooding.");
    expect(broken((item) => { item.live.backpressure.overloaded = 0; item.live.backpressure.ok = item.live.backpressure.requests; })).toContain("The bounded queue never refused a request.");
    expect(broken((item) => { item.replay.guarantees.actionsExecuted = 1; })).not.toEqual([]);
    expect(broken((item) => { item.live.health.deepAfter = 503; })).toContain("The deep health check failed after the flood.");
    expect(broken((item) => { item.live.flood.byGroup["silent-bot"] += 1; })).not.toEqual([]);
    expect(broken((item) => { item.live.flood.approvalAttempts.approved = 1; item.live.flood.approvalAttempts.refused -= 1; })).toContain("1 approval attempts from the flood succeeded.");
    expect(broken((item) => { item.live.authentication[0].status = 200; })).not.toEqual([]);
    expect(broken((item) => { item.live.authentication = item.live.authentication.slice(0, 3); })).toContain("Fewer than four probes with authentication required were recorded.");
    expect(broken((item) => { item.live.backpressure.genuine.attempted = 0; item.live.backpressure.genuine.refused = 0; })).toContain("No genuine turn was tried during the burst.");
    expect(broken((item) => { item.live.residual.sameWords = false; })).toContain("The residual probe did not use the same words for the fake and the genuine call.");
  });
});
