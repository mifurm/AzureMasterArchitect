import { describe, expect, it } from "vitest";
import { describeAssumptions, type AssumptionRow } from "../../../shared/ministry/flood/profiles";
import { defaultInputs, settingsFromInputs, type LabInputs } from "./state";

const table = (inputs: LabInputs): AssumptionRow[] => {
  const { profiles } = settingsFromInputs(inputs);
  return describeAssumptions(profiles.genuine, profiles.archetypes, profiles.operations);
};

describe("the controls of the lab and the table of assumptions (RF-36)", () => {
  const baseline = table(defaultInputs);
  const changedBy = (change: Partial<LabInputs>): string[] => {
    const moved = table({ ...defaultInputs, ...change });
    return moved.filter((row, index) => row.value !== baseline[index].value).map((row) => row.label);
  };

  it("marks as a control exactly the rows that a control changes: every row a control changes is marked, and every row marked has a control", () => {
    const changed = new Set<string>([
      ...changedBy({ operatorTime: 2 }),
      ...changedBy({ setEvasion: true, evasion: 0.6 }),
      ...changedBy({ genuineNoPosition: 0.2 }),
      ...changedBy({ sharedOrigin: 0.1 }),
      ...changedBy({ laneShare: 0.3 }),
      ...changedBy({ approvalMinutes: 9 })
    ]);
    // The share of fake calls that cannot be placed on a map is set on the flood and not in the profile, so its rows do not move.
    expect(settingsFromInputs({ ...defaultInputs, setNoPosition: true, noPositionShare: 0.5 }).noPositionShare).toBe(0.5);
    expect(settingsFromInputs(defaultInputs).noPositionShare).toBeNull();
    const placement = baseline.filter((row) => row.label.endsWith(": calls that cannot be placed on a map")).map((row) => row.label);
    expect(placement).toHaveLength(5);
    const marked = baseline.filter((row) => row.slider).map((row) => row.label);
    expect([...marked].sort()).toEqual([...changed, ...placement].sort());
  });

  it("scales the operator seconds of every kind of fake call, flagged or not, with the one control that is named for it", () => {
    const moved = changedBy({ operatorTime: 2 });
    expect(moved).toHaveLength(5);
    expect(moved.every((label) => label.endsWith(": operator seconds per call"))).toBe(true);
    const settings = settingsFromInputs({ ...defaultInputs, operatorTime: 2 });
    for (const profile of Object.values(settings.profiles.archetypes)) {
      expect(profile.operatorSeconds.mean).toBeGreaterThan(0);
      expect(profile.flaggedSeconds.mean).toBeGreaterThan(0);
    }
    const doubled = settings.profiles.archetypes["ai-voice-hoax"];
    expect(doubled.operatorSeconds.mean).toBe(400);
    expect(doubled.flaggedSeconds.mean).toBe(300);
  });
});
