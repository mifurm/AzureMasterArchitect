// @vitest-environment node

import express from "express";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { finnishChestPainScript, ukrainianCollapseScript } from "../../../shared/ministry/core/scripts.js";
import { maxCorrectionLength } from "../../../shared/ministry/resilience/contract.js";
import { failureModeById } from "../../../shared/ministry/resilience/failure-modes.js";
import { dependencyNames, type DependencyName } from "../../../shared/ministry/resilience/topology.js";
import { createAiPlane, type AiPlaneOptions } from "./pipeline.js";
import { maxTurnTextLength, registerResilienceRoutes } from "./routes.js";

const paths = {
  state: "/api/ministry/resilience/state",
  chaos: "/api/ministry/resilience/chaos",
  turn: "/api/ministry/resilience/turn",
  transfer: "/api/ministry/resilience/transfer",
  correction: "/api/ministry/resilience/correction"
};

const quickLatency = Object.fromEntries(dependencyNames.map((name) => [name, { baseMs: 2, jitterMs: 2 }])) as Record<DependencyName, { baseMs: number; jitterMs: number }>;
const fast: AiPlaneOptions = { timeoutMs: 60, backoffMs: 2, breakerCooldownMs: 400, failFastMs: 1, slowExtraMs: 120, slowThresholdMs: 1_000, latency: quickLatency };

const createTestApp = (options: AiPlaneOptions = fast) => {
  const app = express();
  app.use(express.json());
  const plane = registerResilienceRoutes(app, createAiPlane(options));
  return { app, plane };
};

const fiLocation = finnishChestPainScript.lines.find((line) => line.id === "fi-4")!;
const ukIncident = ukrainianCollapseScript.lines.find((line) => line.id === "uk-2")!;
const ukLocation = ukrainianCollapseScript.lines.find((line) => line.id === "uk-4")!;
const up = { telephony: "up", erica: "up", dispatch: "up" };

const validTurn = { callId: "SYN-1", centre: "oulu", text: fiLocation.text, lang: "fi" };

describe("GET /api/ministry/resilience/state", () => {
  it("reports the real circuits, the faults and the demo-tuned options without caching", async () => {
    const { app } = createTestApp();
    const response = await request(app).get(paths.state).expect(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.body).toMatchObject({
      synthetic: true, wan: "up", routing: "azure-local-hub", governance: "connected", operationalPlane: up, options: { timeoutMs: 60, breakerThreshold: 3 }
    });
    expect(response.body.dependencies).toHaveLength(10);
    expect(response.body.dependencies[0]).toMatchObject({ hub: "A", dependency: "asr", mode: "ok", breaker: { state: "closed", cooldownRemainingMs: null } });
  });

  it("creates its own AI plane when none is supplied and returns the plane in use", async () => {
    const app = express();
    app.use(express.json());
    const plane = registerResilienceRoutes(app);
    expect(plane.state().dependencies).toHaveLength(10);
    await request(app).get(paths.state).expect(200);
  });
});

