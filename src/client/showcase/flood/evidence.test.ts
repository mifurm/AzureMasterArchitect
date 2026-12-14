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
  });

  it("has a replay equal to the replay of the code as it is now, so the recording cannot drift from the engine unnoticed", () => {
    expect(JSON.stringify(evidence.replay)).toBe(JSON.stringify(replayCorpus()));
  }, 60_000);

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
  });
});
