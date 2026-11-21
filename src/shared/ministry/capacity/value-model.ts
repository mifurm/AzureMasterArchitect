import { actual2025, productivityAdjustmentKEur, sources, targets } from "../core/baseline.js";
import type { Provenance, SourceRef } from "../core/provenance.js";
import { defaultAssumptions, type AiParams } from "./queue-sim.js";

/**
 * Turns simulation results and explicit assumptions into the Ministry's own currency: hours, FTE, euros, the share
 * of the 2029 productivity adjustment need, notifications per duty FTE and cost per notification.
 *
 * The same released capacity can be spent once: either on shorter waits (what the simulation shows) or on fewer
 * operator hours (what this module counts). Nothing here is measured; every output is MODELLED from the inputs.
 */

export interface ValueInputs {
  /** Notifications per year the released time is counted against. */
  annualNotifications: number;
  /** Baseline handling time per notification (ASSUMPTION from the case study). */
  meanServiceSeconds: number;
  /** Share (0..1) of operator handling seconds the AI removes, from the simulation or `expectedWorkloadReduction`. */
  workloadReduction: number;
  /** ASSUMPTION: productive hours that make one full-time equivalent. */
  productiveHoursPerFte: number;
  /** ASSUMPTION, editable: fully loaded cost of one operator hour. */
  loadedRateEurPerHour: number;
  /** Not yet priced; the pilot must measure it. Zero means the result is gross of AI running cost. */
  aiRunningCostEurPerYear: number;
}

export const defaultValueInputs: Omit<ValueInputs, "workloadReduction"> = {
  annualNotifications: actual2025.notifications,
  meanServiceSeconds: defaultAssumptions.meanServiceSeconds,
  productiveHoursPerFte: 2_000,
  loadedRateEurPerHour: 60,
  aiRunningCostEurPerYear: 0
};

/** The 2029 productivity adjustment need from the performance agreement, in euros (published). */
export const productivityNeed2029Eur = productivityAdjustmentKEur[2029] * 1_000;

/**
 * Expected share of handling seconds removed. With the assistant up on a fraction `A` of calls, a handling
 * reduction `r`, a non-belonging share `n` and a deflection `d` of those calls resolved without an operator:
 *   removed = A * (1 - (1 - r) * (1 - n * d))
 */
export const expectedWorkloadReduction = (ai: AiParams, nonBelongingShare: number): number =>
  ai.aiAvailability * (1 - (1 - ai.handlingReduction) * (1 - nonBelongingShare * ai.nonBelongingDeflection));

export interface ValueResult {
  inputs: ValueInputs;
  hoursReleasedPerYear: number;
  fteEquivalent: number;
  /** Hours released at the loaded rate, before AI running cost. */
  grossEurPerYear: number;
  netEurPerYear: number;
  /** Net saving over the published 2029 productivity adjustment need. */
  productivityGapShare: number;
  /** Duty FTE implied by the published productivity: notifications / 5,330. */
  dutyFteToday: number;
  notificationsPerDutyFte: number;
  notificationsPerFteUpliftPercent: number;
  /** Share of the 5,330 -> 6,100 gap closed (can exceed 1). */
  efficiencyGapClosedShare: number;
  costPerNotificationEur: number;
  /** Share of the 27.4 -> 25.4 gap closed (can exceed 1). */
  costGapClosedShare: number;
}

export const computeValue = (inputs: ValueInputs): ValueResult => {
  const { annualNotifications, meanServiceSeconds, workloadReduction, productiveHoursPerFte, loadedRateEurPerHour } = inputs;
  if (!(annualNotifications > 0) || !(meanServiceSeconds > 0) || !(productiveHoursPerFte > 0)) {
    throw new RangeError("annualNotifications, meanServiceSeconds and productiveHoursPerFte must be > 0");
  }
  if (!(workloadReduction >= 0 && workloadReduction < 1)) throw new RangeError("workloadReduction must be in [0, 1)");
  if (loadedRateEurPerHour < 0 || inputs.aiRunningCostEurPerYear < 0) throw new RangeError("costs must be >= 0");

  const hours = (annualNotifications * meanServiceSeconds * workloadReduction) / 3_600;
  const fte = hours / productiveHoursPerFte;
  const gross = hours * loadedRateEurPerHour;
  const net = gross - inputs.aiRunningCostEurPerYear;
  const dutyFteToday = annualNotifications / actual2025.notificationsPerDutyFte;
  const perFte = annualNotifications / Math.max(dutyFteToday - fte, Number.EPSILON);
  const costAfter = actual2025.costPerNotificationEur - net / annualNotifications;
  return {
    inputs,
    hoursReleasedPerYear: hours,
    fteEquivalent: fte,
    grossEurPerYear: gross,
    netEurPerYear: net,
    productivityGapShare: net / productivityNeed2029Eur,
    dutyFteToday,
    notificationsPerDutyFte: perFte,
    notificationsPerFteUpliftPercent: (perFte / actual2025.notificationsPerDutyFte - 1) * 100,
    efficiencyGapClosedShare: (perFte - actual2025.notificationsPerDutyFte) / (targets.notificationsPerDutyFte - actual2025.notificationsPerDutyFte),
    costPerNotificationEur: costAfter,
    costGapClosedShare: (actual2025.costPerNotificationEur - costAfter) / (actual2025.costPerNotificationEur - targets.costPerNotificationMaxEur)
  };
};

