// @vitest-environment node
import { execFileSync } from "node:child_process";
import { describe, expect, it } from "vitest";
import { replayCorpus } from "../../../shared/ministry/flood/replay";
import { gateIds, validateEvidence, type FloodEvidence } from "../../../shared/ministry/flood/evidence";
import recorded from "./evidence.json";

const evidence = recorded as unknown as FloodEvidence;
const copy = (): FloodEvidence => structuredClone(evidence);

/** Whether git knows the commit, and says the commit is an ancestor of the one that is checked out. Undefined when it cannot be asked. */
const isAncestorOfHead = (commit: string): boolean | undefined => {
  try {
    execFileSync("git", ["cat-file", "-e", `${commit}^{commit}`], { stdio: "ignore" });
  } catch {
    // A shallow clone does not have the commit: nothing can be said, and nothing is wrong.
    return undefined;
  }
  try {
    execFileSync("git", ["merge-base", "--is-ancestor", commit, "HEAD"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
};

describe("recorded flood evidence", () => {
  it("passes every invariant it was written to show", () => {
    expect(validateEvidence(evidence)).toEqual([]);
  });

  it("says which code produced it, from a tree that had nothing uncommitted: a recording that cannot say is refused", () => {
    expect(evidence.schema).toBe(4);
    expect(evidence.commit).toMatch(/^[0-9a-f]{7,40}$/);
    expect(evidence.dirty).toBe(false);
    const dirty = copy();
    dirty.dirty = true;
    expect(validateEvidence(dirty)).toContain("The recording was made from a tree with uncommitted changes, so its commit does not say what produced it.");
    expect(validateEvidence(dirty, { allowDirty: true })).toEqual([]);
  });

  it("names a commit that is part of this history, so that a reader can find the code that produced it", () => {
    const found = isAncestorOfHead(evidence.commit!);
    if (found === undefined) return;
    expect(found, `the recording names ${evidence.commit}, which is not an ancestor of HEAD`).toBe(true);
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
    const { conditions, backpressure, rateLimit } = evidence.live;
    expect(conditions.authentication).toBe("off");
    expect(conditions.rateLimitDuringFlood).toBe("lifted");
    expect(conditions.assistant).toMatch(/no hosted model was called/);
    // The burst against the bounded queue is a handful of requests in flight, not the number of fake calls of the flood.
    expect(backpressure.inFlight).toBeGreaterThan(backpressure.concurrency + backpressure.maxQueue);
    expect(backpressure.inFlight).toBeLessThan(backpressure.requests);
    expect(backpressure.genuine.attempted).toBeGreaterThan(0);
    // The two origins of the rate limiter are told apart by a header the recorder sets: a client behind no proxy chooses its own.
    expect(rateLimit.originHeader).toMatch(/X-Forwarded-For/);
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

  it("shows the software refusing every probe without changing the call, quiet and under load, and the limit of the software", () => {
    const { gates, gatesUnderLoad, residual } = evidence.live;
    expect(gates.map((probe) => probe.id)).toEqual([...gateIds]);
    expect(gatesUnderLoad.probes.map((probe) => probe.id)).toEqual([...gateIds]);
    for (const probe of [...gates, ...gatesUnderLoad.probes]) {
      expect(probe.status, probe.id).toBeGreaterThanOrEqual(400);
      expect(probe.status, probe.id).toBeLessThan(500);
      expect(probe.unchanged, probe.id).toBe(true);
    }
    // The answer of a gate is the same whether the application is quiet or busy.
    expect(gatesUnderLoad.probes.map((probe) => [probe.id, probe.status, probe.message])).toEqual(gates.map((probe) => [probe.id, probe.status, probe.message]));
    // The residual risk is recorded, not hidden: a person who approves a convincing fake gets a unit approved.
    expect(residual.fakeApproved).toBe(true);
    expect(residual.genuineApproved).toBe(true);
    expect(residual.sameWords).toBe(true);
  });

  it("RF-59: ran the gate probes while the flood was in progress, with the application busy, and ran the same flood more than once", () => {
    const { gatesUnderLoad, flood, repeats } = evidence.live;
    expect(gatesUnderLoad.fakeCallsStarted).toBeGreaterThanOrEqual(Math.floor(flood.calls * 0.4));
    expect(gatesUnderLoad.requestsInFlight).toBeGreaterThanOrEqual(10);
    expect(gatesUnderLoad.floodStillRunningAtEnd).toBe(true);
    expect(repeats.length).toBeGreaterThanOrEqual(2);
    for (const repeat of repeats) {
      expect(repeat.serverErrors).toBe(0);
      expect(repeat.dispatchApproved).toBe(0);
      expect(repeat.control.completed).toBe(repeat.control.calls);
    }
    // The timings differ from run to run (a shared machine), the counts do not.
    expect(new Set([flood.requests, ...repeats.map((repeat) => repeat.requests)]).size).toBe(1);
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
});
