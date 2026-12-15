import { actual2025, actualH12026, sources } from "../core/baseline.js";
import type { SourceRef } from "../core/provenance.js";
import { normalDay, type Scenario } from "../capacity/queue-sim.js";
import type { ArchetypeId, DefenceSet, Wave } from "./types.js";

const none: DefenceSet = { callIn: false, assist: false, signatureLane: false, unlocatableLane: false, throttle: false };

export type RungId = "r0" | "r1" | "r2" | "r3" | "r4" | "r5";

/** One rung of the defence ladder. Each rung adds one measure to the rung before it. */
export interface Rung {
  id: RungId;
  label: string;
  adds: string;
  /** Who decides, which is never the AI alone. */
  decidedBy: string;
  /** Who the measure can hurt: the price, stated before the benefit. */
  canHurt: string;
  defences: DefenceSet;
}

/**
 * The ladder, ordered by the risk to genuine callers: capacity first, because it hurts nobody, lanes last, because a lane
 * cannot help one caller without delaying another.
 */
export const rungs: readonly Rung[] = [
  {
    id: "r0", label: "No extra defence", defences: none,
    adds: "Nothing beyond the network's own overflow to another centre after ten seconds.",
    decidedBy: "No one: calls are taken in the order they arrive.",
    canHurt: "Everybody equally. Nothing is sorted."
  },
  {
    id: "r1", label: "Surge call-in", defences: { ...none, callIn: true },
    adds: "Off-duty staff are called in once the duty manager has noticed that too few calls are being answered within 30 seconds.",
    decidedBy: "The duty manager.",
    canHurt: "Nobody. It is capacity, and it takes time to arrive."
  },
  {
    id: "r2", label: "AI assist and campaign detection", defences: { ...none, callIn: true, assist: true },
    adds: "A detector finds the campaign from call metadata alone. A flagged call is still answered by a person, who confirms and releases it: a silent or looped call then costs seconds instead of a minute, and a convincing hoax only a little less than before, because a person still has to judge it.",
    decidedBy: "The operator, call by call.",
    canHurt: "A genuine caller who cannot speak and is released by mistake (automation bias). The lab counts them."
  },
  {
    id: "r3", label: "Campaign lane", defences: { ...none, callIn: true, assist: true, signatureLane: true },
    adds: "Calls that carry the detected signature wait behind the rest, with a guaranteed share of service. The lane expires when the campaign goes quiet.",
    decidedBy: "A supervisor approves it after reading the campaign card.",
    canHurt: "Genuine callers who come from the same origin as the campaign (the same carrier or number range), however few or many they are."
  },
  {
    id: "r4", label: "Located-first lane", defences: { ...none, callIn: true, assist: true, signatureLane: true, unlocatableLane: true },
    adds: "Calls with no usable position wait behind calls that can be placed on a map. It needs no detector, so it works when the AI plane is down. It is lifted when the service level has been back to normal for a while.",
    decidedBy: "A supervisor approves it once the overload is declared.",
    canHurt: "Genuine callers who cannot be located: the people who are hardest to help are the ones it delays."
  },
  {
    id: "r5", label: "Carrier throttle", defences: { callIn: true, assist: true, signatureLane: true, unlocatableLane: true, throttle: true },
    adds: "The carrier removes most of the campaign's traffic at the source, on the evidence the detector gives it, and lifts the block when the calls have stopped.",
    decidedBy: "The carriers and the regulator, outside Northstar. The lab only prices their delay.",
    canHurt: "Genuine callers who share the throttled origin: the block removes most of their calls too, until the carrier lifts it."
  }
];

export const rungById = (id: RungId): Rung => {
  const found = rungs.find((rung) => rung.id === id);
  if (!found) throw new RangeError(`Unknown rung ${id}`);
  return found;
};

export type PresetId = "silent" | "tarpit" | "autodial" | "swatting" | "ai-voice" | "blended";

/**
 * What a flood's size rests on, as data, so that the screen can say it in the language of the reader. Every size is
 * illustrative: nobody has published how large a real flood in Finland would be.
 */
export interface PresetBasis {
  /** At its height, how many times the afternoon's normal volume of calls the flood adds; null when the size does not rest on that. */
  timesNormal: number | null;
  /** Each call of the flood is a long one. */
  longCalls: boolean;
  /** The documented case the size is set beside, if any. */
  anchor: "survey" | "arizona" | "midsummer" | null;
  /** Midsummer only: how many times an average day the published weekend was, and its notifications. */
  midsummer?: { timesAverageDay: number; notifications: number };
}

export interface Preset {
  id: PresetId;
  label: string;
  /** The archetypes in it, for the screen. */
  archetypes: readonly ArchetypeId[];
  summary: string;
  /** What anchors the size, or says that it is illustrative. */
  basis: PresetBasis;
  source?: SourceRef;
  baseline: Scenario;
  waves: readonly Wave[];
}

