import type {
  DailyOperationMetric,
  ExecutiveKpi,
  ExecutiveReport
} from "../../shared/types.js";
import { estimateAnnualCapacity } from "../../shared/value.js";

const round = (value: number, digits = 0) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

const daily: DailyOperationMetric[] = Array.from({ length: 30 }, (_, index) => {
  const day = new Date(Date.UTC(2026, 8, 14 + index));
  const weekday = day.getUTCDay();
  const weekendFactor = weekday === 0 || weekday === 6 ? 0.9 : 1;
  const calls = Math.round((7340 + ((index * 197) % 620)) * weekendFactor);
  const aiCoverage = 0.57 + index * 0.008;
  const handlingSeconds = Math.round(283 - index * 0.9 + (index % 4) * 2);

  return {
    date: day.toISOString().slice(0, 10),
    calls,
    emergencyCalls: Math.round(calls * 0.78),
    nonUrgentCalls: Math.round(calls * 0.22),
    aiAssistedCalls: Math.round(calls * aiCoverage),
    averageHandlingSeconds: handlingSeconds,
    baselineHandlingSeconds: 320,
    reportingSeconds: Math.round(78 - index * 0.85),
    withinResponseTargetPercent: round(91.8 + index * 0.16 + (index % 3) * 0.25, 1),
    hospitalPreAlerts: Math.round(calls * 0.037),
    manualFallbacks: Math.max(12, Math.round(calls * (0.006 - index * 0.00008)))
  };
});

const totals = daily.reduce(
  (result, item) => ({
    calls: result.calls + item.calls,
    assisted: result.assisted + item.aiAssistedCalls,
    emergency: result.emergency + item.emergencyCalls,
    fallback: result.fallback + item.manualFallbacks,
    preAlerts: result.preAlerts + item.hospitalPreAlerts
  }),
  { calls: 0, assisted: 0, emergency: 0, fallback: 0, preAlerts: 0 }
);

const currentHandling =
  daily.reduce((sum, item) => sum + item.averageHandlingSeconds * item.calls, 0) / totals.calls;
const handlingImprovement = ((320 - currentHandling) / 320) * 100;
const currentReporting =
  daily.reduce((sum, item) => sum + item.reportingSeconds * item.calls, 0) / totals.calls;
const reportingImprovement = ((150 - currentReporting) / 150) * 100;
const responseTarget =
  daily.reduce((sum, item) => sum + item.withinResponseTargetPercent, 0) /
  daily.length;
const annualCapacity = estimateAnnualCapacity(handlingImprovement);

const kpi = (
  id: string,
  label: string,
  value: number,
  formattedValue: string,
  unit: string,
  changePercent: number,
  target: string,
  status: ExecutiveKpi["status"],
  description: string
): ExecutiveKpi => ({
  id,
  label,
  value,
  formattedValue,
  unit,
  changePercent,
  target,
  status,
  description
});

