import type { Language, TranscriptLine } from "../../shared/types.js";
import { castFor, speechLocale, voiceById } from "../../shared/voice/catalogue.js";
import type { Utterance } from "../../shared/voice/ssml.js";
import {
  bedCaptions, bystanderCaption, sirenApproachingCaption, soundCaptions, vocalCaptions, vocalClips
} from "../../shared/voice/scenes.js";
import type {
  LineProfile, LineTiming, SceneAnchor, SceneDefinition, SceneDistance, SoundCue, VoiceChannel, VoiceQuality
} from "../../shared/voice/types.js";
import {
  SAMPLE_RATE, applyDistance, applyPhoneLine, distort, duck, encodeWav, fade, limit, mixInto, normalizeRms,
  renderAmbience, resampleTo, rms, trimSilence,
  type BedSpec, type DistanceSpec, type EventSpec, type PhoneLineSpec
} from "./dsp/index.js";
import { mapLimit } from "./cache.js";

export interface ScriptLine {
  id: string;
  atSeconds: number;
  speaker: TranscriptLine["speaker"];
  original: string;
  language: Language;
}

export interface RenderRequest {
  scenarioId: string;
  channel: VoiceChannel;
  quality: VoiceQuality;
  lines: readonly ScriptLine[];
  scene: SceneDefinition;
  speak(utterance: Utterance): Promise<Float32Array>;
}

export interface RenderedCall {
  wav: Buffer;
  durationSec: number;
  environment: string;
  lines: LineTiming[];
  cues: SoundCue[];
  voices: string[];
  /** What reaches the operator from the caller's side: the voice, the surroundings and the line. */
  callerBus: Float32Array;
  /** The same caller's voice and nothing else, for hearing what the line did to it. */
  voiceBus: Float32Array;
}

/** Loudness of the speech while the call is built; everything else is set in dB against it. */
const speechRms = 0.1;
/** Loudness of the speech in the finished call, about -18 dBFS: loud enough at a comfortable volume, with room for a scream. */
const finishedSpeechRms = 0.126;
/** A bed below this level (dB against the speech) is a texture the operator cannot make out, so the strip does not name it. */
const quietestAnnouncedBedDb = -32;
/** Seconds between the end of one voice and the start of the next when the script would have them overlap. */
const turnGapSec = 0.25;
const maxCallSec = 180;
const parallelSpeech = 4;

const db = (value: number): number => 10 ** (value / 20);
const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

const seedOf = (text: string): number => {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
  return hash >>> 0;
};

const lineSpecs: Record<LineProfile, PhoneLineSpec> = {
  mobile: { bandHz: [300, 3400], compression: 0.5, saturation: 0.15, dropoutsPerMinute: 3, dropoutMs: [40, 110], stutter: false, hiss: 0.003, codecRate: null },
  weak: { bandHz: [320, 3300], compression: 0.65, saturation: 0.3, dropoutsPerMinute: 10, dropoutMs: [50, 170], stutter: true, hiss: 0.006, codecRate: 8000 },
  vehicle: { bandHz: [280, 3300], compression: 0.6, saturation: 0.25, dropoutsPerMinute: 6, dropoutMs: [40, 140], stutter: true, hiss: 0.005, codecRate: 8000 }
};

/** A poor line is the scene's line made worse: more breaks, more hiss, a narrower band, harder clipping and louder surroundings. */
const lineFor = (profile: LineProfile, quality: VoiceQuality): PhoneLineSpec => {
  const base = lineSpecs[profile];
  if (quality !== "poor") return base;
  return {
    ...base,
    bandHz: [Math.max(base.bandHz[0], 350), Math.min(base.bandHz[1], 3000)],
    saturation: Math.min(1, base.saturation + 0.15),
    dropoutsPerMinute: base.dropoutsPerMinute * 2.2,
    dropoutMs: [base.dropoutMs[0], base.dropoutMs[1] * 1.4],
    stutter: true,
    hiss: base.hiss * 1.8,
    codecRate: 8000
  };
};

const distances: Record<SceneDistance, DistanceSpec> = {
  0: { lowpassHz: 8000, gain: 1, reverb: 0.05 },
  1: { lowpassHz: 3200, gain: 0.8, reverb: 0.25 },
  2: { lowpassHz: 1800, gain: 0.6, reverb: 0.45 }
};

const defaultCueSec: Record<string, number> = { horn: 1.5, passby: 3, crash: 2, thud: 1.5, glass: 2, gasp: 1.2, bell: 2 };

const tidy = (pcm: Float32Array): Float32Array => trimSilence(pcm, -45, 40);

/** The server has one thread: between the stages of a render the event loop gets a turn, so a long call does not hold up everything else. */
const breathe = (): Promise<void> => new Promise(resolve => setImmediate(resolve));

interface Placed {
  line: ScriptLine;
  role: "operator" | "caller";
  intensity: number;
  voice: string;
  clip: Float32Array;
  startSec: number;
  endSec: number;
}