describe("POST /api/ministry/resilience/chaos", () => {
  it("injects a fault into one dependency of one hub, and restores it", async () => {
    const { app } = createTestApp();
    const killed = await request(app).post(paths.chaos).send({ dependency: "asr", hub: "A", mode: "fail" }).expect(200);
    const modes = killed.body.dependencies.filter((entry: { mode: string }) => entry.mode !== "ok");
    expect(modes).toEqual([expect.objectContaining({ hub: "A", dependency: "asr", mode: "fail" })]);
    const restored = await request(app).post(paths.chaos).send({ dependency: "asr", hub: "A", mode: "ok" }).expect(200);
    expect(restored.body.dependencies.every((entry: { mode: string }) => entry.mode === "ok")).toBe(true);
  });

  it("kills a whole hub, cuts the WAN, picks a route and resets", async () => {
    const { app } = createTestApp();
    const hubDown = await request(app).post(paths.chaos).send({ dependency: "all", hub: "B", mode: "fail" }).expect(200);
    expect(hubDown.body.dependencies.filter((entry: { mode: string }) => entry.mode === "fail").map((entry: { hub: string }) => entry.hub)).toEqual(["B", "B", "B", "B", "B"]);
    expect((await request(app).post(paths.chaos).send({ wan: "down" }).expect(200)).body.wan).toBe("down");
    expect((await request(app).post(paths.chaos).send({ routing: "eu-cloud" }).expect(200)).body).toMatchObject({ routing: "eu-cloud", governance: "cut" });
    const reset = await request(app).post(paths.chaos).send({ reset: true }).expect(200);
    expect(reset.body.wan).toBe("up");
    expect(reset.body.dependencies.every((entry: { mode: string }) => entry.mode === "ok")).toBe(true);
  });

  it("offers corruption only where the output is validated downstream", async () => {
    const { app } = createTestApp();
    await request(app).post(paths.chaos).send({ dependency: "extraction", hub: "both", mode: "contradict" }).expect(200);
    await request(app).post(paths.chaos).send({ dependency: "geocoder", hub: "A", mode: "contradict" }).expect(200);
    const response = await request(app).post(paths.chaos).send({ dependency: "asr", hub: "A", mode: "contradict" }).expect(400);
    expect(response.body.details.join(" ")).toContain("does not apply");
    await request(app).post(paths.chaos).send({ dependency: "all", hub: "both", mode: "contradict" }).expect(400);
  });

  it.each([
    ["an unknown dependency", { dependency: "dns", hub: "A", mode: "fail" }, "dependency"],
    ["an unknown hub", { dependency: "asr", hub: "C", mode: "fail" }, "hub"],
    ["an unknown mode", { dependency: "asr", hub: "A", mode: "explode" }, "mode"],
    ["a missing mode", { dependency: "asr", hub: "A" }, "mode"],
    ["an unexpected field", { dependency: "asr", hub: "A", mode: "fail", force: true }, ""],
    ["an unknown WAN state", { wan: "sideways" }, "wan"],
    ["an unknown route", { routing: "moon" }, "routing"],
    ["a reset that is not true", { reset: false }, "reset"],
    ["a reset with extra fields", { reset: true, wan: "down" }, ""]
  ])("rejects %s with 400", async (_name, body, field) => {
    const { app, plane } = createTestApp();
    const response = await request(app).post(paths.chaos).send(body).expect(400);
    expect(response.body.error).toBe("Invalid request.");
    expect(response.body.details.join(" ")).toContain(field);
    expect(plane.state().dependencies.every((entry) => entry.mode === "ok")).toBe(true);
  });

  it("rejects a request without a body", async () => {
    const { app } = createTestApp();
    await request(app).post(paths.chaos).expect(400);
  });
});