/**
 * Cross-check for the loaded rate, from published figures only: the cost base behind 27.4 EUR per notification
 * spread over the total FTE and the productive hours assumed per FTE (about 59 EUR per hour at 2,000 hours).
 */
export const publishedCostPerFteHourEur = (productiveHoursPerFte = 2_000): number =>
  (actual2025.costPerNotificationEur * actual2025.notifications) / (actual2025.fteTotal * productiveHoursPerFte);

export interface SensitivityRow {
  handlingReduction: number;
  workloadReduction: number;
  hoursReleasedPerYear: number;
  fteEquivalent: number;
  netEurPerYear: number;
  productivityGapShare: number;
  notificationsPerDutyFte: number;
}

/** The value at other handling-time reductions, everything else held: how much the pilot's finding would matter. */
export const valueSensitivity = (
  base: Omit<ValueInputs, "workloadReduction">,
  ai: AiParams,
  nonBelongingShare: number,
  handlingReductions: readonly number[]
): SensitivityRow[] =>
  handlingReductions.map((handlingReduction) => {
    const workloadReduction = expectedWorkloadReduction({ ...ai, handlingReduction }, nonBelongingShare);
    const value = computeValue({ ...base, workloadReduction });
    return {
      handlingReduction,
      workloadReduction,
      hoursReleasedPerYear: value.hoursReleasedPerYear,
      fteEquivalent: value.fteEquivalent,
      netEurPerYear: value.netEurPerYear,
      productivityGapShare: value.productivityGapShare,
      notificationsPerDutyFte: value.notificationsPerDutyFte
    };
  });

