// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  advanceWork, autoDemote, capOf, ceilingOf, createAutonomyState, defaultThresholds, isDenied, levelRank, redirectLevelFor,
  setCeiling, setClassifierPolicy, setLevel, setThresholds, takeBack, takeBackAll, taskIds, taskInfo, whyNotRaise,
  type AutonomyState, type TaskId
} from "./autonomy.js";

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
};

const pending = (state: AutonomyState, task: TaskId) => state.inFlight.filter((action) => action.task === task && action.status === "pending");
const lastEvent = (state: AutonomyState) => state.audit[state.audit.length - 1];

/** The non-urgent redirect running at L3 with queued and executed redirects, as a supervisor would configure it. */
const redirectAtL3 = (): AutonomyState => {
  let state = createAutonomyState();
  state = setClassifierPolicy(state, true, "supervisor").state;
  state = setCeiling(state, "non-urgent-redirect", "L3", "supervisor").state;
  state = setLevel(state, "non-urgent-redirect", "L3", "operator").state;
  return advanceWork(advanceWork(advanceWork(state)));
};

describe("the starting policy", () => {
  const state = createAutonomyState();

  it("lists the nine tasks with a cap, a ceiling and a level each", () => {
    expect(taskIds).toHaveLength(9);
    for (const task of taskIds) {
      expect(state.levels[task]).toBe(taskInfo[task].defaultLevel);
      expect(levelRank(state.levels[task])).toBeLessThanOrEqual(levelRank(ceilingOf(state, task)));
      expect(levelRank(ceilingOf(state, task))).toBeLessThanOrEqual(levelRank(capOf(state, task)));
    }
    expect(state.audit).toEqual([]);
    expect(state.locked).toEqual([]);
  });

  it("never lets a dispatch proposal or caller-facing speech go above L2, and guidelines above L1", () => {
    expect(capOf(state, "dispatch-proposal")).toBe("L2");
    expect(capOf(state, "caller-facing-speech")).toBe("L2");
    expect(capOf(state, "guideline-suggestion")).toBe("L1");
    for (const task of taskIds) {
      if (task !== "non-urgent-redirect") expect(["L1", "L2"]).toContain(capOf(state, task));
    }
  });

  it("holds the non-urgent redirect at L2 until the classifier policy allows containment", () => {
    expect(capOf(state, "non-urgent-redirect")).toBe("L2");
    expect(capOf(setClassifierPolicy(state, true, "supervisor").state, "non-urgent-redirect")).toBe("L3");
  });

  it("has prepared work waiting for approval on the tasks that run at L2", () => {
    for (const task of taskIds) {
      expect(pending(state, task)).toHaveLength(state.levels[task] === "L2" ? 1 : 0);
    }
  });
});

describe("setting a level", () => {
  it("refuses to raise a dispatch proposal above L2 for anyone and logs the attempt", () => {
    for (const actor of ["operator", "supervisor"] as const) {
      const state = createAutonomyState();
      const result = setLevel(state, "dispatch-proposal", "L3", actor);
      expect(result.ok).toBe(false);
      expect(result.changed).toBe(false);
      expect(result.denied).toEqual({ because: "above-policy-cap", cap: "L2", ceiling: "L2" });
      expect(result.state.levels).toEqual(state.levels);
      expect(result.state.audit).toHaveLength(1);
      expect(lastEvent(result.state)).toMatchObject({
        seq: 1, actor, kind: "level-denied", task: "dispatch-proposal", from: "L2", to: "L3", because: ["above-policy-cap"]
      });
      expect(isDenied(lastEvent(result.state))).toBe(true);
    }
  });

  it("refuses to raise caller-facing speech above L2 and a guideline suggestion above L1", () => {
    const state = createAutonomyState();
    expect(setLevel(state, "caller-facing-speech", "L3", "supervisor").denied?.because).toBe("above-policy-cap");
    expect(setLevel(state, "guideline-suggestion", "L2", "supervisor")).toMatchObject({ ok: false, denied: { because: "above-policy-cap", cap: "L1" } });
  });

  it("lets a person raise a task within its ceiling and records who did it", () => {
    const state = createAutonomyState();
    const result = setLevel(state, "translation", "L2", "operator");
    expect(result).toMatchObject({ ok: true, changed: true });
    expect(result.state.levels.translation).toBe("L2");
    expect(lastEvent(result.state)).toMatchObject({ actor: "operator", kind: "level-raised", task: "translation", from: "L1", to: "L2" });
  });

  it("lets anyone lower a task, and does not log a request for the level it already has", () => {
    const state = createAutonomyState();
    const same = setLevel(state, "translation", "L1", "operator");
    expect(same).toMatchObject({ ok: true, changed: false });
    expect(same.state).toBe(state);
    const lowered = setLevel(state, "fact-extraction", "L0", "operator");
    expect(lowered.state.levels["fact-extraction"]).toBe("L0");
    expect(lastEvent(lowered.state)).toMatchObject({ kind: "level-lowered", from: "L2", to: "L0", returned: 1 });
  });

  it("never lets the system raise its own autonomy", () => {
    const state = createAutonomyState();
    expect(setLevel(state, "translation", "L2", "system")).toMatchObject({ ok: false, denied: { because: "system-never-raises" } });
    expect(whyNotRaise(state, "translation", "L2", "system")).toBe("system-never-raises");
    expect(whyNotRaise(state, "translation", "L2", "operator")).toBeNull();
    expect(whyNotRaise(state, "translation", "L0", "system")).toBeNull();
  });
});

