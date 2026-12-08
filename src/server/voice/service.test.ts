// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { voicedCalls } from "../../shared/voice/scenes.js";
import { createResilientCaller } from "../resilience.js";
import { getScenario } from "../data/scenarios.js";
import { SAMPLE_RATE, decodeWav } from "./dsp/index.js";
import { SpeechHttpError, type SpeechClient } from "./azure.js";
import type { ScriptLine } from "./render.js";
import { createVoiceService, type PrepareResult, type VoiceService } from "./service.js";

const scenarioLines = (id: string): ScriptLine[] | undefined =>
  getScenario(id)?.steps.flatMap(step => step.transcript).map(({ id: lineId, atSeconds, speaker, original, language }) => ({ id: lineId, atSeconds, speaker, original, language }));

/** The recogniser reads a line twice, clear and then through the line; here the second reading drops two words of four. */
const client = (overrides: Partial<SpeechClient> = {}) => {
  let readings = 0;
  const speech: SpeechClient = {
    synthesize: vi.fn(async (ssml: string) => new Float32Array(Math.max(4_800, ssml.length * 20)).fill(0.2)),
    transcribe: vi.fn(async (_wav: Buffer, _locale: string, model: string) => ({ text: readings++ % 2 === 0 ? "kovasti ja minun vaikea" : "kovasti vaikea", model })),
    ...overrides
  };
  return speech;
};

const service = (speech: SpeechClient | undefined, limits: Parameters<typeof createVoiceService>[0]["limits"] = {}) =>
  createVoiceService({
    client: speech,
    scenarioLines,
    breakers: { synthesis: createResilientCaller("test-voice", { retries: 0 }), transcription: createResilientCaller("test-transcribe", { retries: 0 }) },
    limits
  });

const ready = (result: PrepareResult) => {
  if (result.state !== "ready") throw new Error(`Expected a ready call, got ${result.state}`);
  return result.manifest;
};