export const executiveReport: ExecutiveReport = {
  generatedAt: "2026-10-13T12:00:00.000Z",
  period: "Last 30 days",
  dataMode: "synthetic",
  kpis: [
    kpi(
      "calls",
      "Calls handled",
      totals.calls,
      totals.calls.toLocaleString("en-US"),
      "calls",
      3.8,
      "Capacity maintained",
      "on-track",
      "Emergency and eligible non-urgent contacts across six simulated centres."
    ),
    kpi(
      "response",
      "Within response target",
      responseTarget,
      `${round(responseTarget, 1)}%`,
      "%",
      2.7,
      "≥95%",
      responseTarget >= 95 ? "on-track" : "watch",
      "Calls answered within the synthetic national service target."
    ),
    kpi(
      "handling",
      "Handling time reduction",
      handlingImprovement,
      `${round(handlingImprovement, 1)}%`,
      "%",
      4.1,
      "≥15%",
      handlingImprovement >= 15 ? "on-track" : "watch",
      "Average reduction against the 320-second baseline."
    ),
    kpi(
      "reporting",
      "Reporting effort reduction",
      reportingImprovement,
      `${round(reportingImprovement, 1)}%`,
      "%",
      8.4,
      "≥60%",
      reportingImprovement >= 60 ? "on-track" : "watch",
      "Time released through structured incident-record drafts."
    ),
    kpi(
      "prealerts",
      "Hospital pre-alerts prepared",
      totals.preAlerts,
      totals.preAlerts.toLocaleString("en-US"),
      "pre-alerts",
      6.2,
      "Reliable handoff",
      "on-track",
      "Structured synthetic pre-arrival records available to receiving teams."
    ),
    kpi(
      "fallback",
      "Transcription fallback rate",
      (totals.fallback / totals.assisted) * 100,
      `${round((totals.fallback / totals.assisted) * 100, 2)}%`,
      "%",
      -18.3,
      "<1%",
      "on-track",
      "AI-assisted calls requiring manual notes, repeat, or interpreter escalation."
    )
  ],
  daily,
  centres: [
    { name: "Helsinki", calls: 43250, aiCoverage: 78, handlingImprovement: 19.4, responseTarget: 96.8, fallbackRate: 0.42 },
    { name: "Kerava", calls: 38220, aiCoverage: 72, handlingImprovement: 17.9, responseTarget: 95.9, fallbackRate: 0.51 },
    { name: "Turku", calls: 34680, aiCoverage: 74, handlingImprovement: 18.6, responseTarget: 96.1, fallbackRate: 0.47 },
    { name: "Pori", calls: 30240, aiCoverage: 67, handlingImprovement: 15.8, responseTarget: 94.8, fallbackRate: 0.68 },
    { name: "Kuopio", calls: 32270, aiCoverage: 69, handlingImprovement: 16.7, responseTarget: 95.2, fallbackRate: 0.61 },
    { name: "Oulu", calls: 36540, aiCoverage: 71, handlingImprovement: 17.3, responseTarget: 95.6, fallbackRate: 0.56 }
  ],
  pathways: [
    { name: "Cardiac", cases: 2870, averageHandoffMinutes: 7.4, preAlertCoverage: 96, recordCompleteness: 97 },
    { name: "Stroke", cases: 1930, averageHandoffMinutes: 6.8, preAlertCoverage: 98, recordCompleteness: 98 },
    { name: "Respiratory", cases: 4210, averageHandoffMinutes: 8.2, preAlertCoverage: 91, recordCompleteness: 94 },
    { name: "Falls & trauma", cases: 5680, averageHandoffMinutes: 9.1, preAlertCoverage: 87, recordCompleteness: 92 },
    { name: "Fire exposure", cases: 760, averageHandoffMinutes: 7.9, preAlertCoverage: 93, recordCompleteness: 95 }
  ],
  languages: [
    { language: "Finnish", calls: 168450, transcriptAccuracy: 0.96, averageHandlingSeconds: 260, evidence: "limited" },
    { language: "Swedish", calls: 17420, transcriptAccuracy: 0.94, averageHandlingSeconds: 268, evidence: "limited" },
    { language: "English", calls: 13880, transcriptAccuracy: 0.95, averageHandlingSeconds: 271, evidence: "limited" },
    { language: "Russian", calls: 5790, transcriptAccuracy: 0.9, averageHandlingSeconds: 288, evidence: "limited" },
    { language: "Arabic", calls: 3310, transcriptAccuracy: 0.86, averageHandlingSeconds: 301, evidence: "limited" },
    { language: "Sámi", calls: 320, transcriptAccuracy: 0.74, averageHandlingSeconds: 322, evidence: "limited" }
  ],
  value: {
    operatorHoursReleased: Math.round(daily.reduce((sum, day) =>
      sum + day.calls * (day.baselineHandlingSeconds - day.averageHandlingSeconds) / 3600, 0)),
    reportingHoursSaved: Math.round(daily.reduce((sum, day) =>
      sum + day.calls * (150 - day.reportingSeconds) / 3600, 0)),
    estimatedAnnualCapacityEur: annualCapacity.eur,
    costPerAssistedCallEur: 0.19,
    equivalentFteCapacity: annualCapacity.fte
  },
  safety: {
    humanDispatchDecisions: 100,
    emergencyEscalationRecall: 100,
    criticalMisses: 0,
    auditCoverage: 100,
    fallbackSuccessRate: 100
  },
  alerts: [
    {
      severity: "warning",
      title: "Sámi evidence remains limited",
      detail: "Do not expand the support claim until the reviewed evaluation set is large enough."
    },
    {
      severity: "info",
      title: "Pori fallback rate above network average",
      detail: "Review headset quality and local acoustic conditions before model changes."
    },
    {
      severity: "info",
      title: "Stroke pre-alert flow performing strongly",
      detail: "98% pre-alert coverage and 98% structured-record completeness in synthetic data."
    }
  ]
};
