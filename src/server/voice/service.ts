import { recognitionLocale, speechModel, transcriptionModel } from "../../shared/voice/catalogue.js";
import { agreementOf } from "../../shared/voice/agreement.js";
import { buildSsml, type Utterance } from "../../shared/voice/ssml.js";
import { sceneFor, voicedCalls } from "../../shared/voice/scenes.js";
import type {
  CallManifest, CallRecognition, VoiceChannel, VoiceQuality, VoiceStatus
} from "../../shared/voice/types.js";
import { SimulationError } from "../domain/simulation.js";
import type { ResilientCaller } from "../resilience.js";
import { createByteCache, mapLimit } from "./cache.js";
import { SpeechHttpError, hashOf, type SpeechClient } from "./azure.js";
import { callerSlice, renderCall, type RenderedCall, type ScriptLine } from "./render.js";

export type PrepareResult =
  | { state: "ready"; manifest: CallManifest }
  | { state: "rendering" }
  | { state: "unknown" }
  | { state: "unavailable"; reason: string };

export interface VoiceService {
  status(): VoiceStatus;
  /** Starts rendering the call if it is not rendered yet; the answer says whether it is ready. Never waits. */
  prepare(scenarioId: string, quality: VoiceQuality, channel: VoiceChannel): PrepareResult;
  audio(renderId: string): Buffer | undefined;
  recognition(renderId: string): CallRecognition | undefined;
  /**
   * Renders the shift's calls one after another in the background, so that the first operator to answer hears them at once.
   * It takes one of the render slots, never both, and does nothing the second time or without speech.
   */
  warm(): void;
  /** Resolves when everything started so far, speech recognition included, has finished. For tests. */
  settled(): Promise<void>;
}

export interface VoiceServiceOptions {
  /** Nothing is spoken without a client: the service reports why and the calls stay silent. */
  client?: SpeechClient;
  unavailableReason?: string;
  scenarioLines(scenarioId: string): ScriptLine[] | undefined;
  breakers: { synthesis: ResilientCaller; transcription: ResilientCaller };
  limits?: { speechCacheBytes?: number; callCacheBytes?: number; concurrentRenders?: number; queuedRenders?: number; freshSpeechPerMinute?: number };
}

interface Entry {
  key: string;
  manifest: CallManifest;
  wav: Buffer;
  recognition: CallRecognition;
}

const toInt16 = (pcm: Float32Array): Int16Array => {
  const out = new Int16Array(pcm.length);
  for (let index = 0; index < pcm.length; index += 1) out[index] = Math.max(-32768, Math.min(32767, Math.round(pcm[index] * 32768)));
  return out;
};
const toFloat = (pcm: Int16Array): Float32Array => {
  const out = new Float32Array(pcm.length);
  for (let index = 0; index < pcm.length; index += 1) out[index] = pcm[index] / 32768;
  return out;
};

/** A client error will not be fixed by trying again; a rate limit or a server error may be. */
const isRetryable = (error: unknown): boolean =>
  !(error instanceof SpeechHttpError && error.status >= 400 && error.status < 500 && error.status !== 429);
export const speechCallerDefaults = { timeoutMs: 25_000, retries: 1, backoffMs: 400, breakerThreshold: 4, breakerCooldownMs: 30_000, isRetryable } as const;

const failureMemoryMs = 30_000;

