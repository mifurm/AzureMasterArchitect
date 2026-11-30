import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getScenario } from "../../../server/data/scenarios";
import { advanceSession, approveDispatch, approveRecord, confirmFact, createSession } from "../../../server/domain/simulation";
import type { SimulationSession } from "../../../shared/types";
import { shiftTemplates, type CallTemplate } from "./model";
import { ShiftStore, needsRecordReview, type ShiftApi } from "./store";

const startTime = Date.parse("2026-11-29T18:30:00Z");

/** The real domain code behind an in-memory store: the shift is tested against the same state machine the server runs. */
const memoryApi = () => {
  const sessions = new Map<string, SimulationSession>();
  const counts = { create: 0, advance: 0 };
  const scenario = (id: string) => {
    const found = getScenario(id);
    if (!found) throw new Error(`Unknown scenario ${id}`);
    return found;
  };
  const api: ShiftApi = {
    async createSession(scenarioId) {
      counts.create++;
      const session = createSession(scenario(scenarioId));
      sessions.set(session.id, session);
      return structuredClone(session);
    },
    async scenario(id) { return structuredClone(scenario(id)); },
    async advance(sessionId) {
      counts.advance++;
      const current = sessions.get(sessionId)!;
      const next = advanceSession(current, scenario(current.scenarioId));
      sessions.set(sessionId, next);
      return structuredClone(next);
    },
    async approveRecord(sessionId, review) {
      const next = approveRecord(sessions.get(sessionId)!, review);
      sessions.set(sessionId, next);
      return structuredClone(next);
    }
  };
  return { api, sessions, counts };
};

const template = (scenarioId: string): CallTemplate => {
  const found = shiftTemplates.find(item => item.scenarioId === scenarioId);
  if (!found) throw new Error(`No template for ${scenarioId}`);
  return found;
};

const seconds = (value: number) => vi.advanceTimersByTimeAsync(value * 1000);