describe("the voice service", () => {
  it("starts rendering without waiting, and then answers with a manifest whose audio and recognition it serves", async () => {
    const voice = service(client());
    expect(voice.prepare("fi-chest-pain", "realistic", "voice")).toEqual({ state: "rendering" });
    expect(voice.prepare("fi-chest-pain", "realistic", "voice")).toEqual({ state: "rendering" });
    await voice.settled();
    const manifest = ready(voice.prepare("fi-chest-pain", "realistic", "voice"));
    expect(manifest).toMatchObject({ scenarioId: "fi-chest-pain", quality: "realistic", channel: "voice", sampleRate: SAMPLE_RATE, environment: "Home" });
    expect(manifest.renderId).toMatch(/^[a-f0-9]{32}$/);
    expect(manifest.audioUrl).toBe(`/api/voice/audio/${manifest.renderId}.wav`);
    expect(manifest.models.transcription).toBe("MAI-Transcribe-2.5");
    expect(manifest.lines).toHaveLength(6);
    const wav = voice.audio(manifest.renderId)!;
    expect(decodeWav(wav).sampleRate).toBe(SAMPLE_RATE);
    const recognition = voice.recognition(manifest.renderId)!;
    expect(recognition.state).toBe("ready");
    expect(recognition.lines.map(line => line.id)).toEqual(["fi-2", "fi-4", "fi-5"]);
    expect(recognition.lines[0]).toMatchObject({ heard: "kovasti vaikea", agreement: 0.5 });
    expect(manifest.recognition.state).toBe("ready");
  });

  it("has nothing to compare for a clear call, and says so without asking the recogniser", async () => {
    const speech = client();
    const voice = service(speech);
    voice.prepare("fi-chest-pain", "clear", "voice");
    await voice.settled();
    const manifest = ready(voice.prepare("fi-chest-pain", "clear", "voice"));
    expect(voice.recognition(manifest.renderId)).toMatchObject({ state: "ready", lines: [] });
    expect(speech.transcribe).not.toHaveBeenCalled();
  });

  it("asks for each distinct line once, however many qualities and callers want it", async () => {
    const speech = client();
    const voice = service(speech);
    voice.prepare("fi-chest-pain", "realistic", "voice");
    voice.prepare("fi-chest-pain", "poor", "voice");
    await voice.settled();
    const lineRequests = (speech.synthesize as ReturnType<typeof vi.fn>).mock.calls.length;
    expect(lineRequests).toBeGreaterThan(0);
    voice.prepare("fi-chest-pain", "clear", "voice");
    await voice.settled();
    expect((speech.synthesize as ReturnType<typeof vi.fn>).mock.calls.length).toBeLessThanOrEqual(lineRequests);
    expect(ready(voice.prepare("fi-chest-pain", "poor", "voice")).renderId).not.toBe(ready(voice.prepare("fi-chest-pain", "realistic", "voice")).renderId);
  });

  it("knows which calls have a voice and when there is no speech to give it", () => {
    expect(service(client()).prepare("en-non-urgent", "realistic", "voice")).toEqual({ state: "unknown" });
    expect(service(client()).prepare("no-such-call", "realistic", "voice")).toEqual({ state: "unknown" });
    const silent = createVoiceService({
      scenarioLines, unavailableReason: "Azure AI Speech is not configured.",
      breakers: { synthesis: createResilientCaller("a"), transcription: createResilientCaller("b") }
    });
    expect(silent.prepare("fi-chest-pain", "realistic", "voice")).toEqual({ state: "unavailable", reason: "Azure AI Speech is not configured." });
    expect(silent.status()).toMatchObject({ available: false, reason: "Azure AI Speech is not configured." });
    expect(service(client()).status()).toMatchObject({ available: true, models: { speech: "MAI-Voice-2.1", transcription: "MAI-Transcribe-2.5" } });
  });

  it("remembers that a call could not be rendered, instead of asking the speech service again at once", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const speech = client({ synthesize: vi.fn(async () => { throw new SpeechHttpError(400, "refused"); }) });
    const voice = service(speech);
    voice.prepare("fi-chest-pain", "realistic", "voice");
    await voice.settled();
    const asked = (speech.synthesize as ReturnType<typeof vi.fn>).mock.calls.length;
    expect(voice.prepare("fi-chest-pain", "realistic", "voice")).toMatchObject({ state: "unavailable" });
    expect((speech.synthesize as ReturnType<typeof vi.fn>).mock.calls.length).toBe(asked);
    vi.restoreAllMocks();
  });

  it("serves the call without its recognition when the recogniser fails, and says so", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const voice = service(client({ transcribe: vi.fn(async () => { throw new SpeechHttpError(503, "busy"); }) }));
    voice.prepare("fi-chest-pain", "realistic", "voice");
    await voice.settled();
    const manifest = ready(voice.prepare("fi-chest-pain", "realistic", "voice"));
    expect(voice.audio(manifest.renderId)).toBeDefined();
    expect(voice.recognition(manifest.renderId)).toMatchObject({ state: "unavailable", lines: [] });
    expect(manifest.recognition.state).toBe("unavailable");
    vi.restoreAllMocks();
  });

  it("stops asking the speech service for new speech when too much is wanted at once", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const speech = client();
    const voice = service(speech, { freshSpeechPerMinute: 2 });
    voice.prepare("fi-chest-pain", "realistic", "voice");
    await voice.settled();
    expect((speech.synthesize as ReturnType<typeof vi.fn>).mock.calls.length).toBe(2);
    expect(voice.prepare("fi-chest-pain", "realistic", "voice")).toMatchObject({ state: "unavailable" });
    vi.restoreAllMocks();
  });

  it("warms every call of the shift once, one at a time, and leaves a render slot free for whoever asks meanwhile", async () => {
    const speech = client();
    const voice = service(speech);
    voice.warm();
    voice.warm();
    expect(voice.prepare("fi-chest-pain", "realistic", "voice")).toEqual({ state: "rendering" });
    await voice.settled();
    for (const { scenarioId, channel } of voicedCalls) expect(voice.prepare(scenarioId, "realistic", channel).state, `${scenarioId} ${channel}`).toBe("ready");
    const asked = (speech.synthesize as ReturnType<typeof vi.fn>).mock.calls.length;
    voice.warm();
    await voice.settled();
    expect((speech.synthesize as ReturnType<typeof vi.fn>).mock.calls.length).toBe(asked);
  }, 30_000);

  it("does not warm anything without speech, and carries on past a call that cannot be rendered", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const silent = createVoiceService({
      scenarioLines, breakers: { synthesis: createResilientCaller("a"), transcription: createResilientCaller("b") }
    });
    silent.warm();
    await silent.settled();
    let first = true;
    const speech = client({ synthesize: vi.fn(async (ssml: string) => {
      if (first) { first = false; throw new SpeechHttpError(400, "refused"); }
      return new Float32Array(Math.max(4_800, ssml.length * 20)).fill(0.2);
    }) });
    const voice = service(speech);
    voice.warm();
    await voice.settled();
    expect(voicedCalls.filter(({ scenarioId, channel }) => voice.prepare(scenarioId, "realistic", channel).state === "ready").length).toBeGreaterThan(voicedCalls.length - 2);
    vi.restoreAllMocks();
  }, 30_000);

  it("forgets the oldest renders when the cache is full, so the audio of an evicted call is gone", async () => {
    const voice: VoiceService = service(client(), { callCacheBytes: 1 });
    voice.prepare("fi-chest-pain", "realistic", "voice");
    await voice.settled();
    const first = ready(voice.prepare("fi-chest-pain", "realistic", "voice"));
    voice.prepare("pl-chest-pain", "realistic", "voice");
    await voice.settled();
    expect(voice.audio(first.renderId)).toBeUndefined();
    expect(voice.prepare("fi-chest-pain", "realistic", "voice").state).toBe("rendering");
    await voice.settled();
  });
});