export const createVoiceService = (options: VoiceServiceOptions): VoiceService => {
  const { client, breakers } = options;
  const limits = {
    speechCacheBytes: 64 * 1024 * 1024, callCacheBytes: 64 * 1024 * 1024, concurrentRenders: 2, queuedRenders: 6, freshSpeechPerMinute: 150,
    ...options.limits
  };
  const speech = createByteCache<Int16Array>(limits.speechCacheBytes, pcm => pcm.byteLength);
  const calls = createByteCache<Entry>(limits.callCacheBytes, entry => entry.wav.length);
  const renderIdOf = new Map<string, string>();
  const rendering = new Map<string, Promise<void>>();
  const synthesising = new Map<string, Promise<Int16Array>>();
  const failures = new Map<string, { at: number; reason: string }>();
  const recognising = new Set<Promise<void>>();
  const freshSpeech: number[] = [];
  let active = 0;
  const waiting: (() => void)[] = [];

  const allowFreshSpeech = (): boolean => {
    const now = Date.now();
    while (freshSpeech.length && now - freshSpeech[0] > 60_000) freshSpeech.shift();
    if (freshSpeech.length >= limits.freshSpeechPerMinute) return false;
    freshSpeech.push(now);
    return true;
  };

  const speak = async (utterance: Utterance): Promise<Float32Array> => {
    if (!client) throw new SimulationError("Voice is not available.", 503);
    const ssml = buildSsml(utterance);
    const key = hashOf(ssml);
    const known = speech.get(key);
    if (known) return toFloat(known);
    let pending = synthesising.get(key);
    if (!pending) {
      if (!allowFreshSpeech()) throw new SimulationError("Too much speech is being synthesised. Try again shortly.", 429);
      pending = breakers.synthesis.run(() => client.synthesize(ssml), speechCallerDefaults).then(pcm => {
        const small = toInt16(pcm);
        speech.set(key, small);
        return small;
      });
      synthesising.set(key, pending);
      const forget = () => { synthesising.delete(key); };
      pending.then(forget, forget);
    }
    return toFloat(await pending);
  };

  const slot = async (): Promise<void> => {
    if (active < limits.concurrentRenders) { active += 1; return; }
    await new Promise<void>(resolve => waiting.push(resolve));
  };
  const release = () => {
    const next = waiting.shift();
    if (next) next();
    else active -= 1;
  };

  const recognise = async (entry: Entry, rendered: RenderedCall, lines: readonly ScriptLine[]): Promise<void> => {
    const references = new Map(lines.map(line => [line.id, line]));
    if (!client) return;
    // A clear call has nothing between the voice and the recogniser, so there is nothing to compare.
    if (entry.manifest.quality === "clear") {
      entry.recognition = { renderId: entry.manifest.renderId, state: "ready", model: transcriptionModel, lines: [] };
      entry.manifest.recognition.state = "ready";
      return;
    }
    let model = transcriptionModel;
    const spoken = rendered.lines.filter(line => line.speaker === "Caller");
    const results = await mapLimit(spoken, 3, async (line, index) => {
      const reference = references.get(line.id);
      const locale = reference && recognitionLocale[reference.language];
      if (!reference || !locale) return undefined;
      const neighbours = { previousEnd: spoken[index - 1]?.endSec, nextStart: spoken[index + 1]?.startSec };
      const read = (bus: Float32Array) => breakers.transcription.run(
        () => client.transcribe(callerSlice(bus, line.startSec, line.endSec, neighbours), locale, transcriptionModel), speechCallerDefaults
      );
      try {
        // The same recogniser reads the caller's voice twice, clear and as it comes through the line, so that what is
        // compared is what the line did to it and not how a number or a name happens to be written.
        const [clear, heard] = await Promise.all([read(rendered.voiceBus), read(rendered.callerBus)]);
        model = heard.model;
        return { id: line.id, heard: heard.text, agreement: agreementOf(clear.text.trim() || reference.original, heard.text) };
      } catch (error) {
        console.error(`Speech recognition of ${entry.key} ${line.id} failed.`, error instanceof Error ? error.message : error);
        return undefined;
      }
    });
    const recognised = results.flatMap(result => result ? [result] : []);
    entry.recognition = { renderId: entry.manifest.renderId, state: recognised.length ? "ready" : "unavailable", model, lines: recognised };
    entry.manifest.recognition.state = entry.recognition.state;
  };

  const render = async (key: string, scenarioId: string, quality: VoiceQuality, channel: VoiceChannel, lines: ScriptLine[]): Promise<void> => {
    await slot();
    try {
      const scene = sceneFor(scenarioId, channel);
      if (!scene) return;
      const started = Date.now();
      const rendered = await renderCall({ scenarioId, channel, quality, lines, scene, speak });
      const renderId = hashOf(rendered.wav).slice(0, 32);
      const manifest: CallManifest = {
        scenarioId, quality, channel, renderId, audioUrl: `/api/voice/audio/${renderId}.wav`, durationSec: rendered.durationSec,
        sampleRate: 24_000, environment: rendered.environment, lines: rendered.lines, cues: rendered.cues,
        models: { speech: [speechModel, ...rendered.voices.some(name => !name.includes("MAI-Voice")) ? ["Azure neural voices"] : []], transcription: transcriptionModel },
        recognition: { state: "pending", url: `/api/voice/recognition/${renderId}` }
      };
      const entry: Entry = { key, manifest, wav: rendered.wav, recognition: { renderId, state: "pending", model: transcriptionModel, lines: [] } };
      calls.set(renderId, entry);
      renderIdOf.set(key, renderId);
      failures.delete(key);
      console.log(`Voice: rendered ${key} in ${Date.now() - started} ms (${Math.round(rendered.wav.length / 1024)} KiB).`);
      const work = recognise(entry, rendered, lines).catch((error: unknown) => {
        console.error("Speech recognition of a rendered call failed.", error);
        entry.recognition = { ...entry.recognition, state: "unavailable" };
        entry.manifest.recognition.state = "unavailable";
      }).finally(() => { recognising.delete(work); });
      recognising.add(work);
    } catch (error) {
      failures.set(key, { at: Date.now(), reason: error instanceof SimulationError ? error.message : "The call could not be rendered." });
      console.error(`Voice: rendering ${key} failed.`, error instanceof Error ? error.message : error);
    } finally {
      release();
    }
  };

  let warming: Promise<void> | undefined;

  const find = (key: string): Entry | undefined => {
    const renderId = renderIdOf.get(key);
    const entry = renderId ? calls.get(renderId) : undefined;
    if (renderId && !entry) renderIdOf.delete(key);
    return entry;
  };

  const service: VoiceService = {
    status: () => {
      const open = breakers.synthesis.snapshot().state === "open";
      return {
        available: Boolean(client) && !open,
        ...(!client ? { reason: options.unavailableReason ?? "Azure AI Speech is not configured." } : open ? { reason: "Azure AI Speech is temporarily unavailable." } : {}),
        models: { speech: speechModel, transcription: transcriptionModel }
      };
    },

    prepare: (scenarioId, quality, channel) => {
      if (!client) return { state: "unavailable", reason: options.unavailableReason ?? "Azure AI Speech is not configured." };
      const lines = options.scenarioLines(scenarioId);
      if (!lines || !sceneFor(scenarioId, channel)) return { state: "unknown" };
      const key = `${scenarioId}|${quality}|${channel}`;
      const ready = find(key);
      if (ready) return { state: "ready", manifest: ready.manifest };
      if (rendering.has(key)) return { state: "rendering" };
      const failed = failures.get(key);
      if (failed && Date.now() - failed.at < failureMemoryMs) return { state: "unavailable", reason: failed.reason };
      if (waiting.length >= limits.queuedRenders) return { state: "unavailable", reason: "Too many calls are being prepared. Try again shortly." };
      const work = render(key, scenarioId, quality, channel, lines).finally(() => { rendering.delete(key); });
      rendering.set(key, work);
      return { state: "rendering" };
    },

    audio: renderId => calls.get(renderId)?.wav,
    recognition: renderId => calls.get(renderId)?.recognition,

    warm: () => {
      if (!client || warming) return;
      warming = (async () => {
        const started = Date.now();
        for (const { scenarioId, channel } of voicedCalls) {
          try {
            if (service.prepare(scenarioId, "realistic", channel).state === "rendering") await rendering.get(`${scenarioId}|realistic|${channel}`);
          } catch (error) {
            console.error(`Voice: warming ${scenarioId} failed.`, error instanceof Error ? error.message : error);
          }
        }
        console.log(`Voice: warmed ${voicedCalls.length} calls in ${Math.round((Date.now() - started) / 1000)} s.`);
      })();
    },

    settled: async () => {
      await warming;
      while (rendering.size || recognising.size) await Promise.all([...rendering.values(), ...recognising]);
    }
  };
  return service;
};
