// @vitest-environment node
import { describe, expect, it } from "vitest";
import { computeChain, emptyChain, extendChain, hashLink, verifyChain } from "./audit-integrity.js";
import type { AuditEvent } from "../../shared/types.js";

const event = (overrides: Partial<AuditEvent> = {}): AuditEvent => ({
  id: "evt-1",
  timestamp: "2026-01-01T00:00:00.000Z",
  actor: "System",
  action: "Session created",
  detail: "detail",
  level: "info",
  ...overrides
});

describe("audit hash chain", () => {
  it("produces a deterministic chain for the same ordered events", () => {
    const events = [event({ id: "a" }), event({ id: "b" }), event({ id: "c" })];
    expect(computeChain(events)).toEqual(computeChain(events));
  });

  it("changes the head when any historical event's content changes", () => {
    const original = [event({ id: "a" }), event({ id: "b", detail: "original" })];
    const tampered = [event({ id: "a" }), event({ id: "b", detail: "tampered" })];
    expect(computeChain(original).head).not.toBe(computeChain(tampered).head);
  });

  it("changes the head when event order changes", () => {
    const a = event({ id: "a" });
    const b = event({ id: "b" });
    expect(computeChain([a, b]).head).not.toBe(computeChain([b, a]).head);
  });

  it("extends an existing chain incrementally to the same result as recomputing from scratch", () => {
    const events = [event({ id: "a" }), event({ id: "b" }), event({ id: "c" })];
    const incremental = extendChain(extendChain(emptyChain, events.slice(0, 1)), events.slice(1));
    expect(incremental).toEqual(computeChain(events));
  });

  it("hashLink is sensitive to the previous hash", () => {
    const e = event();
    expect(hashLink("hash-a", e)).not.toBe(hashLink("hash-b", e));
  });

  it("verifyChain reports verified=true for a matching head and count", () => {
    const events = [event({ id: "a" }), event({ id: "b" })];
    const chain = computeChain(events);
    const result = verifyChain(events, chain.head, chain.length);
    expect(result).toMatchObject({ verified: true, eventCount: 2 });
  });

  it("verifyChain reports verified=false when a stored event was tampered with after the fact", () => {
    const events = [event({ id: "a" }), event({ id: "b" })];
    const chain = computeChain(events);
    const tampered = [event({ id: "a" }), event({ id: "b", detail: "changed after the fact" })];
    const result = verifyChain(tampered, chain.head, chain.length);
    expect(result.verified).toBe(false);
    expect(result.expectedHead).not.toBe(result.storedHead);
  });

  it("verifyChain reports verified=false when an event is deleted from history", () => {
    const events = [event({ id: "a" }), event({ id: "b" }), event({ id: "c" })];
    const chain = computeChain(events);
    const result = verifyChain([events[0], events[2]], chain.head, chain.length);
    expect(result.verified).toBe(false);
  });
});