describe("POST /api/ministry/resilience/turn", () => {
  it("processes a turn through the real pipeline", async () => {
    const { app } = createTestApp();
    const response = await request(app).post(paths.turn).send(validTurn).expect(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.body).toMatchObject({ callId: "SYN-1", homeHub: "A", aiAvailable: true, banner: null, transcript: fiLocation.text, operationalPlane: up });
    expect(response.body.stages.map((stage: { name: string }) => stage.name)).toEqual(["asr", "translation", "extraction", "geocoder", "erica-adapter"]);
    expect(response.body.location).toMatchObject({ status: "consistent" });
  });

  it("answers 200 with the operator banner and the operational plane up when ASR is killed", async () => {
    const { app } = createTestApp();
    await request(app).post(paths.chaos).send({ dependency: "asr", hub: "both", mode: "fail" }).expect(200);
    const response = await request(app).post(paths.turn).send(validTurn).expect(200);
    expect(response.body).toMatchObject({ aiAvailable: false, transcript: null, operationalPlane: up });
    expect(response.body.banner).toBe(failureModeById("asr-unavailable").operatorMessage);
  });

  it("answers 200 and tells the operator to continue without AI when everything is dead", async () => {
    const { app } = createTestApp();
    await request(app).post(paths.chaos).send({ dependency: "all", hub: "both", mode: "fail" }).expect(200);
    await request(app).post(paths.chaos).send({ routing: "eu-cloud" }).expect(200);
    await request(app).post(paths.chaos).send({ wan: "down" }).expect(200);
    for (let turn = 0; turn < 4; turn += 1) {
      const response = await request(app).post(paths.turn).send(validTurn).expect(200);
      expect(response.body).toMatchObject({ aiAvailable: false, banner: "AI unavailable — continue with ERICA and the caller.", operationalPlane: up });
    }
  });

  it("accepts the longest allowed utterance and rejects one character more", async () => {
    const { app } = createTestApp();
    await request(app).post(paths.turn).send({ ...validTurn, text: "a".repeat(maxTurnTextLength) }).expect(200);
    const response = await request(app).post(paths.turn).send({ ...validTurn, text: "a".repeat(maxTurnTextLength + 1) }).expect(400);
    expect(response.body.details.join(" ")).toContain("text");
  });

  it.each([
    ["an unknown centre", { centre: "atlantis" }, "centre"],
    ["an unknown language", { lang: "xx" }, "lang"],
    ["an empty utterance", { text: "   " }, "text"],
    ["a call id with unsafe characters", { callId: "../etc/passwd" }, "callId"],
    ["a call id that is too long", { callId: "x".repeat(65) }, "callId"],
    ["an unknown speaker", { speaker: "robot" }, "speaker"],
    ["an unexpected field", { audio: "base64..." }, ""]
  ])("rejects %s with 400", async (_name, change, field) => {
    const { app, plane } = createTestApp();
    const response = await request(app).post(paths.turn).send({ ...validTurn, ...change }).expect(400);
    expect(response.body.error).toBe("Invalid request.");
    expect(response.body.details.join(" ")).toContain(field);
    expect(plane.sessions.list()).toEqual([]);
  });

  it("rejects a missing field and a missing body", async () => {
    const { app } = createTestApp();
    const { text: _text, ...withoutText } = validTurn;
    await request(app).post(paths.turn).send(withoutText).expect(400);
    await request(app).post(paths.turn).expect(400);
  });

  it("refuses turns from a centre that does not hold the call, and stops at the synthetic turn limit", async () => {
    const { app } = createTestApp({ ...fast, maxTurnsPerSession: 2 });
    await request(app).post(paths.turn).send(validTurn).expect(200);
    const mismatch = await request(app).post(paths.turn).send({ ...validTurn, centre: "vaasa" }).expect(409);
    expect(mismatch.body.error).toContain("handled at oulu");
    await request(app).post(paths.turn).send(validTurn).expect(200);
    const full = await request(app).post(paths.turn).send(validTurn).expect(409);
    expect(full.body.error).toContain("turn limit");
  });
});

