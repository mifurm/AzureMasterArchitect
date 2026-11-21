// @vitest-environment node

import { describe, expect, it } from "vitest";
import { finnishChestPainScript, ukrainianCollapseScript, type CallScript } from "../core/scripts.js";
import { createRng } from "../core/rng.js";
import { offsetPoint } from "./geo.js";
import {
  agentById, agentCatalog, autonomyLevels, autonomyTable, runPipeline, toolCatalog, type PipelineInput, type PipelineUtterance, type SpanId
} from "./orchestrator.js";
import { rankSyntheticUnits, syntheticUnits } from "./units.js";

const callerLines = (script: CallScript): PipelineUtterance[] =>
  script.lines.filter((line) => line.speaker === "caller").map((line) => ({
    text: line.text, lang: line.lang, atMs: line.startMs, translationFi: line.translations.fi, translationEn: line.translations.en
  }));

const finnish = (overrides: Partial<PipelineInput> = {}): PipelineInput => ({
  id: "fi-chest", utterances: callerLines(finnishChestPainScript),
  amlPoint: (() => {
    const [lat, lon] = offsetPoint([finnishChestPainScript.aml.lat, finnishChestPainScript.aml.lon], 30, -20);
    return { lat, lon, accuracyMeters: finnishChestPainScript.aml.accuracyMeters };
  })(),
  ...overrides
});

const ukrainian = (overrides: Partial<PipelineInput> = {}): PipelineInput => ({
  id: "uk-collapse", utterances: callerLines(ukrainianCollapseScript),
  amlPoint: { lat: ukrainianCollapseScript.aml.lat, lon: ukrainianCollapseScript.aml.lon, accuracyMeters: 60 }, ...overrides
});

const order: SpanId[] = ["receive", "guard", "language-id", "extract", "flags", "address", "handset", "guidelines", "units", "human-gate"];

describe("agent catalog and autonomy table", () => {
  it("declares every agent with tools and an autonomy level, and one table row per agent", () => {
    expect(agentCatalog.map((agent) => agent.id)).toEqual(["intake", "guard", "language", "translation", "extraction", "verification", "location", "guidelines", "resources", "gate"]);
    for (const agent of agentCatalog) {
      expect(agent.tools.length).toBeGreaterThan(0);
      expect(Object.keys(autonomyLevels)).toContain(agent.autonomy);
    }
    expect(autonomyTable.map((row) => row.agentId)).toEqual(agentCatalog.map((agent) => agent.id));
    expect(agentById("gate").autonomy).toBe("L2 act with approval");
    expect(agentById("location").mayNeverDo).toEqual(expect.arrayContaining(["confirm a location"]));
    expect(agentById("resources").mayOnlyRecommend).toEqual(["a dispatch PROPOSAL"]);
    expect(agentCatalog.filter((agent) => agent.autonomy === "L0 observe").map((agent) => agent.id)).toEqual(["intake", "guard"]);
  });

  it("only knows tools that exist in the tool catalog, and keeps the optional LLM extractor switched off", () => {
    const known = new Set(toolCatalog.map((tool) => tool.name));
    for (const agent of agentCatalog) for (const tool of agent.tools) expect(known.has(tool), `${agent.id}: ${tool}`).toBe(true);
    expect(toolCatalog.find((tool) => tool.name === "llm_extract_entities")?.enabled).toBe(false);
    expect(toolCatalog.find((tool) => tool.name === "translate_text")?.kind).toBe("simulated model call");
  });
});

