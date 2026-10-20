// @vitest-environment node

import { afterEach, describe, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { scenarios } from "../data/scenarios.js";
import { createSession } from "./simulation.js";
import { beginLiveCall, closeLiveCall } from "./live-call.js";
import { applyProtocolCatalog, loadProtocolCatalog, parseProtocolCatalog } from "./protocols.js";
import { createApp } from "../app.js";
import { createSessionStore } from "../data/session-store.js";

const protocol = {
  id: "test-context", version: "fixture-1", approvedBy: "Synthetic test owner",
  approvedAt: "2026-01-01T00:00:00.000Z",
  matches: [{ factKey: "context", values: ["Synthetic case"] }],
  questions: [{ id: "context-question", question: "Which synthetic statement was provided?",
    rationale: "Test catalog selection, not clinical instructions.", citation: "TEST-ONLY §1", mandatory: true }]
};

describe("owner-supplied protocol selection", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("does not pass off missing approval/configuration or unconfirmed facts as approved guidance", () => {
    const session = beginLiveCall(scenarios[0]);
    expect(applyProtocolCatalog(session, []).protocolEvidence?.status).toBe("not-configured");
    const catalog = parseProtocolCatalog([protocol]);
    session.facts = [{ key: "context", label: "Context", value: "Synthetic case", confidence: 0.9,
      status: "unconfirmed", sourceLineId: randomUUID() }];
    expect(applyProtocolCatalog(session, catalog).guidance).toEqual([]);
    expect(() => parseProtocolCatalog([{ ...protocol, approvedBy: "" }])).toThrow();
    expect(() => parseProtocolCatalog([{ ...protocol, approvedAt: "2099-01-01T00:00:00.000Z" }])).toThrow();
    expect(() => parseProtocolCatalog([protocol, protocol])).toThrow("Duplicate");
  });
  it("selects exact confirmed evidence with version, citation, owner and source links", () => {
    const session = beginLiveCall(scenarios[0]);
    session.facts = [{ key: "context", label: "Context", value: "Synthetic case", confidence: 1,
      status: "confirmed", sourceLineId: "source-1" }];
    const selected = applyProtocolCatalog(session, parseProtocolCatalog([protocol]));
    expect(selected.protocolEvidence?.status).toBe("matched");
    expect(selected.guidance[0]).toMatchObject({
      citation: "TEST-ONLY §1", protocolVersion: "fixture-1", sourceLineIds: ["source-1"],
      approval: { owner: "Synthetic test owner", approvedAt: protocol.approvedAt }
    });
    expect(applyProtocolCatalog({ ...session, manualMode: true }, parseProtocolCatalog([protocol])).guidance).toEqual([]);
  });
  it("suppresses conflicting matches and preserves the open conflict through call closure", () => {
    const session = beginLiveCall(scenarios[0]);
    session.facts = [{ key: "context", label: "Context", value: "Synthetic case", confidence: 1,
      status: "confirmed", sourceLineId: "source-1" }];
    const conflict = applyProtocolCatalog(session, parseProtocolCatalog([protocol, { ...protocol, version: "fixture-2" }]));
    expect(conflict.guidance).toEqual([]);
    expect(conflict.protocolEvidence?.status).toBe("conflict");
    expect(closeLiveCall(conflict).gaps?.find(gap => gap.id === "protocol:conflict")?.status).toBe("open");
  });
  it("does not rewrite deterministic scenario evidence when confirming facts", () => {
    const session = createSession(scenarios[0]);
    expect(applyProtocolCatalog(session, [])).toBe(session);
  });
  it("requires an explicit absent-finding branch instead of applying a present-finding protocol", () => {
    const session = beginLiveCall(scenarios[0]);
    session.facts = [{ key: "context", label: "Context", value: "Synthetic case", confidence: 1,
      status: "confirmed", assertion: "absent", sourceLineId: "source-1" }];
    expect(applyProtocolCatalog(session, parseProtocolCatalog([protocol])).protocolEvidence?.status).toBe("no-match");
    const absent = { ...protocol, matches: [{ ...protocol.matches[0], assertion: "absent" }] };
    expect(applyProtocolCatalog(session, parseProtocolCatalog([absent])).protocolEvidence?.status).toBe("matched");
  });
  it("fails startup on unreadable catalog configuration or an operational data-mode claim", async () => {
    vi.stubEnv("APPROVED_PROTOCOLS_PATH", "/does-not-exist/northstar-protocols.json");
    expect(() => loadProtocolCatalog()).toThrow();
    vi.unstubAllEnvs();
    const store = await createSessionStore();
    try {
      vi.stubEnv("POC_DATA_MODE", "operational");
      expect(() => createApp(store)).toThrow("synthetic-only");
    } finally {
      await store.close();
    }
  });
});
