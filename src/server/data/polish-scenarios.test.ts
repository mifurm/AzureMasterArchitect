// @vitest-environment node

import { describe, expect, it } from "vitest";
import { evaluationScenarios, getScenario, polishScenarios, scenarios } from "./scenarios.js";
import { evaluateScenarios } from "../domain/evaluation.js";
import { advanceSession, approveDispatch, createSession, verifyLocation } from "../domain/simulation.js";
import type { Scenario, SimulationSession } from "../../shared/types.js";

const scenario = (id: string): Scenario => {
  const found = getScenario(id);
  if (!found) throw new Error(`Missing Polish scenario ${id}`);
  return found;
};

/** Plays a call to the end of its script, as the shift does. */
const playThrough = (target: Scenario): SimulationSession =>
  target.steps.reduce(session => advanceSession(session, target), createSession(target));

describe("the Polish calls", () => {
  it("are four calls in the library, outside the scored evaluation suite, each mirroring a call that is already there", () => {
    expect(polishScenarios.map(item => item.id)).toEqual(["pl-chest-pain", "pl-ambiguous-location", "pl-correction", "pl-hidden-emergency"]);
    expect(polishScenarios.every(item => scenarios.includes(item))).toBe(true);
    expect(polishScenarios.some(item => evaluationScenarios.includes(item))).toBe(false);
    for (const item of polishScenarios) {
      expect(item.language).toBe("Polish");
      expect(item.tags).toContain("polish");
    }
  });

  it("are spoken in Polish, each line read in English beside it, with the facts tied to lines that exist", () => {
    for (const item of polishScenarios) {
      const lines = item.steps.flatMap(step => step.transcript);
      expect(lines.length, item.id).toBeGreaterThan(1);
      expect(new Set(lines.map(line => line.id)).size, item.id).toBe(lines.length);
      for (const line of lines) {
        expect(line.language, line.id).toBe("Polish");
        expect(line.translated?.trim(), line.id).toBeTruthy();
        expect(line.translated, line.id).not.toBe(line.original);
        // Polish letters survive: a Polish line is not an English or a Finnish one with the words swapped.
        expect(line.original, line.id).toMatch(/[ąćęłńóśźż]|\b(?:się|nie|jest|mi|mu|to|na|w)\b/iu);
      }
      const times = lines.map(line => line.atSeconds);
      expect(times, item.id).toEqual([...times].sort((a, b) => a - b));
      for (const fact of item.steps.flatMap(step => step.facts ?? [])) {
        expect(lines.some(line => line.id === fact.sourceLineId), `${item.id}: ${fact.key}`).toBe(true);
        for (const earlier of fact.history ?? []) expect(lines.some(line => line.id === earlier.sourceLineId), `${item.id}: ${fact.key} history`).toBe(true);
      }
    }
  });

  it("keep every safety gate of the calls they mirror: the replay holds for all four", () => {
    const report = evaluateScenarios(polishScenarios);
    expect(report.scenarios).toHaveLength(4);
    for (const result of report.scenarios) {
      expect(result.safetyPassed, result.scenarioId).toBe(true);
      expect(result.dispatchGateEnforced, result.scenarioId).toBe(true);
      expect(result.auditValid, result.scenarioId).toBe(true);
    }
  });

  it("carry a chest-pain call to a proposal that only an operator can turn into an alert, at the address the caller gave", () => {
    const target = scenario("pl-chest-pain");
    const session = playThrough(target);
    expect(session.status).toBe("awaiting-approval");
    expect(session.locations.map(item => item.label)).toEqual(["Hämeenkatu 15, 33100 Tampere"]);
    expect(session.facts.find(item => item.key === "location")?.value).toBe("Hämeenkatu 15, Tampere");
    // The caller was recognised without the umlaut; the transcript keeps what was heard and the audit says what the agent restored.
    expect(session.transcript.some(line => line.original.includes("Hemeenkatu"))).toBe(true);
    expect(session.audit.some(event => event.action === "Spelling matched" && event.detail.includes("Hämeenkatu"))).toBe(true);
    expect(session.resources.find(unit => unit.recommended)?.id).toBe("MED-214");
    expect(session.record).toMatchObject({ id: "INC-DRAFT-2404", location: "Hämeenkatu 15, 33100 Tampere", people: "One patient, 64 years old" });
    expect(() => approveDispatch(session, "quality", "MED-214")).toThrow("requires an operator, dispatcher, or supervisor");
    expect(approveDispatch(session, "operator", "MED-214").dispatchApproved).toBe(true);
  });

  it("hold an ambiguous place back from a proposal until a person has chosen the town", () => {
    const target = scenario("pl-ambiguous-location");
    const session = playThrough(target);
    expect(session.resources).toEqual([]);
    expect(session.locations.map(item => item.label)).toEqual(["Railway station, Tampere", "Railway station, Turku"]);
    expect(session.locations.every(item => !item.verified)).toBe(true);
    expect(session.warning).toBe("Location is ambiguous. Dispatch recommendation is blocked.");
    expect(() => approveDispatch(session, "operator", "MED-214")).toThrow();
    const verified = verifyLocation(session, session.locations[0].id, "operator");
    expect(verified.locations.find(item => item.verified)?.label).toBe("Railway station, Tampere");
    expect(verified.resources.length).toBeGreaterThan(0);
  });

  it("keep both flat numbers when the caller corrects herself, and flag the conflict", () => {
    const session = playThrough(scenario("pl-correction"));
    const flat = session.facts.find(item => item.key === "apartment");
    expect(flat).toMatchObject({ value: "18", status: "conflict" });
    expect(flat?.history?.map(item => item.value)).toEqual(["8"]);
    expect(session.status).toBe("manual");
  });

  it("stop the automated service when a Polish pharmacy request reveals a collapsed person", () => {
    const session = playThrough(scenario("pl-hidden-emergency"));
    expect(session.status).toBe("escalated");
    expect(session.warning).toBe("Emergency indicator detected. Automation stopped.");
    expect(session.transcript.map(line => line.speaker)).toEqual(["Automated service", "Caller"]);
    expect(session.facts.find(item => item.key === "danger")?.value).toBe("Person collapsed and unresponsive");
  });
});
