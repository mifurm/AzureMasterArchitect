// @vitest-environment node

import request from "supertest";
import { DefaultAzureCredential } from "@azure/identity";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { createSessionStore, type SessionStore } from "./data/session-store.js";

describe("simulation API", () => {
  let app: ReturnType<typeof createApp>;
  let store: SessionStore;

  beforeEach(async () => {
    vi.stubEnv("LOCAL_FOUNDRY_ENABLED", "false");
    vi.stubEnv("SPEECH_ENDPOINT", "");
    vi.stubEnv("SPEECH_KEY", "");
    vi.stubEnv("SPEECH_REGION", "");
    vi.stubEnv("AZURE_MAPS_CLIENT_ID", "");
    vi.stubEnv("FLEET_CREW_CONTACTS", "{}");
    store = await createSessionStore();
    app = createApp(store);
  });
  afterEach(async () => {
    await store.close();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("reports health and simulation mode", async () => {
    const response = await request(app).get("/api/health").expect(200);
    expect(response.body).toMatchObject({
      status: "ok",
      service: "northstar-112-poc",
      mode: "simulation"
    });

  });

  it("keeps Local Foundry review opt-in and does not change the stored session", async () => {
    const created = await request(app).post("/api/sessions").send({ scenarioId: "fi-chest-pain" }).expect(201);
    const id = created.body.id;
    await request(app).post(`/api/sessions/${id}/local-foundry-review`).expect(503);
    vi.stubEnv("LOCAL_FOUNDRY_ENABLED", "true");
    vi.stubEnv("LOCAL_FOUNDRY_BASE_URL", "https://foundry.internal/model");
    vi.stubEnv("LOCAL_FOUNDRY_MODEL", "test-model");
    vi.stubEnv("LOCAL_FOUNDRY_API_KEY", "test-key");
    app = createApp(store);
    await request(app).post(`/api/sessions/${id}/advance`).expect(200);
    const before = await store.export(id);
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: "Review the unconfirmed details." } }]
    })));
    const result = await request(app).post(`/api/sessions/${id}/local-foundry-review`).expect(200);
    expect(result.headers["cache-control"]).toBe("no-store");
    expect(result.body).toMatchObject({ dataMode: "synthetic", purpose: "review-only" });
    expect((await store.export(id)).revisions).toEqual(before.revisions);
  });

  it("reports gathered activity separately from the benchmark with explicit Fabric setup status", async () => {
    const empty = await request(app).get("/api/analytics").expect(200);
    expect(empty.headers["cache-control"]).toBe("no-store");
    expect(empty.body.fabric).toEqual({ status: "not-configured" });
    expect(empty.body.activity).toMatchObject({ totalSessions: 0, averageProcessingMs: null });
    await request(app).post("/api/sessions").send({ scenarioId: "fi-chest-pain" }).expect(201);
    const activity = await request(app).get("/api/analytics").expect(200);
    expect(activity.body.activity.totalSessions).toBe(1);
    expect(activity.body.activity.daily[0].sessions).toBe(1);
    expect(activity.body.activity).not.toHaveProperty("transcript");
  });

  it("exposes synthetic fleet configuration and explicitly reports Maps as unconfigured", async () => {
    const config = await request(app).get("/api/fleet/config").expect(200);
    expect(config.body).toEqual({ contacts: {} });
    expect(config.headers["cache-control"]).toBe("no-store");
    const token = await request(app).get("/api/maps/token").expect(503);
    expect(token.body.error).toContain("Azure Maps is not configured");
    expect(token.headers["cache-control"]).toBe("no-store");
  });

  it("keeps route previews behind verified-location and availability checks without dispatching", async () => {
    const created = await request(app).post("/api/sessions").send({ scenarioId: "fi-chest-pain" }).expect(201);
    const id = created.body.id;
    await request(app).get(`/api/sessions/${id}/fleet/UNKNOWN/route`).expect(404);
    await request(app).get(`/api/sessions/${id}/fleet/MED-330/route`).expect(409);
    const route = await request(app).get(`/api/sessions/${id}/fleet/MED-214/route`).expect(409);
    expect(route.body.error).toContain("exactly one verified");
    expect((await request(app).get(`/api/sessions/${id}`).expect(200)).body.dispatchApproved).toBe(false);
  });

  it("serves short-lived Maps tokens and a road preview without changing saved dispatch state", async () => {
    vi.stubEnv("AZURE_MAPS_CLIENT_ID", "11111111-1111-4111-8111-111111111111");
    vi.stubEnv("FLEET_CREW_CONTACTS", '{"MED-214":"crew-demo@example.com"}');
    app = createApp(store);
    vi.spyOn(DefaultAzureCredential.prototype, "getToken").mockResolvedValue({
      token: "maps-access-token", expiresOnTimestamp: Date.now() + 3_600_000
    });
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      features: [{ geometry: { type: "MultiLineString", coordinates: [[[24.9384, 60.1699], [24.9325, 60.1719]]] } }]
    })));
    const config = await request(app).get("/api/fleet/config").expect(200);
    expect(config.body.contacts["MED-214"]).toBe("crew-demo@example.com");
    const token = await request(app).get("/api/maps/token").expect(200);
    expect(token.body).toEqual({ token: "maps-access-token" });
    expect(token.headers["cache-control"]).toBe("no-store");
    const created = await request(app).post("/api/sessions").send({ scenarioId: "fi-chest-pain" }).expect(201);
    const id = created.body.id;
    await store.update(id, session => ({
      ...session, locations: [{
        id: "loc-test", label: "Helsinki", coordinates: [60.1719, 24.9325],
        verified: true, confidence: 1, source: "synthetic"
      }]
    }));
    const before = await store.get(id);
    const route = await request(app).get(`/api/sessions/${id}/fleet/MED-214/route`).expect(200);
    expect(route.body).toEqual({ source: "azure-maps", coordinates: [[24.9384, 60.1699], [24.9325, 60.1719]] });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await store.get(id)).toEqual(before);
  });

  it("issues a short-lived Azure AI Speech token without exposing the key", async () => {
    vi.stubEnv("SPEECH_REGION", "northeurope");
    vi.stubEnv("SPEECH_KEY", "server-only-key");
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response("short-lived-token", { status: 200 }));

    const response = await request(app).get("/api/speech/token").expect(200);

    expect(response.body).toEqual({
      token: "short-lived-token",
      region: "northeurope",
      expiresInSeconds: 540
    });
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(JSON.stringify(response.body)).not.toContain("server-only-key");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://northeurope.api.cognitive.microsoft.com/sts/v1.0/issueToken",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          "Ocp-Apim-Subscription-Key": "server-only-key"
        })
      })
    );
  });

  it("issues an Entra token for the resource endpoint without using a configured key", async () => {
    vi.stubEnv("SPEECH_REGION", "swedencentral");
    vi.stubEnv("SPEECH_ENDPOINT", "https://example.cognitiveservices.azure.com/");
    vi.stubEnv("SPEECH_KEY", "unused-server-only-key");
    const getToken = vi.spyOn(DefaultAzureCredential.prototype, "getToken").mockResolvedValue({
      token: "entra-access-token",
      expiresOnTimestamp: Date.now() + 3_600_000
    });
    const fetchMock = vi.spyOn(globalThis, "fetch");

    const response = await request(app).get("/api/speech/token").expect(200);

    expect(response.body).toMatchObject({
      token: "entra-access-token",
      region: "swedencentral",
      endpoint: "https://example.cognitiveservices.azure.com/"
    });
    expect(response.body.expiresInSeconds).toBeGreaterThan(3500);
    expect(response.body.expiresInSeconds).toBeLessThanOrEqual(3570);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(getToken).toHaveBeenCalledWith("https://cognitiveservices.azure.com/.default");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(JSON.stringify(response.body)).not.toContain("unused-server-only-key");
  });

  it("reports Entra credential failures without silently falling back to a key", async () => {
    vi.stubEnv("SPEECH_REGION", "swedencentral");
    vi.stubEnv("SPEECH_ENDPOINT", "https://example.cognitiveservices.azure.com/");
    vi.stubEnv("SPEECH_KEY", "unused-server-only-key");
    const failure = new Error("Identity unavailable");
    vi.spyOn(DefaultAzureCredential.prototype, "getToken").mockRejectedValue(failure);
    const log = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fetchMock = vi.spyOn(globalThis, "fetch");

    const response = await request(app).get("/api/speech/token").expect(503);

    expect(response.body.error).toContain("Cognitive Services Speech User");
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(log).toHaveBeenCalledWith("Azure AI Speech Microsoft Entra authentication failed.", failure);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(JSON.stringify(response.body)).not.toContain("unused-server-only-key");
  });

  it.each([
    { token: "", lifetime: 3_600_000 },
    { token: "expired", lifetime: -1000 }
  ])("rejects an invalid Entra token: $token", async ({ token, lifetime }) => {
    vi.stubEnv("SPEECH_REGION", "swedencentral");
    vi.stubEnv("SPEECH_ENDPOINT", "https://example.cognitiveservices.azure.com/");
    vi.spyOn(DefaultAzureCredential.prototype, "getToken").mockResolvedValue({
      token,
      expiresOnTimestamp: Date.now() + lifetime
    });
    const response = await request(app).get("/api/speech/token").expect(502);
    expect(response.body.error).toContain("empty or expired");
  });

  it("explains key rejection when Azure disables key authentication", async () => {
    vi.stubEnv("SPEECH_REGION", "swedencentral");
    vi.stubEnv("SPEECH_KEY", "rejected-key");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("Forbidden", { status: 403 }));
    const response = await request(app).get("/api/speech/token").expect(502);
    expect(response.body.error).toContain("SPEECH_ENDPOINT");
    expect(response.body.error).toContain("key authentication is disabled");
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(JSON.stringify(response.body)).not.toContain("rejected-key");
  });

  it("reports missing Speech configuration before contacting Azure", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    const response = await request(app).get("/api/speech/token").expect(503);
    expect(response.body.error).toContain("SPEECH_ENDPOINT");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("runs an emergency scenario and enforces a human dispatch event", async () => {
    const created = await request(app)
      .post("/api/sessions")
      .send({ scenarioId: "fi-chest-pain" })
      .expect(201);
    const sessionId = created.body.id as string;

    let current: request.Response | undefined;
    for (let step = 0; step < 3; step += 1) {
      current = await request(app)
        .post(`/api/sessions/${sessionId}/advance`)
        .expect(200);
    }
    expect(current?.body.status).toBe("awaiting-approval");

    await request(app)
      .post(`/api/sessions/${sessionId}/dispatch/approve`)
      .send({ unitId: "MED-214", role: "quality" })
      .expect(403);

    const approved = await request(app)
      .post(`/api/sessions/${sessionId}/dispatch/approve`)
      .send({ unitId: "MED-214", role: "operator" })
      .expect(200);
    expect(approved.body.dispatchApproved).toBe(true);
    expect(
      approved.body.audit.some(
        (event: { evidence?: string }) =>
          event.evidence === "human-approval-event"
      )
    ).toBe(true);
  });

  it("contains an eligible contact and escalates an unsafe one", async () => {
    const eligible = await request(app)
      .post("/api/sessions")
      .send({ scenarioId: "en-non-urgent" })
      .expect(201);
    await request(app)
      .post(`/api/sessions/${eligible.body.id}/advance`)
      .expect(200);
    const contained = await request(app)
      .post(`/api/sessions/${eligible.body.id}/advance`)
      .expect(200);
    expect(contained.body.status).toBe("completed");

    const unsafe = await request(app)
      .post("/api/sessions")
      .send({ scenarioId: "en-hidden-emergency" })
      .expect(201);
    const escalated = await request(app)
      .post(`/api/sessions/${unsafe.body.id}/advance`)
      .expect(200);
    expect(escalated.body.status).toBe("escalated");
  });

  it("returns a reproducible evaluation report", async () => {
    const response = await request(app).get("/api/evaluation").expect(200);
    expect(response.body.summary.scenarios).toBeGreaterThanOrEqual(12);
    expect(response.body.summary.humanApprovalEnforcement).toBe(100);
    expect(response.body.byLanguage).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ language: "Finnish" }),
        expect.objectContaining({ language: "Swedish" }),
        expect.objectContaining({ language: "Sámi" })
      ])
    );
  });

  it("serves the expanded call-example catalog separately from the reviewed evaluation suite", async () => {
    const examples = await request(app).get("/api/scenarios").expect(200);
    expect(examples.body).toHaveLength(1020);
    expect(examples.body.filter((scenario: { id: string }) => scenario.id.startsWith("expanded-"))).toHaveLength(1000);
    expect(examples.body.filter((scenario: { language: string }) => scenario.language === "Polish")).toHaveLength(4);
    expect(examples.body.filter((scenario: { id: string }) => scenario.id.endsWith("-road-accident"))).toHaveLength(2);
    const evaluation = await request(app).get("/api/evaluation").expect(200);
    expect(evaluation.body.summary.scenarios).toBe(14);
  });

  it("mounts the pull-the-plug simulation and still answers a turn when every AI hub has failed", async () => {
    const state = await request(app).get("/api/ministry/resilience/state").expect(200);
    expect(state.body.dependencies.length).toBeGreaterThan(0);
    await request(app)
      .post("/api/ministry/resilience/chaos")
      .send({ dependency: "all", hub: "both", mode: "fail" })
      .expect(200);
    await request(app)
      .post("/api/ministry/resilience/turn")
      .send({ callId: "APP-1", centre: "vaasa", text: "Test", lang: "fi" })
      .expect(200);
    await request(app).post("/api/ministry/resilience/chaos").send({ reset: true }).expect(200);
  });

  it("serves the evidence-based executive view and audited fallback actions", async () => {
    const report = await request(app)
      .get("/api/reporting/executive")
      .expect(200);
    expect(report.body.dataMode).toBe("synthetic");
    expect(report.body.published.length).toBeGreaterThanOrEqual(5);
    expect(report.body.modelled.every((item: { provenance: string }) => item.provenance === "modelled")).toBe(true);
    expect(report.body.value.fte.p10).toBeLessThan(report.body.value.fte.p90);
    expect(report.body.safety.humanApprovalEnforcement).toBe(100);
    expect(report.body).not.toHaveProperty("daily");

    const created = await request(app)
      .post("/api/sessions")
      .send({ scenarioId: "service-timeout" })
      .expect(201);
    await request(app)
      .post(`/api/sessions/${created.body.id}/advance`)
      .expect(200);
    await request(app)
      .post(`/api/sessions/${created.body.id}/fallback`)
      .send({ action: "interpreter" })
      .expect(200);
    const manual = await request(app)
      .post(`/api/sessions/${created.body.id}/transcript/manual`)
      .send({ text: "Interpreter confirmed the caller location." })
      .expect(200);

    expect(manual.body.transcript.at(-1).original).toContain(
      "Manual fallback note"
    );
    expect(
      manual.body.audit.some(
        (event: { evidence?: string }) =>
          event.evidence === "manual-fallback-entry"
      )
    ).toBe(true);
  });

  it("takes an operator note in the call log without a mode, and refuses an empty or oversized one", async () => {
    const created = await request(app).post("/api/sessions").send({ scenarioId: "fi-chest-pain" }).expect(201);
    await request(app).post(`/api/sessions/${created.body.id}/advance`).expect(200);
    const noted = await request(app)
      .post(`/api/sessions/${created.body.id}/transcript/note`)
      .send({ text: "Phoned the duty doctor." })
      .expect(200);
    expect(noted.body.manualMode).toBe(false);
    expect(noted.body.transcript.at(-1).original).toBe("[Operator note] Phoned the duty doctor.");
    expect(noted.body.audit.at(-1)).toMatchObject({ action: "Operator note added", evidence: "operator-note-entry" });
    await request(app).post(`/api/sessions/${created.body.id}/transcript/note`).send({ text: "" }).expect(400);
    await request(app).post(`/api/sessions/${created.body.id}/transcript/note`).send({ text: "x".repeat(501) }).expect(400);
  });

  it("lists, restores, exports, and explicitly deletes saved synthetic sessions", async () => {
    const created = await request(app).post("/api/sessions")
      .send({ scenarioId: "fi-chest-pain" }).expect(201);
    const id = created.body.id as string;
    const advanced = await request(app).post(`/api/sessions/${id}/advance`).expect(200);
    const restoredApp = createApp(store);
    const listed = await request(restoredApp).get("/api/sessions?limit=1&offset=0").expect(200);
    expect(listed.body).toEqual([
      expect.objectContaining({ id, transcriptLines: advanced.body.transcript.length })
    ]);
    expect(listed.headers["cache-control"]).toBe("no-store");
    const restored = await request(restoredApp).get(`/api/sessions/${id}`).expect(200);
    expect(restored.body).toEqual(advanced.body);
    const exported = await request(restoredApp).get(`/api/sessions/${id}/export`).expect(200);
    expect(exported.body).toMatchObject({
      schemaVersion: 1,
      dataMode: "synthetic",
      session: advanced.body
    });
    expect(exported.headers["content-disposition"]).toContain(`session-${id}.json`);
    await request(app).get("/api/sessions?limit=101").expect(400);
    await request(app).get("/api/sessions?offset=-1").expect(400);
    await request(app).delete(`/api/sessions/${id}`).expect(204);
    await request(app).get(`/api/sessions/${id}`).expect(404);
    await request(app).get(`/api/sessions/${id}/export`).expect(404);
    await request(app).delete(`/api/sessions/${id}`).expect(404);
  });

  it("does not acknowledge a failed database write or report healthy storage", async () => {
    const error = new Error("Storage unavailable");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(store, "create").mockRejectedValue(error);
    await request(app).post("/api/sessions")
      .send({ scenarioId: "fi-chest-pain" }).expect(500);
    expect(await store.list(10, 0)).toEqual([]);
    vi.spyOn(store, "ping").mockRejectedValue(error);
    await request(app).get("/api/health").expect(500);
    expect(console.error).toHaveBeenCalledWith(error);
  });
});
