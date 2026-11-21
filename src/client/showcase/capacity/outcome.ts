import type { TwinRun } from "../../../shared/ministry/capacity/twin";
import { readKpi, type ValueResult } from "../../../shared/ministry/capacity/value-model";
import type { Format } from "./format";

export interface Outcome {
  tone: "info" | "good" | "warn" | "bad";
  headline: string;
  verdict: string;
}

/** One calm sentence about the run, and a verdict on whether AI changes the speed targets. */
export const describeOutcome = (run: TwinRun, value: ValueResult, label: string, fmt: Format): Outcome => {
  const { baseline, assisted } = run.summary;
  const speedOk = (readings: TwinRun["baselineReadings"]) => readings.slice(0, 2).every((reading) => reading.status === "green");
  const baselineOk = speedOk(run.baselineReadings);
  const assistedOk = speedOk(run.assistedReadings);
  const headline =
    `${label}: without AI ${fmt.percent(baseline.within30Percent.mean)} of calls are answered within 30 s and the mean is ` +
    `${fmt.seconds(baseline.meanAnswerSeconds.mean)}; with AI ${fmt.percent(assisted.within30Percent.mean)} and ` +
    `${fmt.seconds(assisted.meanAnswerSeconds.mean)}.`;
  const perFte = readKpi("notificationsPerDutyFte", value.notificationsPerDutyFte, "modelled");
  const efficiency = perFte.status === "green"
    ? `Efficiency reaches the target with AI, as a modelled hypothesis: ${fmt.number(perFte.value)} notifications per duty FTE against ${fmt.number(perFte.target.limit)}.`
    : `Efficiency stays short of target: ${fmt.number(perFte.value)} notifications per duty FTE with AI against ${fmt.number(perFte.target.limit)}.`;

  if (baselineOk && assistedOk) {
    return { tone: "good", headline, verdict: `Speed holds with or without AI. ${efficiency}` };
  }
  if (assistedOk) {
    return { tone: "warn", headline, verdict: "The unassisted network misses a speed target here; with AI it is met." };
  }
  return {
    tone: "bad",
    headline,
    verdict: "Even with AI the speed targets are missed: this stress needs more than faster handling."
  };
};
