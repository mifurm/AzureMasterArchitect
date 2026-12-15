import { calibratedModel, normalDay, simulateBaseline } from "../capacity/queue-sim.js";
import { runFlood } from "./engine.js";
import { presetById, presets, rungById, rungs, type PresetId, type RungId } from "./ladder.js";
import { defaultGenuine, defaultOperations } from "./profiles.js";
import { median } from "./measures.js";
import { defaultStudySettings, runMatrix, runSensitivity, runStudy } from "./study.js";
import { defaultProfiles, generateFloodDay, type FloodProfiles } from "./traffic.js";
import type { DefenceSet } from "./types.js";

/**
 * The figures of the documentation that are not typed by hand: the matrix of every attack against every rung, the price of each
 * rung, what the answer hangs on, and the counts over many days drawn from a seed (how often and how soon the duty manager
 * notices a flood, how often the overload rule is declared on a day with no flood in it, how the engine stands against the
 * published baseline). Every day is drawn from a seed this file names, so that a figure can be
 * regenerated (`npm run flood:report`) and a test can hold the documentation to it.
 */

const model = calibratedModel();

/** Days per set, and the three sets of seeds a flood is tried on: the spread between them is the noise of 40 days. */
export const NOTICE_DAYS = 40;
export const NOTICE_SETS = ["notice-a", "notice-b", "notice-c"] as const;
export const TRIP_DAYS = 200;
export const PARITY_DAYS = 12;

export interface Noticing {
  preset: PresetId;
  /** Days on which the overload was declared at or after the start of the flood. */
  declared: number;
  /** Minutes from the start of the flood to the first declaration: the median and the latest of the days on which there was one. */
  medianMinutes: number | null;
  latestMinutes: number | null;
  /** Days on which something was declared before the flood began: none, when the rule does what it should. */
  beforeTheFlood: number;
}

/**
 * How often the duty manager notices a flood, and how soon. Days are `${set}:${preset}:${n}`. Every defence is on, because the
 * better the assistant absorbs a flood, the later the service level shows it, and that is the case the figures are for.
 */
export const noticing = (presetId: PresetId, set: string, days = NOTICE_DAYS, defences: DefenceSet = rungById("r5").defences): Noticing => {
  const preset = presetById(presetId);
  const scenario = { baseline: preset.baseline, waves: preset.waves };
  const start = Math.min(...preset.waves.map((wave) => wave.startHour * 3_600));
  const lags: number[] = [];
  let before = 0;
  for (let day = 0; day < days; day += 1) {
    const draws = generateFloodDay(`${set}:${preset.id}:${day}`, model, scenario, defaultProfiles);
    const { mitigation } = runFlood({ draws, model, profiles: defaultProfiles, scenario, defences, aiPlaneUp: true });
    if (mitigation.overloads.some((at) => at < start)) before += 1;
    const first = mitigation.overloads.find((at) => at >= start);
    if (first !== undefined) lags.push((first - start) / 60);
  }
  return {
    preset: preset.id, declared: lags.length, beforeTheFlood: before,
    medianMinutes: median(lags), latestMinutes: lags.length ? Math.max(...lags) : null
  };
};

export type DayWithoutFlood = "ordinary day" | "Midsummer baseline";

export interface FalseTrips {
  day: DayWithoutFlood;
  /** How many times the usual volume the first calls must reach before a dip in the service level counts as an overload. */
  arrivalsAbove: number;
  tripped: number;
  /** Of the days that tripped, those on which the first declaration came before ten o'clock, and the latest time of day it came. */
  beforeTen: number;
  latestSecond: number | null;
}

/** How often the overload rule is declared on a day with no flood in it, every measure being available. Days are `trip:${day}:${n}`. */
export const falseTrips = (day: DayWithoutFlood, arrivalsAbove: number, days = TRIP_DAYS): FalseTrips => {
  const profiles: FloodProfiles = { ...defaultProfiles, operations: { ...defaultOperations, overload: { ...defaultOperations.overload, arrivalsAbove } } };
  const scenario = { baseline: day === "ordinary day" ? normalDay : presetById("blended").baseline, waves: [] };
  const defences = rungById("r5").defences;
  let tripped = 0;
  let beforeTen = 0;
  let latest: number | null = null;
  for (let n = 0; n < days; n += 1) {
    const draws = generateFloodDay(`trip:${day}:${n}`, model, scenario, profiles);
    const { mitigation } = runFlood({ draws, model, profiles, scenario, defences, aiPlaneUp: true });
    if (mitigation.overloads.length === 0) continue;
    tripped += 1;
    if (mitigation.overloads[0] < 10 * 3_600) beforeTen += 1;
    latest = Math.max(latest ?? 0, mitigation.overloads[0]);
  }
  return { day, arrivalsAbove, tripped, beforeTen, latestSecond: latest };
};

