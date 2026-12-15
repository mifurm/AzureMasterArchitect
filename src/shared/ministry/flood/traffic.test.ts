// @vitest-environment node
import { describe, expect, it } from "vitest";
import { calibratedModel, normalDay } from "../capacity/queue-sim.js";
import { defaultProfiles, generateFloodDay, countByKind, MAX_PERSONS, positionShares, type FloodScenario } from "./traffic.js";
import { archetypeProfiles } from "./profiles.js";
import type { Wave } from "./types.js";

const model = calibratedModel();
const wave = (overrides: Partial<Wave> = {}): Wave => ({
  archetype: "silent-bot", startHour: 14, durationMinutes: 60, initiationsPerHour: 1_200, rampMinutes: 0, ...overrides
});
const day = (...waves: Wave[]): FloodScenario => ({ baseline: normalDay, waves });

describe("flood traffic", () => {
  it("is the same day for the same seed, and a different one for another", () => {
    const a = generateFloodDay("seed", model, day(wave()));
    const b = generateFloodDay("seed", model, day(wave()));
    const c = generateFloodDay("other", model, day(wave()));
    expect(Array.from(a.firstArrival)).toEqual(Array.from(b.firstArrival));
    expect(Array.from(a.signature)).toEqual(Array.from(b.signature));
    expect(Array.from(a.patience)).toEqual(Array.from(b.patience));
    expect(Array.from(a.firstArrival)).not.toEqual(Array.from(c.firstArrival));
  });

  it("keeps ordinary callers exactly as they are when a flood is added: the flood only adds callers", () => {
    const quiet = generateFloodDay("same", model, day());
    const flooded = generateFloodDay("same", model, day(wave()));
    // Everything about an ordinary caller is the same, except the signature of those who share the campaign's origin.
    const ordinary = (draws: ReturnType<typeof generateFloodDay>) => {
      const rows: string[] = [];
      for (let person = 0; person < draws.persons; person += 1) {
        if (draws.wave[person] >= 0) continue;
        rows.push([draws.firstArrival[person], draws.kind[person], draws.home[person], draws.position[person],
          draws.serviceSeconds[person], draws.needsUnit[person], draws.silent[person], draws.patience[draws.attemptBase[person]]].join(":"));
      }
      return rows;
    };
    expect(ordinary(flooded)).toEqual(ordinary(quiet));
    expect(flooded.persons).toBeGreaterThan(quiet.persons + 900);
    const signatures = (draws: ReturnType<typeof generateFloodDay>) => Array.from(draws.signature).filter((_, person) => draws.wave[person] < 0);
    const moved = signatures(flooded).filter((signature, index) => signature !== signatures(quiet)[index]);
    expect(moved.every((signature) => signature === flooded.waveSignature[0])).toBe(true);
  });

  it("puts the share of ordinary callers that is asked for on the campaign's origin, and nobody else", () => {
    const sharing = (campaignSignatureShare: number) => {
      const profiles = { ...defaultProfiles, genuine: { ...defaultProfiles.genuine, campaignSignatureShare } };
      const draws = generateFloodDay("origin", model, day(wave()), profiles);
      let ordinary = 0;
      let onOrigin = 0;
      for (let person = 0; person < draws.persons; person += 1) {
        if (draws.wave[person] >= 0) continue;
        ordinary += 1;
        if (draws.signature[person] === draws.waveSignature[0]) onOrigin += 1;
      }
      return onOrigin / ordinary;
    };
    expect(sharing(0)).toBeLessThan(0.01);
    expect(sharing(0.1)).toBeGreaterThan(0.08);
    expect(sharing(0.1)).toBeLessThan(0.12);
    // Without a campaign there is no origin to share, so the day is the same for any share.
    const quietWith = (share: number) => generateFloodDay("origin", model, day(), { ...defaultProfiles, genuine: { ...defaultProfiles.genuine, campaignSignatureShare: share } });
    expect(Array.from(quietWith(0.5).signature)).toEqual(Array.from(quietWith(0).signature));
  });

  it("does not let one wave move another when it changes", () => {
    const rogueOf = (draws: ReturnType<typeof generateFloodDay>, index: number) => {
      const rows: string[] = [];
      for (let person = 0; person < draws.persons; person += 1) {
        if (draws.wave[person] === index) rows.push(`${draws.firstArrival[person]}:${draws.signature[person]}:${draws.serviceSeconds[person]}`);
      }
      return rows;
    };
    const second = wave({ archetype: "tarpit-bot", startHour: 9 });
    const before = generateFloodDay("waves", model, day(wave(), second));
    const after = generateFloodDay("waves", model, day(wave({ initiationsPerHour: 3_000 }), second));
    expect(rogueOf(after, 1)).toEqual(rogueOf(before, 1));
    expect(rogueOf(after, 0).length).toBeGreaterThan(rogueOf(before, 0).length);
  });

  it("lists callers by the time of their first call and gives every caller room for the tries it may make", () => {
    const draws = generateFloodDay("order", model, day(wave(), wave({ archetype: "autodial-storm", startHour: 3, durationMinutes: 15, initiationsPerHour: 8_000 })));
    for (let person = 1; person < draws.persons; person += 1) expect(draws.firstArrival[person]).toBeGreaterThanOrEqual(draws.firstArrival[person - 1]);
    let slots = 0;
    for (let person = 0; person < draws.persons; person += 1) {
      expect(draws.attemptBase[person]).toBe(slots);
      slots += draws.attemptCount[person];
    }
    expect(slots).toBe(draws.attempts);
    const counts = countByKind(draws);
    expect(counts["autodial-storm"]).toBeGreaterThan(1_500);
    expect(counts["silent-bot"]).toBeGreaterThan(1_000);
    expect(counts.genuine + counts.nuisance).toBeGreaterThan(6_500);
  });

  it("starts a wave only inside its window and ramps it up when asked to", () => {
    const flat = generateFloodDay("ramp", model, day(wave({ rampMinutes: 0 })));
    const ramped = generateFloodDay("ramp", model, day(wave({ rampMinutes: 30 })));
    const rogueTimes = (draws: ReturnType<typeof generateFloodDay>) =>
      Array.from(draws.firstArrival).filter((_, person) => draws.wave[person] === 0);
    for (const time of rogueTimes(flat)) expect(time).toBeGreaterThanOrEqual(14 * 3_600);
    for (const time of rogueTimes(flat)) expect(time).toBeLessThan(15 * 3_600);
    const early = (times: number[]) => times.filter((time) => time < 14.25 * 3_600).length;
    expect(early(rogueTimes(ramped))).toBeLessThan(early(rogueTimes(flat)) * 0.6);
  });

  it("gives the wave's calls the wave's signature in the share the archetype says, and the rest to evade it", () => {
    const draws = generateFloodDay("signature", model, day(wave({ initiationsPerHour: 6_000, durationMinutes: 120 })));
    const signature = draws.waveSignature[0];
    let rogue = 0;
    let carrying = 0;
    for (let person = 0; person < draws.persons; person += 1) {
      if (draws.wave[person] !== 0) continue;
      rogue += 1;
      if (draws.signature[person] === signature) carrying += 1;
    }
    const expected = archetypeProfiles["silent-bot"].signatureRecall;
    expect(carrying / rogue).toBeGreaterThan(expected - 0.03);
    expect(carrying / rogue).toBeLessThan(expected + 0.03);
  });

  it("places a wave in one centre's catchment when asked, and by the catchments otherwise", () => {
    const focused = generateFloodDay("focus", model, day(wave({ focusCentre: "oulu" })));
    const spread = generateFloodDay("focus", model, day(wave()));
    const homes = (draws: ReturnType<typeof generateFloodDay>) => {
      const counts = new Map<number, number>();
      for (let person = 0; person < draws.persons; person += 1) if (draws.wave[person] === 0) counts.set(draws.home[person], (counts.get(draws.home[person]) ?? 0) + 1);
      return counts;
    };
    expect(homes(focused).size).toBe(1);
    expect(homes(spread).size).toBe(6);
  });

  it("lets the share of calls that cannot be placed on a map be set, keeping the rest in proportion", () => {
    const shares = positionShares(archetypeProfiles["autodial-storm"], 0.5);
    expect(shares.none).toBe(0.5);
    expect(shares.handset + shares.network).toBeCloseTo(0.5, 10);
    expect(shares.handset / shares.network).toBeCloseTo(0.7 / 0.3, 10);
    expect(positionShares(archetypeProfiles["silent-bot"])).toBe(archetypeProfiles["silent-bot"].position);
    const draws = generateFloodDay("none", model, day(wave({ archetype: "autodial-storm", noPositionShare: 0.8, initiationsPerHour: 6_000 })));
    let none = 0;
    let rogue = 0;
    for (let person = 0; person < draws.persons; person += 1) {
      if (draws.wave[person] !== 0) continue;
      rogue += 1;
      if (draws.position[person] === 2) none += 1;
    }
    expect(none / rogue).toBeGreaterThan(0.75);
    expect(none / rogue).toBeLessThan(0.85);
  });

  it("refuses a day that would be too big to simulate, and a wave that makes no sense", () => {
    expect(() => generateFloodDay("big", model, day(wave({ initiationsPerHour: 1_000_000, durationMinutes: 600 })))).toThrow(RangeError);
    expect(MAX_PERSONS).toBeGreaterThan(100_000);
    for (const bad of [{ startHour: 24 }, { durationMinutes: 0 }, { initiationsPerHour: -1 }, { rampMinutes: -1 }, { noPositionShare: 1.5 }]) {
      expect(() => generateFloodDay("bad", model, day(wave(bad)))).toThrow(RangeError);
    }
  });

  it("describes every caller's tries so that a caller who never hangs up is never given a retry", () => {
    const draws = generateFloodDay("tarpit", model, day(wave({ archetype: "tarpit-bot" })));
    for (let person = 0; person < draws.persons; person += 1) {
      if (draws.wave[person] !== 0) continue;
      expect(draws.attemptCount[person]).toBe(1);
      expect(draws.patience[draws.attemptBase[person]]).toBe(Infinity);
    }
    expect(defaultProfiles.archetypes["tarpit-bot"].patienceSeconds).toBeNull();
  });
});
