// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRng } from "../../../shared/ministry/core/rng.js";
import { coreScripts, finnishChestPainScript, ukrainianCollapseScript } from "../../../shared/ministry/core/scripts.js";
import { failureModeById } from "../../../shared/ministry/resilience/failure-modes.js";
import { sovereignRouteIds } from "../../../shared/ministry/resilience/sovereignty.js";
import { centreIds, dependencyNames, modesFor, type DependencyName, type HubId } from "../../../shared/ministry/resilience/topology.js";
import type { TurnRequest } from "../../../shared/ministry/resilience/contract.js";
import { createAiPlane, type AiPlane, type AiPlaneOptions } from "./pipeline.js";

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const line = (script: typeof finnishChestPainScript, id: string) => {
  const found = script.lines.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`No line ${id}`);
  return found;
};
const fiLocation = line(finnishChestPainScript, "fi-4");
const ukIncident = line(ukrainianCollapseScript, "uk-2");
const ukLocation = line(ukrainianCollapseScript, "uk-4");
const ukBreathing = line(ukrainianCollapseScript, "uk-6");

const quickLatency = Object.fromEntries(dependencyNames.map((name) => [name, { baseMs: 2, jitterMs: 2 }])) as Record<DependencyName, { baseMs: number; jitterMs: number }>;
const fast: AiPlaneOptions = {
  timeoutMs: 60, backoffMs: 2, breakerCooldownMs: 400, failFastMs: 1, slowExtraMs: 120, slowThresholdMs: 1_000, latency: quickLatency
};

const operationalPlaneUp = { telephony: "up", erica: "up", dispatch: "up" };

let plane: AiPlane;
beforeEach(() => {
  plane = createAiPlane(fast);
});
afterEach(() => vi.restoreAllMocks());

const finnishTurn = (overrides: Partial<TurnRequest> = {}) =>
  plane.processTurn({ callId: "SYN-1", centre: "oulu", text: fiLocation.text, lang: "fi", ...overrides });
const ukrainianTurn = (text = ukLocation.text, overrides: Partial<TurnRequest> = {}) =>
  plane.processTurn({ callId: "SYN-1", centre: "oulu", text, lang: "uk", ...overrides });

const breaker = (hub: HubId, dependency: DependencyName) => {
  const found = plane.state().dependencies.find((entry) => entry.hub === hub && entry.dependency === dependency);
  if (!found) throw new Error("missing dependency");
  return found.breaker;
};
const stageOf = (result: Awaited<ReturnType<AiPlane["processTurn"]>>, name: DependencyName) => {
  const found = result.stages.find((stage) => stage.name === name);
  if (!found) throw new Error(`missing stage ${name}`);
  return found;
};