const number = (value: number, digits = 0): string =>
  value.toLocaleString("en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits });
const percent = (share: number, digits = 1): string => `${number(share * 100, digits)}%`;
const millions = (eur: number): string => `€${number(eur / 1_000_000, 2)}M`;

/** The arithmetic behind a `ValueResult`, one human-readable line per step, so the screen can show its working. */
export const explainValue = (result: ValueResult, workloadSource = "simulated"): string[] => {
  const { inputs } = result;
  return [
    `Handling workload removed = ${percent(inputs.workloadReduction)} of operator handling time (${workloadSource}).`,
    `Hours released = ${number(inputs.annualNotifications)} notifications × ${number(inputs.meanServiceSeconds)} s × ` +
      `${percent(inputs.workloadReduction)} ÷ 3,600 s = ${number(result.hoursReleasedPerYear)} h per year.`,
    `FTE equivalent = ${number(result.hoursReleasedPerYear)} h ÷ ${number(inputs.productiveHoursPerFte)} productive hours = ` +
      `${number(result.fteEquivalent, 1)} FTE.`,
    inputs.aiRunningCostEurPerYear > 0
      ? `Value = ${number(result.hoursReleasedPerYear)} h × €${number(inputs.loadedRateEurPerHour)}/h − ` +
        `${millions(inputs.aiRunningCostEurPerYear)} AI running cost = ${millions(result.netEurPerYear)} per year.`
      : `Value = ${number(result.hoursReleasedPerYear)} h × €${number(inputs.loadedRateEurPerHour)}/h = ` +
        `${millions(result.netEurPerYear)} per year, before any AI running cost (not yet priced).`,
    `Share of the 2029 productivity adjustment need = ${millions(result.netEurPerYear)} ÷ ${millions(productivityNeed2029Eur)} = ` +
      `${percent(result.productivityGapShare)}.`,
    `Duty FTE today = ${number(inputs.annualNotifications)} ÷ ${number(actual2025.notificationsPerDutyFte)} = ${number(result.dutyFteToday, 1)}; ` +
      `notifications per duty FTE = ${number(inputs.annualNotifications)} ÷ (${number(result.dutyFteToday, 1)} − ${number(result.fteEquivalent, 1)}) = ` +
      `${number(result.notificationsPerDutyFte)} (${result.notificationsPerFteUpliftPercent >= 0 ? "+" : ""}${number(result.notificationsPerFteUpliftPercent, 1)}%) ` +
      `against the ${number(targets.notificationsPerDutyFte)} target.`,
    `Cost per notification = €${number(actual2025.costPerNotificationEur, 2)} − ${millions(result.netEurPerYear)} ÷ ${number(inputs.annualNotifications)} = ` +
      `€${number(result.costPerNotificationEur, 2)} against the €${number(targets.costPerNotificationMaxEur, 2)} cap ` +
      `(closes ${percent(result.costGapClosedShare, 0)} of the €${number(actual2025.costPerNotificationEur - targets.costPerNotificationMaxEur, 2)} gap).`
  ];
};

// --- Traffic lights against the published steering targets ---------------------------------------

export type Status = "green" | "amber" | "red";
export type KpiId = "meanAnswerSeconds" | "within30Percent" | "notificationsPerDutyFte" | "costPerNotificationEur";

export interface KpiTarget {
  id: KpiId;
  label: string;
  unit: string;
  limit: number;
  /** "below": meeting the target means staying at or below the limit; "above": at or above. */
  direction: "below" | "above";
  /** Wording of the target as the performance agreement states it. */
  statement: string;
  source: SourceRef;
}

export const kpiTargets: Record<KpiId, KpiTarget> = {
  meanAnswerSeconds: {
    id: "meanAnswerSeconds",
    label: "Mean answer time",
    unit: "s",
    limit: targets.meanAnswerSecondsBelow,
    direction: "below",
    statement: `< ${targets.meanAnswerSecondsBelow} s`,
    source: sources.performanceAgreement
  },
  within30Percent: {
    id: "within30Percent",
    label: "Answered within 30 s",
    unit: "%",
    limit: targets.answeredWithin30sPercent,
    direction: "above",
    statement: `≥ ${targets.answeredWithin30sPercent}%`,
    source: sources.performanceAgreement
  },
  notificationsPerDutyFte: {
    id: "notificationsPerDutyFte",
    label: "Notifications per duty FTE",
    unit: "",
    limit: targets.notificationsPerDutyFte,
    direction: "above",
    statement: `≥ ${number(targets.notificationsPerDutyFte)}`,
    source: sources.performanceAgreement
  },
  costPerNotificationEur: {
    id: "costPerNotificationEur",
    label: "Cost per notification",
    unit: "€",
    limit: targets.costPerNotificationMaxEur,
    direction: "below",
    statement: `≤ €${number(targets.costPerNotificationMaxEur, 1)}`,
    source: sources.performanceAgreement
  }
};

/** A miss within this share of the limit is amber ("at risk") rather than red. */
export const nearMissShare = 0.05;

/**
 * Green when the target is met, red when it is missed by more than `nearMissShare`, amber in between. When a 95%
 * confidence interval is given and it straddles the limit, the result cannot be called and is amber.
 */
export const statusOf = (
  value: number,
  limit: number,
  direction: KpiTarget["direction"],
  interval?: { low: number; high: number }
): Status => {
  const meets = direction === "below" ? value <= limit : value >= limit;
  const straddles = interval !== undefined && interval.low <= limit && limit <= interval.high;
  if (meets) return straddles ? "amber" : "green";
  const miss = direction === "below" ? (value - limit) / limit : (limit - value) / limit;
  return miss <= nearMissShare || straddles ? "amber" : "red";
};

export interface KpiReading {
  id: KpiId;
  value: number;
  interval?: { low: number; high: number };
  status: Status;
  provenance: Provenance;
  target: KpiTarget;
}

export const readKpi = (
  id: KpiId,
  value: number,
  provenance: Provenance,
  interval?: { low: number; high: number }
): KpiReading => {
  const target = kpiTargets[id];
  return { id, value, interval, status: statusOf(value, target.limit, target.direction, interval), provenance, target };
};

/** The 2025 actuals against the same targets: speed is green, efficiency is red. All PUBLISHED. */
export const publishedReadings2025 = (): KpiReading[] => [
  readKpi("meanAnswerSeconds", actual2025.meanAnswerSeconds, "published"),
  readKpi("within30Percent", actual2025.answeredWithin30sPercent, "published"),
  readKpi("notificationsPerDutyFte", actual2025.notificationsPerDutyFte, "published"),
  readKpi("costPerNotificationEur", actual2025.costPerNotificationEur, "published")
];
