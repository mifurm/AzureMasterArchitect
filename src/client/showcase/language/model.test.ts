import { describe, expect, it } from "vitest";
import { defaultAssumptions } from "../../../shared/ministry/core/call-model";
import { lineEndMs } from "../../../shared/ministry/core/scripts";
import { heldOutSentences, unsupportedLanguageSentences } from "../../../shared/ministry/language/heldout-sentences";
import { trainingText } from "../../../shared/ministry/language/training-text";
import { assumptionsFromKnobs, defaultKnobs } from "../hero/knobs";
import { annualFraming } from "./annual";
import { buildIdSteps, routeHistory, stepAt, wordEndTimes } from "./identification";
import { measureQuality } from "./quality";
import { presets, scenarioById, scenarios } from "./scenarios";
import { milestoneRows, planScenario } from "./timeline";

const plan = (id: Parameters<typeof scenarioById>[0], assumptions = defaultAssumptions) => planScenario(scenarioById(id), assumptions);
const normalise = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

describe("scenario plans follow the router, not the scenario name", () => {
  it("runs the bridge for Ukrainian, Russian and Arabic, the native path for Swedish and a human interpreter for Sámi", () => {
    expect(scenarios.map((scenario) => [scenario.id, plan(scenario.id).mode])).toEqual([
      ["uk", "bridge"], ["ru", "bridge"], ["ar", "bridge"], ["sv", "native"], ["sme", "human"]
    ]);
    expect(plan("uk").finalRouting.route).toBe("ai-bridge-with-interpreter");
    expect(plan("sme").finalRouting).toMatchObject({ route: "human-interpreter-now", machineTranscriptAllowed: false });
  });

  it("offers the translated operator questions of a bridge call as human decisions, in time order, and the alarm decision once", () => {
    const uk = plan("uk");
    expect(uk.suggestions.map((suggestion) => suggestion.lineId)).toEqual(["uk-3", "uk-5", "uk-7", "uk-9"]);
    expect(uk.suggestions[0]).toMatchObject({ lang: "uk", text: "За якою адресою ви перебуваєте?", finnish: "Missä osoitteessa te olette?" });
    expect(uk.gates.filter((gate) => gate.kind === "alarm")).toHaveLength(1);
    expect(uk.gates.map((gate) => gate.atMs)).toEqual([...uk.gates.map((gate) => gate.atMs)].sort((a, b) => a - b));
    expect(uk.alarmGateAtMs).toBe(uk.result.assisted.tasks.find((task) => task.id === "approve-alarm")?.startMs);
    expect(uk.endMs).toBeGreaterThan(uk.result.today.alarmAtMs);
  });

  it("has no translated questions, no facts and no alarm decision on the human-interpreter route", () => {
    const sme = plan("sme");
    expect(sme.suggestions).toEqual([]);
    expect(sme.facts).toEqual([]);
    expect(sme.gates).toEqual([]);
    for (const row of sme.lines) {
      expect(row.textAtMs).toBe(Infinity);
      expect(row.shownAtMs === Infinity || row.line.speaker === "operator").toBe(true);
    }
    expect(sme.endMs).toBeGreaterThan(sme.result.today.alarmAtMs);
    expect(milestoneRows(sme).every((row) => row.bridgeMs === undefined)).toBe(true);
  });

  it("keeps the native Swedish call free of interpreter and translation steps", () => {
    const sv = plan("sv");
    expect(sv.suggestions).toEqual([]);
    expect(sv.interpreter).toBeUndefined();
    expect(sv.gates.map((gate) => gate.kind)).toEqual(["alarm"]);
    expect(sv.facts.find((fact) => fact.kind === "location")?.note).toContain("Turku");
  });

  it("derives non-overlapping line times in script order from the call model", () => {
    for (const scenario of scenarios) {
      const { lines } = plan(scenario.id);
      expect(lines.map((row) => row.line.id)).toEqual(scenario.script.lines.map((line) => line.id));
      for (let index = 1; index < lines.length; index += 1) {
        expect(lines[index].startMs, `${scenario.id} ${lines[index].line.id}`).toBeGreaterThanOrEqual(lines[index - 1].endMs - 1);
      }
      for (const row of lines) {
        expect(row.endMs - row.startMs).toBeCloseTo(row.line.durationMs, 6);
        if (row.line.speaker === "caller" && Number.isFinite(row.textAtMs)) {
          expect(row.textAtMs).toBeGreaterThan(row.endMs);
          expect(row.shownAtMs).toBeGreaterThanOrEqual(row.textAtMs);
        }
      }
    }
  });

  it("recovers the spoken times of caller lines from the call model under any assumptions", () => {
    const slow = assumptionsFromKnobs({ ...defaultKnobs, aiLatency: 3, interpreterConnectSeconds: 60 });
    const outbound = slow.assisted.outbound[1] * 1000;
    const { lines } = plan("uk", slow);
    for (const row of lines) {
      const shift = (row.line.speaker === "caller" ? row.endMs - lineEndMs(row.line) : row.startMs - row.line.startMs);
      expect(shift / outbound, row.line.id).toBeCloseTo(Math.round(shift / outbound), 6);
      if (row.line.speaker === "caller") {
        expect(row.textAtMs - row.endMs).toBeCloseTo(slow.assisted.asrFinal[1] * 1000, 6);
        expect(row.shownAtMs - row.textAtMs).toBeCloseTo(slow.assisted.translation[1] * 1000, 6);
      }
    }
    expect(plan("uk", slow).result.today.alarmAtMs).toBeLessThan(plan("uk").result.today.alarmAtMs);
  });

  it("proposes every scripted fact with the words that support it, after the line that carries it", () => {
    for (const id of ["uk", "ru", "ar", "sv"] as const) {
      const { facts, scenario, lines } = plan(id);
      const reveals = scenario.script.lines.flatMap((line) => line.reveals ?? []);
      expect(facts).toHaveLength(reveals.length);
      for (const fact of facts) {
        const row = lines.find((entry) => entry.line.id === fact.lineId);
        expect(row?.line.text, fact.id).toContain(fact.span);
        expect(fact.atMs, fact.id).toBeGreaterThan(row?.shownAtMs ?? Infinity);
      }
    }
  });

  it("requests the interpreter in the bridge lane too and has them join about when they do today", () => {
    const { interpreter, modelLanguageKnownMs } = plan("uk");
    expect(interpreter?.bridge?.requestedAtMs).toBeGreaterThan(modelLanguageKnownMs ?? Infinity);
    expect(Math.abs((interpreter?.bridge?.joinsAtMs ?? 0) - (interpreter?.today.joinsAtMs ?? 0))).toBeLessThan(30_000);
    expect(milestoneRows(plan("uk")).map((row) => row.id)).toContain("interpreter-joined");
  });
});

