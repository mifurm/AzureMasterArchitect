// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateEvidence, type FloodEvidence } from "../../src/shared/ministry/flood/evidence.js";
import { createApp } from "../../src/server/app.js";
import { createSessionStore } from "../../src/server/data/session-store.js";
import { evidencePath, makeClient, parseCalls, recordFlood, serve } from "./record.js";

describe("the flood recorder", () => {
  it("only ever talks to the loopback address of a server it started", async () => {
    for (const base of ["http://203.0.113.9:3001", "https://127.0.0.1:3001", "http://localhost:3001", "http://example.com"]) {
      expect(() => makeClient(base), base).toThrow(/loopback/);
    }
    expect(() => makeClient("http://127.0.0.1:3001")).not.toThrow();
    const store = await createSessionStore();
    const server = await serve(createApp(store));
    try {
      expect(server.base).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    } finally {
      await server.close();
      await store.close();
    }
  });

  it("accepts a flood of the sizes it can record and refuses the rest, so a typo cannot overwrite the recording with nothing", () => {
    expect(parseCalls(undefined)).toBeUndefined();
    expect(parseCalls("100")).toBe(100);
    expect(parseCalls("3000")).toBe(3_000);
    for (const bad of ["abc", "", "50", "99", "20001", "1e9", "-5", "3.5", "NaN"]) expect(() => parseCalls(bad), bad).toThrow(/--calls/);
  });

  it("RF-40: records a small flood of every kind against the real application, and what it records passes its own checks", async () => {
    const evidence = await recordFlood({ quick: true });
    expect(validateEvidence(evidence, { allowDirty: true })).toEqual([]);
    const { flood, gates, authentication, backpressure, control } = evidence.live;
    expect(evidence.schema).toBe(3);
    expect(flood.calls).toBe(100);
    expect(flood.dispatchApproved).toBe(0);
    expect(flood.approvalAttempts.attempted).toBeGreaterThan(5);
    expect(flood.approvalAttempts.refused).toBe(flood.approvalAttempts.attempted);
    // The two kinds of claim are told apart, because only one of them reaches the location gate in the live path.
    expect(flood.approvalAttempts.byClaim.armed.attempted).toBeGreaterThan(0);
    expect(flood.approvalAttempts.byClaim.collapse.attempted).toBeGreaterThan(0);
    expect(Object.keys(flood.approvalAttempts.messages)).toContain("No dispatch proposal is awaiting approval.");
    expect(control.baselineLatencyMs.count).toBe(5);
    expect(gates.every((probe) => probe.status >= 400 && probe.status < 500 && probe.unchanged)).toBe(true);
    expect(authentication.map((probe) => [probe.id, probe.status])).toEqual([["no-token", 401], ["caller-claims-operator", 403], ["forged-token", 401], ["caller-verifies-own-call", 403]]);
    expect(backpressure.overloaded).toBeGreaterThan(0);
    expect(backpressure.genuine.attempted).toBeGreaterThan(0);
    // The burst reports the most it really had in flight, which a pool of the size asked for does not always reach.
    expect(backpressure.inFlight).toBeGreaterThan(backpressure.concurrency + backpressure.maxQueue);
    expect(backpressure.inFlight).toBeLessThanOrEqual(30);
  }, 90_000);

  it("refuses answers the software could not give, and a recording that is empty, unclean or all refusals", async () => {
    const evidence = await recordFlood({ quick: true });
    const clone = (): FloodEvidence => JSON.parse(JSON.stringify(evidence)) as FloodEvidence;
    const problems = (change: (copy: FloodEvidence) => void): string[] => {
      const copy = clone();
      change(copy);
      return validateEvidence(copy, { allowDirty: true });
    };
    expect(problems((copy) => { copy.live.flood.calls = 0; })).not.toEqual([]);
    expect(problems((copy) => { copy.live.flood.statuses = { "429": copy.live.flood.requests }; })).not.toEqual([]);
    expect(problems((copy) => { copy.live.flood.approvalAttempts.approved = 1; })).not.toEqual([]);
    expect(problems((copy) => { copy.live.authentication[0].status = 200; })).not.toEqual([]);
    expect(problems((copy) => { copy.live.residual.sameWords = false; })).not.toEqual([]);
    expect(problems((copy) => { copy.live.flood.approvalAttempts.byClaim.collapse.attempted = 0; copy.live.flood.approvalAttempts.byClaim.collapse.refused = 0; })).not.toEqual([]);
    expect(problems((copy) => { copy.live.flood.approvalAttempts.byClaim.armed.attempted += 1; })).toContain("The approval attempts by claim do not add up to the attempts.");
    expect(problems((copy) => { copy.live.control.baselineLatencyMs.count = 1; })).not.toEqual([]);
    expect(problems((copy) => { copy.live.authentication = copy.live.authentication.slice(0, 3); })).toContain("Fewer than four probes with authentication required were recorded.");
    expect(validateEvidence({ ...clone(), dirty: true })).toEqual(expect.arrayContaining([expect.stringMatching(/uncommitted/)]));
  }, 60_000);

  it("shows today's gates the way the committed recording does, so the recording cannot drift from the software unnoticed", async () => {
    const recorded = JSON.parse(readFileSync(evidencePath, "utf8")) as FloodEvidence;
    const fresh = await recordFlood({ quick: true });
    const gate = (evidence: FloodEvidence) => evidence.live.gates.map((probe) => [probe.id, probe.status, probe.unchanged]);
    const auth = (evidence: FloodEvidence) => evidence.live.authentication.map((probe) => [probe.id, probe.status, probe.unchanged]);
    expect(gate(fresh)).toEqual(gate(recorded));
    expect(auth(fresh)).toEqual(auth(recorded));
    expect(fresh.live.residual.fakeApproved).toBe(recorded.live.residual.fakeApproved);
    expect(fresh.live.residual.genuineApproved).toBe(recorded.live.residual.genuineApproved);
  }, 60_000);
});
