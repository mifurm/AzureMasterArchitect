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

  it("writes a duration in the unit a reader uses: seconds below two minutes, minutes up to an hour, hours after it", () => {
    const value = (label: string): string => rows.find((row) => row.label === label)!.value;
    expect(value("Supervisor approves a lane")).toBe("2 min");
    expect(value("Overload noticed without the AI plane")).toBe("10 min");
    expect(value("A lane lapses")).toBe("10 min after its calls stop");
    expect(value("Surge call-in")).toBe("+25 % of the seats for 6 h, after 45 min");
    expect(value("Carrier throttle")).toMatch(/after 1 h with evidence, 3 h without \(and only when one origin has at least 48 calls\); lifted 1 h after/);
    expect(value("How long a genuine caller waits before hanging up")).toBe("75 s (cv 0.8)");
    const quick = describeAssumptions(defaultGenuine, archetypeProfiles, { ...defaultOperations, supervisorApprovalSeconds: 90 });
    expect(quick.find((row) => row.label === "Supervisor approves a lane")?.value).toBe("90 s");
  });

  it("follows the profiles in force, so that a control and its row cannot disagree", () => {
    const changed = describeAssumptions({ ...defaultGenuine, campaignSignatureShare: 0.1 }, archetypeProfiles, defaultOperations);
    expect(changed.find((row) => row.label === "Genuine callers who share the campaign's origin")?.value).toBe("10 %");
  });

  it("RF-36: covers every number the profiles hold, so that a value added to a profile without a row in the table fails here", () => {
    const profiles = { genuine: defaultGenuine, archetypes: archetypeProfiles, ...defaultOperations } as Record<string, unknown>;
    const leaves: string[] = [];
    const walk = (value: unknown, path: string): void => {
      if (typeof value === "number") leaves.push(path);
      else if (value !== null && typeof value === "object") for (const [key, inner] of Object.entries(value)) walk(inner, path ? `${path}.${key}` : key);
    };
    walk(profiles, "");
    const covers = describeAssumptions().flatMap((row) => row.covers);
    const uncovered = leaves.filter((leaf) => !covers.some((path) => leaf === path || leaf.startsWith(`${path}.`)));
    expect(uncovered).toEqual([]);
    // And every path a row claims to cover names something that is there (a patience of null is there, as "never hangs up").
    const exists = (path: string): boolean => path.split(".").reduce<unknown>((node, key) => (node !== null && typeof node === "object" ? (node as Record<string, unknown>)[key] : undefined), profiles) !== undefined;
    expect(covers.filter((path) => !exists(path))).toEqual([]);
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
