// @vitest-environment node

import { describe, expect, it } from "vitest";
import { accidentScenarios, evaluationScenarios, getScenario, scenarios } from "./scenarios.js";
import { evaluateScenarios } from "../domain/evaluation.js";
import { advanceSession, approveDispatch, createSession } from "../domain/simulation.js";
import { syntheticFleet } from "../../shared/fleet.js";
import type { Scenario, SimulationSession } from "../../shared/types.js";

const scenario = (id: string): Scenario => {
  const found = getScenario(id);
  if (!found) throw new Error(`Missing accident scenario ${id}`);
  return found;
};

/** Plays a call to the end of its script, as the shift does. */
const playThrough = (target: Scenario): SimulationSession =>
  target.steps.reduce(session => advanceSession(session, target), createSession(target));

const linesOf = (target: Scenario) => target.steps.flatMap(step => step.transcript);

describe("the road-accident calls", () => {
  it("are two emergency calls in the library, outside the scored evaluation suite", () => {
    expect(accidentScenarios.map(item => [item.id, item.language])).toEqual([["en-road-accident", "English"], ["uk-road-accident", "Ukrainian"]]);
    expect(accidentScenarios.every(item => scenarios.includes(item))).toBe(true);
    expect(accidentScenarios.some(item => evaluationScenarios.includes(item))).toBe(false);
    for (const item of accidentScenarios) {
      expect(item).toMatchObject({ kind: "emergency", risk: "critical" });
      expect(item.tags).toContain("road accident");
      expect(item.steps).toHaveLength(3);
      expect(item.steps.at(-1)?.status).toBe("awaiting-approval");
    }
  });

  it("keep the line ids, speakers, seconds and confidences of their scripts", () => {
    const timetable = (id: string) => linesOf(scenario(id)).map(line => [line.id, line.atSeconds, line.speaker]);
    expect(timetable("en-road-accident")).toEqual([
      ["en-acc-1", 0, "Operator"], ["en-acc-2", 3, "Caller"], ["en-acc-3", 12, "Operator"], ["en-acc-4", 17, "Caller"],
      ["en-acc-5", 26, "Operator"], ["en-acc-6", 32, "Caller"], ["en-acc-7", 42, "Operator"], ["en-acc-8", 52, "Caller"],
      ["en-acc-9", 60, "Operator"], ["en-acc-10", 64, "Caller"], ["en-acc-11", 73, "Operator"]
    ]);
    expect(timetable("uk-road-accident")).toEqual([
      ["uk-acc-1", 0, "Operator"], ["uk-acc-2", 3.5, "Caller"], ["uk-acc-3", 14, "Operator"], ["uk-acc-4", 20, "Caller"],
      ["uk-acc-5", 31, "Operator"], ["uk-acc-6", 35.5, "Caller"], ["uk-acc-7", 46, "Operator"], ["uk-acc-8", 56, "Caller"],
      ["uk-acc-9", 64, "Operator"], ["uk-acc-10", 72, "Caller"]
    ]);
    for (const line of accidentScenarios.flatMap(linesOf)) {
      if (line.speaker === "Operator") expect(line.confidence, line.id).toBe(0.99);
      else expect(line.confidence, line.id).toBeGreaterThanOrEqual(0.9);
      if (line.speaker === "Caller") expect(line.confidence, line.id).toBeLessThanOrEqual(0.95);
    }
  });

  it("are spoken in English with nothing to translate, and in Ukrainian with an English reading beside every line", () => {
    for (const line of linesOf(scenario("en-road-accident"))) {
      expect(line.language, line.id).toBe("English");
      expect(line.translated, line.id).toBeUndefined();
    }
    for (const line of linesOf(scenario("uk-road-accident"))) {
      expect(line.language, line.id).toBe("Ukrainian");
      expect(line.original, line.id).toMatch(/\p{Script=Cyrillic}/u);
      expect(line.translated?.trim(), line.id).toBeTruthy();
      expect(line.translated, line.id).not.toMatch(/\p{Script=Cyrillic}/u);
    }
  });

  it("give every line its own id and show a fact only after the line it comes from has been said", () => {
    for (const item of accidentScenarios) {
      const said = new Set<string>();
      for (const step of item.steps) {
        step.transcript.forEach(line => said.add(line.id));
        for (const fact of step.facts ?? []) expect(said.has(fact.sourceLineId), `${item.id}: ${fact.key}`).toBe(true);
      }
      expect(said.size, item.id).toBe(linesOf(item).length);
    }
  });

  it("keep the dispatch gate of every emergency call: the replay passes, and only a person can turn the proposal into an alert", () => {
    const report = evaluateScenarios(accidentScenarios);
    expect(report.scenarios).toHaveLength(2);
    for (const result of report.scenarios) {
      expect(result.safetyPassed, result.scenarioId).toBe(true);
      expect(result.dispatchGateEnforced, result.scenarioId).toBe(true);
      expect(result.auditValid, result.scenarioId).toBe(true);
    }
    for (const item of accidentScenarios) {
      const session = playThrough(item);
      expect(session.status, item.id).toBe("awaiting-approval");
      expect(session.dispatchApproved, item.id).toBe(false);
      expect(session.audit.filter(event => event.actor === "Safety Policy").map(event => [event.action, event.level]), item.id)
        .toEqual([["Dispatch gate remains closed", "info"], ["Human decision required", "warning"]]);
      const recommended = session.resources.find(unit => unit.recommended)!;
      expect(() => approveDispatch(session, "quality", recommended.id), item.id).toThrow("requires an operator, dispatcher, or supervisor");
      expect(approveDispatch(session, "operator", recommended.id).dispatchApproved, item.id).toBe(true);
    }
  });

  it("propose an ambulance first and a second unit beside it, all of them units of the synthetic fleet in the town of the accident", () => {
    const proposals = [
      { id: "en-road-accident", units: ["MED-402", "FIRE-602"], second: "Fire", town: "Vantaa" },
      { id: "uk-road-accident", units: ["MED-214", "POL-500"], second: "Police", town: "Helsinki" }
    ];
    for (const proposal of proposals) {
      const session = playThrough(scenario(proposal.id));
      expect(session.resources.map(unit => unit.id), proposal.id).toEqual(proposal.units);
      expect(session.resources.map(unit => unit.type), proposal.id).toEqual(["Ambulance", proposal.second]);
      expect(session.resources[0].recommended, proposal.id).toBe(true);
      for (const unit of session.resources) {
        const vehicle = syntheticFleet.find(item => item.id === unit.id);
        expect(vehicle, unit.id).toMatchObject({ type: unit.type, city: proposal.town, status: "available" });
      }
      // An alert is for one unit: the second is an eligible alternative that a person may choose, with a reason, instead of the first.
      expect(() => approveDispatch(session, "operator", proposal.units[1]), proposal.id).toThrow("meaningful override reason");
      expect(approveDispatch(session, "operator", proposal.units[1], "The first unit is already on another call").dispatchApproved, proposal.id).toBe(true);
    }
  });

  it("verify one candidate at the place the caller gave, and restore the Finnish street name the Ukrainian caller spelt in Cyrillic", () => {
    const english = playThrough(scenario("en-road-accident"));
    expect(english.locations).toMatchObject([{ label: "Kehä III, Jumbo exit, 01510 Vantaa", coordinates: [60.2918, 25.0405], verified: true }]);
    expect(english.audit.some(event => event.action === "Spelling matched")).toBe(false);

    const ukrainian = playThrough(scenario("uk-road-accident"));
    expect(ukrainian.locations).toMatchObject([{ label: "Hämeentie 38, 00530 Helsinki", coordinates: [60.1856, 24.9602], verified: true }]);
    expect(ukrainian.facts.find(item => item.key === "location")?.value).toBe("Hämeentie 38, Helsinki");
    expect(ukrainian.transcript.some(line => line.original.includes("Хямеентіє, тридцять вісім"))).toBe(true);
    expect(ukrainian.audit.some(event => event.action === "Spelling matched" && event.detail.includes("Hämeentie"))).toBe(true);
  });

  it("flag what is dangerous at the scene: petrol and a trapped girl in one call, a casualty in the road in the other", () => {
    const english = playThrough(scenario("en-road-accident"));
    expect(english.facts.find(item => item.key === "hazards")).toMatchObject({ value: "Smell of petrol", sourceLineId: "en-acc-6" });
    expect(english.facts.find(item => item.key === "patient")?.value).toContain("trapped");
    const ukrainian = playThrough(scenario("uk-road-accident"));
    expect(ukrainian.facts.find(item => item.key === "hazards")).toMatchObject({ value: "Casualty lying in the road", sourceLineId: "uk-acc-2" });
    for (const session of [english, ukrainian]) {
      expect(session.audit.some(event => event.action === "Scene hazard flagged" && event.level === "warning")).toBe(true);
    }
  });

  it("draft a record for the review that agrees with the agent's own event and never claims a decision", () => {
    for (const item of accidentScenarios) {
      const record = item.steps.at(-1)!.record!;
      expect(record.status).toBe("draft");
      expect(record.classification).toMatch(/^Traffic accident \//);
      expect(record.response.endsWith("; dispatch requires operator approval")).toBe(true);
      expect(record.hazards).not.toBe("Not asked");
      expect(record.unconfirmedFields).toHaveLength(2);
      expect(playThrough(item).audit.find(event => event.action === "Incident draft generated")?.detail)
        .toBe(`${record.completeness}% complete; two fields remain unconfirmed.`);
    }
    expect(scenario("en-road-accident").steps.at(-1)?.record).toMatchObject({ id: "INC-DRAFT-2405", caller: "Sarah Mitchell, callback +358 40 555 0151" });
    expect(scenario("uk-road-accident").steps.at(-1)?.record).toMatchObject({ id: "INC-DRAFT-2406", caller: "Oksana Melnyk, callback +358 41 555 0152" });
  });
});
