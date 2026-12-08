export type Pcm = Float32Array;

export const SAMPLE_RATE = 24_000;

export type BedKind = "traffic" | "wind" | "crowd" | "engine" | "hum" | "hazard" | "room";

export interface BedSpec {
  kind: BedKind;
  /** Linear RMS of the bed over its whole span, fades included. The hazard relay is impulsive: its peaks sit about 35 dB above this. */
  rms: number;
  fromSec: number;
  toSec: number;
  /** Fade in and fade out length, default 1.5 s. */
  fadeSec?: number;
  /** 0..1, default 0.5. */
  intensity?: number;
}

export type EventKind =
  | "passby" | "horn" | "siren" | "crash" | "thud" | "glass" | "breath" | "gasp" | "bell" | "alarm";

export interface EventSpec {
  kind: EventKind;
  atSec: number;
  /** Linear peak 0..1 before the distance treatment. */
  level: number;
  durationSec?: number;
  /** 0 near, 1 mid, 2 far; default 1. */
  distance?: 0 | 1 | 2;
  motion?: "approaching" | "receding" | "steady";
  /** 0..1, default 0.5. */
  intensity?: number;
  /** Integer that selects a deterministic variation of the sound. */
  variant?: number;
}

export interface AmbienceSpec {
  durationSec: number;
  beds: BedSpec[];
  events: EventSpec[];
  seed: number;
  sampleRate?: number;
}

export interface PhoneLineSpec {
  bandHz: [number, number];
  /** 0..1, compressor ratio from 2 to 8. */
  compression: number;
  /** 0..1 */
  saturation: number;
  dropoutsPerMinute: number;
  dropoutMs: [number, number];
  stutter: boolean;
  /** Linear RMS of the line noise. */
  hiss: number;
  /** Narrowband codec rate such as 8000, or null for none. */
  codecRate: number | null;
}

export interface DistanceSpec {
  lowpassHz: number;
  gain: number;
  /** 0..1 */
  reverb: number;
}