describe("a healthy AI plane", () => {
  it("runs the five stages in order on the home hub and cross-checks the spoken address against ERICA", async () => {
    const result = await finnishTurn();
    expect(result.stages.map((stage) => [stage.name, stage.status])).toEqual([
      ["asr", "ok"], ["translation", "skipped"], ["extraction", "ok"], ["geocoder", "ok"], ["erica-adapter", "ok"]
    ]);
    expect(result).toMatchObject({
      homeHub: "A", failedOverTo: null, aiAvailable: true, banner: null, notices: [], transcript: fiLocation.text, turnIndex: 0,
      operationalPlane: operationalPlaneUp
    });
    expect(result.stages.filter((stage) => stage.status === "ok").every((stage) => stage.hub === "A" && stage.breakerState === "closed")).toBe(true);
    expect(result.facts.map((fact) => fact.kind)).toEqual(["consciousness", "location", "caller-name"]);
    expect(result.location).toMatchObject({ status: "consistent", address: "Mannerheimintie 20, Helsinki", toleranceMeters: 40 });
    expect(result.location!.distanceMeters).toBeLessThan(25);
    expect(result.ericaContext?.label).toContain("Mannerheimintie");
    expect(result.completedAt).toBeGreaterThanOrEqual(result.startedAt);
  });

  it("translates a Ukrainian caller line before extracting from it", async () => {
    const result = await ukrainianTurn();
    expect(result.translation).toBe(ukLocation.translations.fi);
    expect(stageOf(result, "translation")).toMatchObject({ status: "ok", hub: "A" });
    expect(result.location).toMatchObject({ status: "consistent", toleranceMeters: 60 });
  });

  it("reports an operator line without extracting facts from it", async () => {
    const result = await finnishTurn({ text: "Pysykää linjalla. Järjestän apua.", speaker: "operator" });
    expect(result).toMatchObject({ speaker: "operator", facts: [], aiAvailable: true });
    expect(stageOf(result, "extraction").status).toBe("ok");
    expect(stageOf(result, "geocoder").status).toBe("skipped");
  });

  it("routes each centre to its illustrative home hub", async () => {
    expect((await finnishTurn({ callId: "SYN-b", centre: "vaasa" })).homeHub).toBe("B");
    expect((await finnishTurn({ callId: "SYN-a", centre: "kuopio" })).homeHub).toBe("A");
  });

  it("records the call in the session directory, translations included", async () => {
    await ukrainianTurn(ukIncident.text);
    await ukrainianTurn(ukLocation.text);
    await ukrainianTurn(ukBreathing.text);
    const session = plane.sessions.get("SYN-1")!;
    expect(session.turns.map((turn) => turn.index)).toEqual([0, 1, 2]);
    expect(session.turns[1].translation).toBe(ukLocation.translations.fi);
    expect(session.facts.map((fact) => fact.kind)).toEqual(["incident", "consciousness", "location", "breathing", "patient-age"]);
  });

  it("handles the turns of one call strictly in order, even when they arrive together", async () => {
    const results = await Promise.all([finnishTurn(), finnishTurn(), finnishTurn()]);
    expect(results.map((result) => result.turnIndex)).toEqual([0, 1, 2]);
  });
});

