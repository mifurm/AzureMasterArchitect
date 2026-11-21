// @vitest-environment node

import { describe, expect, it } from "vitest";
import { presets, quietForm, type ScenarioForm } from "./presets.js";
import { defaultTwinSettings, runTwin } from "./twin.js";

const presetForm = (id: string): ScenarioForm => presets.find((preset) => preset.id === id)?.form ?? quietForm;

describe("the twin end to end", () => {
  const quick = { ...defaultTwinSettings, reps: 8 };

  it("fits, simulates and prices a normal day", () => {
    const run = runTwin(quick);
    expect(run.calibration.converged).toBe(true);
    expect(run.summary.reps).toBe(8);
    expect(run.summary.assisted.meanAnswerSeconds.mean).toBeLessThan(run.summary.baseline.meanAnswerSeconds.mean);
    expect(run.value.inputs.workloadReduction).toBe(run.summary.workloadReduction.mean);
    expect(run.baselineReadings.map((reading) => reading.id)).toEqual(
      ["meanAnswerSeconds", "within30Percent", "notificationsPerDutyFte", "costPerNotificationEur"]);
    expect(run.assistedReadings.map((reading) => reading.id)).toEqual(run.baselineReadings.map((reading) => reading.id));
  });

  it("tags the no-AI efficiency figures as published and everything simulated or priced as modelled", () => {
    const run = runTwin(quick);
    expect(run.baselineReadings.map((reading) => reading.provenance)).toEqual(["modelled", "modelled", "published", "published"]);
    expect(run.assistedReadings.every((reading) => reading.provenance === "modelled")).toBe(true);
    expect(run.baselineReadings[2].value).toBe(5_330);
    expect(run.assistedReadings[2].value).toBeGreaterThan(5_330);
    expect(run.assistedReadings[3].value).toBeLessThan(27.4);
  });

  it("checks the calibration on days it was not fitted to: the displayed baseline on a normal day", () => {
    const run = runTwin({ ...defaultTwinSettings, reps: 30 });
    expect(run.check).toBe(run.summary.baseline);
    expect(Math.abs(run.check.meanAnswerSeconds.mean - 6)).toBeLessThan(0.5);
    expect(Math.abs(run.check.within30Percent.mean - 98)).toBeLessThan(1.5);
    expect(run.check.meanAnswerSeconds.n).toBe(30);
  });

  it("checks a stress scenario against separate normal days, so the check never shows the stressed baseline", () => {
    const run = runTwin({ ...defaultTwinSettings, reps: 30, form: presetForm("sick-leave") });
    expect(run.check).not.toBe(run.summary.baseline);
    expect(run.check.meanAnswerSeconds.mean).toBeLessThan(run.summary.baseline.meanAnswerSeconds.mean);
    expect(Math.abs(run.check.meanAnswerSeconds.mean - 6)).toBeLessThan(0.5);
    expect(Math.abs(run.check.within30Percent.mean - 98)).toBeLessThan(1.5);
  });

  it("carries the editable economics through to the value without changing the simulation", () => {
    const cheap = runTwin({ ...quick, loadedRateEurPerHour: 60 });
    const dear = runTwin({ ...quick, loadedRateEurPerHour: 90 });
    expect(dear.value.hoursReleasedPerYear).toBe(cheap.value.hoursReleasedPerYear);
    expect(dear.value.netEurPerYear / cheap.value.netEurPerYear).toBeCloseTo(1.5, 10);
    expect(dear.summary.assisted).toEqual(cheap.summary.assisted);
    const priced = runTwin({ ...quick, aiRunningCostEurPerYear: 1_000_000 });
    expect(priced.value.netEurPerYear).toBeCloseTo(cheap.value.netEurPerYear - 1_000_000, 4);
  });

  it("recalibrates for another handling time and scales the released hours with it", () => {
    const base = runTwin(quick);
    const longer = runTwin({ ...quick, meanServiceSeconds: 400 });
    expect(longer.calibration.seatScale).toBeGreaterThan(base.calibration.seatScale);
    expect(longer.value.hoursReleasedPerYear / base.value.hoursReleasedPerYear).toBeGreaterThan(1.2);
    expect(longer.value.hoursReleasedPerYear / base.value.hoursReleasedPerYear).toBeLessThan(1.3);
  });

  it("shows the stress presets honestly: AI helps under sick leave but cannot absorb a 5-minute spike", () => {
    const normal = runTwin(quick);
    const sick = runTwin({ ...quick, form: presetForm("sick-leave") });
    expect(sick.summary.baseline.within30Percent.mean).toBeLessThan(normal.summary.baseline.within30Percent.mean);
    expect(sick.assistedReadings[1].value).toBeGreaterThan(sick.baselineReadings[1].value);
    const spike = runTwin({ ...quick, form: presetForm("fi-alert") });
    expect(spike.baselineReadings[0].status).toBe("red");
    expect(spike.assistedReadings[0].status).not.toBe("green");
    expect(spike.summary.assisted.meanAnswerSeconds.mean).toBeLessThan(spike.summary.baseline.meanAnswerSeconds.mean);
    expect(spike.summary.baseline.peakQueue.mean).toBeGreaterThan(100);
  });
});