describe("ceilings belong to a supervisor", () => {
  it("denies an operator who tries to change a ceiling and logs it", () => {
    const state = createAutonomyState();
    const result = setCeiling(state, "translation", "L0", "operator");
    expect(result).toMatchObject({ ok: false, denied: { because: "supervisor-only" } });
    expect(result.state.ceilings).toEqual(state.ceilings);
    expect(lastEvent(result.state)).toMatchObject({ actor: "operator", kind: "ceiling-denied", task: "translation", because: ["supervisor-only"] });
  });

  it("lets a supervisor lower a ceiling, which then binds the operator", () => {
    let state = createAutonomyState();
    state = setCeiling(state, "translation", "L1", "supervisor").state;
    expect(lastEvent(state)).toMatchObject({ kind: "ceiling-set", from: "L2", to: "L1" });
    const result = setLevel(state, "translation", "L2", "operator");
    expect(result.denied).toEqual({ because: "above-ceiling", cap: "L2", ceiling: "L1" });
    expect(setLevel(state, "translation", "L2", "supervisor").denied?.because).toBe("above-ceiling");
  });

  it("does not let even a supervisor raise a ceiling above the policy cap", () => {
    const result = setCeiling(createAutonomyState(), "dispatch-proposal", "L3", "supervisor");
    expect(result).toMatchObject({ ok: false, denied: { because: "above-policy-cap", cap: "L2" } });
  });

  it("pulls a task down, and hands its prepared work back, when the ceiling falls below its level", () => {
    const state = createAutonomyState();
    const result = setCeiling(state, "dispatch-proposal", "L1", "supervisor");
    expect(result.state.levels["dispatch-proposal"]).toBe("L1");
    expect(pending(result.state, "dispatch-proposal")).toHaveLength(0);
    expect(result.state.inFlight.find((action) => action.task === "dispatch-proposal")?.status).toBe("returned-to-human");
    const kinds = result.state.audit.map((event) => event.kind);
    expect(kinds).toEqual(["ceiling-set", "level-lowered"]);
    expect(result.state.audit[1]).toMatchObject({ actor: "system", because: ["ceiling-lowered"], returned: 1 });
  });
});

