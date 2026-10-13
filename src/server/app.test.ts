// @vitest-environment node

import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearSessionsForTest, createApp } from "./app.js";

describe("simulation API", () => {
  const app = createApp();

  beforeEach(() => clearSessionsForTest());
  afterEach(() => {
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
});
