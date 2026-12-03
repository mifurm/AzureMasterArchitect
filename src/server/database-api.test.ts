// @vitest-environment node

import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { issueDevToken, loadAuthConfig } from "./auth.js";
import { StoreUnavailableError } from "./data/resilient-store.js";
import type { SessionStore } from "./data/session-store.js";
import { DatabaseControlError, type DatabaseControl } from "./database-control.js";
import type { DatabaseServerState } from "../shared/types.js";

const storeWhere = (reachable: boolean) =>
  ({ ping: vi.fn(async () => { if (!reachable) throw new StoreUnavailableError(5); }) }) as unknown as SessionStore;

const controlOf = (state: DatabaseServerState = "Stopped", started: DatabaseServerState = "Starting") => ({
  state: vi.fn(async (): Promise<DatabaseServerState> => state),
  start: vi.fn(async (): Promise<DatabaseServerState> => started)
}) satisfies DatabaseControl;

const start = (app: ReturnType<typeof createApp>) =>
  request(app).post("/api/database/start").set("Content-Type", "application/json").send({});

describe("starting the database from the application", () => {
  beforeEach(() => {
    vi.stubEnv("LOCAL_FOUNDRY_ENABLED", "false");
    vi.stubEnv("SPEECH_ENDPOINT", "");
    vi.stubEnv("SPEECH_KEY", "");
    vi.stubEnv("SPEECH_REGION", "");
    vi.stubEnv("AZURE_MAPS_CLIENT_ID", "");
    vi.stubEnv("FLEET_CREW_CONTACTS", "{}");
    vi.stubEnv("DATABASE_SERVER_ID", "");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  describe("where there is nothing to start", () => {
    it("says so on the status route and refuses the start, whatever the database is doing", async () => {
      const app = createApp(storeWhere(false));
      const status = await request(app).get("/api/database").expect(200);
      expect(status.body).toEqual({ database: { status: "unavailable" }, control: { configured: false } });
      expect(status.headers["cache-control"]).toBe("no-store");
      const refused = await start(app).expect(501);
      expect(refused.body.error).toMatch(/cannot start its database/);
      for (let attempt = 0; attempt < 8; attempt += 1) await start(app).expect(501);
    });

    it("refuses a malformed DATABASE_SERVER_ID when the application starts", () => {
      vi.stubEnv("DATABASE_SERVER_ID", "https://example.com/not-a-server");
      expect(() => createApp(storeWhere(true))).toThrow("DATABASE_SERVER_ID");
    });
  });

  describe("the status route", () => {
    it("asks Azure what the server is doing only while the database cannot be reached", async () => {
      const control = controlOf("Stopped");
      const down = await request(createApp(storeWhere(false), { databaseControl: control })).get("/api/database").expect(200);
      expect(down.body).toEqual({ database: { status: "unavailable" }, control: { configured: true, state: "Stopped" } });
      expect(control.state).toHaveBeenCalledTimes(1);

      const idle = controlOf("Stopped");
      const up = await request(createApp(storeWhere(true), { databaseControl: idle })).get("/api/database").expect(200);
      expect(up.body).toEqual({ database: { status: "ok" }, control: { configured: true, state: "Ready" } });
      expect(idle.state).not.toHaveBeenCalled();
    });

    it.each([
      [new DatabaseControlError("Not allowed.", "not-permitted"), "not-permitted"],
      [new DatabaseControlError("No answer.", "unreachable"), "unreachable"],
      [new Error("anything else, with 11111111-2222-3333-4444-555555555555 in it"), "unreachable"]
    ])("reports a problem reading the server, not the text of the failure: %#", async (failure, problem) => {
      const control = { state: vi.fn(async () => { throw failure; }), start: vi.fn() };
      const response = await request(createApp(storeWhere(false), { databaseControl: control })).get("/api/database").expect(200);
      expect(response.body.control).toEqual({ configured: true, problem });
      expect(JSON.stringify(response.body)).not.toContain("11111111");
    });

    it("leaves the health check as it was", async () => {
      const app = createApp(storeWhere(false), { databaseControl: controlOf() });
      const health = await request(app).get("/api/health").expect(503);
      expect(health.body).toMatchObject({ status: "degraded", database: { status: "unavailable" } });
    });
  });

  describe("the start route", () => {
    it("starts the server and answers 202 while it starts, 200 when it already runs", async () => {
      const starting = controlOf("Stopped", "Starting");
      const accepted = await start(createApp(storeWhere(false), { databaseControl: starting })).expect(202);
      expect(accepted.body).toEqual({ state: "Starting" });
      expect(accepted.headers["cache-control"]).toBe("no-store");
      expect(starting.start).toHaveBeenCalledTimes(1);

      const running = await start(createApp(storeWhere(true), { databaseControl: controlOf("Ready", "Ready") })).expect(200);
      expect(running.body).toEqual({ state: "Ready" });
    });

    it("does not start anything for a request that is not JSON, which is what a form on another site sends", async () => {
      const control = controlOf();
      const app = createApp(storeWhere(false), { databaseControl: control });
      await request(app).post("/api/database/start").set("Content-Type", "text/plain").send("start").expect(415);
      await request(app).post("/api/database/start").type("form").send({ start: "1" }).expect(415);
      await request(app).post("/api/database/start").expect(415);
      expect(control.start).not.toHaveBeenCalled();
    });

    it("ignores anything in the request that could choose a server", async () => {
      const control = controlOf();
      const app = createApp(storeWhere(false), { databaseControl: control });
      await request(app).post("/api/database/start?server=other&id=/subscriptions/x").set("Content-Type", "application/json")
        .send({ serverId: "/subscriptions/x", name: "other", action: "stop" }).expect(202);
      expect(control.start).toHaveBeenCalledWith();
    });

    it.each([
      [new DatabaseControlError("The application is not allowed to start the database.", "not-permitted"), 403, { problem: "not-permitted" }],
      [new DatabaseControlError("Azure did not answer the request about the database server.", "unreachable"), 502, { problem: "unreachable" }],
      [new DatabaseControlError("The database server is stopping. Try again in a minute.", "busy", "Stopping"), 409, { state: "Stopping" }]
    ])("answers what went wrong without Azure's own words: %#", async (failure, status, extra) => {
      const control = { state: vi.fn(), start: vi.fn(async () => { throw failure; }) };
      const response = await start(createApp(storeWhere(false), { databaseControl: control })).expect(status);
      expect(response.body).toEqual({ error: failure.message, ...extra });
    });

    it("keeps an unexpected failure a plain 500", async () => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => undefined);
      const control = { state: vi.fn(), start: vi.fn(async () => { throw new Error("boom with a secret"); }) };
      const response = await start(createApp(storeWhere(false), { databaseControl: control })).expect(500);
      expect(response.body).toEqual({ error: "Unexpected server error." });
      expect(logged).toHaveBeenCalled();
    });

    it("lets six requests through a minute and then answers 429, so nobody can hammer Azure from a public page", async () => {
      const control = controlOf("Ready", "Ready");
      const app = createApp(storeWhere(true), { databaseControl: control });
      for (let attempt = 0; attempt < 6; attempt += 1) await start(app).expect(200);
      const limited = await start(app).expect(429);
      expect(limited.body.error).toMatch(/Too many requests/);
      expect(control.start).toHaveBeenCalledTimes(6);
    });

    it("counts each visitor behind the proxy on their own, so one noisy visitor cannot lock the others out", async () => {
      const control = controlOf("Ready", "Ready");
      const app = createApp(storeWhere(true), { databaseControl: control });
      const visitor = (address: string) => start(app).set("X-Forwarded-For", address);
      for (let attempt = 0; attempt < 6; attempt += 1) await visitor("203.0.113.9").expect(200);
      await visitor("203.0.113.9").expect(429);
      await visitor("198.51.100.7").expect(200);
    });

    it("does not count requests that could never start anything against the limit", async () => {
      const control = controlOf("Ready", "Ready");
      const app = createApp(storeWhere(true), { databaseControl: control });
      for (let attempt = 0; attempt < 10; attempt += 1) {
        await request(app).post("/api/database/start").set("Content-Type", "text/plain").send("x").expect(415);
      }
      for (let attempt = 0; attempt < 6; attempt += 1) await start(app).expect(200);
      await start(app).expect(429);
    });
  });

  describe("with sign-in required", () => {
    const secret = "a".repeat(32);
    const tokenFor = async (roles: string[]) =>
      issueDevToken("someone", roles, loadAuthConfig({ AUTH_REQUIRE: "true", AUTH_DEV_TOKENS: "true", AUTH_DEV_HMAC_SECRET: secret }));

    beforeEach(() => {
      vi.stubEnv("AUTH_REQUIRE", "true");
      vi.stubEnv("AUTH_DEV_TOKENS", "true");
      vi.stubEnv("AUTH_DEV_HMAC_SECRET", secret);
    });

    it("needs a signed-in administrator to start the server, and names no one else", async () => {
      const control = controlOf();
      const app = createApp(storeWhere(false), { databaseControl: control });
      await start(app).expect(401);
      await start(app).set("Authorization", `Bearer ${await tokenFor(["operator"])}`).expect(403);
      expect(control.start).not.toHaveBeenCalled();
      const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
      await start(app).set("Authorization", `Bearer ${await tokenFor(["administrator"])}`).expect(202);
      expect(control.start).toHaveBeenCalledTimes(1);
      expect(info).toHaveBeenCalledWith(expect.stringContaining("by someone"));
    });

    it("needs a sign-in to read the status as well", async () => {
      const app = createApp(storeWhere(false), { databaseControl: controlOf() });
      await request(app).get("/api/database").expect(401);
      await request(app).get("/api/database").set("Authorization", `Bearer ${await tokenFor(["operator"])}`).expect(200);
    });
  });
});
