// @vitest-environment node

import { describe, expect, it, vi } from "vitest";
import { DatabaseControlError, createDatabaseControl, loadDatabaseControl, type AzureTokenSource } from "./database-control.js";

const serverId = "/subscriptions/11111111-2222-3333-4444-555555555555/resourceGroups/rg-northstart-v1/providers/Microsoft.DBforPostgreSQL/flexibleServers/northstar112-db-abc123";
const stateUrl = `https://management.azure.com${serverId}?api-version=2024-08-01`;
const startUrl = `https://management.azure.com${serverId}/start?api-version=2024-08-01`;
const secret = "arm-token-do-not-leak";

const setup = (initial: string, options: { startChangesState?: boolean } = {}) => {
  let state = initial;
  let time = 1_000_000;
  const requests: { method: string; url: string; authorization?: string }[] = [];
  const logger = { info: vi.fn(), warn: vi.fn() };
  const credential = { getToken: vi.fn(async () => ({ token: secret })) };
  const fetcher = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    requests.push({ method, url: String(url), authorization: (init?.headers as Record<string, string> | undefined)?.Authorization });
    if (method === "POST") {
      if (options.startChangesState ?? true) state = "Starting";
      return new Response(null, { status: 202 });
    }
    return new Response(JSON.stringify({ properties: { state } }), { status: 200, headers: { "content-type": "application/json" } });
  });
  const control = createDatabaseControl({
    serverId, credential, fetch: fetcher as unknown as typeof fetch, logger, now: () => time
  });
  return {
    control, credential, fetcher, logger, requests,
    setState: (next: string) => { state = next; },
    advance: (ms: number) => { time += ms; }
  };
};

const fails = (status: number, code = "AuthorizationFailed") =>
  vi.fn(async () => new Response(JSON.stringify({ error: { code, message: "secret subscription 11111111-2222-3333-4444-555555555555" } }), { status }));