describe("the non-urgent redirect and L3", () => {
  it("needs the classifier policy, then a supervisor's ceiling, then a person to choose L3", () => {
    let state = createAutonomyState();
    expect(setLevel(state, "non-urgent-redirect", "L3", "supervisor").denied?.because).toBe("above-policy-cap");
    expect(setClassifierPolicy(state, true, "operator")).toMatchObject({ ok: false, denied: { because: "supervisor-only" } });
    expect(lastEvent(setClassifierPolicy(state, true, "operator").state)).toMatchObject({ kind: "policy-denied" });
    state = setClassifierPolicy(state, true, "supervisor").state;
    expect(lastEvent(state)).toMatchObject({ kind: "policy-set", detail: "containment-approved" });
    expect(setLevel(state, "non-urgent-redirect", "L3", "operator").denied?.because).toBe("above-ceiling");
    state = setCeiling(state, "non-urgent-redirect", "L3", "supervisor").state;
    const raised = setLevel(state, "non-urgent-redirect", "L3", "operator");
    expect(raised.ok).toBe(true);
    expect(raised.state.levels["non-urgent-redirect"]).toBe("L3");
  });

  it("falls back to L2, handing queued redirects back, when the classifier policy is withdrawn", () => {
    const state = redirectAtL3();
    expect(pending(state, "non-urgent-redirect")).toHaveLength(2);
    const result = setClassifierPolicy(state, false, "supervisor");
    expect(result.state.levels["non-urgent-redirect"]).toBe("L2");
    expect(result.state.ceilings["non-urgent-redirect"]).toBe("L2");
    expect(capOf(result.state, "non-urgent-redirect")).toBe("L2");
    expect(pending(result.state, "non-urgent-redirect")).toHaveLength(0);
    expect(result.state.audit.at(-1)).toMatchObject({ kind: "level-lowered", because: ["policy-withdrawn"], returned: 2, leftInPlace: 2 });
  });

  it("runs a contact at L3 only for a contained class without an emergency indicator", () => {
    const state = redirectAtL3();
    expect(redirectLevelFor(state, { containedClass: true, emergencyIndicator: false })).toBe("L3");
    expect(redirectLevelFor(state, { containedClass: true, emergencyIndicator: true })).toBe("L0");
    expect(redirectLevelFor(state, { containedClass: false, emergencyIndicator: true })).toBe("L0");
    expect(redirectLevelFor(state, { containedClass: false, emergencyIndicator: false })).toBe("L1");
    const base = createAutonomyState();
    expect(redirectLevelFor(base, { containedClass: true, emergencyIndicator: false })).toBe("L1");
    const l2 = setLevel(base, "non-urgent-redirect", "L2", "operator").state;
    expect(redirectLevelFor(l2, { containedClass: true, emergencyIndicator: false })).toBe("L2");
    expect(redirectLevelFor(l2, { containedClass: false, emergencyIndicator: false })).toBe("L1");
  });
});