describe("operator shift", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(startTime);
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const setup = (autoArrivals = false) => {
    const memory = memoryApi();
    const store = new ShiftStore(memory.api, { autoArrivals });
    store.start();
    return { ...memory, store, state: () => store.getState() };
  };

  const answerChestPain = async (context: ReturnType<typeof setup>) => {
    context.store.inject(template("fi-chest-pain"));
    await context.store.answer("call-1");
    return context.state().runtime["call-1"];
  };

  it("rings a first call when the shift starts, then answers it into a live session", async () => {
    const { store, state, counts } = setup(true);
    expect(state().calls).toHaveLength(1);
    expect(state().calls[0]).toMatchObject({ state: "waiting", template: { scenarioId: "fi-chest-pain" } });
    await store.answer("call-1");
    expect(state().calls[0]).toMatchObject({ state: "active", sessionId: expect.any(String) });
    expect(state().focusId).toBe("call-1");
    expect(state().runtime["call-1"]).toMatchObject({ phase: "live", spoken: [] });
    expect(counts.create).toBe(1);
    store.stop();
  });

  it("speaks the script at its recorded seconds and commits each step just after its last word", async () => {
    const context = setup();
    await answerChestPain(context);
    await seconds(1);
    expect(context.state().runtime["call-1"].spoken.map(line => line.id)).toEqual(["fi-1"]);
    expect(context.state().runtime["call-1"].session?.stepIndex).toBe(-1);

    await seconds(4);
    expect(context.state().runtime["call-1"].session).toMatchObject({ stepIndex: 0, status: "active" });
    expect(context.state().runtime["call-1"].session?.facts.map(fact => fact.key)).toContain("incident");

    await seconds(30);
    const session = context.state().runtime["call-1"].session!;
    expect(session).toMatchObject({ stepIndex: 2, status: "awaiting-approval" });
    expect(session.resources.some(unit => unit.recommended)).toBe(true);
    expect(context.counts.advance).toBe(3);
    // The call is not ended for the operator: the line stays open until they end it.
    expect(context.state().calls[0].state).toBe("active");
    context.store.stop();
  });

  it("plays the script twice as fast when the instructor speeds it up", async () => {
    const context = setup();
    context.store.setSpeed(2);
    await answerChestPain(context);
    await seconds(16);
    expect(context.state().runtime["call-1"].session?.status).toBe("awaiting-approval");
    context.store.stop();
  });

  it("holds the call on the line when another is answered, and the script waits for it", async () => {
    const context = setup();
    await answerChestPain(context);
    await seconds(5);
    const before = context.state().runtime["call-1"].session!.stepIndex;
    context.store.inject(template("sv-fall"));
    await context.store.answer("call-2");
    expect(context.state().calls.map(call => call.state)).toEqual(["held", "active"]);
    expect(context.state().focusId).toBe("call-2");

    await seconds(40);
    // Call 1 sat on hold the whole time, so its script did not move.
    expect(context.state().runtime["call-1"].session!.stepIndex).toBe(before);
    expect(context.state().runtime["call-2"].session!.stepIndex).toBeGreaterThanOrEqual(0);

    context.store.open("call-1");
    expect(context.state().calls.map(call => call.state)).toEqual(["active", "held"]);
    await seconds(30);
    expect(context.state().runtime["call-1"].session!.status).toBe("awaiting-approval");
    context.store.stop();
  });

  it("stops transcribing while assistance is off, so the operator carries the call by hand", async () => {
    const context = setup();
    await answerChestPain(context);
    await seconds(5);
    await context.store.act("call-1", async session => ({ ...session, manualMode: true, status: "manual" as const }));
    const advances = context.counts.advance;
    const spoken = context.state().runtime["call-1"].spoken.length;
    await seconds(40);
    expect(context.counts.advance).toBe(advances);
    expect(context.state().runtime["call-1"].spoken).toHaveLength(spoken);
    context.store.stop();
  });

  it("hands a call nobody answers to another centre once it has waited too long", async () => {
    const { store, state } = setup(true);
    await seconds(46);
    const first = state().calls[0];
    expect(first).toMatchObject({ state: "overflowed" });
    expect(first.overflowCentre).toBeDefined();
    expect(first.overflowCentre).not.toBe("Kerava");
    expect(state().notices.some(notice => notice.code === "overflowed")).toBe(true);
    store.stop();
  });

  it("brings the next call in on its own, but not while the operator is on a break", async () => {
    const context = setup(true);
    context.store.setPresence("break");
    await seconds(120);
    expect(context.state().calls.filter(call => call.id !== "call-1")).toHaveLength(0);
    context.store.setPresence("ready");
    await seconds(60);
    expect(context.state().calls.length).toBeGreaterThan(1);
    context.store.stop();
  });

  it("returns an unanswerable call to the queue and tells the operator when the session cannot be created", async () => {
    const context = setup();
    vi.spyOn(context.api, "createSession").mockRejectedValueOnce(new Error("Saved-call storage is temporarily unavailable."));
    context.store.inject(template("fi-chest-pain"));
    await expect(context.store.answer("call-1")).resolves.toBe(false);
    expect(context.state().calls[0]).toMatchObject({ state: "waiting" });
    expect(context.state().runtime["call-1"]).toBeUndefined();
    expect(context.state().notices[0]).toMatchObject({ code: "answer-failed", tone: "error" });
    // It can be answered again once storage is back.
    await expect(context.store.answer("call-1")).resolves.toBe(true);
    context.store.stop();
  });

  it("applies an accepted operator action and keeps the server's refusal until the next one succeeds", async () => {
    const context = setup();
    await answerChestPain(context);
    await seconds(5);
    await expect(context.store.act("call-1", async () => { throw new Error("The fact source changed."); })).resolves.toBe(false);
    expect(context.state().runtime["call-1"].error).toBe("The fact source changed.");

    const confirmed = await context.store.act("call-1", async session => confirmFact(session, "incident", "Severe chest pain", "operator"));
    expect(confirmed).toBe(true);
    expect(context.state().runtime["call-1"].error).toBeUndefined();
    expect(context.state().runtime["call-1"].session?.facts.find(fact => fact.key === "incident")).toMatchObject({ status: "confirmed" });
    context.store.stop();
  });

  it("runs the operator's actions on a call one at a time", async () => {
    const context = setup();
    await answerChestPain(context);
    await seconds(5);
    const order: string[] = [];
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    const first = context.store.act("call-1", async session => { order.push("first:start"); await gate; order.push("first:end"); return session; });
    const second = context.store.act("call-1", async session => { order.push("second:start"); return session; });
    await seconds(1);
    expect(order).toEqual(["first:start"]);
    expect(context.state().runtime["call-1"].pending).toBeGreaterThan(0);
    release();
    await Promise.all([first, second]);
    expect(order).toEqual(["first:start", "first:end", "second:start"]);
    expect(context.state().runtime["call-1"].pending).toBe(0);
    context.store.stop();
  });

  it("ends an emergency call into wrap-up and closes the incident only after the record is reviewed", async () => {
    const context = setup();
    await answerChestPain(context);
    await seconds(35);
    const decided = await context.store.act("call-1", async session => {
      const unit = session.resources.find(candidate => candidate.recommended)!;
      const next = approveDispatch(session, "operator", unit.id);
      // The decision happens on the server too, whose record is what the review is checked against.
      context.sessions.set(next.id, structuredClone(next));
      return next;
    });
    expect(decided).toBe(true);
    expect(context.state().runtime["call-1"].session?.dispatchApproved).toBe(true);

    context.store.endCall("call-1");
    expect(context.state().calls[0]).toMatchObject({ state: "ended" });
    const record = context.state().runtime["call-1"].session!.record!;
    expect(needsRecordReview(context.state().runtime["call-1"].session)).toBe(true);

    const refused = await context.store.closeIncident("call-1", { role: "operator", acknowledgedFields: [], note: "", expectedRevision: record.revision ?? 0 });
    expect(refused).toBe(false);
    expect(context.state().calls[0].state).toBe("ended");

    const closed = await context.store.closeIncident("call-1", {
      role: "operator", acknowledgedFields: record.unconfirmedFields, note: "Onset time to be confirmed on scene.", expectedRevision: record.revision ?? 0
    });
    expect(closed).toBe(true);
    expect(context.state().calls[0]).toMatchObject({ state: "closed" });
    // Whatever an editor still had open when it closed cannot write to it now: the operation never runs.
    let ran = false;
    const late = await context.store.act("call-1", async session => { ran = true; return confirmFact(session, "incident", "Severe chest pain", "operator"); });
    expect(late).toBe(false);
    expect(ran).toBe(false);
    expect(context.state().runtime["call-1"].error).toBe("This incident is closed and can no longer be changed.");
    expect(context.state().runtime["call-1"].session?.record?.status).toBe("approved");
    context.store.stop();
  });

  it("says that nothing was sent when a request never reaches the server, and keeps the server's own refusals as written", async () => {
    const context = setup();
    await answerChestPain(context);
    await context.store.act("call-1", async () => { throw new TypeError("Failed to fetch"); });
    expect(context.state().runtime["call-1"].error).toBe("The server could not be reached. Nothing was sent; try again.");
    await context.store.act("call-1", async () => { throw new Error("The fact source changed."); });
    expect(context.state().runtime["call-1"].error).toBe("The fact source changed.");
    context.store.stop();
  });

  it("ends a contained non-urgent contact on its own and leaves a one-click record review", async () => {
    const context = setup();
    context.store.inject(template("en-non-urgent"));
    await context.store.answer("call-1");
    await seconds(60);
    expect(context.state().runtime["call-1"].session?.status).toBe("completed");
    // The caller hung up and the assistant's record waits for a human to review it; nothing is uncertain, so one click closes it.
    expect(context.state().calls[0]).toMatchObject({ state: "ended" });
    const record = context.state().runtime["call-1"].session!.record!;
    expect(record.unconfirmedFields).toEqual([]);
    const closed = await context.store.closeIncident("call-1", { role: "operator", acknowledgedFields: [], note: "", expectedRevision: record.revision ?? 0 });
    expect(closed).toBe(true);
    expect(context.state().calls[0]).toMatchObject({ state: "closed" });
    context.store.stop();
  });

  it("keeps an escalated call open for its record review, so an emergency cannot be closed with nothing documented", async () => {
    const context = setup();
    context.store.inject(template("en-hidden-emergency"));
    await context.store.answer("call-1");
    await seconds(10);
    expect(context.state().runtime["call-1"].session?.status).toBe("escalated");
    expect(context.state().calls[0].state).toBe("active");
    context.store.endCall("call-1");
    expect(context.state().calls[0]).toMatchObject({ state: "ended" });
    const record = context.state().runtime["call-1"].session!.record!;
    expect(record.unconfirmedFields).toContain("Location");
    const closed = await context.store.closeIncident("call-1", { role: "operator", acknowledgedFields: record.unconfirmedFields, note: "Address not obtained; no unit alerted from this system.", expectedRevision: record.revision ?? 0 });
    expect(closed).toBe(true);
    expect(context.state().calls[0]).toMatchObject({ state: "closed" });
    context.store.stop();
  });

  it("starts a fresh shift on reset and keeps the operator's presence and speed", async () => {
    const context = setup(true);
    context.store.setSpeed(4);
    context.store.setPresence("ready");
    await context.store.answer("call-1");
    context.store.reset();
    expect(context.state().calls).toHaveLength(1);
    expect(context.state().calls[0]).toMatchObject({ id: "call-1", state: "waiting" });
    expect(context.state().runtime).toEqual({});
    expect(context.state().speed).toBe(4);
    context.store.stop();
  });

  it("refuses to overfill the queue", () => {
    const { store, state } = setup();
    for (let index = 0; index < 5; index++) store.inject(template("fi-chest-pain"));
    expect(state().calls).toHaveLength(4);
    expect(state().notices.at(-1)).toMatchObject({ code: "queue-full", tone: "warning" });
    store.stop();
  });
});