describe("failover between hubs", () => {
  it("serves a stage from the other hub when the home hub's endpoint is dead, and says so", async () => {
    plane.setMode("asr", "A", "fail");
    const result = await finnishTurn();
    expect(stageOf(result, "asr")).toMatchObject({ hub: "B", status: "degraded", failedOverFrom: "A" });
    expect(stageOf(result, "asr").message).toContain("Hub A failed");
    expect(result).toMatchObject({ failedOverTo: "B", aiAvailable: true, transcript: fiLocation.text });
    expect(result.notices).toEqual([{ id: "failover", tone: "info", text: "AI failed over from hub A to hub B." }]);
    expect(result.banner).toBe("AI failed over from hub A to hub B.");
  });

  it("opens the real circuit after the threshold and then fails over without calling the dead endpoint", async () => {
    plane.setMode("asr", "A", "fail");
    for (let turn = 0; turn < 3; turn += 1) await finnishTurn();
    expect(breaker("A", "asr")).toMatchObject({ state: "open", consecutiveFailures: 3 });
    expect(breaker("A", "asr").cooldownRemainingMs).toBeGreaterThan(0);
    expect(plane.snapshots().find((snapshot) => snapshot.name === "ai-hub-A/asr")).toMatchObject({ state: "open", consecutiveFailures: 3 });

    const failuresBefore = plane.snapshots().find((snapshot) => snapshot.name === "ai-hub-A/asr")!.lastFailureAt;
    const result = await finnishTurn();
    expect(stageOf(result, "asr")).toMatchObject({ hub: "B", failedOverFrom: "A", attempts: 1 });
    expect(stageOf(result, "asr").message).toContain("Hub A failed (circuit open)");
    expect(plane.snapshots().find((snapshot) => snapshot.name === "ai-hub-A/asr")).toMatchObject({ consecutiveFailures: 3, lastFailureAt: failuresBefore });
  });

  it("closes the circuit again through a half-open probe once the endpoint is restored and the cooldown has passed", async () => {
    plane.setMode("asr", "A", "fail");
    for (let turn = 0; turn < 3; turn += 1) await finnishTurn();
    plane.setMode("asr", "A", "ok");

    const stillOpen = await finnishTurn();
    expect(stageOf(stillOpen, "asr").hub).toBe("B");
    expect(breaker("A", "asr").state).toBe("open");

    await sleep(fast.breakerCooldownMs! + 60);
    expect(breaker("A", "asr")).toMatchObject({ state: "open", cooldownRemainingMs: 0 });
    const recovered = await finnishTurn();
    expect(stageOf(recovered, "asr")).toMatchObject({ hub: "A", status: "ok", breakerState: "closed", failedOverFrom: null });
    expect(stageOf(recovered, "asr").message).toContain("probe succeeded");
    expect(recovered.failedOverTo).toBeNull();
    expect(breaker("A", "asr")).toMatchObject({ state: "closed", consecutiveFailures: 0, cooldownRemainingMs: null });
  });

  it("fails every stage over to the surviving hub when a whole hub is killed", async () => {
    plane.setMode("all", "A", "fail");
    for (let turn = 0; turn < 3; turn += 1) {
      const result = await ukrainianTurn();
      expect(result).toMatchObject({ failedOverTo: "B", aiAvailable: true, operationalPlane: operationalPlaneUp });
      expect(result.stages.every((stage) => stage.status !== "failed")).toBe(true);
      expect(result.stages.filter((stage) => stage.hub !== null).every((stage) => stage.hub === "B")).toBe(true);
    }
    const hubA = plane.state().dependencies.filter((entry) => entry.hub === "A");
    expect(hubA.every((entry) => entry.breaker.state === "open")).toBe(true);
    expect(plane.state().dependencies.filter((entry) => entry.hub === "B").every((entry) => entry.breaker.state === "closed")).toBe(true);
  });

  it("makes a slow endpoint cost timeouts until the circuit opens, then stops paying for it", async () => {
    plane.setMode("asr", "A", "slow");
    const first = await finnishTurn();
    expect(stageOf(first, "asr")).toMatchObject({ hub: "B", failedOverFrom: "A" });
    expect(stageOf(first, "asr").latencyMs).toBeGreaterThan(fast.timeoutMs! * 2 - 5);
    await finnishTurn();
    await finnishTurn();
    expect(breaker("A", "asr").state).toBe("open");
    const fourth = await finnishTurn();
    expect(stageOf(fourth, "asr").latencyMs).toBeLessThan(stageOf(first, "asr").latencyMs / 2);
  });

  it("reports a slow answer that still beats the timeout as degraded, without failing over", async () => {
    plane = createAiPlane({ ...fast, timeoutMs: 200, slowExtraMs: 40, slowThresholdMs: 25 });
    plane.setMode("asr", "A", "slow");
    const result = await finnishTurn();
    expect(stageOf(result, "asr")).toMatchObject({ hub: "A", status: "degraded", failedOverFrom: null, attempts: 1 });
    expect(stageOf(result, "asr").message).toContain("answered slowly");
    expect(result.failedOverTo).toBeNull();
    expect(result.transcript).toBe(fiLocation.text);
  });

  it("absorbs a flaky endpoint with retries and failover", async () => {
    plane = createAiPlane({ ...fast, flakyFailureRate: 0.5, seed: "flaky" });
    plane.setMode("asr", "A", "flaky");
    const messages: string[] = [];
    for (let turn = 0; turn < 40; turn += 1) {
      const result = await finnishTurn();
      expect(result.operationalPlane).toEqual(operationalPlaneUp);
      expect(result.transcript).toBe(fiLocation.text);
      messages.push(stageOf(result, "asr").message);
    }
    expect(messages.some((message) => message.includes("succeeded on retry"))).toBe(true);
    expect(messages.some((message) => message.includes("served by hub B"))).toBe(true);
  });
});