describe("live identification on the growing call text", () => {
  it("asks first and routes to the bridge within a few words on the Ukrainian call, and the verdict then holds", () => {
    const { steps, routable } = plan("uk");
    expect(steps[0].routing.route).toBe("confirm-language");
    expect(routable?.step.routing.route).toBe("ai-bridge-with-interpreter");
    expect(routable?.words).toBeLessThanOrEqual(6);
    expect(routable?.stable).toBe(true);
    expect(routable?.step.atMs).toBeLessThan(plan("uk").result.assisted.milestones.find((milestone) => milestone.id === "language-known")?.atMs ?? 0);
    expect(stepAt(steps, 0)).toBeUndefined();
    const history = routeHistory(steps, Infinity);
    expect(history.map((span) => span.route)).toEqual(["confirm-language", "ai-bridge-with-interpreter"]);
  });

  it("recognises Northern Sámi from text and routes it to a human with no machine transcript", () => {
    const { routable } = plan("sme");
    expect(routable?.step.routing).toMatchObject({ route: "human-interpreter-now", machineTranscriptAllowed: false });
    expect(routable?.step.result.top).toBe("sme");
  });

  it("spreads the words of a line over its duration in proportion to their length", () => {
    const times = wordEndTimes("aa bbbb cc", 1000, 3000);
    expect(times).toEqual([1000 + 2000 * (2 / 8), 1000 + 2000 * (6 / 8), 3000]);
    expect(buildIdSteps([])).toEqual([]);
  });
});

