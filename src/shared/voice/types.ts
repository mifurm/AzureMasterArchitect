import type { Language } from "../types.js";

/** Clear: the two voices and nothing else. Realistic: the scene's line and surroundings. Poor: the same, worse. */
export type VoiceQuality = "clear" | "realistic" | "poor";
export const voiceQualities: readonly VoiceQuality[] = ["clear", "realistic", "poor"];

/** A call reaches the centre as a voice call or as a vehicle's eCall; both are heard, from different places. */
export type VoiceChannel = "voice" | "ecall";

export type VoiceEngine = "MAI-Voice-2.1" | "neural";

export interface VoiceProfile {
  id: string;
  /** The name the speech service takes in SSML, for example `fi-FI-Harper:MAI-Voice-2.1`. */
  name: string;
  locale: string;
  engine: VoiceEngine;
  gender: "female" | "male";
  /** The express-as styles the voice accepts. The service answers 400 to any other, so no other is ever sent. */
  styles: readonly string[];
}

export type BedKind = "traffic" | "wind" | "crowd" | "engine" | "hum" | "hazard" | "room";
export type SoundKind = "passby" | "horn" | "siren" | "crash" | "thud" | "glass" | "breath" | "gasp" | "bell" | "alarm";
/** Sounds made by a voice: they are synthesised speech, not signal processing. */
export type VocalClip = "scream";

/** Where a sound happens: at a second of the script, or at the start or end of one of its lines. */
export type SceneAnchor = { atSec: number } | { line: string; at: "start" | "end"; offsetSec?: number };

export type SceneDistance = 0 | 1 | 2;

export interface SceneBed {
  kind: BedKind;
  /** Level in dB relative to the loudness of the caller's speech. */
  db: number;
  fromSec?: number;
  toSec?: number;
  intensity?: number;
}

export type SceneEvent =
  | { type: "sound"; kind: SoundKind; when: SceneAnchor; db: number; distance?: SceneDistance; motion?: "approaching" | "receding" | "steady"; durationSec?: number; intensity?: number; variant?: number }
  | { type: "vocal"; clip: VocalClip; when: SceneAnchor; db: number; distance?: SceneDistance }
  | { type: "bystander"; phrase: number; when: SceneAnchor; db: number; distance?: SceneDistance };

export interface BystanderPhrase {
  text: string;
  language: Language;
  /** A key of the voice catalogue. */
  voice: string;
  /** Pitch change in percent, so one voice can be two people. */
  pitchPercent?: number;
}

export interface LineDirection {
  /** How strained the delivery is: 0 calm, 1 beside themselves. */
  intensity: number;
  /** The express-as style asked for, used only when the voice has it. */
  style?: string;
}

/** How the caller's telephone line behaves: a good mobile connection, a weak one, or a car's built-in modem. */
export type LineProfile = "mobile" | "weak" | "vehicle";

export interface SceneDefinition {
  /** What the caller is surrounded by, shown to the operator. */
  environment: string;
  caller: { gender: "female" | "male"; baseIntensity: number };
  profile: LineProfile;
  beds: SceneBed[];
  events: SceneEvent[];
  bystanders: BystanderPhrase[];
  /** Directions by line id. An operator line is calm and a caller line takes the caller's base intensity unless listed. */
  lines: Record<string, LineDirection>;
  /** Seconds of the call's own sounds after the last word. */
  tailSec?: number;
}

/** What the operator is told they hear while a sound lasts. */
export interface SoundCue {
  fromSec: number;
  toSec: number;
  /** An English caption; the interface translates it. */
  text: string;
}

export interface LineTiming {
  id: string;
  speaker: "Caller" | "Operator" | "Automated service";
  /** When the voice begins and ends in the audio. The line's own `atSeconds` is where the script wanted it. */
  startSec: number;
  endSec: number;
  voice: string;
}

export type RecognitionState = "pending" | "ready" | "unavailable";

export interface CallManifest {
  scenarioId: string;
  quality: VoiceQuality;
  channel: VoiceChannel;
  /** A hash of the audio; the audio's address contains it, so an address never changes what it serves. */
  renderId: string;
  audioUrl: string;
  durationSec: number;
  sampleRate: number;
  environment: string;
  lines: LineTiming[];
  cues: SoundCue[];
  models: { speech: string[]; transcription: string };
  recognition: { state: RecognitionState; url: string };
}

export interface LineRecognition {
  id: string;
  /** What the recogniser wrote down for the caller's line as it comes through the line and the surroundings. */
  heard: string;
  /** 0 to 1: how much of what the same recogniser wrote for the same voice on a clear line it still wrote. */
  agreement: number;
}

export interface CallRecognition {
  renderId: string;
  state: RecognitionState;
  model: string;
  lines: LineRecognition[];
}

export interface VoiceStatus {
  available: boolean;
  /** Why it is not available, in words for the operator's screen. */
  reason?: string;
  models: { speech: string; transcription: string };
}

export interface CallPreparing {
  state: "rendering";
  retryAfterSec: number;
}