describe("graceful degradation per the failure table", () => {
  it("ASR down on both hubs: transcript unavailable, the call carries on", async () => {
    plane.setMode("asr", "both", "fail");
    const result = await finnishTurn();
    expect(result).toMatchObject({ aiAvailable: false, transcript: null, facts: [], operationalPlane: operationalPlaneUp });
    expect(result.banner).toBe(failureModeById("asr-unavailable").operatorMessage);
    expect(result.notices.map((notice) => notice.id)).toEqual(["asr-unavailable"]);
    expect(result.stages.map((stage) => stage.status)).toEqual(["failed", "skipped", "skipped", "skipped", "ok"]);
    const session = plane.sessions.get("SYN-1")!;
    expect(session.turns).toEqual([]);
    const next = await finnishTurn();
    expect(next.turnIndex).toBe(1);
  });

  it("translation down on both hubs: the interpreter procedure applies and extraction still works", async () => {
    plane.setMode("translation", "both", "fail");
    const result = await ukrainianTurn();
    expect(result).toMatchObject({ aiAvailable: true, translation: null, transcript: ukLocation.text });
    expect(result.banner).toBe(failureModeById("translation-unavailable").operatorMessage);
    expect(stageOf(result, "translation").status).toBe("failed");
    expect(result.facts.map((fact) => fact.kind)).toContain("location");
  });

  it("says so when the phrase table has no Finnish rendering for an utterance", async () => {
    const result = await ukrainianTurn("Невідома фраза без перекладу");
    expect(stageOf(result, "translation")).toMatchObject({ status: "degraded" });
    expect(result.notices.map((notice) => notice.id)).toEqual(["translation-unavailable"]);
  });

  it("extraction down on both hubs: no draft facts, nothing is auto-written", async () => {
    plane.setMode("extraction", "both", "fail");
    const result = await finnishTurn();
    expect(result).toMatchObject({ facts: [], flagged: [], aiAvailable: true });
    expect(stageOf(result, "extraction").status).toBe("failed");
    expect(result.banner).toContain("never written automatically");
    expect(plane.sessions.get("SYN-1")!.facts).toEqual([]);
  });

  it("contradictory model output is flagged, never accepted and never recorded", async () => {
    plane.setMode("extraction", "both", "contradict");
    const result = await finnishTurn();
    expect(result.facts).toEqual([]);
    expect(result.flagged).toHaveLength(3);
    expect(result.flagged.every((fact) => fact.reason === "unsupported-evidence")).toBe(true);
    expect(stageOf(result, "extraction").status).toBe("degraded");
    expect(stageOf(result, "geocoder").status).toBe("skipped");
    expect(result.banner).toBe(failureModeById("output-unsupported").operatorMessage);
    expect(plane.sessions.get("SYN-1")!.facts).toEqual([]);
  });

  it("a fact that contradicts the session is flagged for the operator", async () => {
    await finnishTurn();
    const second = await ukrainianTurn();
    expect(second.facts).toEqual([]);
    expect(second.flagged).toEqual([expect.objectContaining({ kind: "location", reason: "contradicts-earlier-fact" })]);
    expect(plane.sessions.get("SYN-1")!.facts.filter((fact) => fact.kind === "location").map((fact) => fact.value)).toEqual(["Mannerheimintie 20, Helsinki"]);
  });

  it("a wrong geocoder match is caught by the handset position and flagged", async () => {
    plane.setMode("geocoder", "both", "contradict");
    const result = await finnishTurn();
    expect(result.location).toMatchObject({ status: "inconsistent", address: "Mannerheimintie 20, Helsinki" });
    expect(result.location!.distanceMeters).toBeGreaterThan(4_400);
    expect(result.location!.distanceMeters).toBeLessThan(4_600);
    expect(result.facts.map((fact) => fact.kind)).not.toContain("location");
    expect(result.flagged).toEqual([expect.objectContaining({ kind: "location", reason: "contradicts-handset-position" })]);
    expect(stageOf(result, "geocoder").status).toBe("degraded");
    expect(plane.sessions.get("SYN-1")!.facts.map((fact) => fact.kind)).not.toContain("location");
  });

  it("geocoder down on both hubs: the address stays unverified", async () => {
    plane.setMode("geocoder", "both", "fail");
    const result = await finnishTurn();
    expect(result.location).toMatchObject({ status: "unverified", distanceMeters: null });
    expect(result.notices.map((notice) => notice.id)).toEqual(["geocoder-unavailable"]);
    expect(result.aiAvailable).toBe(true);
  });

  it("ERICA adapter down on both hubs: AI stays read-only and keeps working without ERICA context", async () => {
    plane.setMode("erica-adapter", "both", "fail");
    const result = await finnishTurn();
    expect(result).toMatchObject({ aiAvailable: true, ericaContext: null, operationalPlane: operationalPlaneUp });
    expect(result.banner).toBe(failureModeById("erica-adapter-unavailable").operatorMessage);
    expect(result.location).toMatchObject({ status: "unverified" });
    expect(result.location!.detail).toContain("handset position unavailable");
    expect(result.facts.map((fact) => fact.kind)).toContain("location");
  });

  it("never fabricates a transcript for a language the speech service does not offer", async () => {
    const result = await plane.processTurn({ callId: "SYN-sme", centre: "oulu", text: "Boazu lea eahpidit", lang: "sme" });
    expect(result).toMatchObject({ aiAvailable: false, transcript: null, operationalPlane: operationalPlaneUp });
    expect(result.notices.map((notice) => notice.id)).toEqual(["language-unsupported"]);
    expect(result.banner).toContain("human interpreter");
    expect(stageOf(result, "asr").status).toBe("skipped");
  });
});

