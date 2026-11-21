import { actual2025, actualH12026, centres, sources } from "../core/baseline.js";
import type { SourceRef } from "../core/provenance.js";
import type { CentreId, Scenario } from "./queue-sim.js";

/** The scenario as the screen edits it: flat numbers that map onto `Scenario`. */
export interface ScenarioForm {
  sickLeavePercent: number;
  /** 1 means no surge. */
  surgeMultiplier: number;
  surgeStartHour: number;
  surgeDurationHours: number;
  /** One centre for a storm, or the whole network. */
  surgeFocus: CentreId | "network";
  /** 0 means no burst. */
  burstExtraCalls: number;
  burstWithinMinutes: number;
  burstStartHour: number;
}

export const quietForm: ScenarioForm = {
  sickLeavePercent: 0,
  surgeMultiplier: 1,
  surgeStartHour: 12,
  surgeDurationHours: 12,
  surgeFocus: "network",
  burstExtraCalls: 0,
  burstWithinMinutes: 5,
  burstStartHour: 14
};

export const scenarioFromForm = (form: ScenarioForm): Scenario => ({
  sickLeave: form.sickLeavePercent / 100,
  surges: form.surgeMultiplier > 1
    ? [{
        multiplier: form.surgeMultiplier,
        startHour: form.surgeStartHour,
        durationHours: Math.min(form.surgeDurationHours, 24 - form.surgeStartHour),
        ...(form.surgeFocus === "network" ? {} : { focusCentre: form.surgeFocus })
      }]
    : [],
  bursts: form.burstExtraCalls > 0
    ? [{ extraCalls: form.burstExtraCalls, startHour: form.burstStartHour, withinMinutes: form.burstWithinMinutes }]
    : []
});

export interface ScenarioPreset {
  id: "normal" | "midsummer" | "storm" | "fi-alert" | "sick-leave";
  label: string;
  summary: string;
  /** What anchors the numbers, or states that they are illustrative. */
  basis: string;
  source?: SourceRef;
  form: ScenarioForm;
}

/** One sentence that says what a scenario contains, built from the numbers so it cannot drift from them. */
export const describeForm = (form: ScenarioForm): string => {
  const hour = (value: number) => (value >= 24 ? "midnight" : `${String(value).padStart(2, "0")}:00`);
  const parts: string[] = [];
  if (form.sickLeavePercent > 0) parts.push(`${form.sickLeavePercent}% of the planned seats are empty all day`);
  if (form.surgeMultiplier > 1) {
    const where = form.surgeFocus === "network"
      ? "across the network"
      : `in ${centres.find((centre) => centre.id === form.surgeFocus)?.name ?? form.surgeFocus}'s catchment`;
    const end = Math.min(24, form.surgeStartHour + form.surgeDurationHours);
    parts.push(`notifications ${where} rise ×${form.surgeMultiplier} from ${hour(form.surgeStartHour)} to ${hour(end)}`);
  }
  if (form.burstExtraCalls > 0) {
    parts.push(`${form.burstExtraCalls} extra calls arrive within ${form.burstWithinMinutes} minutes at ${hour(form.burstStartHour)}`);
  }
  if (parts.length === 0) {
    return `An average day: ${actual2025.notificationsPerDay.toLocaleString("en-GB")} notifications, full rosters.`;
  }
  const sentence = parts.join("; ");
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`;
};

const preset = (
  id: ScenarioPreset["id"], label: string, form: ScenarioForm, basis: string, source?: SourceRef
): ScenarioPreset => ({ id, label, summary: describeForm(form), basis, source, form });

/** Midsummer 2026 notifications against three average days: what a three-day weekend adds. */
const midsummerRatio = actualH12026.midsummer2026Notifications / (3 * actual2025.notificationsPerDay);

/**
 * The roster is held at a normal day's plan in every preset: real rosters are reinforced for known peaks, so these
 * are stress tests of the unreinforced network, not forecasts.
 */
export const presets: readonly ScenarioPreset[] = [
  preset("normal", "Normal day", quietForm, `Published 2025 average of ${actual2025.notificationsPerDay.toLocaleString("en-GB")} notifications per day.`),
  preset(
    "midsummer", "Midsummer-style surge",
    { ...quietForm, surgeMultiplier: 1.3, surgeStartHour: 12, surgeDurationHours: 12 },
    `Illustrative. Midsummer 2026 saw ${actualH12026.midsummer2026Notifications.toLocaleString("en-GB")} notifications over the weekend (published): ` +
      `${midsummerRatio.toFixed(2)} times the daily average if the weekend counts three days, rounded up to ×1.3 here.`,
    sources.statisticsH12026
  ),
  preset(
    "storm", "Storm over one centre",
    { ...quietForm, surgeMultiplier: 3, surgeStartHour: 15, surgeDurationHours: 4, surgeFocus: "oulu" },
    "Illustrative size. The other five centres see normal volume and can take overflow."
  ),
  preset(
    "fi-alert", "FI-Alert-style spike",
    { ...quietForm, burstExtraCalls: 250, burstWithinMinutes: 5, burstStartHour: 14 },
    "Illustrative size: no published figure for the call spike an FI-Alert causes."
  ),
  preset(
    "sick-leave", "15% sick leave",
    { ...quietForm, sickLeavePercent: 15 },
    "Illustrative. Duty staff averaged 16.2 sickness-absence days each in 2024 (published), roughly 6-7% of working days.",
    { label: "Hätäkeskuslaitos: Vuoden 2024 tilinpäätöksen tiivistelmä", url: "https://112.fi/tilinpaatos-tiivistelma-2024" }
  )
];
