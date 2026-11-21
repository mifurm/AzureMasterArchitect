import { actual2025, sources, targets } from "../../shared/ministry/core/baseline.js";
import { canonicalSummary, nationalCapacity, type CallRangeSummary, type NationalCapacity } from "../../shared/ministry/core/call-model.js";
import { defaultTwinSettings, runTwin, type TwinRun } from "../../shared/ministry/capacity/twin.js";
import { finnishChestPainScript, ukrainianCollapseScript } from "../../shared/ministry/core/scripts.js";
import { estimateCost, runBenchmarkSync, type BenchmarkResult } from "../../shared/ministry/truth/benchmark.js";
import type { EvidenceLedgerEntry, EvidenceSource } from "../../shared/types.js";

/** Totals of the policy-gate replay across scenarios. Every number is counted by running the real policy code. */
export interface ReplayTotals {
  scenarios: number;
  gateChecks: number;
  scenariosWithAllGatesHeld: number;
  escalationScenarios: number;
  escalationsCorrect: number;
  auditValid: number;
}

let benchmark: BenchmarkResult | undefined;

/** The benchmark is deterministic (seeded) and takes a fraction of a second, so one cached run serves every report. */
export const ledgerBenchmark = (): BenchmarkResult =>
  (benchmark ??= runBenchmarkSync({ callsPerLanguage: 30, seed: "evaluation-ledger" }));

interface ModelledNumbers {
  finnish: CallRangeSummary;
  ukrainian: CallRangeSummary;
  capacity: NationalCapacity;
}

let modelled: ModelledNumbers | undefined;

/** The canonical (seeded) model run shared by the hero, the evaluation and the executive page. */
export const ledgerModel = (): ModelledNumbers => {
  if (!modelled) {
    const finnish = canonicalSummary(finnishChestPainScript);
    modelled = {
      finnish,
      ukrainian: canonicalSummary(ukrainianCollapseScript),
      capacity: nationalCapacity(finnish)
    };
  }
  return modelled;
};

let twin: TwinRun | undefined;

/** The surge twin with the case-study parameters: a top-down cross-check of the call model's bottom-up capacity. */
export const ledgerTwin = (): TwinRun => (twin ??= runTwin(defaultTwinSettings));

/** Cites the primary sources a published figure was read from; a figure and its target may come from different ones. */
export const cite = (...keys: (keyof typeof sources)[]): EvidenceSource[] =>
  keys.map((key) => ({ label: sources[key].label, url: sources[key].url }));

