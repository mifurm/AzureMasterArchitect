import { actual2025, productivityAdjustmentKEur, targets } from "../../shared/ministry/core/baseline.js";
import { emsAlarmDelayTargetSeconds } from "../../shared/ministry/core/call-model.js";
import type {
  EvaluationReport,
  ExecutiveFigure,
  ExecutiveRange,
  ExecutiveReport
} from "../../shared/types.js";
import { capacityAssumptions, estimateAnnualCapacity } from "../../shared/value.js";
import { cite, ledgerModel, ledgerTwin } from "../ministry/ledger.js";

const number = (value: number, digits = 0): string =>
  value.toLocaleString("en-GB", { minimumFractionDigits: digits, maximumFractionDigits: digits });

const mmss = (ms: number): string => {
  const whole = Math.round(ms / 1000);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};

const mapRange = (range: ExecutiveRange, convert: (value: number) => number): ExecutiveRange => ({
  p10: convert(range.p10),
  p50: convert(range.p50),
  p90: convert(range.p90)
});

/**
 * The executive view is built from three kinds of evidence and never mixes them: published Finnish 112 figures,
 * a transparent model of what the assistant could return, and safety properties measured by replay.
 * Everything the model cannot know is listed as something the pilot must measure.
 */
export const buildExecutiveReport = (evaluation: EvaluationReport, now: Date = new Date()): ExecutiveReport => {
  const model = ledgerModel();
  const { capacity, finnish, ukrainian } = model;
  const twinValue = ledgerTwin().value;
  const rate = capacityAssumptions.illustrativeHourlyCostEur;
  const need2029Eur = productivityAdjustmentKEur[2029] * 1_000;

  const dutyFteToday = actual2025.notifications / actual2025.notificationsPerDutyFte;
  const throughputWith = (fte: number): number => actual2025.notifications / (dutyFteToday - fte);
  const gapClosed = (fte: number): number =>
    (throughputWith(fte) - actual2025.notificationsPerDutyFte) /
    (targets.notificationsPerDutyFte - actual2025.notificationsPerDutyFte);

  const grossEur = mapRange(capacity.operatorHoursPerYear, (hours) => hours * rate);
  const businessCase = estimateAnnualCapacity(15);
  const interpretedAlarm = { today: ukrainian.alarmToday.p50 / 1000, assisted: ukrainian.alarmAssisted.p50 / 1000 };
  const dayRange = `P10–P90 ${number(capacity.operatorHoursPerDay.p10)}–${number(capacity.operatorHoursPerDay.p90)} h`;

  const published: ExecutiveFigure[] = [
    {
      id: "answer",
      label: "Mean answer time",
      value: `${actual2025.meanAnswerSeconds} s`,
      provenance: "published",
      target: `< ${targets.meanAnswerSecondsBelow} s`,
      status: "on-track",
      detail: `${actual2025.answeredWithin30sPercent}% of notifications answered within 30 s (target ${targets.answeredWithin30sPercent}%). 112 is already fast to answer; the gap is elsewhere.`,
      sources: cite("accounts2025", "budget2027")
    },
    {
      id: "throughput",
      label: "Notifications per duty FTE",
      value: number(actual2025.notificationsPerDutyFte),
      provenance: "published",
      target: number(targets.notificationsPerDutyFte),
      status: "attention",
      detail: `The productivity programme needs ${number(targets.notificationsPerDutyFte / actual2025.notificationsPerDutyFte * 100 - 100, 1)}% more notifications per duty FTE.`,
      sources: cite("budget2027")
    },
    {
      id: "cost",
      label: "Cost per notification",
      value: `€${number(actual2025.costPerNotificationEur, 1)}`,
      provenance: "published",
      target: `≤ €${number(targets.costPerNotificationMaxEur, 1)}`,
      status: "attention",
      detail: `${number((actual2025.costPerNotificationEur / targets.costPerNotificationMaxEur - 1) * 100, 1)}% above the cap proposed for 2027.`,
      sources: cite("budget2027")
    },
    {
      id: "utilisation",
      label: "Resource utilisation",
      value: `${number(actual2025.resourceUtilisationPercent, 1)}%`,
      provenance: "published",
      detail: `Centres range from ${actual2025.utilisationByCentrePercent.min}% to ${actual2025.utilisationByCentrePercent.max}%. There is little slack to absorb a surge.`,
      sources: cite("accounts2025")
    },
    {
      id: "not-belonging",
      label: "Notifications that do not belong at 112",
      value: number(actual2025.notBelongingToEmergencyNumber),
      provenance: "published",
      detail: `${number(actual2025.notBelongingToEmergencyNumber / actual2025.notifications * 100, 0)}% of all notifications in 2025.`,
      sources: cite("statistics2025")
    },
    {
      id: "interpreted",
      label: "Interpreted calls",
      value: number(actual2025.interpreted.calls),
      provenance: "published",
      detail: `${actual2025.interpreted.languages} languages; Russian ${actual2025.interpreted.byLanguage.Russian}, Ukrainian ${actual2025.interpreted.byLanguage.Ukrainian}, Arabic ${actual2025.interpreted.byLanguage.Arabic}. Callers sometimes hang up before the interpreter connects.`,
      sources: cite("statistics2025", "languageService")
    }
  ];

  const modelled: ExecutiveFigure[] = [
    {
      id: "alarm-fi",
      label: "Alarm delay, Finnish chest-pain call",
      value: `${number(finnish.alarmToday.p50 / 1000, 1)} s → ${number(finnish.alarmAssisted.p50 / 1000, 1)} s`,
      provenance: "modelled",
      target: `EMS A-task median < ${mmss(emsAlarmDelayTargetSeconds * 1000)}`,
      detail: `${number(finnish.alarmDelta.p50 / 1000, 1)} s at the median (P10–P90 ${number(finnish.alarmDelta.p10 / 1000, 0)} to ${number(finnish.alarmDelta.p90 / 1000, 0)} s); earlier in ${number(finnish.probabilityEarlier * 100, 0)}% of draws. A human still approves every alarm.`
    },
    {
      id: "alarm-uk",
      label: "Alarm delay, Ukrainian call",
      value: `${mmss(ukrainian.alarmToday.p50)} → ${mmss(ukrainian.alarmAssisted.p50)}`,
      provenance: "modelled",
      detail: `Today's path waits for an interpreter to connect; the assisted path translates live and still hands over to the interpreter. ${number(actual2025.interpreted.byLanguage.Ukrainian)} Ukrainian calls were interpreted in 2025.`
    },
    {
      id: "hours",
      label: "Operator time returned",
      value: `${number(capacity.operatorHoursPerDay.p50)} h/day`,
      provenance: "modelled",
      detail: `${dayRange}. ${number(capacity.secondsSavedPerCall.p50)} s per forwarded task × ${number(capacity.forwardedPerDay)} tasks a day.`
    },
    {
      id: "fte",
      label: "FTE-equivalent",
      value: number(capacity.fte.p50, 1),
      provenance: "modelled",
      target: `Business case: ${number(businessCase.fte, 0)} FTE at 15%`,
      detail: `P10–P90 ${number(capacity.fte.p10, 1)}–${number(capacity.fte.p90, 1)} FTE, ${number(capacity.fte.p50 / actual2025.fteTotal * 100, 1)}% of ${number(actual2025.fteTotal, 0)} FTE. Bottom-up from the call model; the business case is a top-down figure.`
    },
    {
      id: "throughput-after",
      label: "Notifications per duty FTE",
      value: `${number(actual2025.notificationsPerDutyFte)} → ${number(throughputWith(capacity.fte.p50))}`,
      provenance: "modelled",
      target: number(targets.notificationsPerDutyFte),
      detail: `Closes ${number(gapClosed(capacity.fte.p50) * 100, 0)}% of the gap to the steering target from documentation and translation alone, before any non-urgent deflection.`
    },
    {
      id: "gross-value",
      label: "Gross value per year",
      value: `€${number(grossEur.p50 / 1_000_000, 1)}M`,
      provenance: "modelled",
      detail: `${number(grossEur.p50 / need2029Eur * 100, 0)}% of the €${number(need2029Eur / 1_000_000, 1)}M productivity adjustment needed in 2029, at an assumed €${rate} per operator hour. Gross of AI running cost, which the pilot must measure.`
    },
    {
      id: "twin-cross-check",
      label: "Cross-check: surge twin, business-case parameters",
      value: `${number(twinValue.fteEquivalent, 1)} FTE`,
      provenance: "modelled",
      detail: `A different route: a calibrated six-centre queue simulation with 15% handling-time reduction and 30% deflection of calls that do not belong at 112. €${number(twinValue.grossEurPerYear / 1_000_000, 1)}M a year, ${number(twinValue.productivityGapShare * 100, 0)}% of the 2029 need, ${number(twinValue.notificationsPerDutyFte)} notifications per duty FTE.`
    }
  ];

  return {
    generatedAt: now.toISOString(),
    period: "Published 2025 actuals · modelled assistant scenario",
    dataMode: "synthetic",
    published,
    modelled,
    value: {
      secondsReturnedPerForwardedTask: capacity.secondsSavedPerCall,
      operatorHoursPerDay: capacity.operatorHoursPerDay,
      operatorHoursPerYear: capacity.operatorHoursPerYear,
      fte: capacity.fte,
      grossEurPerYear: grossEur,
      productivityNeedShare: mapRange(grossEur, (eur) => eur / need2029Eur),
      throughputGapClosedShare: mapRange(capacity.fte, gapClosed),
      loadedRateEurPerHour: rate,
      interpretedAlarmDelaySeconds: interpretedAlarm,
      crossCheck: {
        fte: twinValue.fteEquivalent,
        hoursPerYear: twinValue.hoursReleasedPerYear,
        grossEurPerYear: twinValue.grossEurPerYear,
        productivityNeedShare: twinValue.productivityGapShare,
        notificationsPerDutyFte: twinValue.notificationsPerDutyFte
      }
    },
    safety: {
      scenarios: evaluation.summary.scenarios,
      gateChecks: evaluation.summary.gateChecks,
      humanApprovalEnforcement: evaluation.summary.humanApprovalEnforcement,
      escalationHandling: evaluation.summary.escalationHandling,
      escalationScenarios: evaluation.summary.escalationScenarios,
      auditCoverage: evaluation.summary.auditCoverage
    },
    pilotWillMeasure: [
      {
        id: "operator-time",
        label: "Operator time per task, with and without assistance",
        measure: "Time-and-motion study in the training room on the same recorded calls. It replaces every default in the call model."
      },
      {
        id: "speech-accuracy",
        label: "Speech-recognition accuracy by language and channel",
        measure: "Recogniser output on a reviewed audio set, including Finland-Swedish, Ukrainian and Arabic. It replaces the assumed word-error rates."
      },
      {
        id: "readback-burden",
        label: "Read-back burden and silent errors in live-like calls",
        measure: `The benchmark reports ${number(evaluation.summary.silentErrorRatePercent, 1)}% silent errors on an assumed channel; the pilot reports what operators actually experience.`
      },
      {
        id: "automation-bias",
        label: "Override rate and automation bias",
        measure: "Planted errors in shadow mode: how often operators catch them, and how that changes over weeks."
      },
      {
        id: "running-cost",
        label: "AI running cost per call",
        measure: "Contracted prices and real audio and token volumes. The value above is gross of this cost."
      },
      {
        id: "language-routing",
        label: "Routing for Sámi and other unsupported languages",
        measure: "Time to reach a human interpreter. No AI accuracy is claimed for a language the platform does not offer."
      }
    ],
    alerts: [
      {
        severity: "warning",
        title: "Northern Sámi has no Azure speech or translation support",
        detail: "No accuracy is claimed. The safe design routes the call straight to a human interpreter and never fabricates a transcript."
      },
      {
        severity: "info",
        title: "High-risk AI obligations apply from 2 December 2027",
        detail: "Emergency-call evaluation and dispatch prioritisation are named high-risk uses. The 2027 pilot year is the evidence year: keep logging, oversight and risk records pilot-ready."
      },
      {
        severity: "info",
        title: "Real-time text goes live on 28 June 2027",
        detail: "A new text channel arrives in the same year as the AI pilot, so extraction from live text is a natural first pilot."
      }
    ]
  };
};
