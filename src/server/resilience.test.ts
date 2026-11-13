// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { CircuitOpenError, createResilienceRegistry, createResilientCaller } from "./resilience.js";

describe("resilient caller: timeout, retry, and circuit breaker", () => {
  it("returns the result on first success and records it in the snapshot", async () => {
    const caller = createResilientCaller("test-success");
    const result = await caller.run(async () => "ok");
    expect(result).toBe("ok");
    const snapshot = caller.snapshot();
    expect(snapshot.state).toBe("closed");
    expect(snapshot.consecutiveFailures).toBe(0);
    expect(snapshot.lastSuccessAt).toBeDefined();
  });

  it("retries a retryable failure and succeeds within the retry budget", async () => {
    let attempts = 0;
    const caller = createResilientCaller("test-retry", { retries: 2, backoffMs: 1 });
    const result = await caller.run(async () => {
      attempts += 1;
      if (attempts < 3) throw new Error("transient");
      return "recovered";
    });
    expect(result).toBe("recovered");
    expect(attempts).toBe(3);
    expect(caller.snapshot().state).toBe("closed");
  });

  it("does not retry when isRetryable returns false", async () => {
    let attempts = 0;
    const caller = createResilientCaller("test-no-retry", {
      retries: 3, backoffMs: 1, isRetryable: () => false
    });
    await expect(caller.run(async () => {
      attempts += 1;
      throw new Error("permanent");
    })).rejects.toThrow("permanent");
    expect(attempts).toBe(1);
  });

  it("treats a slow call as a timeout failure", async () => {
    const caller = createResilientCaller("test-timeout", { timeoutMs: 20, retries: 0 });
    await expect(caller.run(() => new Promise(resolve => setTimeout(resolve, 200))))
      .rejects.toThrow("timed out");
  });

  it("opens the circuit after the failure threshold and fails fast", async () => {
    const caller = createResilientCaller("test-breaker", {
      retries: 0, breakerThreshold: 2, breakerCooldownMs: 50
    });
    await expect(caller.run(async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    await expect(caller.run(async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect(caller.snapshot().state).toBe("open");

    const fn = vi.fn(async () => "should-not-run");
    await expect(caller.run(fn)).rejects.toBeInstanceOf(CircuitOpenError);
    expect(fn).not.toHaveBeenCalled();
  });

  it("allows a half-open probe after cooldown and closes again on success", async () => {
    const caller = createResilientCaller("test-half-open", {
      retries: 0, breakerThreshold: 1, breakerCooldownMs: 10
    });
    await expect(caller.run(async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect(caller.snapshot().state).toBe("open");

    await new Promise(resolve => setTimeout(resolve, 20));
    const result = await caller.run(async () => "recovered");
    expect(result).toBe("recovered");
    expect(caller.snapshot().state).toBe("closed");
  });

  it("reopens the circuit when the half-open probe fails", async () => {
    const caller = createResilientCaller("test-half-open-fail", {
      retries: 0, breakerThreshold: 1, breakerCooldownMs: 10
    });
    await expect(caller.run(async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    await new Promise(resolve => setTimeout(resolve, 20));
    await expect(caller.run(async () => { throw new Error("still failing"); })).rejects.toThrow("still failing");
    expect(caller.snapshot().state).toBe("open");
  });

  it("reset() clears breaker state for operational recovery", async () => {
    const caller = createResilientCaller("test-reset", { retries: 0, breakerThreshold: 1 });
    await expect(caller.run(async () => { throw new Error("boom"); })).rejects.toThrow("boom");
    expect(caller.snapshot().state).toBe("open");
    caller.reset();
    expect(caller.snapshot()).toMatchObject({ state: "closed", consecutiveFailures: 0 });
  });
});

describe("resilience registry", () => {
  it("returns the same caller instance for a repeated name and reports snapshots", async () => {
    const registry = createResilienceRegistry();
    const first = registry.get("azure-speech");
    const second = registry.get("azure-speech");
    expect(first).toBe(second);
    registry.get("azure-maps");
    await first.run(async () => "ok");
    const snapshots = registry.snapshots();
    expect(snapshots.map(snapshot => snapshot.name).sort()).toEqual(["azure-maps", "azure-speech"]);
    expect(snapshots.find(snapshot => snapshot.name === "azure-speech")?.lastSuccessAt).toBeDefined();
  });
});
