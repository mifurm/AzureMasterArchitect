import type {
  BedKind, SceneAnchor, SceneDefinition, SceneEvent, SoundKind, VocalClip, VoiceChannel
} from "./types.js";
import { voiceById } from "./catalogue.js";
import type { Utterance } from "./ssml.js";

/** What the operator is told they hear, for each kind of bed. The quiet ones (room tone, mains hum) are not announced. */
export const bedCaptions: Partial<Record<BedKind, string>> = {
  traffic: "Traffic noise",
  wind: "Wind on the microphone",
  crowd: "People talking nearby",
  engine: "Engine running",
  hazard: "Hazard lights ticking"
};

export const soundCaptions: Record<SoundKind, string> = {
  passby: "A vehicle passes",
  horn: "Car horn",
  siren: "Siren",
  crash: "Crash",
  thud: "A thud",
  glass: "Breaking glass",
  breath: "Heavy breathing",
  gasp: "A sharp breath",
  bell: "Tram bell",
  alarm: "Car alarm"
};

export const vocalCaptions: Record<VocalClip, string> = { scream: "Someone screams" };
export const bystanderCaption = "A bystander shouts";
export const sirenApproachingCaption = "Siren approaching";

export const environments = ["Home", "Indoors", "Street", "Roadside", "Railway station", "Vehicle"] as const;

/** A scream is a voice shouting a vowel: synthesised with a shouting voice, raised in pitch, and roughened when it is mixed. */
export const vocalClips: Record<VocalClip, Utterance> = {
  scream: { voice: voiceById("en-jenny"), text: "Aaaaaaaaaaaaaaaaaaaaaaah!!", role: "vocal", style: "shouting", pitchPercent: 45 }
};

const at = (line: string, offsetSec = 0): SceneAnchor => ({ line, at: "start", offsetSec });
const after = (line: string, offsetSec = 0): SceneAnchor => ({ line, at: "end", offsetSec });
const sound = (kind: SoundKind, when: SceneAnchor, db: number, more: Partial<Extract<SceneEvent, { type: "sound" }>> = {}): SceneEvent =>
  ({ type: "sound", kind, when, db, ...more });

type SceneEntry = SceneDefinition & { ecall?: Partial<Pick<SceneDefinition, "environment" | "profile" | "beds" | "events" | "tailSec">> };

const quietRoom = [{ kind: "room", db: -34 }, { kind: "hum", db: -40 }] as const;

/**
 * What each voiced call sounds like, by scenario. Levels are in dB relative to the caller's speech. A call that is not here
 * has no voice: the text and app contacts are written, not spoken.
 */
