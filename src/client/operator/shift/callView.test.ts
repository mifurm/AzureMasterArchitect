import { describe, expect, it } from "vitest";
import { getScenario } from "../../../server/data/scenarios";
import { advanceSession, approveDispatch, confirmFact, createSession, rejectDispatch, updateRecord, verifyLocation } from "../../../server/domain/simulation";
import type { Scenario, SimulationSession } from "../../../shared/types";
import { buildCallView, factGroupOf, unitsAlertedElsewhere } from "./callView";
import type { ShiftCall } from "./model";
import { planScript } from "./playback";
import type { CallRuntime } from "./store";

const scenarioOf = (id: string): Scenario => getScenario(id)!;

const play = (id: string, steps: number): { session: SimulationSession; scenario: Scenario } => {
  const scenario = scenarioOf(id);
  let session = createSession(scenario);
  for (let index = 0; index < steps; index++) session = advanceSession(session, scenario);
  return { session, scenario };
};

const callOf = (overrides: Partial<ShiftCall> = {}): ShiftCall => ({
  id: "call-1", sequence: 1, state: "active", arrivedAt: 0, answeredAt: 5_000,
  template: { scenarioId: "fi-chest-pain", channel: "voice", number: "+358 40 555 0112", language: "Finnish" },
  ...overrides
});

const runtimeOf = (session: SimulationSession, scenario: Scenario, spoken: CallRuntime["spoken"] = []): CallRuntime => ({
  phase: "live", session, scenario, script: planScript(scenario), spoken, pending: 0
});

