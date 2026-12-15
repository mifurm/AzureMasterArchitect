// @vitest-environment node
import { describe, expect, it } from "vitest";
import { archetypeProfiles, assertArchetype, assertGenuine, assertOperations, defaultGenuine, defaultOperations, describeAssumptions } from "./profiles.js";
import { archetypeIds } from "./types.js";

describe("flood assumptions", () => {
  const rows = describeAssumptions();

  it("lists every number the model draws on, each with a status, a meaning and a reason", () => {
    expect(rows.length).toBeGreaterThanOrEqual(35);
    for (const row of rows) {
      expect(row.label.length, row.label).toBeGreaterThan(5);
      expect(row.value.length, row.label).toBeGreaterThan(0);
      expect(["published", "assumed"]).toContain(row.note.status);
      expect(row.note.meaning.length, row.label).toBeGreaterThan(10);
      expect(row.note.why.length, row.label).toBeGreaterThan(20);
    }
    const labels = rows.map((row) => row.label);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it("states, for every kind of rogue caller, how many of its calls cannot be placed on a map, as an assumption and not a fact", () => {
    for (const id of archetypeIds) {
      const row = rows.find((item) => item.label === `${archetypeProfiles[id].label}: calls that cannot be placed on a map`);
      expect(row, id).toBeDefined();
      expect(row!.note.status).toBe("assumed");
      expect(row!.slider).toBe(true);
    }
    // The published facts about location are cited, not mixed with the assumed shares.
    const genuine = rows.find((item) => item.label === "Genuine calls with no usable position")!;
    expect(genuine.note.status).toBe("assumed");
    expect(genuine.note.why).not.toMatch(/VoIP/);
    expect(genuine.note.source?.url).toMatch(/112\.fi/);
  });

  it("marks what is published as published and cites it, and says which values a control of the lab sets", () => {
    const published = rows.filter((row) => row.note.status === "published");
    expect(published.length).toBeGreaterThanOrEqual(1);
    for (const row of published) expect(row.note.source, row.label).toBeDefined();
    const sliders = rows.filter((row) => row.slider).map((row) => row.label);
    expect(sliders).toEqual(expect.arrayContaining([
      "Genuine calls with no usable position", "Genuine callers who share the campaign's origin", "Supervisor approves a lane", "Slow lane guaranteed share of service"
    ]));
    // Not everything has a control, and the table says so rather than implying it.
    expect(rows.some((row) => !row.slider)).toBe(true);
  });

  it("says that a flag shortens a convincing hoax only a little, so that the table and the numbers agree", () => {
    const hoax = rows.find((row) => row.label === "AI-voice hoax wave: operator seconds per call")!;
    expect(archetypeProfiles["ai-voice-hoax"].flaggedSeconds.mean).toBeGreaterThan(archetypeProfiles["ai-voice-hoax"].operatorSeconds.mean * 0.6);
    expect(hoax.note.why).toMatch(/quarter less/);
    expect(hoax.note.why).not.toMatch(/cannot shorten/);
    const silent = archetypeProfiles["silent-bot"];
    expect(silent.flaggedSeconds.mean).toBeLessThan(silent.operatorSeconds.mean * 0.4);
  });

  it("follows the profiles in force, so that a control and its row cannot disagree", () => {
    const changed = describeAssumptions({ ...defaultGenuine, campaignSignatureShare: 0.1 }, archetypeProfiles, defaultOperations);
    expect(changed.find((row) => row.label === "Genuine callers who share the campaign's origin")?.value).toBe("10 %");
  });
});

describe("flood profile validation", () => {
  it("refuses values the model cannot run on, and a lane that is guaranteed nothing", () => {
    expect(() => assertGenuine({ ...defaultGenuine, redial: { ...defaultGenuine.redial, maxRedials: 255 } })).toThrow(/maxRedials/);
    expect(() => assertGenuine({ ...defaultGenuine, campaignSignatureShare: 1.5 })).toThrow(RangeError);
    expect(() => assertArchetype({ ...archetypeProfiles["silent-bot"], retry: { probability: 0.5, delaySeconds: 5, max: 300 } })).toThrow(/retry max/);
    expect(() => assertOperations({ ...defaultOperations, lane: { ...defaultOperations.lane, fairShare: 0 } })).toThrow(/fairShare/);
    expect(() => assertOperations({ ...defaultOperations, overload: { ...defaultOperations.overload, recoveredAbove: 0.5 } })).toThrow(/recoveredAbove/);
    expect(() => assertOperations({ ...defaultOperations, throttle: { ...defaultOperations.throttle, liftAfterQuietSeconds: -1 } })).toThrow(RangeError);
  });

  it("accepts the values the lab ships with", () => {
    expect(() => assertGenuine(defaultGenuine)).not.toThrow();
    expect(() => assertOperations(defaultOperations)).not.toThrow();
    for (const profile of Object.values(archetypeProfiles)) expect(() => assertArchetype(profile)).not.toThrow();
  });
});
