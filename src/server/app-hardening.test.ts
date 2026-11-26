// @vitest-environment node
import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { createSessionStore, type SessionStore } from "./data/session-store.js";
import { issueDevToken, loadAuthConfig } from "./auth.js";

describe("API hardening: security headers, rate limiting, auth, and incidents", () => {
  let store: SessionStore;

  beforeEach(async () => {
    vi.stubEnv("LOCAL_FOUNDRY_ENABLED", "false");
    vi.stubEnv("SPEECH_ENDPOINT", "");
    vi.stubEnv("SPEECH_KEY", "");
    vi.stubEnv("SPEECH_REGION", "");
    vi.stubEnv("AZURE_MAPS_CLIENT_ID", "");
    vi.stubEnv("FLEET_CREW_CONTACTS", "{}");
    store = await createSessionStore();
  });
  afterEach(async () => {
    await store.close();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("sets baseline security headers without a restrictive CSP that would break the browser client", async () => {
    const app = createApp(store);
    const response = await request(app).get("/api/health").expect(200);
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["content-security-policy"]).toBeUndefined();
  });

  it("reports resilience dependency snapshots on the health endpoint", async () => {
    const app = createApp(store);
    const response = await request(app).get("/api/health").expect(200);
    expect(Array.isArray(response.body.dependencies)).toBe(true);
  });

  it("rate-limits repeated API requests but exempts the health check", async () => {
    vi.stubEnv("RATE_LIMIT_WINDOW_MS", "60000");
    vi.stubEnv("RATE_LIMIT_MAX", "2");
    const app = createApp(store);
    await request(app).get("/api/scenarios").expect(200);
    await request(app).get("/api/scenarios").expect(200);
    await request(app).get("/api/scenarios").expect(429);
    // Health checks must stay reachable for readiness/liveness probes even under load.
    await request(app).get("/api/health").expect(200);
    await request(app).get("/api/health").expect(200);
    await request(app).get("/api/health").expect(200);
  });

  it("rejects an invalid rate-limit configuration at startup", () => {
    vi.stubEnv("RATE_LIMIT_MAX", "0");
    expect(() => createApp(store)).toThrow("RATE_LIMIT_MAX");
  });

  it("does not require authentication by default, preserving the existing simulated-role trust model", async () => {
    const app = createApp(store);
    const created = await request(app).post("/api/sessions").send({ scenarioId: "fi-chest-pain" }).expect(201);
    await request(app).post(`/api/sessions/${created.body.id}/advance`).expect(200);
    const session = await request(app).get(`/api/sessions/${created.body.id}`).expect(200);
    const factKey = session.body.facts[0].key;
    await request(app)
      .post(`/api/sessions/${created.body.id}/facts/${factKey}/confirm`)
      .send({ value: session.body.facts[0].value, role: "operator" })
      .expect(200);
  });

  it("enforces role-binding against an authenticated identity when AUTH_REQUIRE=true", async () => {
    vi.stubEnv("AUTH_REQUIRE", "true");
    vi.stubEnv("AUTH_DEV_TOKENS", "true");
    vi.stubEnv("AUTH_DEV_HMAC_SECRET", "a".repeat(32));
    const app = createApp(store);
    const config = loadAuthConfig(process.env);
    const operatorToken = await issueDevToken("op-1", ["operator"], config);
    const callerToken = await issueDevToken("caller-1", ["caller"], config);

    const noAuth = await request(app).post("/api/sessions").send({ scenarioId: "fi-chest-pain" });
    expect(noAuth.status).toBe(401);

    const created = await request(app)
      .post("/api/sessions")
      .set("Authorization", `Bearer ${operatorToken}`)
      .send({ scenarioId: "fi-chest-pain" })
      .expect(201);
    await request(app)
      .post(`/api/sessions/${created.body.id}/advance`)
      .set("Authorization", `Bearer ${operatorToken}`)
      .expect(200);
    const session = await request(app)
      .get(`/api/sessions/${created.body.id}`)
      .set("Authorization", `Bearer ${operatorToken}`)
      .expect(200);
    const factKey = session.body.facts[0].key;
    const factValue = session.body.facts[0].value;

    await request(app)
      .post(`/api/sessions/${created.body.id}/facts/${factKey}/confirm`)
      .set("Authorization", `Bearer ${callerToken}`)
      .send({ value: factValue, role: "operator" })
      .expect(403);

    await request(app)
      .post(`/api/sessions/${created.body.id}/facts/${factKey}/confirm`)
      .set("Authorization", `Bearer ${operatorToken}`)
      .send({ value: factValue, role: "operator" })
      .expect(200);
  });

  it("issues a dev token only when dev tokens are enabled", async () => {
    const disabled = createApp(store);
    await request(disabled).post("/api/auth/dev-token").send({ subject: "x", roles: ["operator"] }).expect(503);

    vi.stubEnv("AUTH_DEV_TOKENS", "true");
    vi.stubEnv("AUTH_DEV_HMAC_SECRET", "a".repeat(32));
    const enabled = createApp(store);
    const response = await request(enabled).post("/api/auth/dev-token").send({ subject: "x", roles: ["operator"] }).expect(200);
    expect(typeof response.body.token).toBe("string");
  });

  it("answers a malformed body, a bad path encoding and text the database cannot store (in the body, the path or the query) with a 400, not a server error", async () => {
    const app = createApp(store);
    const created = await request(app).post("/api/sessions").send({ scenarioId: "fi-chest-pain", mode: "live", syntheticOnly: true }).expect(201);
    const live = `/api/sessions/${created.body.id}/transcript/live`;
    const turn = (original: string) => ({ id: randomUUID(), original, speaker: "Caller", language: "English", confidence: 0.9, atSeconds: 1, translationStatus: "not-required" });
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    await request(app).post(live).set("content-type", "application/json").send('{"id": ').expect(400);
    await request(app).post(live).set("content-type", "application/json").send("null").expect(400);
    await request(app).get("/api/sessions/%E0%A4%A").expect(400);
    for (const original of ["chest\u0000pain", "chest \ud800 pain"]) {
      const response = await request(app).post(live).send(turn(original)).expect(400);
      expect(response.body.error).toBe("Invalid request.");
    }
    // The same NUL in an id that is bound as a database parameter, or in a query value, must not be a server error either.
    for (const [method, path] of [["get", "/api/sessions/%00"], ["get", "/api/sessions/abc%00def"], ["get", `/api/sessions/%00/audit/verify`], ["delete", "/api/sessions/%00"], ["get", "/api/sessions?limit=1%00"]] as const) {
      const response = await request(app)[method](path).expect(400);
      expect(response.body.error, path).toBe("Invalid request.");
    }
    await request(app).get(`/api/sessions/${created.body.id}`).expect(200);
    await request(app).post(live).send(turn("chest pain \u{1F691}")).expect(200);
    expect(error).not.toHaveBeenCalled();
  });

  it("verifies the audit hash chain for a session through the API", async () => {
    const app = createApp(store);
    const created = await request(app).post("/api/sessions").send({ scenarioId: "fi-chest-pain" }).expect(201);
    const response = await request(app).get(`/api/sessions/${created.body.id}/audit/verify`).expect(200);
    expect(response.body).toMatchObject({ verified: true });
    expect(response.body.eventCount).toBeGreaterThan(0);
  });

  it("supports the operational-incident reporting workflow end-to-end", async () => {
    const app = createApp(store);
    const created = await request(app).post("/api/incidents").send({
      category: "security", severity: "significant", summary: "Suspicious access pattern.", reportedBy: "soc-analyst"
    }).expect(201);
    expect(created.body.milestones.earlyWarning.status).toBe("pending");

    const listed = await request(app).get("/api/incidents").expect(200);
    expect(listed.body).toHaveLength(1);

    const fetched = await request(app).get(`/api/incidents/${created.body.id}`).expect(200);
    expect(fetched.body.id).toBe(created.body.id);

    const milestoned = await request(app)
      .post(`/api/incidents/${created.body.id}/milestones/earlyWarning`)
      .send({ actor: "soc-analyst", note: "Reported to leadership." })
      .expect(200);
    expect(milestoned.body.milestones.earlyWarning.status).toBe("met");

    const closed = await request(app)
      .post(`/api/incidents/${created.body.id}/status`)
      .send({ status: "closed", actor: "soc-analyst", note: "Resolved." })
      .expect(200);
    expect(closed.body.status).toBe("closed");

    await request(app).get("/api/incidents/missing-id").expect(404);
  });

  it("applies backpressure to live-turn ingestion under a tight queue limit", async () => {
    vi.stubEnv("LIVE_TURN_QUEUE_CONCURRENCY", "1");
    vi.stubEnv("LIVE_TURN_QUEUE_MAX_LENGTH", "0");
    const slowStore: SessionStore = {
      ...store,
      update: async (id, change) => {
        await new Promise(resolve => setTimeout(resolve, 150));
        return store.update(id, change);
      }
    };
    const app = createApp(slowStore);
    const created = await request(app)
      .post("/api/sessions")
      .send({ scenarioId: "fi-chest-pain", mode: "live", syntheticOnly: true })
      .expect(201);
    const turn = (text: string) => ({
      id: randomUUID(), original: text, speaker: "Caller", language: "English",
      confidence: 0.9, atSeconds: 1, translationStatus: "not-required"
    });
    const first = request(app).post(`/api/sessions/${created.body.id}/transcript/live`).send(turn("First."));
    await new Promise(resolve => setTimeout(resolve, 30));
    const responses = await Promise.all([
      first,
      request(app).post(`/api/sessions/${created.body.id}/transcript/live`).send(turn("Second.")),
      request(app).post(`/api/sessions/${created.body.id}/transcript/live`).send(turn("Third."))
    ]);
    expect(responses.some(response => response.status === 503)).toBe(true);
    expect(responses.some(response => response.status === 200)).toBe(true);

    const health = await request(app).get("/api/health").expect(200);
    expect(health.body.liveTurnQueue).toEqual({ inFlight: 0, waiting: 0 });
  });

  it("rejects an invalid live-turn queue configuration at startup", () => {
    vi.stubEnv("LIVE_TURN_QUEUE_CONCURRENCY", "0");
    expect(() => createApp(store)).toThrow("concurrency");
  });

  it("caches /api/analytics only when ANALYTICS_CACHE_TTL_MS is explicitly enabled", async () => {
    // Default (disabled): every request reflects the latest state.
    const liveApp = createApp(store);
    await request(liveApp).post("/api/sessions").send({ scenarioId: "fi-chest-pain" }).expect(201);
    const firstLive = await request(liveApp).get("/api/analytics").expect(200);
    await request(liveApp).post("/api/sessions").send({ scenarioId: "fi-chest-pain" }).expect(201);
    const secondLive = await request(liveApp).get("/api/analytics").expect(200);
    expect(secondLive.body.activity.totalSessions).toBe(firstLive.body.activity.totalSessions + 1);

    // Explicitly enabled: a second request within the TTL window returns the cached snapshot.
    vi.stubEnv("ANALYTICS_CACHE_TTL_MS", "10000");
    const cachedApp = createApp(store);
    const before = await request(cachedApp).get("/api/analytics").expect(200);
    await request(cachedApp).post("/api/sessions").send({ scenarioId: "fi-chest-pain" }).expect(201);
    const stillCached = await request(cachedApp).get("/api/analytics").expect(200);
    expect(stillCached.body.activity.totalSessions).toBe(before.body.activity.totalSessions);
  });

  it("rejects an invalid analytics cache configuration at startup", () => {
    vi.stubEnv("ANALYTICS_CACHE_TTL_MS", "-1");
    expect(() => createApp(store)).toThrow("ANALYTICS_CACHE_TTL_MS");
  });
});