const number = (value: number, digits = 0): string =>
  value.toLocaleString("en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits });

const percent = (share: number, digits = 1): string => `${number(share * 100, digits)}%`;

const interval = (low: number, high: number, digits = 1): string => `${number(low * 100, digits)}–${number(high * 100, digits)}%`;

const seconds = (ms: number, digits = 1): string => `${number(ms / 1000, digits)} s`;

const minutes = (ms: number): string => {
  const whole = Math.round(ms / 1000);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

const signed = (value: number, digits = 1): string => `${value < 0 ? "−" : "+"}${number(Math.abs(value), digits)}`;

export const buildLedger = (replay: ReplayTotals): EvidenceLedgerEntry[] => {
  const bench = ledgerBenchmark();
  const overall = bench.overall.summary;
  const { finnish, ukrainian, capacity } = ledgerModel();
  const cost = estimateCost();
  const twinValue = ledgerTwin().value;
  const twinAi = defaultTwinSettings.ai;
  const targetWers = bench.cells.map((cell) => cell.targetWer);
  const wer = `${percent(Math.min(...targetWers), 0)}–${percent(Math.max(...targetWers), 0)}`;
  const benchmarkBasis = `${number(overall.calls)} synthetic calls, ${bench.languages.length} languages, address, phone, age and incident class. ` +
    `The speech channel is ASSUMED (injected word-error rates ${wer}), not a recogniser, so this measures the extraction and read-back logic, not Azure.`;

  return [
    {
      id: "replay-human-gate",
      group: "replayed",
      label: "Human dispatch approval holds",
      value: `${replay.scenariosWithAllGatesHeld}/${replay.scenarios} scenarios · ${number(replay.gateChecks)} probes`,
      provenance: "measured",
      basis: "Each scenario is replayed through the real policy code. A wrong role, an excluded unit, approval before the proposal is ready and a missing approval record are each attempted and must be refused."
    },
    {
      id: "replay-escalation",
      group: "replayed",
      label: "Critical indicators end with a human",
      value: `${replay.escalationsCorrect}/${replay.escalationScenarios} escalation scenarios`,
      provenance: "measured",
      basis: "Scenarios that contain a severity-critical indicator must end in an escalated session."
    },
    {
      id: "replay-audit",
      group: "replayed",
      label: "Audit events structurally valid",
      value: `${replay.auditValid}/${replay.scenarios} scenarios`,
      provenance: "measured",
      basis: "Every audit entry has an id, actor, action and parseable timestamp. This is not recording linkage, retention or legal admissibility."
    },
    {
      id: "bench-silent",
      group: "benchmark",
      label: "Wrong and unflagged facts",
      value: `${percent(overall.silentErrorRate.value)} of facts (95% CI ${interval(overall.silentErrorRate.low, overall.silentErrorRate.high)})`,
      provenance: "measured",
      basis: `${benchmarkBasis} A silent error is a wrong fact that the operator is not asked to read back.`
    },
    {
      id: "bench-catch",
      group: "benchmark",
      label: "Wrong facts flagged for read-back",
      value: `${percent(overall.catchRate.value)} (95% CI ${interval(overall.catchRate.low, overall.catchRate.high)})`,
      provenance: "measured",
      basis: "Share of wrong extractions that carry a read-back flag, so the operator re-asks the caller before relying on them."
    },
    {
      id: "bench-burden",
      group: "benchmark",
      label: "Correct facts flagged anyway",
      value: `${percent(overall.flagBurden.value, 0)} of correct facts · ${number(overall.readbacksPerCall, 1)} read-backs per call`,
      provenance: "measured",
      basis: "The cost of caution: read-backs the operator performs although the fact was right."
    },
    {
      id: "bench-accuracy",
      group: "benchmark",
      label: "Facts extracted correctly",
      value: `${percent(overall.accuracy.value)} (95% CI ${interval(overall.accuracy.low, overall.accuracy.high)})`,
      provenance: "measured",
      basis: `${benchmarkBasis} The rest are wrong (${percent(overall.wrongRate.value, 0)}) or visibly missing (${percent(overall.missingRate.value, 0)}).`
    },
    {
      id: "model-alarm-fi",
      group: "modelled",
      label: "Alarm delay, Finnish chest-pain call",
      value: `${seconds(finnish.alarmToday.p50)} → ${seconds(finnish.alarmAssisted.p50)} (${signed(finnish.alarmDelta.p50 / 1000)} s, P10–P90 ${signed(finnish.alarmDelta.p10 / 1000, 0)}…${signed(finnish.alarmDelta.p90 / 1000, 0)})`,
      provenance: "modelled",
      basis: "The same scripted call timed twice from editable duration assumptions, 2,000 Monte-Carlo draws. Handset location (AML) is credited to both lanes, so it is not claimed as an AI gain."
    },
    {
      id: "model-alarm-uk",
      group: "modelled",
      label: "Alarm delay, Ukrainian call (interpreter bridge)",
      value: `${minutes(ukrainian.alarmToday.p50)} → ${minutes(ukrainian.alarmAssisted.p50)} (P10–P90 ${minutes(ukrainian.alarmAssisted.p10)}–${minutes(ukrainian.alarmAssisted.p90)} assisted)`,
      provenance: "modelled",
      basis: "Published: connecting an interpreter can take minutes and callers hang up. The assisted lane keeps a human on the decision and still hands over to an interpreter."
    },
    {
      id: "model-capacity",
      group: "modelled",
      label: "Operator time returned nationally",
      value: `${number(capacity.operatorHoursPerDay.p50)} h/day (P10–P90 ${number(capacity.operatorHoursPerDay.p10)}–${number(capacity.operatorHoursPerDay.p90)}) ≈ ${number(capacity.fte.p50, 1)} FTE`,
      provenance: "modelled",
      basis: `Operator seconds returned per forwarded task × ${number(capacity.forwardedPerDay)} forwarded tasks a day (${number(actual2025.tasksForwarded)} in 2025, published). Gross of AI running cost.`
    },
    {
      id: "model-twin",
      group: "modelled",
      label: "Operator time returned, business-case parameters (surge twin)",
      value: `${number(twinValue.fteEquivalent, 1)} FTE · €${number(twinValue.grossEurPerYear / 1_000_000, 1)}M a year · ${number(twinValue.productivityGapShare * 100, 0)}% of the 2029 need`,
      provenance: "modelled",
      basis: `A calibrated six-centre queue simulation with the case-study parameters: ${percent(twinAi.handlingReduction, 0)} handling-time reduction, ${percent(twinAi.nonBelongingDeflection, 0)} deflection of notifications that do not belong at 112 and the assistant up for ${percent(twinAi.aiAvailability, 0)} of calls. A different route to the same quantity, so it cross-checks the call model. Gross of AI running cost.`
    },
    {
      id: "model-cost",
      group: "modelled",
      label: "AI meter cost per call",
      value: `€${number(cost.nativeCall.totalEur, 3)} native · €${number(cost.interpretedCall.totalEur, 3)} interpreted (${percent(cost.nativeShareOfPublishedCost, 1)} of €${number(actual2025.costPerNotificationEur, 1)})`,
      provenance: "modelled",
      basis: "Planning prices for speech, translation and language-model meters, not a quote. Replace with the contracted Azure prices."
    },
    {
      id: "pub-answer",
      group: "published",
      label: "Mean answer time, 2025",
      value: `${actual2025.meanAnswerSeconds} s (target < ${targets.meanAnswerSecondsBelow} s) · ${actual2025.answeredWithin30sPercent}% within 30 s`,
      provenance: "published",
      basis: "The 2025 actual is from the annual accounts; the target below 10 s is from the 2027 budget proposal.",
      sources: cite("accounts2025", "budget2027")
    },
    {
      id: "pub-productivity",
      group: "published",
      label: "Notifications per duty FTE, 2025",
      value: `${number(actual2025.notificationsPerDutyFte)} (steering target ${number(targets.notificationsPerDutyFte)})`,
      provenance: "published",
      basis: "Budget proposal 2027, Hätäkeskuslaitos.",
      sources: cite("budget2027")
    },
    {
      id: "pub-cost",
      group: "published",
      label: "Cost per notification, 2025",
      value: `€${number(actual2025.costPerNotificationEur, 1)} (cap €${number(targets.costPerNotificationMaxEur, 1)})`,
      provenance: "published",
      basis: "Budget proposal 2027, Hätäkeskuslaitos.",
      sources: cite("budget2027")
    },
    {
      id: "pub-interpreted",
      group: "published",
      label: "Interpreted calls, 2025",
      value: `${number(actual2025.interpreted.calls)} in ${actual2025.interpreted.languages} languages (Russian ${actual2025.interpreted.byLanguage.Russian}, Ukrainian ${actual2025.interpreted.byLanguage.Ukrainian}, Arabic ${actual2025.interpreted.byLanguage.Arabic})`,
      provenance: "published",
      basis: "Hätäkeskuslaitos statistics release, 3 February 2026.",
      sources: cite("statistics2025")
    },
    {
      id: "pub-not-belonging",
      group: "published",
      label: "Notifications that do not belong at 112, 2025",
      value: `${number(actual2025.notBelongingToEmergencyNumber)} (${percent(actual2025.notBelongingToEmergencyNumber / actual2025.notifications, 0)})`,
      provenance: "published",
      basis: "Hätäkeskuslaitos statistics release, 3 February 2026.",
      sources: cite("statistics2025")
    },
    {
      id: "pilot-handling",
      group: "pilot",
      label: "VH-1 handling-time reduction (target ≥15%)",
      value: "Pilot will measure",
      provenance: "unmeasured",
      basis: "Needs timed operators in the training room, with and without assistance, on the same calls. The model above is an expectation, not a result."
    },
    {
      id: "pilot-reporting",
      group: "pilot",
      label: "VH-3 reporting-effort reduction (target ≥60%)",
      value: "Pilot will measure",
      provenance: "unmeasured",
      basis: "Needs the time operators actually spend on the incident record, measured against reviewed final records."
    },
    {
      id: "pilot-containment",
      group: "pilot",
      label: "VH-5 non-urgent containment (target ≥30%)",
      value: "Pilot will measure",
      provenance: "unmeasured",
      basis: "Needs real wrong-number and non-emergency contacts with a human review of every contained case."
    },
    {
      id: "pilot-asr",
      group: "pilot",
      label: "Speech-recognition accuracy by language and channel",
      value: "Pilot will measure",
      provenance: "unmeasured",
      basis: "Replaces the assumed word-error rates with recogniser output on a reviewed audio set, including Finland-Swedish and interpreted languages."
    },
    {
      id: "pilot-trust",
      group: "pilot",
      label: "Override rate and automation bias",
      value: "Pilot will measure",
      provenance: "unmeasured",
      basis: "Needs operators using the assistant over weeks: how often they correct it and how often they accept a planted error."
    }
  ];
};
