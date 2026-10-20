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
    vi.stubEnv("SPEECH_ENDPOINT", "");
    vi.stubEnv("SPEECH_KEY", "");
    vi.stubEnv("SPEECH_REGION", "");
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

  it("serves executive sample reporting and audited fallback actions", async () => {
    const report = await request(app)
      .get("/api/reporting/executive")
      .expect(200);
    expect(report.body.dataMode).toBe("synthetic");
    expect(report.body.daily).toHaveLength(30);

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