describe("the AI hub or the WAN is gone", () => {
  const expectContinuesWithoutAi = (result: Awaited<ReturnType<AiPlane["processTurn"]>>) => {
    expect(result).toMatchObject({ aiAvailable: false, transcript: null, facts: [], operationalPlane: operationalPlaneUp });
    expect(result.banner).toBe("AI unavailable — continue with ERICA and the caller.");
    expect(result.notices.map((notice) => notice.id)).toEqual(["hub-or-wan-unavailable"]);
    expect(result.stages.map((stage) => stage.status)).toEqual(["failed", "skipped", "skipped", "skipped", "failed"]);
  };

  it("continues without AI when both hubs are down, before and after the circuits open", async () => {
    plane.setMode("all", "both", "fail");
    for (let turn = 0; turn < 6; turn += 1) expectContinuesWithoutAi(await finnishTurn());
    expect(plane.state().dependencies.filter((entry) => entry.dependency === "asr").every((entry) => entry.breaker.state === "open")).toBe(true);
  });

  it("continues without AI when the WAN is cut and the route is the EU cloud", async () => {
    plane.setRouting("eu-cloud");
    plane.setWan("down");
    expectContinuesWithoutAi(await finnishTurn());
    expect(plane.state()).toMatchObject({ wan: "down", routing: "eu-cloud", governance: "cut" });
    plane.setWan("up");
    await sleep(fast.breakerCooldownMs! + 60);
    const recovered = await finnishTurn();
    expect(recovered.aiAvailable).toBe(true);
  });

  it("keeps the AI running through a WAN cut on the Azure Local hub route and on the disconnected route", async () => {
    plane.setWan("down");
    const hub = await finnishTurn();
    expect(hub).toMatchObject({ aiAvailable: true, banner: null });
    expect(plane.state()).toMatchObject({ routing: "azure-local-hub", governance: "cut" });

    plane.setRouting("disconnected");
    const disconnected = await finnishTurn();
    expect(disconnected).toMatchObject({ aiAvailable: true, banner: null });
    expect(plane.state().governance).toBe("manual");
  });
});

