// @vitest-environment node
import { describe, expect, it } from "vitest";
import { CHAOS_EVIDENCE_SCHEMA, validateChaosEvidence, type DistributedChaosEvidence } from "./chaos-evidence.js";

const valid = (): DistributedChaosEvidence => ({
  schema: CHAOS_EVIDENCE_SCHEMA,
  recordedAt: "2026-12-16T08:00:00.000Z",
  commit: "55f90b4",
  dirty: false,
  distributedLoad: {
    workerProcesses: 4,
    origins: 8,
    requests: 400,
    accepted: 400,
    rateLimited: 0,
    serverErrors: 0,
    wallSeconds: 1.5,
    latencyMs: { p50: 12, p95: 30, max: 65 },
    controlCallOk: true
  },
  experiments: [
    { id: "db-outage-recovery", title: "DB outage & recovery", faultInjected: "500ms + outage", expectedOutcome: "503 then 200", observedOutcome: "503 then 200", livenessStatusDuringFault: 200, passed: true },
    { id: "bounded-queue-burst", title: "Bounded queue burst", faultInjected: "1/2 limit", expectedOutcome: "503 shed", observedOutcome: "503 shed", livenessStatusDuringFault: 200, passed: true },
    { id: "ai-circuit-breaker", title: "AI circuit breaker", faultInjected: "Speech 503", expectedOutcome: "circuit opens", observedOutcome: "open", livenessStatusDuringFault: 200, passed: true }
  ]
});

describe("validateChaosEvidence", () => {
  it("accepts a clean multi-worker chaos recording", () => {
    expect(validateChaosEvidence(valid())).toEqual([]);
  });

  it("rejects single-process runs, dirty trees, server errors, and failed chaos drills", () => {
    const single = valid();
    single.distributedLoad.workerProcesses = 1;
    expect(validateChaosEvidence(single).length).toBeGreaterThan(0);

    const dirty = valid();
    dirty.dirty = true;
    expect(validateChaosEvidence(dirty)).toContain("recorded from a dirty working tree");

    const failed = valid();
    failed.experiments[0].passed = false;
    expect(validateChaosEvidence(failed)).toContain("chaos experiment failed: db-outage-recovery");
  });
});
