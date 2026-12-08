// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { Utterance } from "../../shared/voice/ssml.js";
import { sceneFor } from "../../shared/voice/scenes.js";
import { getScenario } from "../data/scenarios.js";
import { SAMPLE_RATE, decodeWav, peak, rms } from "./dsp/index.js";
import { callerSlice, renderCall, type ScriptLine } from "./render.js";

const linesOf = (scenarioId: string): ScriptLine[] =>
  (getScenario(scenarioId)?.steps.flatMap(step => step.transcript) ?? []).map(({ id, atSeconds, speaker, original, language }) => ({ id, atSeconds, speaker, original, language }));

/** A voice that is a tone as long as its words, a little higher for a woman, so a test can tell who spoke without a speech service. */
const heard: Utterance[] = [];
const speak = async (utterance: Utterance): Promise<Float32Array> => {
  heard.push(utterance);
  const samples = Math.max(2_400, Math.round(utterance.text.length * 0.07 * SAMPLE_RATE));
  const hertz = utterance.voice.gender === "female" ? 300 : 150;
  return Float32Array.from({ length: samples }, (_unused, index) => 0.3 * Math.sin(2 * Math.PI * hertz * index / SAMPLE_RATE));
};

const render = (scenarioId: string, quality: "clear" | "realistic" | "poor" = "realistic", lines = linesOf(scenarioId)) =>
  renderCall({ scenarioId, channel: "voice", quality, lines, scene: sceneFor(scenarioId)!, speak });