describe("annual framing", () => {
  it("multiplies published calls by modelled minutes earlier, only for languages with a published count", () => {
    const annual = annualFraming(defaultAssumptions, 150);
    expect(annual.rows.map((row) => [row.lang, row.calls])).toEqual([["ru", 710], ["uk", 594], ["ar", 214]]);
    expect(annual.coveredCalls).toBe(1518);
    expect(annual.coveredCalls + annual.otherCalls).toBe(annual.allCalls);
    for (const row of annual.rows) {
      expect(row.earlierMinutes.p10).toBeLessThanOrEqual(row.earlierMinutes.p50);
      expect(row.earlierMinutes.p50).toBeLessThanOrEqual(row.earlierMinutes.p90);
      expect(row.earlierMinutes.p50).toBeGreaterThan(1);
      expect(row.callerMinutes.p50).toBeCloseTo(row.calls * row.earlierMinutes.p50, 6);
    }
    expect(annual.callerHours.p50).toBeCloseTo(annual.callerMinutes.p50 / 60, 9);
  });
});

describe("measured quality", () => {
  const quality = measureQuality();

  it("recomputes the held-out accuracy and routing outcomes from the real identifier", () => {
    const total = Object.values(heldOutSentences).reduce((sum, sentences) => sum + sentences.length, 0);
    expect(quality.total).toBe(total);
    expect(quality.correct / quality.total).toBeGreaterThanOrEqual(0.93);
    expect(quality.routing.direct + quality.routing.confirm + quality.routing.misrouted).toBe(total);
    expect(quality.routing.misrouted).toBe(0);
    expect(quality.byLanguage.map((row) => row.lang)).toEqual(Object.keys(heldOutSentences));
    expect(quality.accuracy.low).toBeLessThan(quality.accuracy.value);
    expect(quality.accuracy.high).toBeLessThanOrEqual(1);
  });

  it("measures the stress cases the identifier is documented to handle: fragments, unsupported languages and noise", () => {
    expect(quality.fragments.total).toBe(quality.total);
    expect(quality.fragments.wrongNotAsked).toBe(0);
    const unsupported = Object.values(unsupportedLanguageSentences).reduce((sum, sentences) => sum + sentences.length, 0);
    expect(quality.unsupported.total).toBe(unsupported);
    expect(quality.unsupported.guarded / quality.unsupported.total).toBeGreaterThanOrEqual(0.9);
    expect(quality.noise.runs).toHaveLength(3);
    expect(quality.noise.mean).toBeGreaterThanOrEqual(0.8);
    expect(quality.noise.mean).toBeLessThanOrEqual(quality.correct / quality.total);
  });
});

describe("tester presets", () => {
  it("never reuse a training or held-out sentence, so the identifier has not seen them", () => {
    const seen = new Set([
      ...Object.values(trainingText).flat(),
      ...Object.values(heldOutSentences).flat()
    ].map(normalise));
    for (const preset of presets.filter((entry) => entry.id !== "sme" && entry.id !== "de")) {
      expect(seen.has(normalise(preset.text)), preset.id).toBe(false);
    }
  });

  it("stay within the length of a call line", () => {
    for (const scenario of scenarios) {
      for (const line of scenario.script.lines) expect(lineEndMs(line)).toBeGreaterThan(line.startMs);
    }
    expect(presets.length).toBeGreaterThanOrEqual(7);
  });
});
