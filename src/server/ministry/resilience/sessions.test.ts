// @vitest-environment node

import { describe, expect, it } from "vitest";
import { appendTurn, replicationLinkLostMs } from "../../../shared/ministry/resilience/session-continuity.js";
import { createSessionDirectory, summariseSession } from "./sessions.js";

const directory = (overrides: Partial<Parameters<typeof createSessionDirectory>[0]> = {}, clock = () => 10_000) =>
  createSessionDirectory({ maxSessions: 3, maxTurnsPerSession: 2, defaultReplicationLagMs: 400, ...overrides }, clock);

describe("session directory", () => {
  it("opens a session on the home hub of the first centre and returns the same one afterwards", () => {
    const sessions = directory();
    const opened = sessions.open("SYN-1", "oulu");
    expect(opened).toMatchObject({ callId: "SYN-1", centre: "oulu", ownerHub: "A", replicationLagMs: 400 });
    expect(sessions.open("SYN-1", "vaasa")).toBe(opened);
  });

  it("keeps only the most recently used sessions", () => {
    const sessions = directory({ maxSessions: 2 });
    sessions.open("SYN-1", "oulu");
    sessions.open("SYN-2", "oulu");
    sessions.update("SYN-1", (session) => session);
    sessions.open("SYN-3", "oulu");
    expect(sessions.list().map((session) => session.callId)).toEqual(["SYN-3", "SYN-1"]);
    expect(sessions.get("SYN-2")).toBeUndefined();
  });

  it("reports a session full once it holds the maximum number of turns", () => {
    const sessions = directory();
    expect(sessions.isFull("SYN-1")).toBe(false);
    sessions.open("SYN-1", "oulu");
    for (const text of ["a", "b"]) {
      sessions.update("SYN-1", (session) => appendTurn(session, { speaker: "caller", lang: "fi", text }, 10_000));
    }
    expect(sessions.isFull("SYN-1")).toBe(true);
  });

  it("ignores an update or transfer for an unknown call", () => {
    const sessions = directory();
    expect(sessions.update("nope", (session) => session)).toBeUndefined();
    expect(sessions.transfer("nope", "vaasa", {})).toBeUndefined();
  });

  it("transfers with the stated lag, the default lag, or a lost link, and stores the result", () => {
    const sessions = directory();
    sessions.open("SYN-1", "oulu");
    for (const [at, text] of [[9_000, "a"], [9_800, "b"]] as const) {
      sessions.update("SYN-1", (session) => appendTurn(session, { speaker: "caller", lang: "fi", text }, at));
    }
    const lagged = sessions.transfer("SYN-1", "vaasa", { replicationLagMs: 500 });
    expect(lagged).toMatchObject({ replicationLagMs: 500, replicationLost: false, fromCentre: "oulu", before: { turns: 2 } });
    expect(lagged?.outcome.session).toMatchObject({ centre: "vaasa", ownerHub: "B" });
    expect(lagged?.outcome.session.turns.map((turn) => turn.index)).toEqual([0]);
    expect(sessions.get("SYN-1")?.centre).toBe("vaasa");

    const back = sessions.transfer("SYN-1", "oulu", {});
    expect(back?.replicationLagMs).toBe(400);

    const lost = sessions.transfer("SYN-1", "vaasa", { replicationLost: true });
    expect(lost).toMatchObject({ replicationLagMs: replicationLinkLostMs, replicationLost: true });
    expect(lost?.outcome.session.turns).toEqual([]);
    expect(summariseSession(lost!.outcome.session)).toMatchObject({ turns: 0, handoffs: 3, centre: "vaasa" });
  });
});
