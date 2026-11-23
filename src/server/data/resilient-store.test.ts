// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SimulationError } from "../domain/simulation.js";
import { createResilientStore, isTransientStoreError, StoreUnavailableError } from "./resilient-store.js";
import { createSessionStore, type SessionStore } from "./session-store.js";

const withCode = (message: string, code: string) => Object.assign(new Error(message), { code });
const outage = () => new Error("Connection terminated due to connection timeout", { cause: new Error("Connection terminated unexpectedly") });
const wrongPassword = () => withCode('password authentication failed for user "northstar"', "28P01");

/** A store whose every method resolves, so a test only overrides what it cares about. */
const fakeStore = (overrides: Partial<SessionStore> = {}): SessionStore => {
  const resolved = vi.fn(async () => undefined);
  return {
    create: vi.fn(async (session) => session), get: vi.fn(), export: vi.fn(), list: vi.fn(async () => []),
    update: vi.fn(), delete: resolved, createRecording: vi.fn(), appendRecording: vi.fn(), completeRecording: vi.fn(),
    listRecordings: vi.fn(async () => []), readRecording: vi.fn(), ping: resolved, analytics: vi.fn(),
    verifyIntegrity: vi.fn(), close: resolved, ...overrides
  } as SessionStore;
};

const quietLogger = () => ({ info: vi.fn(), warn: vi.fn() });

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("isTransientStoreError", () => {
  it.each([
    ["a refused connection", withCode("connect ECONNREFUSED 10.0.0.4:5432", "ECONNREFUSED")],
    ["a reset connection", withCode("read ECONNRESET", "ECONNRESET")],
    ["the pool's own connect timeout, as pg reports it", outage()],
    ["a server that is starting up", withCode("the database system is starting up", "57P03")],
    ["an administrator shutdown", withCode("terminating connection due to administrator command", "57P01")],
    ["a connection exception SQLSTATE", withCode("connection failure", "08006")],
    ["too many connections", withCode("sorry, too many clients already", "53300")],
    ["an AggregateError of refused connections (IPv4 and IPv6)", new AggregateError([withCode("connect ECONNREFUSED ::1:5432", "ECONNREFUSED")])],
    ["a transient cause wrapped in another error", new Error("Database rollback failed.", { cause: outage() })],
    ["a MongoDB server-selection failure", Object.assign(new Error("anything"), { name: "MongoServerSelectionError" })]
  ])("treats %s as an outage", (_label, error) => {
    expect(isTransientStoreError(error)).toBe(true);
  });

  it.each([
    ["a wrong password", wrongPassword()],
    ["a missing database", withCode('database "northstar" does not exist', "3D000")],
    ["a server that demands TLS", new Error("connection is insecure (try using sslmode=require)")],
    ["a slow query that was cancelled", withCode("canceling statement due to statement timeout", "57014")],
    ["an application error", new SimulationError("Simulation session not found.", 404)],
    ["an unknown failure", new Error("Storage unavailable")],
    ["a thrown string", "Connection terminated"],
    ["undefined", undefined]
  ])("does not treat %s as an outage", (_label, error) => {
    expect(isTransientStoreError(error)).toBe(false);
  });

  it("copes with circular cause chains", () => {
    const error = new Error("loop");
    error.cause = error;
    expect(isTransientStoreError(error)).toBe(false);
  });
});