describe("taking control back", () => {
  it("sets the task to L1 at once and hands the prepared work back to a person", () => {
    const state = createAutonomyState();
    expect(state.levels["dispatch-proposal"]).toBe("L2");
    const result = takeBack(state, "dispatch-proposal", "operator", "I do not trust this location");
    expect(result).toMatchObject({ ok: true, changed: true, task: "dispatch-proposal", from: "L2", to: "L1" });
    expect(result.state.levels["dispatch-proposal"]).toBe("L1");
    expect(result.handback?.returnedToHuman).toHaveLength(1);
    expect(result.handback?.returnedToHuman[0]).toMatchObject({ task: "dispatch-proposal", status: "returned-to-human" });
    expect(result.handback?.leftInPlace).toEqual([]);
    expect(lastEvent(result.state)).toEqual({
      seq: 1, actor: "operator", kind: "take-back", task: "dispatch-proposal", from: "L2", to: "L1",
      note: "I do not trust this location", returned: 1, leftInPlace: 0, needsReview: 0
    });
    expect(pending(result.state, "dispatch-proposal")).toHaveLength(0);
  });

  it("sends pending auto-redirects back to the human queue and leaves executed ones alone, saying so in the log", () => {
    const state = redirectAtL3();
    const executedBefore = state.inFlight.filter((action) => action.task === "non-urgent-redirect" && action.status === "executed");
    expect(executedBefore).toHaveLength(2);
    expect(pending(state, "non-urgent-redirect")).toHaveLength(2);

    const result = takeBack(state, "non-urgent-redirect", "operator", "caller sounded distressed");
    expect(result.state.levels["non-urgent-redirect"]).toBe("L1");
    expect(result.handback?.returnedToHuman).toHaveLength(2);
    expect(result.handback?.leftInPlace).toHaveLength(2);
    expect(result.handback?.needsReview).toHaveLength(2);

    const executedAfter = result.state.inFlight.filter((action) => action.task === "non-urgent-redirect" && action.status === "executed");
    expect(executedAfter.map((action) => action.id)).toEqual(executedBefore.map((action) => action.id));
    for (const action of executedAfter) expect(action.afterTakeBack).toBe("needs-review");
    expect(result.state.inFlight.filter((action) => action.task === "non-urgent-redirect" && action.status === "returned-to-human")).toHaveLength(2);
    expect(lastEvent(result.state)).toMatchObject({ kind: "take-back", returned: 2, leftInPlace: 2, needsReview: 2, note: "caller sounded distressed" });
  });

  it("does not count the same executed actions again on a later take-back", () => {
    const first = takeBack(redirectAtL3(), "non-urgent-redirect", "operator");
    const again = takeBack(first.state, "non-urgent-redirect", "operator");
    expect(again.changed).toBe(false);
    expect(again.handback).toBeUndefined();
    expect(lastEvent(again.state)).toMatchObject({ because: ["nothing-to-take-back"], returned: 0, leftInPlace: 0 });
  });

  it("logs a take-back on a task that is already at L1 and never raises a task that is at L0", () => {
    let state = createAutonomyState();
    const atL1 = takeBack(state, "translation", "operator");
    expect(atL1).toMatchObject({ ok: true, changed: false, from: "L1", to: "L1" });
    expect(atL1.state.audit).toHaveLength(1);
    state = setLevel(state, "translation", "L0", "operator").state;
    const atL0 = takeBack(state, "translation", "operator");
    expect(atL0).toMatchObject({ changed: false, from: "L0", to: "L0" });
    expect(atL0.state.levels.translation).toBe("L0");
  });

  it("takes every task back at once, with one audit event for each task that was above L1", () => {
    const state = setLevel(createAutonomyState(), "translation", "L0", "operator").state;
    const { state: after, results } = takeBackAll(state, "operator", "shift handover");
    for (const task of taskIds) expect(levelRank(after.levels[task])).toBeLessThanOrEqual(levelRank("L1"));
    expect(after.levels.translation).toBe("L0");
    expect(results).toHaveLength(taskIds.length);
    expect(results.filter((result) => result.changed).map((result) => result.task).sort())
      .toEqual(["dispatch-proposal", "fact-extraction", "incident-record-draft"]);
    const events = after.audit.filter((event) => event.kind === "take-back");
    expect(events.map((event) => event.task).sort()).toEqual(["dispatch-proposal", "fact-extraction", "incident-record-draft"]);
    expect(events.every((event) => event.note === "shift handover" && event.from === "L2" && event.to === "L1")).toBe(true);
  });

  it("logs a single event when a global take-back finds nothing above L1", () => {
    const first = takeBackAll(createAutonomyState(), "operator").state;
    const again = takeBackAll(first, "supervisor", "just in case");
    expect(again.results.every((result) => !result.changed)).toBe(true);
    expect(again.state.audit).toHaveLength(first.audit.length + 1);
    expect(lastEvent(again.state)).toMatchObject({
      actor: "supervisor", kind: "take-back", because: ["nothing-to-take-back"], note: "just in case", returned: 0
    });
    expect(lastEvent(again.state).task).toBeUndefined();
  });

  it("does not undo anything the AI had already executed, for any task", () => {
    const state = redirectAtL3();
    const { state: after } = takeBackAll(state, "operator");
    const executed = (current: AutonomyState) => current.inFlight.filter((action) => action.status === "executed").map((action) => action.id);
    expect(executed(after)).toEqual(executed(state));
  });
});