describe("POST /api/ministry/resilience/transfer", () => {
  const startCall = async (app: express.Express) => {
    await request(app).post(paths.turn).send({ callId: "SYN-9", centre: "oulu", text: ukIncident.text, lang: "uk" }).expect(200);
    await new Promise((resolve) => setTimeout(resolve, 30));
    await request(app).post(paths.turn).send({ callId: "SYN-9", centre: "oulu", text: ukLocation.text, lang: "uk" }).expect(200);
  };

  it("moves the session to the new centre with nothing missing when replication has no lag", async () => {
    const { app } = createTestApp();
    await startCall(app);
    const response = await request(app).post(paths.transfer).send({ callId: "SYN-9", toCentre: "vaasa", replicationLagMs: 0 }).expect(200);
    expect(response.body).toMatchObject({
      callId: "SYN-9", crossHub: true, from: { centre: "oulu", hub: "A" }, to: { centre: "vaasa", hub: "B" }, replicationLost: false,
      missingContext: [], notice: null, operationalPlane: up, session: { centre: "vaasa", ownerHub: "B", handoffs: 1 }
    });
    expect(response.body.carried).toEqual(response.body.before);
  });

  it("lists the missing context explicitly when replication lags", async () => {
    const { app } = createTestApp();
    await startCall(app);
    const response = await request(app).post(paths.transfer).send({ callId: "SYN-9", toCentre: "vaasa", replicationLagMs: 15 }).expect(200);
    expect(response.body.missingContext.length).toBeGreaterThan(0);
    expect(response.body.missingContext.join("\n")).toContain("not replicated to hub B");
    expect(response.body.notice).toBe(failureModeById("session-transfer-failed").operatorMessage);
    expect(response.body.carried.turns).toBeLessThan(response.body.before.turns);
  });

  it("delivers nothing under full replication loss", async () => {
    const { app } = createTestApp();
    await startCall(app);
    const response = await request(app).post(paths.transfer).send({ callId: "SYN-9", toCentre: "vaasa", replicationLost: true }).expect(200);
    expect(response.body.carried).toEqual({ turns: 0, facts: 0, corrections: 0 });
    expect(response.body.replicationLost).toBe(true);
    expect(response.body.missingContext[0]).toContain("Replication to hub B is lost");
  });

  it("makes later turns follow the call to its new centre", async () => {
    const { app } = createTestApp();
    await startCall(app);
    await request(app).post(paths.transfer).send({ callId: "SYN-9", toCentre: "vaasa", replicationLagMs: 0 }).expect(200);
    await request(app).post(paths.turn).send({ callId: "SYN-9", centre: "oulu", text: ukIncident.text, lang: "uk" }).expect(409);
    const resumed = await request(app).post(paths.turn).send({ callId: "SYN-9", centre: "vaasa", text: ukIncident.text, lang: "uk" }).expect(200);
    expect(resumed.body).toMatchObject({ homeHub: "B", turnIndex: 2 });
    const state = await request(app).get(paths.state).expect(200);
    expect(state.body.sessions[0]).toMatchObject({ callId: "SYN-9", centre: "vaasa", ownerHub: "B" });
  });

  it("rejects an unknown call with 404 and a transfer to the centre that already holds the call with 409", async () => {
    const { app } = createTestApp();
    const unknown = await request(app).post(paths.transfer).send({ callId: "SYN-none", toCentre: "vaasa" }).expect(404);
    expect(unknown.body.error).toContain("Unknown call");
    await startCall(app);
    const same = await request(app).post(paths.transfer).send({ callId: "SYN-9", toCentre: "oulu" }).expect(409);
    expect(same.body.error).toContain("already at oulu");
  });

  it.each([
    ["an unknown centre", { toCentre: "atlantis" }, "toCentre"],
    ["a negative lag", { replicationLagMs: -1 }, "replicationLagMs"],
    ["an absurd lag", { replicationLagMs: 3_600_001 }, "replicationLagMs"],
    ["a lag that is not a number", { replicationLagMs: "500" }, "replicationLagMs"],
    ["a lost flag that is not a boolean", { replicationLost: "yes" }, "replicationLost"],
    ["an unexpected field", { force: true }, ""]
  ])("rejects %s with 400", async (_name, change, field) => {
    const { app } = createTestApp();
    const response = await request(app).post(paths.transfer).send({ callId: "SYN-9", toCentre: "vaasa", ...change }).expect(400);
    expect(response.body.details.join(" ")).toContain(field);
  });
});

describe("POST /api/ministry/resilience/correction", () => {
  it("records an operator correction and reports it in the session", async () => {
    const { app } = createTestApp();
    await request(app).post(paths.turn).send(validTurn).expect(200);
    const response = await request(app).post(paths.correction).send({ callId: "SYN-1", kind: "location", value: "Mannerheimintie 22, Helsinki" }).expect(200);
    expect(response.body).toMatchObject({
      callId: "SYN-1", kind: "location", from: "Mannerheimintie 20, Helsinki", to: "Mannerheimintie 22, Helsinki", session: { corrections: 1 }, operationalPlane: up
    });
    const state = await request(app).get(paths.state).expect(200);
    expect(state.body.sessions[0].corrections).toBe(1);
  });

  it("rejects an unknown call with 404", async () => {
    const { app } = createTestApp();
    const response = await request(app).post(paths.correction).send({ callId: "SYN-none", kind: "location", value: "Somewhere" }).expect(404);
    expect(response.body.error).toContain("Unknown call");
  });

  it.each([
    ["an unknown fact kind", { kind: "shoe-size" }, "kind"],
    ["an empty value", { value: "  " }, "value"],
    ["a value that is too long", { value: "x".repeat(maxCorrectionLength + 1) }, "value"],
    ["a call id with unsafe characters", { callId: "a b" }, "callId"],
    ["an unexpected field", { dispatch: true }, ""]
  ])("rejects %s with 400", async (_name, change, field) => {
    const { app } = createTestApp();
    const response = await request(app).post(paths.correction).send({ callId: "SYN-1", kind: "location", value: "Somewhere", ...change }).expect(400);
    expect(response.body.details.join(" ")).toContain(field);
  });
});