describe("createResilientStore", () => {
  it("connects straight away when the database is reachable and passes calls through", async () => {
    const primary = fakeStore();
    const logger = quietLogger();
    const store = await createResilientStore(async () => primary, { logger });
    expect(store.status()).toEqual({ state: "ready", attempts: 1, lastError: undefined });
    await store.ping();
    expect(primary.ping).toHaveBeenCalledOnce();
    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
    await store.close();
  });

  it("starts without the database, refuses every call with a 503, then connects when it returns", async () => {
    const primary = fakeStore();
    const create = vi.fn<() => Promise<SessionStore>>()
      .mockRejectedValueOnce(outage())
      .mockRejectedValueOnce(outage())
      .mockResolvedValue(primary);
    const logger = quietLogger();
    const store = await createResilientStore(create, { logger, initialRetryDelayMs: 2000 });

    expect(store.status()).toMatchObject({ state: "connecting", attempts: 1, lastError: expect.stringContaining("Connection terminated") });
    const refused = await store.list(10, 0).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(StoreUnavailableError);
    expect(refused).toMatchObject({ statusCode: 503, retryAfterSeconds: 5 });
    expect(primary.list).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(2000);
    expect(store.status()).toMatchObject({ state: "connecting", attempts: 2 });
    await vi.advanceTimersByTimeAsync(4000);
    expect(store.status()).toEqual({ state: "ready", attempts: 3, lastError: undefined });
    await expect(store.list(10, 0)).resolves.toEqual([]);

    expect(logger.warn).toHaveBeenCalledOnce();
    expect(logger.warn.mock.calls[0][0]).toContain("retrying in the background");
    expect(logger.info).toHaveBeenCalledWith(expect.stringContaining("connected after 3 attempts"));
    await store.close();
  });

  it("backs off exponentially up to a cap and logs sparingly", async () => {
    const create = vi.fn<() => Promise<SessionStore>>().mockRejectedValue(outage());
    const logger = quietLogger();
    const store = await createResilientStore(create, { logger, initialRetryDelayMs: 1000, maxRetryDelayMs: 5000 });
    const calls = () => create.mock.calls.length;
    expect(calls()).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(calls()).toBe(2);
    await vi.advanceTimersByTimeAsync(2000);
    expect(calls()).toBe(3);
    await vi.advanceTimersByTimeAsync(4000);
    expect(calls()).toBe(4);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls()).toBe(5);
    await vi.advanceTimersByTimeAsync(5000);
    expect(calls()).toBe(6);
    await vi.advanceTimersByTimeAsync(5000 * 4);
    expect(calls()).toBe(10);
    expect(logger.warn).toHaveBeenCalledTimes(2);
    await store.close();
  });

  it("still fails start-up on a definite error such as a wrong password", async () => {
    const create = vi.fn<() => Promise<SessionStore>>().mockRejectedValue(wrongPassword());
    await expect(createResilientStore(create, { logger: quietLogger() })).rejects.toMatchObject({ code: "28P01" });
    await vi.advanceTimersByTimeAsync(120_000);
    expect(create).toHaveBeenCalledOnce();
  });

  it("returns after the grace period when the first attempt is still pending, and uses the store once it arrives", async () => {
    const primary = fakeStore();
    let connect: (store: SessionStore) => void = () => undefined;
    const create = vi.fn(() => new Promise<SessionStore>((resolve) => { connect = resolve; }));
    const pending = createResilientStore(create, { logger: quietLogger(), startupGraceMs: 3000 });
    await vi.advanceTimersByTimeAsync(3000);
    const store = await pending;
    expect(store.status().state).toBe("connecting");
    await expect(store.ping()).rejects.toBeInstanceOf(StoreUnavailableError);
    connect(primary);
    await vi.advanceTimersByTimeAsync(0);
    expect(store.status().state).toBe("ready");
    await expect(store.ping()).resolves.toBeUndefined();
    await store.close();
  });

  it("keeps retrying, instead of failing, when a slow first attempt eventually fails definitively", async () => {
    let reject: (error: unknown) => void = () => undefined;
    const create = vi.fn<() => Promise<SessionStore>>()
      .mockImplementationOnce(() => new Promise<SessionStore>((_resolve, fail) => { reject = fail; }))
      .mockResolvedValue(fakeStore());
    const pending = createResilientStore(create, { logger: quietLogger(), startupGraceMs: 1000 });
    await vi.advanceTimersByTimeAsync(1000);
    const store = await pending;
    reject(wrongPassword());
    await vi.advanceTimersByTimeAsync(2000);
    expect(store.status().state).toBe("ready");
    expect(create).toHaveBeenCalledTimes(2);
    await store.close();
  });

  describe("after the database has been reached", () => {
    it("turns a mid-run outage into a 503 and answers the next calls at once instead of waiting out each timeout", async () => {
      let clock = 1_000_000;
      const get = vi.fn<SessionStore["get"]>().mockRejectedValueOnce(outage()).mockResolvedValue({ id: "x" } as never);
      const store = await createResilientStore(async () => fakeStore({ get }), { logger: quietLogger(), now: () => clock, failFastMs: 3000 });

      const first = await store.get("x").catch((error: unknown) => error);
      expect(first).toBeInstanceOf(StoreUnavailableError);
      expect((first as StoreUnavailableError).cause).toBeInstanceOf(Error);
      expect(get).toHaveBeenCalledTimes(1);

      clock += 1000;
      await expect(store.get("x")).rejects.toBeInstanceOf(StoreUnavailableError);
      expect(get).toHaveBeenCalledTimes(1);

      clock += 2500;
      await expect(store.get("x")).resolves.toEqual({ id: "x" });
      expect(get).toHaveBeenCalledTimes(2);
      await store.close();
    });

    it("passes application errors through untouched and does not start a fail-fast window", async () => {
      const notFound = new SimulationError("Simulation session not found.", 404);
      const get = vi.fn<SessionStore["get"]>().mockRejectedValue(notFound);
      const store = await createResilientStore(async () => fakeStore({ get }), { logger: quietLogger() });
      await expect(store.get("x")).rejects.toBe(notFound);
      await expect(store.get("x")).rejects.toBe(notFound);
      expect(get).toHaveBeenCalledTimes(2);
      await store.close();
    });

    it("also guards writes, so nothing is acknowledged without durable storage", async () => {
      const create = vi.fn<SessionStore["create"]>().mockRejectedValue(outage());
      const store = await createResilientStore(async () => fakeStore({ create }), { logger: quietLogger() });
      await expect(store.create({ id: "s" } as never)).rejects.toMatchObject({ statusCode: 503 });
      await store.close();
    });
  });

  describe("close", () => {
    it("cancels the background retry", async () => {
      const create = vi.fn<() => Promise<SessionStore>>().mockRejectedValue(outage());
      const store = await createResilientStore(create, { logger: quietLogger() });
      await store.close();
      await vi.advanceTimersByTimeAsync(120_000);
      expect(create).toHaveBeenCalledOnce();
    });

    it("closes the connected store, and one that connects after close was requested", async () => {
      const primary = fakeStore();
      const store = await createResilientStore(async () => primary, { logger: quietLogger() });
      await store.close();
      expect(primary.close).toHaveBeenCalledOnce();

      const late = fakeStore();
      let connect: (store: SessionStore) => void = () => undefined;
      const pending = createResilientStore(() => new Promise<SessionStore>((resolve) => { connect = resolve; }), { logger: quietLogger(), startupGraceMs: 10 });
      await vi.advanceTimersByTimeAsync(10);
      const slow = await pending;
      await slow.close();
      connect(late);
      await vi.advanceTimersByTimeAsync(0);
      expect(late.close).toHaveBeenCalledOnce();
      expect(slow.status().state).toBe("connecting");
    });
  });
});

describe("against a real PostgreSQL client", () => {
  it("recognises the error pg raises for a server that is not listening, and keeps serving 503s", async () => {
    vi.useRealTimers();
    const logger = quietLogger();
    const store = await createResilientStore(
      () => createSessionStore({ databaseUrl: "postgres://northstar:secret@127.0.0.1:1/northstar", poolMax: 1 }),
      { logger, initialRetryDelayMs: 60_000 }
    );
    expect(store.status()).toMatchObject({ state: "connecting", attempts: 1 });
    expect(store.status().lastError).toMatch(/ECONNREFUSED|connect/i);
    await expect(store.get("anything")).rejects.toBeInstanceOf(StoreUnavailableError);
    expect(logger.warn).toHaveBeenCalledOnce();
    await store.close();
  });
});
