import { actual2025 } from "../core/baseline.js";
import { quietForm, scenarioFromForm, type ScenarioForm } from "./presets.js";
import {
  applyCalibration, calibrateCached, defaultAi, defaultAssumptions, simulateBaseline, simulateReplications,
  type AiParams, type Calibration, type KpiSummary, type ReplicationSummary
} from "./queue-sim.js";
import {
  computeValue, defaultValueInputs, readKpi, type KpiReading, type ValueResult
} from "./value-model.js";

export interface TwinSettings {
  form: ScenarioForm;
  ai: AiParams;
  meanServiceSeconds: number;
  loadedRateEurPerHour: number;
  aiRunningCostEurPerYear: number;
  reps: number;
  seed: number | string;
}

export const defaultTwinSettings: TwinSettings = {
  form: quietForm,
  ai: defaultAi,
  meanServiceSeconds: defaultAssumptions.meanServiceSeconds,
  loadedRateEurPerHour: defaultValueInputs.loadedRateEurPerHour,
  aiRunningCostEurPerYear: defaultValueInputs.aiRunningCostEurPerYear,
  reps: 30,
  seed: "northstar-112"
};

export interface TwinRun {
  settings: TwinSettings;
  calibration: Calibration;
  /** A normal day without AI on days the model was not fitted to: the out-of-sample check of the calibration. */
  check: KpiSummary;
  summary: ReplicationSummary;
  value: ValueResult;
  /** Without AI: speed from the simulation, efficiency as published for 2025. */
  baselineReadings: KpiReading[];
  /** With AI: speed from the simulation, efficiency from the value model. */
  assistedReadings: KpiReading[];
}

/** Fits the model to the published answer times, simulates both days on shared random draws and prices the result. */
export const runTwin = (settings: TwinSettings): TwinRun => {
  const assumptions = { ...defaultAssumptions, meanServiceSeconds: settings.meanServiceSeconds };
  const calibration = calibrateCached(assumptions);
  const model = applyCalibration(assumptions, calibration);
  const scenario = scenarioFromForm(settings.form);
  const summary = simulateReplications({
    seed: settings.seed,
    reps: settings.reps,
    model,
    scenario,
    ai: settings.ai
  });
  const isNormalDay = scenario.sickLeave === 0 && scenario.surges.length === 0 && scenario.bursts.length === 0;
  const check = isNormalDay
    ? summary.baseline
    : simulateBaseline({ seed: `${settings.seed}:check`, reps: settings.reps, model });
  const value = computeValue({
    ...defaultValueInputs,
    meanServiceSeconds: settings.meanServiceSeconds,
    loadedRateEurPerHour: settings.loadedRateEurPerHour,
    aiRunningCostEurPerYear: settings.aiRunningCostEurPerYear,
    workloadReduction: summary.workloadReduction.mean
  });
  const speed = (kpis: ReplicationSummary["baseline"]): KpiReading[] => [
    readKpi("meanAnswerSeconds", kpis.meanAnswerSeconds.mean, "modelled", kpis.meanAnswerSeconds),
    readKpi("within30Percent", kpis.within30Percent.mean, "modelled", kpis.within30Percent)
  ];
  return {
    settings,
    calibration,
    check,
    summary,
    value,
    baselineReadings: [
      ...speed(summary.baseline),
      readKpi("notificationsPerDutyFte", actual2025.notificationsPerDutyFte, "published"),
      readKpi("costPerNotificationEur", actual2025.costPerNotificationEur, "published")
    ],
    assistedReadings: [
      ...speed(summary.assisted),
      readKpi("notificationsPerDutyFte", value.notificationsPerDutyFte, "modelled"),
      readKpi("costPerNotificationEur", value.costPerNotificationEur, "modelled")
    ]
  };
};