/**
 * About 420 notifications an hour in the afternoon: the published daily average spread over the day and raised by the surge
 * twin's assumed afternoon peak of 1.38 times the average. The peak comes from the twin's day profile, not from a published figure.
 */
const normalAfternoonPerHour = Math.round((actual2025.notificationsPerDay / 24) * 1.38);

/** The published volumes every flood's size is set beside, for the sentence that says what the size rests on. */
export const normalVolume = {
  perDay: actual2025.notificationsPerDay,
  perHour: Math.round(actual2025.notificationsPerDay / 24),
  afternoonPerHour: normalAfternoonPerHour,
  maliciousInYear: actual2025.maliciousOrInappropriate,
  maliciousPerDay: Math.round(actual2025.maliciousOrInappropriate / 365)
} as const;

const wave = (archetype: ArchetypeId, overrides: Partial<Wave> & Pick<Wave, "initiationsPerHour" | "durationMinutes">): Wave => ({
  archetype, startHour: 14, rampMinutes: 2, ...overrides
});

const timesNormal = (rate: number): number => rate / normalAfternoonPerHour;

/**
 * Where the numbers come from: the size of each flood is illustrative, chosen so that the network is stressed and the
 * measures matter. It is a stress test of the unreinforced network, not a forecast, and nobody has published how large a real
 * flood would be in Finland.
 */
export const presets: readonly Preset[] = [
  {
    id: "ai-voice", label: "AI-voice hoax wave", archetypes: ["ai-voice-hoax"], baseline: normalDay,
    summary: "800 convincing calls an hour for three hours, in synthetic voices, most of them with no usable position.",
    basis: { timesNormal: timesNormal(800), longCalls: false, anchor: "survey" },
    source: sources.swattingSurvey2026,
    waves: [wave("ai-voice-hoax", { initiationsPerHour: 800, durationMinutes: 180, rampMinutes: 5 })]
  },
  {
    id: "silent", label: "Silent-call flood", archetypes: ["silent-bot"], baseline: normalDay,
    summary: "8,000 silent calls an hour for three hours from rotating numbers that cannot be placed on a map.",
    basis: { timesNormal: timesNormal(8_000), longCalls: false, anchor: null },
    source: sources.cisaTdos,
    waves: [wave("silent-bot", { initiationsPerHour: 8_000, durationMinutes: 180 })]
  },
  {
    id: "tarpit", label: "Tarpit bots", archetypes: ["tarpit-bot"], baseline: normalDay,
    summary: "4,000 calls an hour for three hours that are never hung up, in the queue or on the seat.",
    basis: { timesNormal: timesNormal(4_000), longCalls: false, anchor: null },
    source: sources.cisaTdos,
    waves: [wave("tarpit-bot", { initiationsPerHour: 4_000, durationMinutes: 180 })]
  },
  {
    id: "autodial", label: "Autodial storm", archetypes: ["autodial-storm"], baseline: normalDay,
    summary: "A defect makes 12,000 real handsets dial 112 within twenty minutes, and dial again when nobody answers.",
    basis: { timesNormal: null, longCalls: false, anchor: "arizona" },
    source: sources.arizonaAutodial2016,
    waves: [wave("autodial-storm", { initiationsPerHour: 36_000, durationMinutes: 20, rampMinutes: 1 })]
  },
  {
    id: "swatting", label: "Swatting wave", archetypes: ["swatting-wave"], baseline: normalDay,
    summary: "300 scripted callers an hour for three hours, each reporting an armed incident at a real address.",
    basis: { timesNormal: timesNormal(300), longCalls: true, anchor: null },
    source: sources.swattingSurvey2026,
    waves: [wave("swatting-wave", { initiationsPerHour: 300, durationMinutes: 180, rampMinutes: 5 })]
  },
  {
    id: "blended", label: "Everything, at Midsummer", archetypes: ["silent-bot", "ai-voice-hoax", "swatting-wave"],
    baseline: { sickLeave: 0, bursts: [], surges: [{ multiplier: 1.3, startHour: 12, durationHours: 12 }] },
    summary: "A Midsummer-style day, 30 % busier, with silent bots, an AI-voice wave and a swatting wave all at once.",
    basis: {
      timesNormal: null, longCalls: false, anchor: "midsummer",
      midsummer: { timesAverageDay: actualH12026.midsummer2026Notifications / (3 * actual2025.notificationsPerDay), notifications: actualH12026.midsummer2026Notifications }
    },
    source: sources.statisticsH12026,
    waves: [
      wave("silent-bot", { initiationsPerHour: 4_000, durationMinutes: 150, startHour: 15 }),
      wave("ai-voice-hoax", { initiationsPerHour: 500, durationMinutes: 180, startHour: 15, rampMinutes: 5 }),
      wave("swatting-wave", { initiationsPerHour: 150, durationMinutes: 180, startHour: 15, rampMinutes: 5 })
    ]
  }
];

export const presetById = (id: PresetId): Preset => {
  const found = presets.find((preset) => preset.id === id);
  if (!found) throw new RangeError(`Unknown preset ${id}`);
  return found;
};