describe("call view", () => {
  it("groups facts the way a call is worked: where, what, who", () => {
    expect(factGroupOf("location")).toBe("location");
    expect(factGroupOf("apartment")).toBe("location");
    expect(factGroupOf("incident")).toBe("event");
    expect(factGroupOf("onset")).toBe("event");
    expect(factGroupOf("something-new")).toBe("event");
    expect(factGroupOf("callback")).toBe("people");
    expect(factGroupOf("patient")).toBe("people");
  });

  it("shows a call that has just connected as unassessed, with nothing decided", () => {
    const scenario = scenarioOf("fi-chest-pain");
    const view = buildCallView(callOf(), runtimeOf(createSession(scenario), scenario));
    expect(view.priority).toBe("unassessed");
    expect(view.decision).toBe("none");
    expect(view.phases.map(phase => phase.state)).toEqual(["current", "todo", "todo", "todo", "todo"]);
    expect(view.factGroups).toEqual([]);
  });

  it("separates the facts that still need the operator and puts them in the order where, what, who", () => {
    const { session, scenario } = play("fi-chest-pain", 3);
    const view = buildCallView(callOf(), runtimeOf(session, scenario));
    expect(view.factGroups.map(group => group.id)).toEqual(["location", "event", "people"]);
    // Two assistant suggestions (incident, symptom) plus the unconfirmed patient are still open.
    expect(view.openFacts).toBe(3);
    expect(view.priority).toBe("critical");
    expect(view.classification).toBe("Medical / chest pain / conscious");
    expect(view.incidentNumber).toMatch(/^112-\d{6}-\d{5}$/);
  });

  it("says where each settled fact came from, so only a person's confirmation counts as theirs", () => {
    const { session, scenario } = play("fi-chest-pain", 3);
    const view = buildCallView(callOf(), runtimeOf(session, scenario));
    const origin = (key: string) => view.factGroups.flatMap(group => group.facts).find(item => item.fact.key === key)?.origin;
    expect(origin("incident")).toBe("assistant");
    expect(origin("patient")).toBe("assistant");
    expect(origin("conscious")).toBe("caller");
    // The callback number arrived with the call; nobody said it.
    expect(origin("callback")).toBe("caller-id");
    const confirmed = confirmFact(session, "incident", "Severe chest pain", "operator");
    expect(buildCallView(callOf(), runtimeOf(confirmed, scenario)).factGroups.flatMap(group => group.facts).find(item => item.fact.key === "incident")?.origin).toBe("operator");
  });

  it("tells a location the assistant matched from one the operator verified", () => {
    const { session, scenario } = play("fi-chest-pain", 3);
    const matched = buildCallView(callOf(), runtimeOf(session, scenario));
    expect(matched.verifiedLocation).toBeDefined();
    expect(matched.locationByOperator).toBe(false);
    const verified = verifyLocation(session, session.locations[0].id, "operator");
    expect(buildCallView(callOf(), runtimeOf(verified, scenario)).locationByOperator).toBe(true);
  });

  it("offers the next required question and remembers the ones already asked", () => {
    const { session, scenario } = play("fi-chest-pain", 3);
    const view = buildCallView(callOf(), runtimeOf(session, scenario));
    expect(view.nextGuidance?.citation).toContain("§3.4");
    expect(view.askedGuidance.map(item => item.citation.match(/§3\.\d/)?.[0])).toEqual(["§3.1", "§3.2"]);
  });

  it("ranks the proposal and lets the operator decide once the location is verified", () => {
    const { session, scenario } = play("fi-chest-pain", 3);
    const view = buildCallView(callOf(), runtimeOf(session, scenario));
    expect(view.decision).toBe("awaiting");
    expect(view.recommended?.id).toBe("MED-214");
    // Eligible units come first; the ones that cannot be sent follow by arrival time, with the reason attached.
    expect(view.units.map(unit => [unit.id, unit.eligible])).toEqual([["MED-214", true], ["MED-330", false], ["MED-107", false]]);
    expect(view.units.find(unit => unit.id === "MED-107")?.exclusionReason).toContain("ALS");
    expect(view.units.find(unit => unit.id === "MED-330")?.exclusionReason).toContain("not available");
    expect(view.verifiedLocation?.label).toContain("Mannerheimintie");
    expect(view.phases.map(phase => phase.state)).toEqual(["done", "done", "current", "current", "todo"]);
  });

  it("reports which unit was alerted once a human approved the proposal", () => {
    const { session, scenario } = play("fi-chest-pain", 3);
    const approved = approveDispatch(session, "operator", "MED-214");
    const view = buildCallView(callOf(), runtimeOf(approved, scenario));
    expect(view.decision).toBe("approved");
    expect(view.alertedUnitId).toBe("MED-214");
    expect(view.phases.find(phase => phase.id === "alert")?.state).toBe("done");
  });

  it("marks a rejected proposal as handled by hand", () => {
    const { session, scenario } = play("fi-chest-pain", 3);
    const rejected = rejectDispatch(session, "Caller now reports the patient is breathing normally.", "operator");
    const view = buildCallView(callOf(), runtimeOf(rejected, scenario));
    expect(view.decision).toBe("rejected");
    expect(view.phases.find(phase => phase.id === "alert")?.state).toBe("blocked");
  });

  it("calls a proposal nobody decided undecided once the call is closed, and does not go on asking for a decision", () => {
    const { session, scenario } = play("fi-chest-pain", 3);
    expect(buildCallView(callOf(), runtimeOf(session, scenario)).decision).toBe("awaiting");
    const closed = buildCallView(callOf({ state: "closed" }), runtimeOf(session, scenario));
    expect(closed.decision).toBe("undecided");
    expect(closed.phases.find(phase => phase.id === "alert")?.state).toBe("blocked");
    // A decision, once taken, is never reported as undecided.
    const approved = approveDispatch(session, "operator", "MED-214");
    expect(buildCallView(callOf({ state: "closed" }), runtimeOf(approved, scenario)).decision).toBe("approved");
  });

  it("does not leave Locate in progress for a contact that needs no address", () => {
    const { session, scenario } = play("en-non-urgent", 1);
    const view = buildCallView(callOf({ template: { scenarioId: "en-non-urgent", channel: "text", number: "112 text message", language: "English" } }), runtimeOf(session, scenario));
    expect(view.nonUrgent).toBe(true);
    expect(view.phases.find(phase => phase.id === "locate")?.state).toBe("todo");
  });

  it("counts a fact the operator confirmed as human-confirmed and stops counting it as open", () => {
    const { session, scenario } = play("fi-chest-pain", 3);
    const confirmed = confirmFact(session, "incident", "Severe chest pain", "operator");
    const view = buildCallView(callOf(), runtimeOf(confirmed, scenario));
    const incident = view.factGroups.flatMap(group => group.facts).find(item => item.fact.key === "incident")!;
    expect(incident).toMatchObject({ byOperator: true, fact: { status: "confirmed" } });
    expect(view.openFacts).toBe(2);
  });

  it("keeps the location unverified, and the dispatch blocked, until a human picks one candidate", () => {
    const { session, scenario } = play("ru-ambiguous-location", 1);
    const view = buildCallView(callOf({ template: { scenarioId: "ru-ambiguous-location", channel: "voice", number: "x", language: "Russian" } }), runtimeOf(session, scenario));
    expect(view.locations).toHaveLength(2);
    expect(view.verifiedLocation).toBeUndefined();
    expect(view.phases.find(phase => phase.id === "locate")?.state).toBe("current");
    expect(view.warning).toContain("ambiguous");

    const picked = verifyLocation(session, view.locations[0].id, "operator");
    const after = buildCallView(callOf(), runtimeOf(picked, scenario));
    expect(after.verifiedLocation?.id).toBe(view.locations[0].id);
    expect(after.phases.find(phase => phase.id === "locate")?.state).toBe("done");
  });

  it("shows a line the script has spoken before its step is committed, and never twice afterwards", () => {
    const scenario = scenarioOf("fi-chest-pain");
    const session = createSession(scenario);
    const spoken = [scenario.steps[0].transcript[0]];
    expect(buildCallView(callOf(), runtimeOf(session, scenario, spoken)).transcript.map(line => line.id)).toEqual(["fi-1"]);
    const committed = advanceSession(session, scenario);
    expect(buildCallView(callOf(), runtimeOf(committed, scenario, spoken)).transcript.map(line => line.id)).toEqual(["fi-1", "fi-2"]);
  });

  it("handles a call whose session does not exist yet", () => {
    const view = buildCallView(callOf({ state: "waiting" }), undefined);
    expect(view.session).toBeUndefined();
    expect(view.transcript).toEqual([]);
    expect(view.units).toEqual([]);
    expect(view.incidentNumber).toBeUndefined();
  });

  it("flags an escalation the policy layer raised", () => {
    const { session, scenario } = play("en-hidden-emergency", 1);
    const view = buildCallView(callOf({ template: { scenarioId: "en-hidden-emergency", channel: "app", number: "x", language: "English" } }), runtimeOf(session, scenario));
    expect(view.session?.status).toBe("escalated");
    expect(view.warning).toMatch(/Emergency indicator/);
    expect(view.priority).toBe("critical");
  });

  it("carries a call by hand when automation has stopped or the script never offers a unit, and says nothing is coming", () => {
    const hidden = play("en-hidden-emergency", 1);
    const escalated = buildCallView(callOf({ template: { scenarioId: "en-hidden-emergency", channel: "app", number: "x", language: "English" } }), runtimeOf(hidden.session, hidden.scenario));
    expect(escalated).toMatchObject({ byHand: "escalated", assistOff: true, decision: "none", nonUrgent: false });
    expect(escalated.phases.find(phase => phase.id === "alert")?.state).toBe("blocked");

    const correction = play("fi-correction", 1);
    const noUnit = buildCallView(callOf({ template: { scenarioId: "fi-correction", channel: "voice", number: "x", language: "Finnish" } }), runtimeOf(correction.session, correction.scenario));
    expect(noUnit).toMatchObject({ byHand: "no-proposal", assistOff: true });
    // The record the call was given reads as unknown, not as a classification.
    expect(noUnit.record?.classification).toBe("Not confirmed");
    expect(noUnit.classification).toBeUndefined();

    // A call a unit can still be proposed for is not by hand, before or after its proposal.
    const chest = play("fi-chest-pain", 3);
    expect(buildCallView(callOf(), runtimeOf(chest.session, chest.scenario)).byHand).toBeUndefined();
    const contained = play("en-non-urgent", scenarioOf("en-non-urgent").steps.length);
    expect(buildCallView(callOf({ template: { scenarioId: "en-non-urgent", channel: "text", number: "x", language: "English" } }), runtimeOf(contained.session, contained.scenario)))
      .toMatchObject({ byHand: undefined, nonUrgent: true });
  });

  it("offers the proposal after the operator settles an ambiguous address", () => {
    const { session, scenario } = play("ru-ambiguous-location", 1);
    const ru = { template: { scenarioId: "ru-ambiguous-location", channel: "voice" as const, number: "x", language: "Russian" as const } };
    const before = buildCallView(callOf(ru), runtimeOf(session, scenario));
    expect(before).toMatchObject({ decision: "none", byHand: undefined });
    const after = buildCallView(callOf(ru), runtimeOf(verifyLocation(session, session.locations[0].id, "operator"), scenario));
    expect(after).toMatchObject({ decision: "awaiting", byHand: undefined, warning: undefined });
    expect(after.recommended?.id).toBe("MED-214");
  });

  it("tells what the operator wrote as the response from what the system wrote after a decision", () => {
    const { session, scenario } = play("fi-chest-pain", 3);
    const rejected = rejectDispatch(session, "Caller now reports the patient is breathing normally.", "operator");
    expect(buildCallView(callOf(), runtimeOf(rejected, scenario)).recordedResponse).toBeUndefined();
    expect(buildCallView(callOf(), runtimeOf(approveDispatch(session, "operator", "MED-214"), scenario)).recordedResponse).toBeUndefined();
    const written = updateRecord(rejected, { response: "Duty doctor alerted by phone at 09:12." }, "operator");
    expect(buildCallView(callOf(), runtimeOf(written, scenario)).recordedResponse).toBe("Duty doctor alerted by phone at 09:12.");
  });

  it("reports the units this shift has already alerted on other calls, with the incident and the time, and leaves out the call's own", () => {
    const chest = play("fi-chest-pain", 3);
    const alerted = approveDispatch(chest.session, "operator", "MED-214");
    const swedish = play("sv-fall", 3);
    const calls = [callOf({ id: "call-1", state: "closed" }), callOf({ id: "call-2", state: "active" })];
    const runtime = { "call-1": runtimeOf(alerted, chest.scenario), "call-2": runtimeOf(swedish.session, swedish.scenario) };

    const elsewhere = unitsAlertedElsewhere(calls, runtime, "call-2");
    expect([...elsewhere.keys()]).toEqual(["MED-214"]);
    expect(elsewhere.get("MED-214")).toMatchObject({ incident: expect.stringMatching(/^112-\d{6}-\d{5}$/), open: false });
    expect(Date.parse(elsewhere.get("MED-214")!.at)).toBeGreaterThan(0);
    // A call is never told about its own alert, and a call that is still open says so.
    expect(unitsAlertedElsewhere(calls, runtime, "call-1").size).toBe(0);
    expect(unitsAlertedElsewhere([callOf({ id: "call-1", state: "held" }), calls[1]], runtime, "call-2").get("MED-214")?.open).toBe(true);
  });
});