describe("automatic demotion", () => {
  it("demotes a task by one level on a silent-error alarm and says why", () => {
    const state = createAutonomyState();
    const { state: after, demotions } = autoDemote(state, { "fact-extraction": { silentErrorAlarm: true } });
    expect(after.levels["fact-extraction"]).toBe("L1");
    expect(demotions).toHaveLength(1);
    expect(demotions[0]).toMatchObject({ task: "fact-extraction", from: "L2", to: "L1", because: ["silent-error-alarm"] });
    expect(demotions[0].handback.returnedToHuman).toHaveLength(1);
    expect(lastEvent(after)).toMatchObject({
      actor: "system", kind: "auto-demotion", task: "fact-extraction", from: "L2", to: "L1", because: ["silent-error-alarm"], returned: 1
    });
    expect(lastEvent(after).evidence?.[0]).toMatch(/silent-error alarm/i);
  });

  it("demotes when the override rate is above the threshold with enough proposals behind it", () => {
    const { state, demotions } = autoDemote(createAutonomyState(), { "dispatch-proposal": { override: { overridden: 18, proposals: 40 } } });
    expect(state.levels["dispatch-proposal"]).toBe("L1");
    expect(demotions[0].because).toEqual(["override-rate"]);
    expect(demotions[0].evidence[0]).toContain("18 of 40");
    expect(demotions[0].evidence[0]).toContain("95% interval");
    expect(demotions[0].evidence[0]).toContain("threshold 30%");
  });

  it("demotes when the planted-error miss rate from the canary is above the threshold", () => {
    const { state, demotions } = autoDemote(createAutonomyState(), { "incident-record-draft": { canary: { missed: 3, planted: 5 } } });
    expect(state.levels["incident-record-draft"]).toBe("L1");
    expect(demotions[0].because).toEqual(["canary-miss-rate"]);
    expect(demotions[0].evidence[0]).toContain("3 of 5");
  });

  it("holds a breach that rests on too few cases, logs it, and changes nothing", () => {
    const state = createAutonomyState();
    const { state: after, demotions, held } = autoDemote(state, {
      "dispatch-proposal": { override: { overridden: 6, proposals: 10 } },
      "incident-record-draft": { canary: { missed: 3, planted: 4 } }
    });
    expect(demotions).toEqual([]);
    expect(held.map((entry) => [entry.task, entry.because])).toEqual([["dispatch-proposal", "too-few-cases"], ["incident-record-draft", "too-few-cases"]]);
    expect(after.levels).toEqual(state.levels);
    expect(after.audit.map((event) => event.kind)).toEqual(["demotion-held", "demotion-held"]);
    expect(after.audit[0].evidence?.[0]).toContain("at least 20 proposals are needed");
    expect(after.locked).toEqual([]);
  });

  it("clamps impossible counts instead of producing nonsense intervals", () => {
    const { demotions } = autoDemote(createAutonomyState(), {
      "dispatch-proposal": { override: { overridden: 50, proposals: 40 } },
      "incident-record-draft": { canary: { missed: -3, planted: 5 } }
    });
    expect(demotions).toHaveLength(1);
    expect(demotions[0].task).toBe("dispatch-proposal");
    expect(demotions[0].evidence[0]).toContain("40 of 40");
    expect(demotions[0].evidence[0]).not.toContain("NaN");
  });

  it("does nothing, and logs nothing, when a rate is at or below its threshold", () => {
    const state = createAutonomyState();
    const { state: after, demotions, held } = autoDemote(state, {
      "dispatch-proposal": { override: { overridden: 12, proposals: 40 } },
      "incident-record-draft": { canary: { missed: 1, planted: 5 } },
      "fact-extraction": { silentErrorAlarm: false },
      translation: { override: { overridden: 0, proposals: 0 } }
    });
    expect(demotions).toEqual([]);
    expect(held).toEqual([]);
    expect(after).toBe(state);
  });

  it("demotes once, not once per metric, and lists every reason", () => {
    const { state, demotions } = autoDemote(createAutonomyState(), {
      "dispatch-proposal": { silentErrorAlarm: true, override: { overridden: 30, proposals: 40 }, canary: { missed: 4, planted: 6 } }
    });
    expect(state.levels["dispatch-proposal"]).toBe("L1");
    expect(demotions[0].because).toEqual(["silent-error-alarm", "override-rate", "canary-miss-rate"]);
    expect(demotions[0].evidence).toHaveLength(3);
    expect(state.audit.filter((event) => event.kind === "auto-demotion")).toHaveLength(1);
  });

  it("demotes each affected task by one level, down to L0 and no further", () => {
    let state = createAutonomyState();
    const readings = { "fact-extraction": { silentErrorAlarm: true }, "incident-record-draft": { silentErrorAlarm: true } };
    const first = autoDemote(state, readings);
    expect(first.demotions.map((demotion) => demotion.task)).toEqual(["fact-extraction", "incident-record-draft"]);
    state = first.state;
    const second = autoDemote(state, readings);
    expect(second.state.levels["fact-extraction"]).toBe("L0");
    const third = autoDemote(second.state, readings);
    expect(third.demotions).toEqual([]);
    expect(third.held.map((entry) => entry.because)).toEqual(["already-at-floor", "already-at-floor"]);
    expect(third.state.levels["fact-extraction"]).toBe("L0");
  });

  it("takes a redirect from L3 to L2, handing queued redirects back and flagging the ones that already ran", () => {
    const state = redirectAtL3();
    const { state: after, demotions } = autoDemote(state, { "non-urgent-redirect": { silentErrorAlarm: true } });
    expect(after.levels["non-urgent-redirect"]).toBe("L2");
    expect(demotions[0].handback.returnedToHuman).toHaveLength(2);
    expect(demotions[0].handback.needsReview).toHaveLength(2);
    expect(lastEvent(after)).toMatchObject({ kind: "auto-demotion", from: "L3", to: "L2", returned: 2, leftInPlace: 2, needsReview: 2 });
  });

  it("locks the task so that only a supervisor can raise it again", () => {
    const { state } = autoDemote(createAutonomyState(), { "fact-extraction": { silentErrorAlarm: true } });
    expect(state.locked).toEqual(["fact-extraction"]);
    const refused = setLevel(state, "fact-extraction", "L2", "operator");
    expect(refused).toMatchObject({ ok: false, denied: { because: "locked-after-demotion" } });
    expect(lastEvent(refused.state)).toMatchObject({ kind: "level-denied", because: ["locked-after-demotion"] });
    const raised = setLevel(refused.state, "fact-extraction", "L2", "supervisor");
    expect(raised.ok).toBe(true);
    expect(raised.state.locked).toEqual([]);
    expect(whyNotRaise(raised.state, "fact-extraction", "L2", "operator")).toBeNull();
  });

  it("uses the thresholds a supervisor sets, and only a supervisor may set them", () => {
    let state = createAutonomyState();
    const denied = setThresholds(state, { overrideRate: 0.1 }, "operator");
    expect(denied).toMatchObject({ ok: false, denied: { because: "supervisor-only" } });
    expect(denied.state.thresholds).toEqual(defaultThresholds);
    expect(lastEvent(denied.state)).toMatchObject({ kind: "thresholds-denied" });
    state = setThresholds(state, { overrideRate: 0.1, overrideMinProposals: 10 }, "supervisor").state;
    expect(state.thresholds).toMatchObject({ overrideRate: 0.1, overrideMinProposals: 10, canaryMissRate: 0.25 });
    expect(autoDemote(state, { "dispatch-proposal": { override: { overridden: 5, proposals: 20 } } }).demotions).toHaveLength(1);
    expect(() => setThresholds(state, { overrideRate: 1.5 }, "supervisor")).toThrow(RangeError);
    expect(() => setThresholds(state, { canaryMinPlanted: 0 }, "supervisor")).toThrow(RangeError);
  });
});