describe("the operational plane invariant", () => {
  it("never throws and always reports telephony, ERICA and dispatch up, whatever is broken", async () => {
    const rng = createRng("chaos-monkey");
    const callerLines = Object.values(coreScripts).flatMap((script) => script.lines.filter((candidate) => candidate.speaker === "caller"));
    for (let round = 0; round < 30; round += 1) {
      plane.reset();
      for (const hub of ["A", "B"] as const) {
        for (const dependency of dependencyNames) {
          plane.setMode(dependency, hub, rng.pick(modesFor(dependency).filter((mode) => mode !== "slow")));
        }
      }
      plane.setWan(rng.chance(0.4) ? "down" : "up");
      plane.setRouting(rng.pick(sovereignRouteIds));
      const spoken = rng.pick(callerLines);
      const result = await plane.processTurn({ callId: `SYN-${round % 4}`, centre: rng.pick(centreIds), text: spoken.text, lang: spoken.lang });
      expect(result.operationalPlane, `round ${round}`).toEqual(operationalPlaneUp);
      expect(result.stages, `round ${round}`).toHaveLength(5);
      expect(result.banner === null, `round ${round}`).toBe(result.notices.length === 0);
    }
  });

  it("survives everything being killed at once, repeatedly", async () => {
    plane.setMode("all", "both", "fail");
    plane.setRouting("eu-cloud");
    plane.setWan("down");
    for (let turn = 0; turn < 10; turn += 1) {
      const result = await ukrainianTurn();
      expect(result.operationalPlane).toEqual(operationalPlaneUp);
      expect(result.aiAvailable).toBe(false);
    }
  });

  it("contains an unexpected error inside the AI plane instead of throwing", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await plane.processTurn({ callId: "SYN-x", centre: "atlantis" as never, text: "Apua", lang: "fi" });
    expect(logged).toHaveBeenCalledOnce();
    expect(result).toMatchObject({ aiAvailable: false, operationalPlane: operationalPlaneUp });
    expect(result.banner).toBe("AI unavailable — continue with ERICA and the caller.");
    expect(result.stages.every((stage) => stage.status === "failed")).toBe(true);
  });
});

describe("chaos controls and state", () => {
  it("reports ten real circuits, the injected faults and the demo-tuned options", () => {
    const state = plane.state();
    expect(state).toMatchObject({
      synthetic: true, wan: "up", routing: "azure-local-hub", governance: "connected", operationalPlane: operationalPlaneUp,
      options: { timeoutMs: 60, retries: 1, breakerThreshold: 3, breakerCooldownMs: 400 }
    });
    expect(state.dependencies).toHaveLength(10);
    expect(state.dependencies.every((entry) => entry.mode === "ok" && entry.breaker.state === "closed" && entry.breaker.cooldownRemainingMs === null)).toBe(true);
    expect(plane.snapshots().map((snapshot) => snapshot.name)).toContain("ai-hub-B/erica-adapter");
    expect(state.assignment.oulu).toBe("A");
    expect(state.assignment.vaasa).toBe("B");
  });

  it("uses the production demo defaults when nothing is overridden", () => {
    expect(createAiPlane().options).toMatchObject({ timeoutMs: 800, retries: 1, breakerThreshold: 3, breakerCooldownMs: 6_000 });
  });

  it("rejects a mode that does not apply to a dependency", () => {
    expect(() => plane.setMode("asr", "A", "contradict")).toThrow(RangeError);
    expect(() => plane.setMode("all", "both", "contradict")).toThrow(RangeError);
    expect(() => plane.setMode("extraction", "both", "contradict")).not.toThrow();
    expect(plane.state().dependencies.filter((entry) => entry.dependency === "extraction").every((entry) => entry.mode === "contradict")).toBe(true);
  });

  it("reset restores every endpoint and circuit but keeps the sessions", async () => {
    plane.setMode("all", "both", "fail");
    plane.setWan("down");
    for (let turn = 0; turn < 3; turn += 1) await finnishTurn();
    expect(plane.state().dependencies.some((entry) => entry.breaker.state === "open")).toBe(true);
    plane.reset();
    const state = plane.state();
    expect(state.wan).toBe("up");
    expect(state.dependencies.every((entry) => entry.mode === "ok" && entry.breaker.state === "closed")).toBe(true);
    expect(state.sessions.map((session) => session.callId)).toEqual(["SYN-1"]);
    expect((await finnishTurn()).aiAvailable).toBe(true);
  });

  it("rejects options that cannot work", () => {
    expect(() => createAiPlane({ timeoutMs: 0 })).toThrow(RangeError);
    expect(() => createAiPlane({ flakyFailureRate: 2 })).toThrow(RangeError);
  });
});

