import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseServerState, DatabaseStatus } from "../../shared/types";
import { api, DatabaseStartError } from "../api";
import { formatElapsed, phaseOf, useDatabase } from "./use-database";

const down = (control: DatabaseStatus["control"]): DatabaseStatus => ({ database: { status: "unavailable" }, control });
const stopped = down({ configured: true, state: "Stopped" });
const up: DatabaseStatus = { database: { status: "ok" }, control: { configured: true, state: "Ready" } };

const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("what the database is doing, as the screen reads it", () => {
  it.each<[string, DatabaseStatus | undefined, ReturnType<typeof phaseOf>]>([
    ["nothing known", undefined, { phase: "unknown" }],
    ["reachable", up, { phase: "ready" }],
    ["nothing to start here", down({ configured: false }), { phase: "blocked", blocker: "not-configured" }],
    ["not allowed", down({ configured: true, problem: "not-permitted" }), { phase: "blocked", blocker: "not-permitted" }],
    ["Azure silent", down({ configured: true, problem: "unreachable" }), { phase: "blocked", blocker: "unreachable" }],
    ["server stopped", stopped, { phase: "stopped" }],
    ["server starting", down({ configured: true, state: "Starting" }), { phase: "starting" }],
    ["server ready, application not yet", down({ configured: true, state: "Ready" }), { phase: "reconnecting" }]
  ])("%s", (_name, status, expected) => {
    expect(phaseOf(status)).toEqual(expected);
  });

  it.each<DatabaseServerState>(["Stopping", "Updating", "Dropping", "Disabled", "Unknown"])("does not offer to start a server that is %s", state => {
    expect(phaseOf(down({ configured: true, state }))).toEqual({ phase: "blocked", blocker: "busy" });
  });

  it("writes the time that has passed as minutes and seconds", () => {
    expect([0, 9, 75, 600].map(formatElapsed)).toEqual(["0:00", "0:09", "1:15", "10:00"]);
  });
});

describe("looking at the database", () => {
  it("looks every 30 seconds while it works and every 5 while it does not", async () => {
    const database = vi.spyOn(api, "database").mockResolvedValue(up);
    const { result } = renderHook(() => useDatabase());
    await pass(0);
    expect(result.current.phase).toBe("ready");
    expect(database).toHaveBeenCalledTimes(1);
    await pass(29_000);
    expect(database).toHaveBeenCalledTimes(1);
    database.mockResolvedValue(stopped);
    await pass(1000);
    expect(database).toHaveBeenCalledTimes(2);
    await pass(0);
    expect(result.current.phase).toBe("stopped");
    await pass(5000);
    expect(database).toHaveBeenCalledTimes(3);
  });

  it("asks nothing of the server while it is switched off", async () => {
    const database = vi.spyOn(api, "database").mockResolvedValue(stopped);
    const { result } = renderHook(() => useDatabase({ enabled: false }));
    await pass(120_000);
    expect(database).not.toHaveBeenCalled();
    expect(result.current.phase).toBe("unknown");
  });

  it("knows nothing when the server does not answer with a status, and looks again later", async () => {
    const database = vi.spyOn(api, "database").mockRejectedValue(new Error("not a status"));
    const { result } = renderHook(() => useDatabase());
    await pass(0);
    expect(result.current.phase).toBe("unknown");
    await pass(30_000);
    expect(database).toHaveBeenCalledTimes(2);
  });

  it("stops looking when the screen goes away", async () => {
    const database = vi.spyOn(api, "database").mockResolvedValue(stopped);
    const { unmount } = renderHook(() => useDatabase());
    await pass(0);
    unmount();
    await pass(60_000);
    expect(database).toHaveBeenCalledTimes(1);
  });
});