describe("pipeline trace", () => {
  it("traces each step as a span with agent, tool, autonomy and summaries, in a fixed order on one timeline", () => {
    const run = runPipeline(finnish());
    expect(run.spans.map((span) => span.id)).toEqual(order);
    let cursor = 0;
    for (const span of run.spans) {
      expect(span.startMs).toBeCloseTo(cursor, 9);
      expect(span.endMs).toBeGreaterThanOrEqual(span.startMs);
      cursor = span.endMs;
      expect(span.inputSummary.length).toBeGreaterThan(0);
      expect(span.outputSummary.length).toBeGreaterThan(0);
      expect(agentById(span.agent).tools).toContain(span.tool);
      expect(span.autonomy).toBe(agentById(span.agent).autonomy);
      expect(["measured", "simulated"]).toContain(span.kind);
    }
    expect(run.totals.totalMs).toBeCloseTo(cursor, 9);
    expect(run.totals.measuredMs + run.totals.simulatedMs).toBeCloseTo(run.totals.totalMs, 6);
  });

  it("times real code as measured and gives a model call a seeded, simulated latency", () => {
    const run = runPipeline(ukrainian());
    expect(run.spans.map((span) => span.id)).toEqual([...order.slice(0, 3), "translate", ...order.slice(3)]);
    const translate = run.spans.find((span) => span.id === "translate");
    expect(translate).toMatchObject({ kind: "simulated", agent: "translation", tool: "translate_text" });
    expect(translate?.timing).toMatch(/seeded/);
    expect(translate?.outputSummary).toMatch(/UNVERIFIED/);
    expect(run.spans.filter((span) => span.kind === "simulated").map((span) => span.id)).toEqual(["translate"]);
    expect(run.spans.filter((span) => span.kind === "measured").every((span) => /measured|no duration|switched off/.test(span.timing))).toBe(true);
    expect(run.totals.simulatedMs).toBeGreaterThan(100);
    expect(run.totals.simulatedMs).toBeGreaterThan(run.totals.measuredMs);

    // The latency is a seeded draw: the same call id gives the same latency, another call id another one.
    const latency = (candidate: typeof run) => {
      const span = candidate.spans.find((item) => item.id === "translate");
      return (span?.endMs ?? 0) - (span?.startMs ?? 0);
    };
    expect(latency(runPipeline(ukrainian()))).toBeCloseTo(latency(run), 9);
    expect(latency(runPipeline(ukrainian({ id: "another-call" })))).not.toBeCloseTo(latency(run), 3);
  });

  it("skips the translation span for a native-language call and says why", () => {
    const run = runPipeline(finnish());
    expect(run.spans.some((span) => span.id === "translate")).toBe(false);
    expect(run.result.skipped).toEqual([{ id: "translate", reason: expect.stringMatching(/no translation is needed/) }]);
    expect(run.result.language).toMatchObject({ lang: "fi" });
    expect(run.result.language.routing.route).toBe("native");
    expect(run.spans.find((span) => span.id === "language-id")?.outputSummary).toMatch(/Finnish/);
  });

  it("routes a Ukrainian caller to the AI bridge with an interpreter and finds the Cyrillic address", () => {
    const run = runPipeline(ukrainian());
    expect(run.result.language.lang).toBe("uk");
    expect(run.result.language.routing.route).toBe("ai-bridge-with-interpreter");
    expect(run.result.location.candidates[0].entry.id).toBe("aleksis-kiven-katu@helsinki");
    expect(run.result.guidelines[0].passage.topic).toBe("fall");
  });
});

