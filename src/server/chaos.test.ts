// @vitest-environment node
import request from "supertest";
import { DefaultAzureCredential } from "@azure/identity";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { createSessionStore, type SessionStore } from "./data/session-store.js";

/**
 * Chaos/fault-injection tests: simulate a persistently failing external
 * dependency (Azure Maps authentication) and confirm the resilience layer
 * (src/server/resilience.ts) opens its circuit, stops calling the failing
 * dependency, and surfaces the degraded state on /api/health — instead of
 * the server hanging, crashing, or silently retrying forever under load.
 *
 * This complements scripts/load-test.k6.js (throughput/latency under
 * concurrent load, not executed by this test suite) by exercising failure
 * resilience directly inside the existing test runner.
 */
describe("chaos: resilience layer under a persistently failing dependency", () => {
  let store: SessionStore;

  beforeEach(async () => {
    vi.stubEnv("LOCAL_FOUNDRY_ENABLED", "false");
    vi.stubEnv("SPEECH_ENDPOINT", "");
    vi.stubEnv("SPEECH_KEY", "");
    vi.stubEnv("SPEECH_REGION", "");
    vi.stubEnv("FLEET_CREW_CONTACTS", "{}");
    vi.stubEnv("AZURE_MAPS_CLIENT_ID", "11111111-1111-4111-8111-111111111111");
    store = await createSessionStore();
  });
  afterEach(async () => {
    await store.close();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("opens the circuit after repeated Azure Maps failures and stops calling the dependency", async () => {
    const app = createApp(store);
    const getToken = vi.spyOn(DefaultAzureCredential.prototype, "getToken").mockRejectedValue(new Error("simulated outage"));

    // Default breaker threshold is 5 consecutive failures.
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const response = await request(app).get("/api/maps/token");
      expect(response.status).toBe(503);
      expect(response.body.error).toContain("Azure Maps authentication failed");
    }
    const callsAtThreshold = getToken.mock.calls.length;
    expect(callsAtThreshold).toBeGreaterThan(0);

    const health = await request(app).get("/api/health").expect(200);
    const mapsCircuit = health.body.dependencies.find((dependency: { name: string }) => dependency.name === "azure-maps");
    expect(mapsCircuit).toMatchObject({ state: "open" });

    const afterOpen = await request(app).get("/api/maps/token");
    expect(afterOpen.status).toBe(503);
    expect(afterOpen.body.error).toContain("circuit open");
    // The dependency must not be called again while the circuit is open.
    expect(getToken.mock.calls.length).toBe(callsAtThreshold);
  });

  it("keeps the rest of the application responsive while one dependency's circuit is open", async () => {
    const app = createApp(store);
    vi.spyOn(DefaultAzureCredential.prototype, "getToken").mockRejectedValue(new Error("simulated outage"));
    for (let attempt = 0; attempt < 6; attempt += 1) {
      await request(app).get("/api/maps/token");
    }
    // Unrelated endpoints (no shared dependency) remain fully functional.
    await request(app).get("/api/health").expect(200);
    const created = await request(app).post("/api/sessions").send({ scenarioId: "fi-chest-pain" }).expect(201);
    await request(app).post(`/api/sessions/${created.body.id}/advance`).expect(200);
  });
});