describe("rendering a call", () => {
  it("places each voice where the script has it, one after the other, and writes a 24 kHz file of exactly that length", async () => {
    const call = await render("fi-chest-pain");
    expect(call.lines.map(line => line.id)).toEqual(["fi-1", "fi-2", "fi-3", "fi-4", "fi-5", "fi-6"]);
    for (const [index, line] of call.lines.entries()) {
      const scripted = linesOf("fi-chest-pain")[index].atSeconds;
      expect(line.startSec, line.id).toBeGreaterThanOrEqual(scripted);
      expect(line.endSec).toBeGreaterThan(line.startSec);
      if (index > 0) expect(line.startSec).toBeGreaterThanOrEqual(call.lines[index - 1].endSec);
    }
    const { pcm, sampleRate } = decodeWav(call.wav);
    expect(sampleRate).toBe(SAMPLE_RATE);
    expect(pcm.length / SAMPLE_RATE).toBeCloseTo(call.durationSec, 1);
    expect(call.durationSec).toBeGreaterThan(call.lines.at(-1)!.endSec);
    expect(peak(pcm)).toBeLessThanOrEqual(0.9);
    expect(pcm.every(Number.isFinite)).toBe(true);
  });

  it("is the same call every time it is rendered, and a different one for a different line quality", async () => {
    const first = await render("ru-ambiguous-location");
    expect((await render("ru-ambiguous-location")).wav.equals(first.wav)).toBe(true);
    expect((await render("ru-ambiguous-location", "poor")).wav.equals(first.wav)).toBe(false);
    expect((await render("ru-ambiguous-location", "clear")).wav.equals(first.wav)).toBe(false);
  });

  it("holds back a voice that would talk over the one before it, and tells where the script was overrun", async () => {
    const lines = linesOf("fi-chest-pain").slice(0, 3).map((line, index) => ({ ...line, atSeconds: index, original: "Mannerheimintie kaksikymmentä Helsingissä, olen hereillä." }));
    const call = await render("fi-chest-pain", "clear", lines);
    expect(call.lines[1].startSec).toBeCloseTo(call.lines[0].endSec + 0.25, 3);
    expect(call.lines[2].startSec).toBeCloseTo(call.lines[1].endSec + 0.25, 3);
  });

  it("gives the operator and the caller different voices, and speaks in each line's own language", async () => {
    heard.length = 0;
    const call = await render("fi-chest-pain", "clear");
    expect(new Set(call.lines.filter(line => line.speaker === "Operator").map(line => line.voice))).toEqual(new Set(["fi-FI-Grant:MAI-Voice-2.1"]));
    expect(new Set(call.lines.filter(line => line.speaker === "Caller").map(line => line.voice))).toEqual(new Set(["fi-FI-Harper:MAI-Voice-2.1"]));
    expect(heard.every(item => item.voice.locale === "fi-FI")).toBe(true);
  });

  it("adds the surroundings, the sounds and the line to a realistic call and none of them to a clear one", async () => {
    heard.length = 0;
    const realistic = await render("ru-ambiguous-location");
    expect(realistic.cues.map(cue => cue.text)).toEqual(expect.arrayContaining(["Traffic noise", "Car horn", "Siren approaching", "Someone screams"]));
    expect(heard.some(item => item.role === "vocal")).toBe(true);
    heard.length = 0;
    const clear = await render("ru-ambiguous-location", "clear");
    expect(clear.cues).toEqual([]);
    expect(heard.some(item => item.role === "vocal")).toBe(false);
    expect(realistic.durationSec).toBeGreaterThan(clear.durationSec);
  });

  it("names the surroundings the operator can hear and leaves out those too quiet to make out", async () => {
    const home = (await render("fi-chest-pain")).cues.map(cue => cue.text);
    expect(home).toEqual(expect.arrayContaining(["Heavy breathing"]));
    expect(home).not.toContain("People talking nearby");
    const road = (await render("en-road-accident")).cues.map(cue => cue.text);
    expect(road).toEqual(expect.arrayContaining(["Traffic noise", "Engine running", "Hazard lights ticking", "People talking nearby", "Someone screams", "A bystander shouts"]));
  });

  it("speaks a bystander in the voice and language the scene names", async () => {
    heard.length = 0;
    await render("pl-ambiguous-location");
    const bystanders = heard.filter(item => item.role === "bystander");
    expect(bystanders.map(item => item.text)).toEqual(["Czy ktoś jest lekarzem?", "Zadzwońcie po karetkę!"]);
    expect(bystanders.map(item => item.voice.name)).toEqual(["pl-PL-MarekNeural", "pl-PL-ZofiaNeural"]);
  });

  it("leaves a line that no voice speaks out, and still renders the rest", async () => {
    const lines = [...linesOf("fi-chest-pain"), { id: "x-1", atSeconds: 40, speaker: "Caller" as const, original: "مرحبا", language: "Arabic" as const }];
    const call = await render("fi-chest-pain", "realistic", lines);
    expect(call.lines.map(line => line.id)).not.toContain("x-1");
    expect(call.lines).toHaveLength(6);
  });

  it("keeps the operator out of the caller's side of the line, which is what the recogniser is given", async () => {
    const call = await render("fi-chest-pain", "clear");
    const operator = call.lines.find(line => line.speaker === "Operator")!;
    const caller = call.lines.find(line => line.speaker === "Caller")!;
    const side = (from: number, to: number) => rms(call.callerBus, Math.round(from * SAMPLE_RATE), Math.round(to * SAMPLE_RATE));
    expect(side(operator.startSec + 0.2, operator.endSec - 0.2)).toBeLessThan(0.001);
    expect(side(caller.startSec + 0.2, caller.endSec - 0.2)).toBeGreaterThan(0.05);
    const slice = decodeWav(callerSlice(call.callerBus, caller.startSec, caller.endSec));
    expect(slice.sampleRate).toBe(16_000);
    expect(slice.pcm.length / 16_000).toBeCloseTo(caller.endSec - caller.startSec + 0.5, 1);
    const crowded = decodeWav(callerSlice(call.callerBus, caller.startSec, caller.endSec, { previousEnd: caller.startSec - 0.1, nextStart: caller.endSec + 0.1 }));
    expect(crowded.pcm.length / 16_000).toBeCloseTo(caller.endSec - caller.startSec + 0.1 + 0.08 + 0.02, 1);
  });
});