describe("starting the database server from the application", () => {
  it("reads the state of the configured server with the application's own token", async () => {
    const { control, credential, requests } = setup("Stopped");
    await expect(control.state()).resolves.toBe("Stopped");
    expect(credential.getToken).toHaveBeenCalledWith("https://management.azure.com/.default", expect.objectContaining({ abortSignal: expect.any(AbortSignal) }));
    expect(requests).toEqual([{ method: "GET", url: stateUrl, authorization: `Bearer ${secret}` }]);
  });

  it("reuses a reading for a few seconds and reads again after that", async () => {
    const { control, fetcher, setState, advance } = setup("Stopped");
    await control.state();
    setState("Ready");
    advance(2000);
    await expect(control.state()).resolves.toBe("Stopped");
    expect(fetcher).toHaveBeenCalledTimes(1);
    advance(1500);
    await expect(control.state()).resolves.toBe("Ready");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("reports a state it does not know as Unknown instead of passing Azure's text on", async () => {
    const { control } = setup("Rebooting-the-moon");
    await expect(control.state()).resolves.toBe("Unknown");
  });

  it("starts a stopped server, and calls it starting while Azure still says stopped, without sending a second start", async () => {
    const { control, requests, advance } = setup("Stopped", { startChangesState: false });
    await expect(control.start()).resolves.toBe("Starting");
    expect(requests.map(request => `${request.method} ${request.url}`)).toEqual([`GET ${stateUrl}`, `POST ${startUrl}`]);
    advance(10_000);
    await expect(control.start()).resolves.toBe("Starting");
    expect(requests.filter(request => request.method === "POST")).toHaveLength(1);
    advance(60_000);
    await expect(control.start()).resolves.toBe("Starting");
    expect(requests.filter(request => request.method === "POST")).toHaveLength(2);
  });

  it("says a server that stays stopped long after a start is stopped, so the person can try again", async () => {
    const { control, advance } = setup("Stopped", { startChangesState: false });
    await control.start();
    advance(61_000);
    await expect(control.state()).resolves.toBe("Stopped");
  });

  it.each(["Ready", "Starting"])("leaves a server that is %s alone", async state => {
    const { control, requests } = setup(state);
    await expect(control.start()).resolves.toBe(state);
    expect(requests.some(request => request.method === "POST")).toBe(false);
  });

  it.each(["Stopping", "Updating", "Dropping", "Disabled", "Mystery"])("refuses to start a server that is %s", async state => {
    const { control, requests } = setup(state);
    const error = await control.start().catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(DatabaseControlError);
    expect(error).toMatchObject({ problem: "busy" });
    expect(requests.some(request => request.method === "POST")).toBe(false);
  });

  it("sends one start for requests that arrive together", async () => {
    const { control, requests } = setup("Stopped");
    await Promise.all([control.start(), control.start(), control.start()]);
    expect(requests.filter(request => request.method === "POST")).toHaveLength(1);
  });

  it("does not count a refused start as a start", async () => {
    const { control, fetcher, requests, advance } = setup("Stopped");
    fetcher.mockImplementationOnce(async (url, init) => {
      requests.push({ method: init?.method ?? "GET", url: String(url) });
      return new Response(JSON.stringify({ properties: { state: "Stopped" } }), { status: 200 });
    });
    fetcher.mockImplementationOnce(fails(403));
    await expect(control.start()).rejects.toMatchObject({ problem: "not-permitted" });
    advance(3500);
    await expect(control.state()).resolves.toBe("Stopped");
  });

  describe("when Azure does not help", () => {
    const run = async (fetcher: unknown, credential: AzureTokenSource = { getToken: vi.fn(async () => ({ token: secret })) }) => {
      const logger = { info: vi.fn(), warn: vi.fn() };
      const control = createDatabaseControl({ serverId, credential, fetch: fetcher as typeof fetch, logger });
      const error = await control.state().catch((caught: unknown) => caught);
      return { error, logger };
    };

    it.each([401, 403])("says the application is not permitted when Azure answers %i", async status => {
      const { error } = await run(fails(status));
      expect(error).toMatchObject({ problem: "not-permitted" });
    });

    it.each([404, 429, 500, 503])("says Azure is unreachable when it answers %i", async status => {
      const { error } = await run(fails(status, "ServerBusy"));
      expect(error).toMatchObject({ problem: "unreachable" });
    });

    it("says Azure is unreachable when the request fails or there is no token", async () => {
      expect((await run(vi.fn(async () => { throw new TypeError("fetch failed"); })).then(result => result.error))).toMatchObject({ problem: "unreachable" });
      const noIdentity = { getToken: vi.fn(async () => { throw new Error("ManagedIdentityCredential: no identity"); }) };
      expect((await run(vi.fn(), noIdentity)).error).toMatchObject({ problem: "unreachable" });
      expect((await run(vi.fn(), { getToken: vi.fn(async () => null) })).error).toMatchObject({ problem: "unreachable" });
    });

    it("keeps Azure's message, the token and the subscription out of the error and out of the log", async () => {
      const { error, logger } = await run(fails(403));
      const text = JSON.stringify([(error as Error).message, logger.warn.mock.calls, logger.info.mock.calls]);
      expect(text).not.toContain(secret);
      expect(text).not.toContain("11111111-2222-3333-4444-555555555555");
      expect(text).toContain("AuthorizationFailed");
    });

    it("does not wait for ever on a token that never comes, so status requests are not held behind it", async () => {
      const hung: AzureTokenSource = {
        getToken: (_scope, options) => new Promise((_resolve, reject) => {
          options?.abortSignal?.addEventListener("abort", () => reject(new Error("the token request was cut off")));
        })
      };
      const control = createDatabaseControl({
        serverId, credential: hung, fetch: vi.fn() as unknown as typeof fetch, logger: { info: vi.fn(), warn: vi.fn() }, timeoutMs: 20
      });
      await expect(control.state()).rejects.toMatchObject({ problem: "unreachable" });
    });

    it("reuses a failure for a few seconds, so status requests do not pile onto a failing Azure", async () => {
      const fetcher = fails(500, "ServerBusy");
      let time = 0;
      const control = createDatabaseControl({
        serverId, credential: { getToken: async () => ({ token: secret }) }, fetch: fetcher as unknown as typeof fetch,
        logger: { info: vi.fn(), warn: vi.fn() }, now: () => time
      });
      await expect(control.state()).rejects.toBeInstanceOf(DatabaseControlError);
      await expect(control.state()).rejects.toBeInstanceOf(DatabaseControlError);
      expect(fetcher).toHaveBeenCalledTimes(1);
      time += 3500;
      await expect(control.state()).rejects.toBeInstanceOf(DatabaseControlError);
      expect(fetcher).toHaveBeenCalledTimes(2);
    });
  });
});

describe("which server the application may start", () => {
  const credential = { getToken: async () => ({ token: secret }) };

  it("has no control without a setting", () => {
    expect(loadDatabaseControl({}, credential)).toBeUndefined();
    expect(loadDatabaseControl({ DATABASE_SERVER_ID: "  " }, credential)).toBeUndefined();
  });

  it("accepts the resource ID of a PostgreSQL flexible server", () => {
    expect(loadDatabaseControl({ DATABASE_SERVER_ID: serverId }, credential)).toBeDefined();
  });

  it.each([
    serverId.replace("rg-northstart-v1", "rg-hätäkeskus"),
    serverId.replace("rg-northstart-v1", "RG.Demo(1)_test"),
    serverId.replace("rg-northstart-v1", "..x")
  ])("accepts a resource group name Azure allows: %s", value => {
    expect(loadDatabaseControl({ DATABASE_SERVER_ID: value }, credential)).toBeDefined();
  });

  it.each([
    serverId.replace("rg-northstart-v1", ".."),
    serverId.replace("rg-northstart-v1", "."),
    serverId.replace("rg-northstart-v1", "rg?x=1"),
    serverId.replace("rg-northstart-v1", "rg#x"),
    serverId.replace("rg-northstart-v1", "%2e%2e"),
    serverId.replace("rg-northstart-v1", "rg x"),
    serverId.replace("rg-northstart-v1", "rg\\x"),
    serverId.replace("rg-northstart-v1", "a".repeat(91))
  ])("refuses a resource group name that could change the address: %s", value => {
    expect(() => loadDatabaseControl({ DATABASE_SERVER_ID: value }, credential)).toThrow(/DATABASE_SERVER_ID/);
  });

  it.each([
    "https://management.azure.com" + serverId,
    serverId + "/databases/northstar112",
    serverId + "/../../../resourceGroups/other",
    serverId.replace("flexibleServers", "servers"),
    serverId.replace("Microsoft.DBforPostgreSQL", "Microsoft.Compute"),
    serverId.replace("11111111-2222-3333-4444-555555555555", "not-a-subscription"),
    serverId + "?api-version=1",
    "northstar112-db-abc123"
  ])("refuses a setting that is not exactly one server: %s", value => {
    expect(() => loadDatabaseControl({ DATABASE_SERVER_ID: value }, credential)).toThrow(/DATABASE_SERVER_ID/);
  });
});