export interface Standing {
  meanSeconds: number | null;
  within30: number;
}

export interface Parity {
  /** The engine on a day without a flood, and the surge twin it is fitted to, on the same number of days. */
  engine: Standing;
  twin: Standing;
  /** The engine when nobody hangs up or dials again, which is what the twin assumes. */
  engineNobodyHangsUp: Standing;
  /** The engine when callers wait on average this long before they hang up. */
  engineMorePatient: Standing & { patienceSeconds: number };
}

const quietDay = (profiles: FloodProfiles, days: number): Standing => {
  const scenario = { baseline: normalDay, waves: [] };
  const off: DefenceSet = { callIn: false, assist: false, signatureLane: false, unlocatableLane: false, throttle: false };
  let attempts = 0;
  let within30 = 0;
  let waitSum = 0;
  let reached = 0;
  for (let day = 0; day < days; day += 1) {
    const draws = generateFloodDay(`parity:rep${day}`, model, scenario, profiles);
    const result = runFlood({ draws, model, profiles, scenario, defences: off, aiPlaneUp: true });
    for (const kind of ["genuine", "nuisance"] as const) {
      attempts += result.byKind[kind].answeredAttempts;
      within30 += result.byKind[kind].answeredWithin30;
      waitSum += result.byKind[kind].timeToReach.mean * result.byKind[kind].reached;
      reached += result.byKind[kind].reached;
    }
  }
  return { meanSeconds: waitSum / reached, within30: (100 * within30) / attempts };
};

/** The engine against the published baseline and the surge twin it is fitted to, over the days the validity tests use. */
export const parity = (days = PARITY_DAYS): Parity => {
  const patientFor = 250;
  const nobodyLeaves: FloodProfiles = {
    ...defaultProfiles,
    genuine: { ...defaultGenuine, patience: { mean: 1e9, cv: 0.01 }, redial: { ...defaultGenuine.redial, probabilityUnit: 0, probabilityOther: 0 } }
  };
  const twin = simulateBaseline({ seed: "parity", reps: days, model });
  return {
    engine: quietDay(defaultProfiles, days),
    twin: { meanSeconds: twin.meanAnswerSeconds.mean, within30: twin.within30Percent.mean },
    engineNobodyHangsUp: { meanSeconds: null, within30: quietDay(nobodyLeaves, days).within30 },
    engineMorePatient: {
      patienceSeconds: patientFor, meanSeconds: null,
      within30: quietDay({ ...defaultProfiles, genuine: { ...defaultGenuine, patience: { ...defaultGenuine.patience, mean: patientFor } } }, days).within30
    }
  };
};

const clock = (second: number | null): string =>
  second === null ? "–" : `${String(Math.floor(second / 3_600)).padStart(2, "0")}:${String(Math.floor((second % 3_600) / 60)).padStart(2, "0")}`;
const minutes = (value: number | null): string => (value === null ? "–" : value.toFixed(1));
const percent = (value: number): string => `${value.toFixed(1)} %`;

/** The tables of the documentation, as Markdown, in the form the documentation holds them. Each is one block between report markers. */
export const renderNoticing = (): string => {
  const rows = presets.map((preset) => {
    const sets = NOTICE_SETS.map((set) => noticing(preset.id, set));
    const spread = (pick: (row: Noticing) => string): string => sets.map(pick).join(" · ");
    return `| ${preset.label} | ${spread((row) => String(row.declared))} | ${spread((row) => minutes(row.medianMinutes))} | ${spread((row) => minutes(row.latestMinutes))} |`;
  });
  return [
    `| Attack | Days declared, of ${NOTICE_DAYS} (three sets of days) | Median minutes after the flood starts | Latest, minutes |`,
    "|---|---|---|---|",
    ...rows
  ].join("\n");
};