export const renderCall = async (request: RenderRequest): Promise<RenderedCall> => {
  const { scene, quality } = request;
  const clear = quality === "clear";
  const seed = seedOf(`${request.scenarioId}|${request.channel}|${quality}`);

  const prepared = request.lines.flatMap(line => {
    const role = line.speaker === "Caller" ? "caller" as const : "operator" as const;
    const voice = castFor(line.language, role, scene.caller.gender);
    if (!voice) return [];
    const direction = scene.lines[line.id];
    const intensity = direction?.intensity ?? (role === "caller" ? scene.caller.baseIntensity : 0.05);
    const utterance: Utterance = { voice, text: line.original, role, intensity, style: direction?.style };
    return [{ line, role, intensity, utterance }];
  });
  const ordered = [...prepared].sort((a, b) => a.line.atSeconds - b.line.atSeconds);

  const wanted = clear ? [] : scene.events.flatMap(event => event.type === "bystander" || event.type === "vocal" ? [event] : []);
  const bystanderUtterance = (phrase: number): Utterance | undefined => {
    const spoken = scene.bystanders[phrase];
    if (!spoken) return undefined;
    const voice = voiceById(spoken.voice);
    const locale = speechLocale[spoken.language];
    return { voice, text: spoken.text, role: "bystander", intensity: 0.7, pitchPercent: spoken.pitchPercent, textLocale: locale && locale !== voice.locale ? locale : undefined };
  };
  const extra = wanted.map(event => event.type === "vocal" ? vocalClips[event.clip] : bystanderUtterance(event.phrase));

  const spoken = await mapLimit([...ordered.map(item => item.utterance), ...extra.flatMap(item => item ? [item] : [])], parallelSpeech, item => request.speak(item));
  let next = ordered.length;
  const extraClips = extra.map(item => item ? spoken[next++] : undefined);

  let cursor = -turnGapSec;
  const placed: Placed[] = [];
  for (const [index, item] of ordered.entries()) {
    const base = tidy(spoken[index]);
    const voiced = clear || item.role === "operator" ? base : distort(base, 0.08 + 0.35 * item.intensity);
    const clip = fade(normalizeRms(voiced, item.role === "operator" ? speechRms * 0.95 : speechRms), 8, 25);
    const startSec = Math.max(item.line.atSeconds, cursor + turnGapSec);
    const endSec = startSec + clip.length / SAMPLE_RATE;
    cursor = endSec;
    placed.push({ line: item.line, role: item.role, intensity: item.intensity, voice: item.utterance.voice.name, clip, startSec, endSec });
    await breathe();
  }
  const byId = new Map(placed.map(item => [item.line.id, item]));

  const timeOf = (anchor: SceneAnchor): number | undefined => {
    if ("atSec" in anchor) return anchor.atSec;
    const target = byId.get(anchor.line);
    return target ? (anchor.at === "start" ? target.startSec : target.endSec) + (anchor.offsetSec ?? 0) : undefined;
  };

  const lastEnd = placed.reduce((end, item) => Math.max(end, item.endSec), 0);
  const events: EventSpec[] = [];
  const cues: SoundCue[] = [];
  let reach = lastEnd + (scene.tailSec ?? 4);
  if (!clear) {
    for (const event of scene.events) {
      const at = timeOf(event.when);
      if (at === undefined || at < 0) continue;
      if (event.type === "sound") {
        const length = event.durationSec ?? defaultCueSec[event.kind] ?? (event.kind === "alarm" ? 5 : event.kind === "breath" ? 4 : 8);
        events.push({
          kind: event.kind, atSec: at, level: clamp(speechRms * db(event.db) * 2.2, 0, 0.9), durationSec: event.durationSec,
          distance: event.distance, motion: event.motion, intensity: event.intensity, variant: event.variant
        });
        cues.push({ fromSec: at, toSec: at + length, text: event.kind === "siren" && event.motion === "approaching" ? sirenApproachingCaption : soundCaptions[event.kind] });
        reach = Math.max(reach, at + length + 1);
      } else {
        cues.push({ fromSec: at, toSec: at + 2.5, text: event.type === "vocal" ? vocalCaptions[event.clip] : bystanderCaption });
        reach = Math.max(reach, at + 3.5);
      }
    }
    for (const item of placed) {
      const earlier = placed.filter(other => other.endSec <= item.startSec).reduce((end, other) => Math.max(end, other.endSec), 0);
      if (item.role === "caller" && item.intensity >= 0.7 && item.startSec - 0.4 > earlier) {
        events.push({ kind: "gasp", atSec: item.startSec - 0.4, level: 0.06 + 0.08 * item.intensity, distance: 0, intensity: item.intensity });
      }
    }
  }
  const durationSec = Math.min(maxCallSec, Math.max(reach, lastEnd + 1)) + 0.5;
  const samples = Math.ceil(durationSec * SAMPLE_RATE);
  const sampleAt = (sec: number): number => Math.max(0, Math.round(sec * SAMPLE_RATE));

  const callerBus = new Float32Array(samples);
  const operatorBus = new Float32Array(samples);
  for (const item of placed) mixInto(item.role === "caller" ? callerBus : operatorBus, item.clip, sampleAt(item.startSec), 1);

  const voiceBus = callerBus.slice();
  let heard: Float32Array = callerBus;
  const farBus = new Float32Array(samples);
  if (!clear) {
    const beds: BedSpec[] = scene.beds.map(bed => ({
      kind: bed.kind, rms: speechRms * db(bed.db + (quality === "poor" ? 4 : 0)), fromSec: bed.fromSec ?? 0, toSec: bed.toSec ?? durationSec, intensity: bed.intensity
    }));
    for (const bed of scene.beds) {
      const caption = bedCaptions[bed.kind];
      if (caption && bed.db >= quietestAnnouncedBedDb) cues.push({ fromSec: bed.fromSec ?? 0, toSec: bed.toSec ?? durationSec, text: caption });
    }
    await breathe();
    const surroundings = duck(
      renderAmbience({ durationSec, beds, events, seed }),
      placed.filter(item => item.role === "caller").map(item => ({ fromSec: item.startSec - 0.05, toSec: item.endSec + 0.2 })),
      -4, 80, 300
    );
    mixInto(callerBus, surroundings, 0, 1);
    await breathe();

    const line = lineFor(scene.profile, quality);
    heard = applyPhoneLine(callerBus, line, seed);
    await breathe();

    // People and screams in the distance reach the microphone as well, but the line's gain control does not squeeze them the way
    // it squeezes the caller's voice: a scream has to stand out from the speech. Each takes the distance and a lighter line, and
    // is set to the level the scene gives it against the speech as it is finally heard, however the rest of the call is levelled.
    const farLine: PhoneLineSpec = { ...line, compression: 0.15, dropoutsPerMinute: 0, stutter: false, hiss: 0 };
    for (const [index, event] of wanted.entries()) {
      const pcm = extraClips[index];
      const at = timeOf(event.when);
      if (!pcm || at === undefined || at < 0) continue;
      const clip = event.type === "vocal"
        ? fade(distort(tidy(pcm).subarray(0, Math.round(2.4 * SAMPLE_RATE)), 0.45), 20, 300)
        : fade(distort(tidy(pcm), 0.2), 10, 60);
      const far = applyPhoneLine(applyDistance(clip, distances[event.distance ?? 1]), farLine, seed + index + 1);
      mixInto(farBus, normalizeRms(far, finishedSpeechRms * db(event.db)), sampleAt(at), 1);
      await breathe();
    }
  }

  await breathe();
  const mix = new Float32Array(samples);
  mixInto(mix, heard, 0, 1);
  mixInto(mix, operatorBus, 0, 1);
  // However the line and the surroundings have thinned the voice, the speech of every call is brought to the same loudness.
  let squares = 0;
  let counted = 0;
  for (const item of placed) {
    const from = sampleAt(item.startSec);
    const to = Math.min(samples, sampleAt(item.endSec));
    squares += rms(mix, from, to) ** 2 * (to - from);
    counted += to - from;
  }
  const gain = counted > 0 && squares > 0 ? clamp(finishedSpeechRms / Math.sqrt(squares / counted), 0.5, 4) : 1;
  const levelled = mix.map(value => value * gain);
  mixInto(levelled, farBus, 0, 1);
  const wav = encodeWav(fade(limit(levelled, 0.89), 20, 400), SAMPLE_RATE);
  const callerSide = heard.map(value => value * gain);
  mixInto(callerSide, farBus, 0, 1);

  return {
    wav,
    durationSec,
    environment: scene.environment,
    lines: placed.map(item => ({ id: item.line.id, speaker: item.line.speaker, startSec: item.startSec, endSec: item.endSec, voice: item.voice })),
    cues: clear ? [] : cues.sort((a, b) => a.fromSec - b.fromSec),
    voices: [...new Set(placed.map(item => item.voice))],
    callerBus: callerSide,
    voiceBus: voiceBus.map(value => value * gain)
  };
};

/**
 * The caller's line as the recogniser is given it: the caller side of the call around the line, 16 kHz, kept clear of the
 * caller's neighbouring lines so that the first or last word of another is not heard as part of this one.
 */
export const callerSlice = (callerBus: Float32Array, startSec: number, endSec: number, neighbours: { previousEnd?: number; nextStart?: number } = {}): Buffer => {
  const from = Math.max(0, Math.round(Math.max(startSec - 0.2, (neighbours.previousEnd ?? -Infinity) + 0.02) * SAMPLE_RATE));
  const to = Math.min(callerBus.length, Math.round(Math.min(endSec + 0.3, (neighbours.nextStart ?? Infinity) - 0.02) * SAMPLE_RATE));
  return encodeWav(resampleTo(callerBus.slice(from, Math.max(from, to)), SAMPLE_RATE, 16_000), 16_000);
};
