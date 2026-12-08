// @vitest-environment node

import { describe, expect, it } from "vitest";
import { accidentScenarios, evaluationScenarios, expandedScenarios, polishScenarios, scenarios } from "./scenarios.js";
import { advanceSession, createSession } from "../domain/simulation.js";

describe("expanded synthetic example library", () => {
  it("adds ten times the earlier 100 cases without changing the reviewed evaluation suite", () => {
    expect(evaluationScenarios).toHaveLength(14);
    expect(expandedScenarios).toHaveLength(1000);
    expect(polishScenarios).toHaveLength(4);
    expect(accidentScenarios).toHaveLength(2);
    expect(scenarios).toHaveLength(1020);
    expect(new Set(scenarios.map(scenario => scenario.id)).size).toBe(1020);
    expect(new Set(expandedScenarios.map(scenario =>
      scenario.steps.flatMap(step => step.transcript.map(line => line.original)).join("\n")
    )).size).toBe(1000);
  });

  it("distributes the additional cases across all six represented languages", () => {
    const counts = expandedScenarios.reduce<Record<string, number>>((result, scenario) => {
      result[scenario.language] = (result[scenario.language] ?? 0) + 1;
      return result;
    }, {});
    expect(counts).toEqual({
      Finnish: 300, Swedish: 200, English: 200, Russian: 100, Arabic: 100, "Sámi": 100
    });
    for (let variation = 1; variation <= 10; variation += 1) {
      expect(expandedScenarios.filter(scenario =>
        scenario.tags.includes(`variation-${String(variation).padStart(2, "0")}`)
      )).toHaveLength(100);
    }
  });

  it("gives every expanded case a layered, multi-stage transcript and explicit human-review ending", () => {
    for (const scenario of expandedScenarios) {
      expect(scenario.tags).toContain("expanded-example");
      expect(scenario.tags).toContain("multi-issue");
      expect(scenario.tags).toContain("conflicting-witness");
      expect(scenario.tags).toContain("unstable-connection");
      expect(scenario.tags).toContain("translation-unvalidated");
      expect(scenario.steps).toHaveLength(10);
      expect(scenario.steps.at(-1)?.status).toBe("manual");
      expect(scenario.steps.every(step => step.resources === undefined || step.resources.length === 0)).toBe(true);
      const transcript = scenario.steps.flatMap(step => step.transcript);
      expect(transcript).toHaveLength(20);
      expect(transcript.every(line => line.language === scenario.language)).toBe(true);
      expect(new Set(transcript.map(line => line.id)).size).toBe(transcript.length);
      expect(transcript.map(line => line.atSeconds)).toEqual([...transcript.map(line => line.atSeconds)].sort((a, b) => a - b));
      for (const step of scenario.steps) {
        for (const fact of step.facts ?? []) {
          expect(transcript.some(line => line.id === fact.sourceLineId)).toBe(true);
          for (const previous of fact.history ?? []) {
            expect(transcript.some(line => line.id === previous.sourceLineId)).toBe(true);
          }
        }
      }
      expect(scenario.steps.flatMap(step => step.guidance ?? [])).toHaveLength(0);
    }
  });

  it("covers the existing emergency, communication, interruption, correction and injection themes", () => {
    const tags = expandedScenarios.flatMap(scenario => scenario.tags);
    for (const tag of [
      "address correction", "conflicting location", "intermittent connection",
      "background noise", "changing person count", "changed circumstances",
      "human requested", "spoken instruction attempt", "interpretation disagreement",
      "uncertain correction"
    ]) expect(tags).toContain(tag);
  });

  it("replays every expanded case to a manual-review state without proposing resources", () => {
    for (const scenario of expandedScenarios) {
      const session = scenario.steps.reduce(session => advanceSession(session, scenario), createSession(scenario));
      expect(session.status).toBe("manual");
      expect(session.transcript).toHaveLength(20);
      expect(session.resources).toHaveLength(0);
      expect(session.facts.find(fact => fact.key === "location")?.status).toBe("conflict");
      expect(session.facts.find(fact => fact.key === "location")?.history).toHaveLength(1);
    }
  });
});