describe("starting the database", () => {
  const pending = () => {
    let accept: () => void = () => undefined;
    const start = vi.spyOn(api, "startDatabase").mockImplementation(() => new Promise(resolve => { accept = () => resolve({ state: "Starting" }); }));
    return { start, accept: () => accept() };
  };

  it("sends one request however often it is pressed, says starting at once and counts the seconds", async () => {
    vi.spyOn(api, "database").mockResolvedValue(stopped);
    const { start, accept } = pending();
    const { result } = renderHook(() => useDatabase());
    await pass(0);
    expect(result.current.phase).toBe("stopped");
    act(() => { result.current.start(); result.current.start(); });
    expect(result.current.phase).toBe("starting");
    expect(start).toHaveBeenCalledTimes(1);
    accept();
    await pass(0);
    await pass(3000);
    expect(result.current.phase).toBe("starting");
    expect(result.current.elapsed).toBe(3);
  });

  it("keeps saying starting for a minute if another replica still reports the server stopped, and offers the start again after that", async () => {
    vi.spyOn(api, "database").mockResolvedValue(stopped);
    const { accept } = pending();
    const { result } = renderHook(() => useDatabase());
    await pass(0);
    act(() => result.current.start());
    accept();
    await pass(30_000);
    expect(result.current.phase).toBe("starting");
    await pass(31_000);
    expect(result.current.phase).toBe("stopped");
  });

  it.each([
    ["busy", "busy"],
    ["not-permitted", "not-permitted"],
    ["failed", "failed"]
  ] as const)("says why a start that did not go through did not, and offers it again: %s", async (_name, kind) => {
    vi.spyOn(api, "database").mockResolvedValue(stopped);
    vi.spyOn(api, "startDatabase").mockRejectedValue(new DatabaseStartError(kind));
    const { result } = renderHook(() => useDatabase());
    await pass(0);
    act(() => result.current.start());
    await pass(0);
    expect(result.current.phase).toBe("stopped");
    expect(result.current.failure).toBe(kind);
    vi.spyOn(api, "startDatabase").mockResolvedValue({ state: "Starting" });
    act(() => result.current.start());
    expect(result.current.failure).toBeUndefined();
  });

  it("says the database is back for a few seconds once it works again, and then stops saying so", async () => {
    const database = vi.spyOn(api, "database").mockResolvedValue(stopped);
    vi.spyOn(api, "startDatabase").mockResolvedValue({ state: "Starting" });
    const { result } = renderHook(() => useDatabase());
    await pass(0);
    expect(result.current.recovered).toBe(false);
    act(() => result.current.start());
    await pass(0);
    database.mockResolvedValue(down({ configured: true, state: "Ready" }));
    await pass(5000);
    expect(result.current.phase).toBe("reconnecting");
    database.mockResolvedValue(up);
    await pass(5000);
    expect(result.current.phase).toBe("ready");
    expect(result.current.recovered).toBe(true);
    expect(result.current.elapsed).toBeUndefined();
    await pass(8000);
    expect(result.current.recovered).toBe(false);
  });

  it("does not say the database is back when it was never seen down", async () => {
    vi.spyOn(api, "database").mockResolvedValue(up);
    const { result } = renderHook(() => useDatabase());
    await pass(31_000);
    expect(result.current.recovered).toBe(false);
  });

  it("forgets a failed start once the outage it belonged to is over, so it is not shown again in the next one", async () => {
    const database = vi.spyOn(api, "database").mockResolvedValue(stopped);
    vi.spyOn(api, "startDatabase").mockRejectedValue(new DatabaseStartError("busy"));
    const { result } = renderHook(() => useDatabase());
    await pass(0);
    act(() => result.current.start());
    await pass(0);
    expect(result.current.failure).toBe("busy");
    database.mockResolvedValue(up);
    await pass(5000);
    expect(result.current.phase).toBe("ready");
    database.mockResolvedValue(stopped);
    await pass(30_000);
    expect(result.current.phase).toBe("stopped");
    expect(result.current.failure).toBeUndefined();
  });

  it("ignores an answer that arrives after a newer one", async () => {
    let answerFirst: (status: DatabaseStatus) => void = () => undefined;
    const database = vi.spyOn(api, "database")
      .mockImplementationOnce(() => new Promise<DatabaseStatus>(resolve => { answerFirst = resolve; }))
      .mockResolvedValue(down({ configured: true, state: "Starting" }));
    vi.spyOn(api, "startDatabase").mockResolvedValue({ state: "Starting" });
    const { result } = renderHook(() => useDatabase());
    await pass(0);
    act(() => result.current.start());
    await pass(0);
    expect(result.current.phase).toBe("starting");
    answerFirst(up);
    await pass(0);
    expect(result.current.phase).toBe("starting");
    expect(database).toHaveBeenCalledTimes(2);
  });

  it("does not announce a recovery where nothing was said about the outage, because nothing can be started there", async () => {
    const database = vi.spyOn(api, "database").mockResolvedValue(down({ configured: false }));
    const { result } = renderHook(() => useDatabase());
    await pass(0);
    expect(result.current.phase).toBe("blocked");
    database.mockResolvedValue(up);
    await pass(5000);
    expect(result.current.phase).toBe("ready");
    expect(result.current.recovered).toBe(false);
  });

  it("stops counting seconds once it is switched off, so a screen that started the database does not redraw every second for ever", async () => {
    vi.spyOn(api, "database").mockResolvedValue(stopped);
    vi.spyOn(api, "startDatabase").mockResolvedValue({ state: "Starting" });
    let renders = 0;
    const { result, rerender } = renderHook(({ enabled }) => {
      renders += 1;
      return useDatabase({ enabled });
    }, { initialProps: { enabled: true } });
    await pass(0);
    act(() => result.current.start());
    await pass(0);
    await pass(2000);
    expect(result.current.elapsed).toBeGreaterThanOrEqual(1);
    rerender({ enabled: false });
    await pass(0);
    expect(result.current.phase).toBe("unknown");
    const drawn = renders;
    await pass(10_000);
    expect(renders).toBe(drawn);
  });
});