export const renderFalseTrips = (): string => {
  const rows: string[] = [];
  for (const day of ["ordinary day", "Midsummer baseline"] as const) {
    for (const above of [1, defaultOperations.overload.arrivalsAbove]) {
      const result = falseTrips(day, above);
      rows.push(`| ${day} | ${above === 1 ? "none (1×)" : `${above}× (the lab's)`} | ${result.tripped} | ${result.tripped ? result.beforeTen : "–"} | ${clock(result.latestSecond)} |`);
    }
  }
  return [`| Day with no flood | Volume condition | Days declared, of ${TRIP_DAYS} | Of them before 10:00 | Latest first declaration |`, "|---|---|---|---|---|", ...rows].join("\n");
};

export const renderParity = (): string => {
  const standing = parity();
  const seconds = (value: number | null): string => (value === null ? "–" : value.toFixed(2));
  return [
    `| On a day without a flood, ${PARITY_DAYS} days | Mean seconds to a person | Answered within 30 s |`,
    "|---|---|---|",
    "| Published (the Agency's figures for 2025) | 6 | 98 % |",
    `| The surge twin the engine is fitted to | ${seconds(standing.twin.meanSeconds)} | ${percent(standing.twin.within30)} |`,
    `| The engine | ${seconds(standing.engine.meanSeconds)} | ${percent(standing.engine.within30)} |`,
    `| The engine, nobody hanging up or dialling again | – | ${percent(standing.engineNobodyHangsUp.within30)} |`,
    `| The engine, callers waiting ${standing.engineMorePatient.patienceSeconds} s on average before they hang up | – | ${percent(standing.engineMorePatient.within30)} |`
  ].join("\n");
};

const shortNames: Record<RungId, string> = {
  r0: "none", r1: "call-in", r2: "AI assist", r3: "campaign lane", r4: "located-first", r5: "carrier throttle"
};

const sizeOf = (id: PresetId): string => {
  const { waves, archetypes } = presetById(id);
  if (waves.length !== 1) return "";
  const [wave] = waves;
  const many = (value: number): string => value.toLocaleString("en-GB");
  if (archetypes[0] === "autodial-storm") return ` (${many((wave.initiationsPerHour * wave.durationMinutes) / 60)} handsets in ${wave.durationMinutes} min)`;
  return ` (${many(wave.initiationsPerHour)} an hour, ${wave.durationMinutes / 60} h)`;
};

/**
 * The share of genuine callers who had a person on the line within 30 seconds, with in brackets the genuine callers a day who
 * needed a unit and never reached one, for every attack and every rung, over six days a cell at the lab's default sizes.
 */
export const renderMatrix = (): string => {
  const matrix = runMatrix(defaultStudySettings);
  const rows = presets.map((preset) => {
    const cells = matrix.rungs.map((rung) => {
      const cell = matrix.cells.find((item) => item.preset === preset.id && item.rung === rung)!;
      return `${Math.round(cell.within30.mean * 100)} % (${Math.round(cell.emergenciesNotReached.mean)})`;
    });
    return `| ${preset.label}${sizeOf(preset.id)} | ${cells.join(" | ")} |`;
  });
  return [
    `| Attack (illustrative size) | ${rungs.map((rung) => `R${rung.id.slice(1)} ${shortNames[rung.id]}`).join(" | ")} |`,
    `|---|${rungs.map(() => "---").join("|")}|`,
    ...rows
  ].join("\n");
};

const one = (value: number): string => value.toFixed(1);
const minus = (text: string): string => text.replace("-", "−");
/** Whole callers, a half rounded away from zero, so that a change of −10.5 reads −11 and agrees with the two counts it lies between. */
const whole = (value: number): number => Math.sign(value) * Math.round(Math.abs(value));
const points = (interval: { mean: number; low: number; high: number }): string =>
  `${interval.mean >= 0 ? "+" : ""}${minus(one(interval.mean * 100))} points [${minus(one(interval.low * 100))}, ${minus(one(interval.high * 100))}]`;
const callers = (interval: { mean: number; low: number; high: number }): string =>
  `${interval.mean >= 0 ? "+" : ""}${minus(String(whole(interval.mean)))} [${minus(String(whole(interval.low)))}, ${minus(String(whole(interval.high)))}]`;

/** The price of each rung for the AI-voice wave, over six days, each rung's gain over the one before paired day by day on the same calls. */
export const renderPrice = (): string => {
  const study = runStudy({ ...defaultStudySettings, presetId: "ai-voice" });
  const rows = study.rungs.map((summary) => {
    const { gain } = summary;
    const held = summary.inSlowLane.persons.mean >= 0.5 ? `${one(summary.inSlowLane.persons.mean)} (${Math.round(summary.inSlowLane.notReached.mean * 100)} %)` : "none";
    const cut = summary.throttled.persons.mean >= 0.5 ? `${one(summary.throttled.persons.mean)} (${Math.round(summary.throttled.notReached.mean * 100)} %)` : "none";
    const needing = `${Math.round(summary.emergenciesNotReached.mean)}${gain.needingUnitOverPrevious ? ` (${callers(gain.needingUnitOverPrevious)})` : ""}`;
    return [
      `R${summary.rung.id.slice(1)}`,
      `${one(summary.within30.mean * 100)} % ±${one(((summary.within30.high - summary.within30.low) / 2) * 100)}`,
      gain.overPrevious ? points(gain.overPrevious) : "–",
      `${one(summary.notReached.mean * 100)} %`,
      needing,
      `${one(summary.unlocatable.notReached.mean * 100)} %`,
      held,
      cut
    ].join(" | ");
  });
  return [
    "| Rung | Within 30 s | Gain over the rung before | Never reached | Needed a unit, never reached (change over the rung before) | Genuine callers who cannot be located and never got through | Held in a slow lane (of them never reached) | Cut off by a block (of them never reached) |",
    "|---|---|---|---|---|---|---|---|",
    ...rows.map((row) => `| ${row} |`)
  ].join("\n");
};

/**
 * What the answer hangs on, for the AI-voice wave at the campaign lane, over six days a setting: each unknown moved alone to a low
 * and a high value, the share reached within 30 s at each and how far it moves, then the genuine callers a day the rung's own
 * measure left without a person at each and how far that moves.
 */
export const renderSensitivity = (): string => {
  const { rows, base } = runSensitivity({ ...defaultStudySettings, presetId: "ai-voice" }, "r3");
  const lines = rows.map((row) =>
    `| ${row.label} | ${row.low.label} → ${row.high.label} | ${Math.round(row.low.within30 * 100)} % → ${Math.round(row.high.within30 * 100)} % | ${Math.round(row.swing * 100)} | ${one(row.low.casualties)} → ${one(row.high.casualties)} | ${one(row.priceSwing)} |`);
  return [
    `| Unknown, moved alone | Low → high | Within 30 s, low → high | Swing, points | Callers a day left without a person, low → high | Swing, callers |`,
    "|---|---|---|---|---|---|",
    ...lines,
    `| *As the settings stand* | | ${Math.round(base.within30 * 100)} % | | ${one(base.casualties)} | |`
  ].join("\n");
};

/**
 * The price of the located-first lane for the AI-voice wave: the five unknowns that move it most, each moved alone to a low and
 * a high value, over six days a setting.
 */
export const renderPriceDrivers = (): string => {
  const { rows, base } = runSensitivity({ ...defaultStudySettings, presetId: "ai-voice" }, "r4");
  const top = [...rows].sort((a, b) => b.priceSwing - a.priceSwing).slice(0, 5);
  return [
    "| Unknown, moved alone | Low → high | Callers a day hurt by the located-first lane, low → high | Swing, callers |",
    "|---|---|---|---|",
    ...top.map((row) => `| ${row.label} | ${row.low.label} → ${row.high.label} | ${one(row.low.casualties)} → ${one(row.high.casualties)} | ${one(row.priceSwing)} |`),
    `| *As the settings stand* | | ${one(base.casualties)} | |`
  ].join("\n");
};

/** The tables, by the name of the block that holds each in the documentation. */
export const reportBlocks: Record<"matrix" | "price" | "sensitivity" | "price-drivers" | "noticing" | "false-trips" | "parity", () => string> = {
  matrix: renderMatrix,
  price: renderPrice,
  sensitivity: renderSensitivity,
  "price-drivers": renderPriceDrivers,
  noticing: renderNoticing,
  "false-trips": renderFalseTrips,
  parity: renderParity
};

const marks = (name: string): { open: string; close: string } => ({ open: `<!-- report:${name} -->\n`, close: `\n<!-- /report:${name} -->` });

/** What the documentation holds between the markers of a block, or undefined when the block is not there. */
export const blockOf = (document: string, name: string): string | undefined => {
  const { open, close } = marks(name);
  const from = document.indexOf(open);
  const to = from < 0 ? -1 : document.indexOf(close, from);
  return to < 0 ? undefined : document.slice(from + open.length, to);
};

/** The documentation with the block between its markers replaced. */
export const withBlock = (document: string, name: string, text: string): string => {
  const { open, close } = marks(name);
  const from = document.indexOf(open);
  const to = from < 0 ? -1 : document.indexOf(close, from);
  if (to < 0) throw new Error(`The documentation has no block "${name}"`);
  return document.slice(0, from + open.length) + text + document.slice(to);
};