describe("the audit trail", () => {
  it("is append-only, numbered from 1, and records denied attempts as well as changes", () => {
    let state = createAutonomyState();
    state = setLevel(state, "translation", "L2", "operator").state;
    state = setLevel(state, "dispatch-proposal", "L3", "operator").state;
    state = takeBack(state, "dispatch-proposal", "operator").state;
    state = setCeiling(state, "translation", "L0", "operator").state;
    expect(state.audit.map((event) => event.seq)).toEqual([1, 2, 3, 4]);
    expect(state.audit.map((event) => event.kind)).toEqual(["level-raised", "level-denied", "take-back", "ceiling-denied"]);
  });

  it("never changes a state it was given", () => {
    const state = deepFreeze(redirectAtL3());
    expect(() => {
      let current: AutonomyState = state;
      current = setLevel(current, "translation", "L2", "operator").state;
      current = setLevel(current, "dispatch-proposal", "L3", "operator").state;
      current = setCeiling(current, "translation", "L1", "supervisor").state;
      current = setClassifierPolicy(current, false, "supervisor").state;
      current = setThresholds(current, { overrideRate: 0.5 }, "supervisor").state;
      current = autoDemote(current, { "fact-extraction": { silentErrorAlarm: true } }).state;
      current = takeBackAll(current, "operator").state;
      advanceWork(current);
    }).not.toThrow();
  });
});

describe("work in flight", () => {
  it("lets an L3 task run its oldest queued action each tick and keeps two queued", () => {
    let state = redirectAtL3();
    const executed = () => state.inFlight.filter((action) => action.task === "non-urgent-redirect" && action.status === "executed").length;
    expect(executed()).toBe(2);
    state = advanceWork(state);
    expect(executed()).toBe(3);
    expect(pending(state, "non-urgent-redirect")).toHaveLength(2);
    expect(pending(state, "non-urgent-redirect").every((action) => action.level === "L3")).toBe(true);
  });

  it("queues nothing for tasks at L1 or L0", () => {
    const state = createAutonomyState();
    expect(state.inFlight.filter((action) => state.levels[action.task] !== "L2")).toEqual([]);
  });

  it("lets time pass for chosen tasks only", () => {
    let state = createAutonomyState();
    state = setLevel(state, "translation", "L2", "operator").state;
    state = setLevel(state, "location-proposal", "L2", "operator").state;
    const after = advanceWork(state, ["translation"]);
    expect(pending(after, "translation")).toHaveLength(1);
    expect(pending(after, "location-proposal")).toHaveLength(0);
    expect(advanceWork(state).inFlight.length).toBe(after.inFlight.length + 1);
  });
});
