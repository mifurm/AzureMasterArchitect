// @vitest-environment node

import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { createResilientStore, type ResilientStore } from "./data/resilient-store.js";
import { createSessionStore, type SessionStore } from "./data/session-store.js";

const refused = () => Object.assign(new Error("connect ECONNREFUSED 10.20.30.40:5432"), { code: "ECONNREFUSED" });
const quietLogger = () => ({ info: vi.fn(), warn: vi.fn() });

const stubQuietEnvironment = () => {
  vi.stubEnv("LOCAL_FOUNDRY_ENABLED", "false");
  vi.stubEnv("SPEECH_ENDPOINT", "");
  vi.stubEnv("SPEECH_KEY", "");
  vi.stubEnv("SPEECH_REGION", "");
  vi.stubEnv("AZURE_MAPS_CLIENT_ID", "");
  vi.stubEnv("FLEET_CREW_CONTACTS", "{}");
};

describe("the server while its database is unreachable", () => {
  let store: ResilientStore;
  let app: ReturnType<typeof createApp>;

  beforeEach(async () => {
    stubQuietEnvironment();
    store = await createResilientStore(async () => { throw refused(); }, { logger: quietLogger(), initialRetryDelayMs: 600_000 });
    app = createApp(store);
  });
  afterEach(async () => {
    await store.close();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("answers the liveness probe, which must not depend on the database", async () => {
    const response = await request(app).get("/api/health/live").expect(200);
    expect(response.body).toMatchObject({ status: "ok", service: "northstar-112-poc" });
    expect(response.headers["cache-control"]).toBe("no-store");
  });

  it("reports degraded health with a 503 on the deep check, without leaking the database address", async () => {
    const response = await request(app).get("/api/health").expect(503);
    expect(response.body).toMatchObject({
      status: "degraded",
      service: "northstar-112-poc",
      mode: "simulation",
      database: { status: "unavailable" }
    });
    expect(Array.isArray(response.body.dependencies)).toBe(true);
    expect(JSON.stringify(response.body)).not.toMatch(/ECONNREFUSED|10\.20\.30\.40/);
  });

  it("refuses to save or read calls with a 503 and Retry-After, and never acknowledges a write", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const created = await request(app).post("/api/sessions").send({ scenarioId: "fi-chest-pain" }).expect(503);
    expect(created.headers["retry-after"]).toBe("5");
    expect(created.body.error).toMatch(/temporarily unavailable.*Nothing was saved/s);
    const listed = await request(app).get("/api/sessions").expect(503);
    expect(listed.headers["retry-after"]).toBe("5");
    await request(app).get("/api/analytics").expect(503);
    await request(app).delete("/api/sessions/anything").expect(503);
    expect(error).not.toHaveBeenCalled();
  });

  it("keeps serving everything that does not save calls, which is what the showcase uses", async () => {
    const scenarios = await request(app).get("/api/scenarios").expect(200);
    expect(scenarios.body.length).toBeGreaterThan(0);
    await request(app).get("/api/scenarios/fi-chest-pain").expect(200);
    await request(app).get("/api/evaluation").expect(200);
    await request(app).get("/api/reporting/executive").expect(200);
    await request(app).get("/api/ministry/resilience/state").expect(200);
  });

  it("answers probes without a token and without counting against the rate limit", async () => {
    vi.stubEnv("AUTH_REQUIRE", "true");
    vi.stubEnv("AUTH_DEV_TOKENS", "true");
    vi.stubEnv("AUTH_DEV_HMAC_SECRET", "x".repeat(40));
    vi.stubEnv("RATE_LIMIT_WINDOW_MS", "60000");
    vi.stubEnv("RATE_LIMIT_MAX", "1");
    const guarded = createApp(store);
    for (let probe = 0; probe < 5; probe += 1) await request(guarded).get("/api/health/live").expect(200);
    await request(guarded).get("/api/sessions").expect(401);
  });
});

describe("recovery without a restart", () => {
  let primary: SessionStore;
  let store: ResilientStore;

  beforeEach(async () => {
    stubQuietEnvironment();
    primary = await createSessionStore();
  });
  afterEach(async () => {
    await store.close();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("starts degraded, then serves saved calls as soon as the database is back", async () => {
    let databaseUp = false;
    store = await createResilientStore(
      async () => { if (!databaseUp) throw refused(); return primary; },
      { logger: quietLogger(), initialRetryDelayMs: 20, maxRetryDelayMs: 20 }
    );
    const app = createApp(store);

    await request(app).get("/api/health").expect(503);
    await request(app).post("/api/sessions").send({ scenarioId: "fi-chest-pain" }).expect(503);

    databaseUp = true;
    await vi.waitFor(() => expect(store.status().state).toBe("ready"), { timeout: 2000, interval: 10 });

    const health = await request(app).get("/api/health").expect(200);
    expect(health.body).toMatchObject({ status: "ok", database: { status: "ok" } });
    const created = await request(app).post("/api/sessions").send({ scenarioId: "fi-chest-pain" }).expect(201);
    await request(app).get(`/api/sessions/${created.body.id}`).expect(200);
  });

  it("degrades and recovers again when the database goes away while the server is running", async () => {
    store = await createResilientStore(async () => primary, { logger: quietLogger(), failFastMs: 30 });
    const app = createApp(store);
    await request(app).get("/api/health").expect(200);

    const ping = vi.spyOn(primary, "ping").mockRejectedValue(new Error("Connection terminated unexpectedly"));
    await request(app).get("/api/health").expect(503);

    ping.mockRestore();
    await vi.waitFor(async () => { await request(app).get("/api/health").expect(200); }, { timeout: 2000, interval: 20 });
  });
});
