// @vitest-environment node

import { describe, expect, it } from "vitest";
import { assertScenario, centreIds, defaultAssumptions, generateDay, normalDay } from "./queue-sim.js";
import { presets, quietForm, scenarioFromForm, describeForm, type ScenarioForm } from "./presets.js";

describe("scenario form", () => {
  it("maps the quiet form to a normal day", () => {
    expect(scenarioFromForm(quietForm)).toEqual(normalDay);
  });

  it("maps sick leave, a surge and a burst onto scenario events", () => {
    const form: ScenarioForm = {
      sickLeavePercent: 12, surgeMultiplier: 1.5, surgeStartHour: 8, surgeDurationHours: 6, surgeFocus: "network",
      burstExtraCalls: 90, burstWithinMinutes: 3, burstStartHour: 20
    };
    expect(scenarioFromForm(form)).toEqual({
      sickLeave: 0.12,
      surges: [{ multiplier: 1.5, startHour: 8, durationHours: 6 }],
      bursts: [{ extraCalls: 90, startHour: 20, withinMinutes: 3 }]
    });
  });

  it("focuses a storm on one centre and clips a surge at midnight", () => {
    const scenario = scenarioFromForm({ ...quietForm, surgeMultiplier: 2, surgeStartHour: 20, surgeDurationHours: 12, surgeFocus: "turku" });
    expect(scenario.surges).toEqual([{ multiplier: 2, startHour: 20, durationHours: 4, focusCentre: "turku" }]);
  });

  it("treats a multiplier of 1 and zero extra calls as no event", () => {
    const scenario = scenarioFromForm({ ...quietForm, surgeMultiplier: 1, burstExtraCalls: 0, sickLeavePercent: 5 });
    expect(scenario.surges).toEqual([]);
    expect(scenario.bursts).toEqual([]);
    expect(scenario.sickLeave).toBe(0.05);
  });
});

describe("scenario presets", () => {
  it("offers the five presets with distinct ids", () => {
    expect(presets.map((preset) => preset.label)).toEqual([
      "Normal day", "Midsummer-style surge", "Storm over one centre", "FI-Alert-style spike", "15% sick leave"
    ]);
    expect(new Set(presets.map((preset) => preset.id)).size).toBe(5);
  });

  it("builds valid scenarios that the simulation accepts", () => {
    for (const preset of presets) {
      const scenario = scenarioFromForm(preset.form);
      expect(() => assertScenario(scenario)).not.toThrow();
      expect(generateDay("preset", defaultAssumptions, scenario).count).toBeGreaterThan(5_000);
      expect(preset.summary.length).toBeGreaterThan(10);
      expect(preset.basis.length).toBeGreaterThan(10);
    }
  });

  it("describes each preset by the event it contains, with the numbers taken from the form", () => {
    const byId = Object.fromEntries(presets.map((preset) => [preset.id, scenarioFromForm(preset.form)]));
    expect(byId.normal).toEqual(normalDay);
    expect(byId.midsummer.surges[0]).toMatchObject({ multiplier: 1.3, startHour: 12, durationHours: 12 });
    expect(byId.midsummer.surges[0].focusCentre).toBeUndefined();
    expect(byId.storm.surges[0].focusCentre).toBe("oulu");
    expect(centreIds).toContain(byId.storm.surges[0].focusCentre);
    expect(byId["fi-alert"].bursts[0]).toMatchObject({ extraCalls: 250, withinMinutes: 5 });
    expect(byId["sick-leave"].sickLeave).toBe(0.15);
    const summary = Object.fromEntries(presets.map((preset) => [preset.id, preset.summary]));
    expect(summary.normal).toBe("An average day: 7,300 notifications, full rosters.");
    expect(summary.midsummer).toBe("Notifications across the network rise ×1.3 from 12:00 to midnight.");
    expect(summary.storm).toBe("Notifications in Oulu's catchment rise ×3 from 15:00 to 19:00.");
    expect(summary["fi-alert"]).toBe("250 extra calls arrive within 5 minutes at 14:00.");
    expect(summary["sick-leave"]).toBe("15% of the planned seats are empty all day.");
  });

  it("anchors the sick-leave preset to a published source and the Midsummer preset to the published volume", () => {
    expect(presets.find((preset) => preset.id === "sick-leave")?.source?.url).toBe("https://112.fi/tilinpaatos-tiivistelma-2024");
    const midsummer = presets.find((preset) => preset.id === "midsummer");
    expect(midsummer?.basis).toContain("28,115");
    expect(midsummer?.basis).toContain("1.28 times");
    expect(midsummer?.source?.url).toContain("112.fi");
    expect(presets[0].basis).toContain("7,300");
  });
});

describe("describing a scenario", () => {
  it("combines every event of a custom scenario into one sentence", () => {
    expect(describeForm({
      sickLeavePercent: 8, surgeMultiplier: 1.5, surgeStartHour: 20, surgeDurationHours: 12, surgeFocus: "turku",
      burstExtraCalls: 90, burstWithinMinutes: 3, burstStartHour: 7
    })).toBe("8% of the planned seats are empty all day; notifications in Turku's catchment rise ×1.5 from 20:00 to midnight; 90 extra calls arrive within 3 minutes at 07:00.");
  });

  it("describes a quiet form as an average day", () => {
    expect(describeForm(quietForm)).toBe("An average day: 7,300 notifications, full rosters.");
    expect(describeForm({ ...quietForm, surgeStartHour: 3, surgeDurationHours: 2 })).toBe("An average day: 7,300 notifications, full rosters.");
  });
});