describe("operator corrections", () => {
  it("records the operator's decision against the AI's draft and keeps the AI from overriding it", async () => {
    await finnishTurn();
    const response = plane.correct({ callId: "SYN-1", kind: "location", value: "Mannerheimintie 22, Helsinki" });
    expect(response).toMatchObject({
      callId: "SYN-1", kind: "location", from: "Mannerheimintie 20, Helsinki", to: "Mannerheimintie 22, Helsinki",
      session: { corrections: 1 }, operationalPlane: operationalPlaneUp
    });

    const again = await finnishTurn();
    expect(again.facts.map((fact) => fact.kind)).not.toContain("location");
    expect(again.flagged).toEqual([
      expect.objectContaining({ kind: "location", reason: "contradicts-earlier-fact", detail: expect.stringContaining('operator-confirmed value "Mannerheimintie 22, Helsinki"') })
    ]);
    expect(plane.sessions.get("SYN-1")!.facts.filter((fact) => fact.kind === "location")).toHaveLength(1);
  });

  it("does not know a call that never sent a turn", () => {
    expect(plane.correct({ callId: "SYN-unknown", kind: "location", value: "Somewhere" })).toBeUndefined();
  });

  it("carries a correction with the session, or lists it as missing when replication lags", async () => {
    await finnishTurn();
    plane.correct({ callId: "SYN-1", kind: "patient-age", value: "59" });
    const carried = plane.transferCall("SYN-1", "vaasa", { replicationLagMs: 0 })!;
    expect(carried.carried.corrections).toBe(1);
    expect(carried.missingContext).toEqual([]);

    plane = createAiPlane(fast);
    await finnishTurn();
    plane.correct({ callId: "SYN-1", kind: "patient-age", value: "59" });
    const lagged = plane.transferCall("SYN-1", "vaasa", { replicationLagMs: 60_000 })!;
    expect(lagged.carried.corrections).toBe(0);
    expect(lagged.missingContext.join("\n")).toContain('Operator correction patient-age: "nothing recorded" \u2192 "59" not replicated to hub B.');
  });
});

describe("AI session transfer", () => {
  const speak = async () => {
    await ukrainianTurn(ukIncident.text);
    await sleep(30);
    await ukrainianTurn(ukLocation.text);
  };

  it("hands the session to the new centre with nothing missing when replication has no lag", async () => {
    await speak();
    const response = plane.transferCall("SYN-1", "vaasa", { replicationLagMs: 0 });
    expect(response).toMatchObject({
      callId: "SYN-1", crossHub: true, from: { centre: "oulu", hub: "A" }, to: { centre: "vaasa", hub: "B" }, missingContext: [], notice: null,
      operationalPlane: operationalPlaneUp
    });
    expect(response!.carried).toEqual(response!.before);
    expect(plane.sessions.get("SYN-1")).toMatchObject({ centre: "vaasa", ownerHub: "B" });
  });

  it("lists exactly what the lag kept from arriving, with the failure-table message for the operator", async () => {
    await speak();
    const response = plane.transferCall("SYN-1", "vaasa", { replicationLagMs: 15 })!;
    expect(response.missingContext.join("\n")).toMatch(/Transcript turn 1 .* not replicated to hub B/);
    expect(response.missingContext.join("\n")).toContain("Draft fact location");
    expect(response.carried.turns).toBe(1);
    expect(response.before.turns).toBe(2);
    expect(response.notice).toBe(failureModeById("session-transfer-failed").operatorMessage);
  });

  it("delivers nothing when the replication link is lost, and the next turns are handled by the new hub", async () => {
    await speak();
    const response = plane.transferCall("SYN-1", "vaasa", { replicationLost: true })!;
    expect(response.carried).toEqual({ turns: 0, facts: 0, corrections: 0 });
    expect(response.missingContext[0]).toContain("Replication to hub B is lost");
    const resumed = await ukrainianTurn(ukBreathing.text, { centre: "vaasa" });
    expect(resumed).toMatchObject({ homeHub: "B", turnIndex: 2, aiAvailable: true });
    expect(plane.sessions.get("SYN-1")!.turns.map((turn) => turn.index)).toEqual([2]);
  });

  it("needs no replication between two centres of the same hub", async () => {
    await speak();
    const response = plane.transferCall("SYN-1", "kuopio", { replicationLost: true })!;
    expect(response).toMatchObject({ crossHub: false, missingContext: [] });
  });

  it("does not know a call that never sent a turn", () => {
    expect(plane.transferCall("SYN-unknown", "vaasa")).toBeUndefined();
  });
});