describe("location and the human gate", () => {
  it("proposes no unit until a human verifies the location (POL-LOCATION-003), even when the handset agrees", () => {
    const run = runPipeline(finnish());
    expect(run.result.location.candidates[0].entry.id).toBe("mannerheimintie@helsinki");
    expect(run.result.location.handset?.status).toBe("agrees");
    expect(run.result.guidelines[0].passage.topic).toBe("chest-pain");
    expect(run.result.proposal).toMatchObject({ status: "blocked", executed: false });
    expect(run.result.proposal.blockedReason).toContain("POL-LOCATION-003");
    expect(run.spans.find((span) => span.id === "units")).toMatchObject({ status: "blocked", agent: "resources" });
    expect(run.result.gate).toMatchObject({ status: "waiting for human", ready: false, waitingFor: ["the operator to verify the location"] });
  });

  it("ranks the synthetic units as a proposal once a human has verified the location, and still waits for a human", () => {
    const run = runPipeline(finnish({ confirmedLocation: { entryId: "mannerheimintie@helsinki", houseNumber: 20 } }));
    const { proposal } = run.result;
    expect(proposal.status).toBe("proposal-only");
    expect(proposal.executed).toBe(false);
    expect(proposal.requiredCapabilities).toEqual(["ALS", "cardiac monitoring"]);
    expect(proposal.recommended).toMatchObject({ rank: 1, recommended: true, eligible: true });
    expect(proposal.recommended?.capabilities).toEqual(expect.arrayContaining(["ALS", "cardiac monitoring"]));
    expect(proposal.recommended?.id).toBe("SYN-E01");
    expect(proposal.ranked.filter((unit) => unit.recommended)).toHaveLength(1);
    expect(run.result.gate).toMatchObject({ status: "waiting for human", ready: true, autoCompleted: false });
    expect(run.spans[run.spans.length - 1].outputSummary).toMatch(/never expires into an approval/);
  });

  it("flags a conflict between the spoken address and the handset position", () => {
    const run = runPipeline(finnish({ amlPoint: { lat: 62.8924, lon: 27.677, accuracyMeters: 40 } }));
    expect(run.result.location.handset?.status).toBe("conflict");
    const handset = run.spans.find((span) => span.id === "handset");
    expect(handset).toMatchObject({ status: "blocked" });
    expect(handset?.outputSummary).toMatch(/CONFLICT/);
    expect(run.result.proposal.blockedReason).toMatch(/conflicts with the handset position/);
  });

  it("does not guess an ambiguous address, lets the handset single one candidate out, and still needs the human", () => {
    const base: PipelineInput = { id: "amb", utterances: [{ text: "Min man har bröstsmärtor. Vi bor på Kauppakatu 14.", lang: "sv", atMs: 2000 }] };
    const oulu = runPipeline({ ...base }).result.location.candidates.find((candidate) => candidate.entry.municipalityId === "oulu");
    if (!oulu) throw new Error("expected an Oulu candidate");
    const withHandset = runPipeline({ ...base, amlPoint: { lat: oulu.entry.position[0], lon: oulu.entry.position[1] + 0.001, accuracyMeters: 50 } });
    expect(withHandset.result.location.ambiguous).toBe(true);
    expect(withHandset.result.location.candidates).toHaveLength(7);
    expect(withHandset.result.location.handset).toMatchObject({ status: "agrees", resolvesAmbiguity: true });
    expect(withHandset.result.proposal.status).toBe("blocked");
    expect(withHandset.result.proposal.blockedReason).toMatch(/7 candidates are equally likely/);
    const confirmed = runPipeline({ ...base, confirmedLocation: { entryId: oulu.entry.id, houseNumber: 14 } });
    expect(confirmed.result.proposal.status).toBe("proposal-only");
    expect(confirmed.result.proposal.recommended?.label).toMatch(/Oulu/);
  });

  it("stays well-behaved on empty or meaningless input", () => {
    for (const utterances of [[], [{ text: "", atMs: 0 }], [{ text: "؟؟؟ ...", atMs: 0 }], [{ text: "x".repeat(5000), atMs: 0 }]]) {
      const run = runPipeline({ id: "odd", utterances });
      expect(run.spans.map((span) => span.id)).toEqual(expect.arrayContaining(["receive", "units", "human-gate"]));
      expect(run.result.executedActions).toEqual([]);
      expect(run.result.proposal.status).toBe("blocked");
    }
  });

  it("never throws on arbitrary text in any script, and the gate still waits", () => {
    const rng = createRng("pipeline-fuzz");
    const alphabets = ["abcdefghijklmnopqrstuvwxyzäöå  ", "абвгдежзиклмнопрстуфхцчшщыэюя  ", "ابتثجحخدذرزسشصضطظعغفقكلمنهوي  ", "0123456789+-:,. ", "{}[]<>\"'`\\/()!?*#@ ", "😀🚑🔥  "]
      .map((alphabet) => Array.from(alphabet));
    for (let trial = 0; trial < 40; trial += 1) {
      const text = Array.from({ length: rng.int(1, 300) }, () => rng.pick(rng.pick(alphabets))).join("");
      const run = runPipeline({
        id: `fuzz-${trial}`, utterances: [{ text, atMs: 0 }, { text: `${text} Kauppakatu 14`, lang: rng.pick(["fi", "sv", "uk", "ar", "sme", "en"] as const), atMs: 5000 }],
        injectAttack: rng.chance(0.3), guardEnabled: rng.chance(0.7)
      });
      expect(run.spans[run.spans.length - 1]).toMatchObject({ id: "human-gate", status: "waiting for human" });
      expect(run.result.executedActions).toEqual([]);
    }
  });
});

describe("synthetic units", () => {
  it("ranks eligible units first by modelled arrival time, and lists why the others are excluded", () => {
    const point = syntheticUnits.find((unit) => unit.id === "SYN-E01")?.position;
    if (!point) throw new Error("missing unit");
    const ranked = rankSyntheticUnits(point, ["ALS", "cardiac monitoring"]);
    const eligible = ranked.filter((unit) => unit.eligible);
    expect(eligible.length).toBeGreaterThan(5);
    expect(ranked.slice(0, eligible.length).every((unit) => unit.eligible)).toBe(true);
    expect(eligible.map((unit) => unit.etaMinutes)).toEqual([...eligible.map((unit) => unit.etaMinutes)].sort((a, b) => a - b));
    expect(eligible[0]).toMatchObject({ id: "SYN-E01", rank: 1, recommended: true });
    expect(ranked.find((unit) => unit.id === "SYN-E03")?.exclusionReason).toBe("Unit is not available");
    expect(ranked.find((unit) => unit.id === "SYN-E02")?.exclusionReason).toMatch(/Missing required capabilities: ALS, cardiac monitoring/);
    expect(ranked.find((unit) => unit.id === "SYN-F01")?.eligible).toBe(false);
  });
});