const scenes: Record<string, SceneEntry> = {
  "fi-chest-pain": {
    environment: "Home",
    caller: { gender: "female", baseIntensity: 0.45 },
    profile: "mobile",
    beds: [...quietRoom, { kind: "crowd", db: -38, intensity: 0.2 }],
    events: [
      sound("breath", after("fi-2", 0.3), -20, { durationSec: 4, intensity: 0.8 }),
      sound("breath", after("fi-4", 0.2), -22, { durationSec: 3, intensity: 0.7 })
    ],
    bystanders: [],
    lines: { "fi-2": { intensity: 0.55 }, "fi-4": { intensity: 0.4 }, "fi-5": { intensity: 0.35 } },
    tailSec: 4
  },
  "pl-chest-pain": {
    environment: "Home",
    caller: { gender: "female", baseIntensity: 0.5 },
    profile: "mobile",
    beds: [...quietRoom, { kind: "crowd", db: -36, intensity: 0.25 }],
    events: [sound("breath", after("pl-2", 0.4), -24, { durationSec: 4, intensity: 0.65, distance: 1 })],
    bystanders: [],
    lines: { "pl-2": { intensity: 0.6 }, "pl-4": { intensity: 0.45 }, "pl-5": { intensity: 0.4 } },
    tailSec: 4
  },
  "sv-fall": {
    environment: "Home",
    caller: { gender: "female", baseIntensity: 0.5 },
    profile: "mobile",
    beds: [...quietRoom],
    events: [sound("breath", after("sv-1", 0.5), -26, { durationSec: 4, intensity: 0.2, distance: 1 })],
    bystanders: [],
    lines: { "sv-1": { intensity: 0.55 }, "sv-3": { intensity: 0.45 }, "sv-4": { intensity: 0.4 } },
    tailSec: 4,
    ecall: {
      environment: "Vehicle",
      profile: "vehicle",
      beds: [
        { kind: "engine", db: -28, intensity: 0.3 },
        { kind: "hazard", db: -27 },
        { kind: "wind", db: -27, intensity: 0.4 },
        { kind: "traffic", db: -26, intensity: 0.4 }
      ],
      events: [sound("breath", after("sv-1", 0.5), -26, { durationSec: 4, intensity: 0.3 })]
    }
  },
  "ru-ambiguous-location": {
    environment: "Street",
    caller: { gender: "female", baseIntensity: 0.8 },
    profile: "weak",
    beds: [
      { kind: "traffic", db: -16, intensity: 0.75 },
      { kind: "wind", db: -24, intensity: 0.6 },
      { kind: "crowd", db: -30, intensity: 0.4 },
      { kind: "engine", db: -30, intensity: 0.3 }
    ],
    events: [
      sound("horn", { atSec: 0.8 }, -12, { variant: 1 }),
      sound("passby", { atSec: 2.5 }, -18),
      { type: "vocal", clip: "scream", when: { atSec: 3.8 }, db: 4, distance: 1 },
      sound("siren", { atSec: 4 }, -22, { distance: 2, motion: "approaching", durationSec: 10 })
    ],
    bystanders: [],
    lines: { "ru-1": { intensity: 0.85 } },
    tailSec: 9
  },
  "pl-ambiguous-location": {
    environment: "Railway station",
    caller: { gender: "female", baseIntensity: 0.65 },
    profile: "mobile",
    beds: [{ kind: "crowd", db: -20, intensity: 0.8 }, { kind: "traffic", db: -30, intensity: 0.3 }],
    events: [
      sound("horn", { atSec: 0.5 }, -16, { distance: 2, variant: 2 }),
      sound("passby", { atSec: 1 }, -18, { durationSec: 3.5 }),
      { type: "bystander", phrase: 0, when: after("pla-2", 0.8), db: -8, distance: 1 },
      { type: "bystander", phrase: 1, when: after("pla-2", 4.5), db: -9, distance: 1 }
    ],
    bystanders: [
      { text: "Czy ktoś jest lekarzem?", language: "Polish", voice: "pl-marek" },
      { text: "Zadzwońcie po karetkę!", language: "Polish", voice: "pl-zofia" }
    ],
    lines: { "pla-2": { intensity: 0.7 } },
    tailSec: 7
  },
  "fi-correction": {
    environment: "Indoors",
    caller: { gender: "female", baseIntensity: 0.25 },
    profile: "mobile",
    beds: [...quietRoom],
    events: [],
    bystanders: [],
    lines: { "fi-correction-1": { intensity: 0.25 }, "fi-correction-2": { intensity: 0.35 } },
    tailSec: 3
  },
  "pl-correction": {
    environment: "Indoors",
    caller: { gender: "female", baseIntensity: 0.25 },
    profile: "mobile",
    beds: [...quietRoom],
    events: [],
    bystanders: [],
    lines: { "pl-correction-1": { intensity: 0.25 }, "pl-correction-2": { intensity: 0.35 } },
    tailSec: 3
  },
  "en-road-accident": {
    environment: "Roadside",
    caller: { gender: "female", baseIntensity: 0.8 },
    profile: "weak",
    beds: [
      { kind: "traffic", db: -15, intensity: 0.85 },
      { kind: "wind", db: -22, intensity: 0.6 },
      { kind: "engine", db: -27, intensity: 0.3 },
      { kind: "hazard", db: -30 },
      { kind: "crowd", db: -27, intensity: 0.5, fromSec: 22 }
    ],
    events: [
      sound("horn", { atSec: 1 }, -11, { variant: 1 }),
      sound("passby", { atSec: 13.5 }, -17),
      sound("breath", after("en-acc-2", 0.2), -19, { durationSec: 2.5, intensity: 0.95 }),
      { type: "vocal", clip: "scream", when: at("en-acc-6", 5), db: 4, distance: 1 },
      { type: "bystander", phrase: 0, when: { atSec: 27.8 }, db: -8, distance: 1 },
      sound("thud", { atSec: 48 }, -16, { distance: 1 }),
      { type: "bystander", phrase: 1, when: at("en-acc-9", 1.5), db: -9, distance: 1 },
      sound("horn", { atSec: 58.5 }, -14, { distance: 2, variant: 0 }),
      sound("siren", at("en-acc-10", 3), -20, { distance: 2, motion: "approaching", durationSec: 14 })
    ],
    bystanders: [
      { text: "Somebody call an ambulance!", language: "English", voice: "en-jasper" },
      { text: "Don't move him! Stay back from the car!", language: "English", voice: "en-iris" }
    ],
    lines: {
      "en-acc-2": { intensity: 0.9, style: "fearful" },
      "en-acc-4": { intensity: 0.85, style: "fearful" },
      "en-acc-6": { intensity: 0.95, style: "fearful" },
      "en-acc-8": { intensity: 0.7, style: "fearful" },
      "en-acc-10": { intensity: 0.85, style: "fearful" }
    },
    tailSec: 9
  },
  "uk-road-accident": {
    environment: "Street",
    caller: { gender: "female", baseIntensity: 0.8 },
    profile: "weak",
    beds: [
      { kind: "traffic", db: -17, intensity: 0.7 },
      { kind: "wind", db: -26, intensity: 0.4 },
      { kind: "hazard", db: -31 },
      { kind: "crowd", db: -26, intensity: 0.6, fromSec: 20 }
    ],
    events: [
      sound("bell", { atSec: 0.4 }, -14, { variant: 1 }),
      sound("horn", { atSec: 12 }, -13, { variant: 0 }),
      sound("passby", { atSec: 16.5 }, -18),
      sound("breath", after("uk-acc-2", 0.2), -19, { durationSec: 2.5, intensity: 0.9 }),
      { type: "bystander", phrase: 0, when: { atSec: 29.2 }, db: -8, distance: 1 },
      { type: "vocal", clip: "scream", when: { atSec: 41 }, db: 3, distance: 1 },
      { type: "bystander", phrase: 1, when: at("uk-acc-7", 4), db: -9, distance: 1 },
      sound("siren", at("uk-acc-8", 4), -21, { distance: 2, motion: "approaching", durationSec: 14 })
    ],
    bystanders: [
      { text: "Викличте швидку!", language: "Ukrainian", voice: "en-ethan", pitchPercent: -5 },
      { text: "Не рухайте його! Не чіпайте його!", language: "Ukrainian", voice: "en-jasper" }
    ],
    lines: {
      "uk-acc-2": { intensity: 0.85 },
      "uk-acc-4": { intensity: 0.8 },
      "uk-acc-6": { intensity: 0.95 },
      "uk-acc-8": { intensity: 0.75 },
      "uk-acc-10": { intensity: 0.85 }
    },
    tailSec: 9
  }
};

/** The scene of a call as it reaches the centre, or nothing when the call is not spoken. */
export const sceneFor = (scenarioId: string, channel: VoiceChannel = "voice"): SceneDefinition | undefined => {
  const entry = scenes[scenarioId];
  if (!entry) return undefined;
  const { ecall, ...scene } = entry;
  return channel === "ecall" && ecall ? { ...scene, ...ecall } : scene;
};

export const voicedScenarioIds: readonly string[] = Object.keys(scenes);

/** Every spoken call as the centre receives it, so that a server can have them rendered before anyone answers. */
export const voicedCalls: readonly { scenarioId: string; channel: VoiceChannel }[] = Object.entries(scenes).flatMap(([scenarioId, entry]) => [
  { scenarioId, channel: "voice" as const },
  ...(entry.ecall ? [{ scenarioId, channel: "ecall" as const }] : [])
]);
