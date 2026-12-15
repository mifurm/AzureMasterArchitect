// @vitest-environment node
import { describe, expect, it } from "vitest";
import { defaultStudySettings, runMatrix, runSensitivity, runStudy, scenarioFor, sensitivityKnobCount, studySteps, type StudySettings } from "./study.js";
import { presets, rungs } from "./ladder.js";
import { TIMELINE_STEPS } from "./engine.js";

const settings = (overrides: Partial<StudySettings> = {}): StudySettings => ({ ...defaultStudySettings, reps: 4, ...overrides });

describe("flood study", () => {
  it("scales every wave by the intensity and applies the share that cannot be placed on a map", () => {
    const base = scenarioFor(settings({ presetId: "blended" }));
    const bigger = scenarioFor(settings({ presetId: "blended", intensity: 2, noPositionShare: 0.9 }));
    expect(bigger.waves).toHaveLength(3);
    bigger.waves.forEach((wave, index) => {
      expect(wave.initiationsPerHour).toBe(base.waves[index].initiationsPerHour * 2);
      expect(wave.noPositionShare).toBe(0.9);
    });
    expect(base.waves.every((wave) => wave.noPositionShare === undefined)).toBe(true);
    expect(base.baseline.surges).toHaveLength(1);
  });

  it("says who is hurt and by how much, rung by rung, against the attack the lab leads with", () => {
    const study = runStudy(settings());
    expect(study.rungs.map((summary) => summary.rung.id)).toEqual(["r0", "r1", "r2", "r3", "r4", "r5"]);
    const within30 = study.rungs.map((summary) => summary.within30.mean);
    // A quiet day is about as good as it gets; the flood as it is today is far from it.
    expect(study.quiet.within30.mean).toBeGreaterThan(0.95);
    expect(within30[0]).toBeLessThan(0.4);
    // Every measure buys something against convincing calls, and nothing alone is enough.
    expect(within30[1]).toBeGreaterThan(within30[0]);
    expect(within30[2]).toBeGreaterThan(within30[1]);
    expect(within30[3]).toBeGreaterThan(within30[2]);
    expect(within30[5]).toBeGreaterThan(within30[3]);
    expect(Math.max(...within30)).toBeLessThan(study.quiet.within30.mean);
    // Genuine emergencies lost fall with it.
    expect(study.rungs[5].emergenciesNotReached.mean).toBeLessThan(study.rungs[0].emergenciesNotReached.mean * 0.5);
    for (const summary of study.rungs) {
      expect(summary.within30.low).toBeLessThanOrEqual(summary.within30.mean);
      expect(summary.within30.high).toBeGreaterThanOrEqual(summary.within30.mean);
      expect(summary.notReached.mean).toBeGreaterThanOrEqual(0);
      expect(summary.notReached.mean + summary.within30.mean).toBeLessThanOrEqual(1.000001);
    }
  });

  it("prices every lane in the callers it holds back: the lane that helps most also delays the callers who cannot be found", () => {
    const study = runStudy(settings());
    const [, , r2, r3, r4] = study.rungs;
    expect(r2.inSlowLane.persons.mean).toBe(0);
    // The campaign lane holds the genuine callers who share the campaign's origin, and the located-first lane adds the ones who cannot be placed.
    expect(r3.inSlowLane.persons.mean).toBeGreaterThan(5);
    expect(r4.inSlowLane.persons.mean).toBeGreaterThan(r3.inSlowLane.persons.mean * 1.5);
    expect(r4.inSlowLane.notReached.mean).toBeGreaterThan(0.1);
    expect(r4.unlocatable.notReached.mean).toBeGreaterThan(r3.unlocatable.notReached.mean);
  });

  it("keeps a timeline of every rung for the representative day, and a quiet day as the reference", () => {
    const study = runStudy(settings());
    expect(study.representative.runs).toHaveLength(6);
    for (const run of study.representative.runs) expect(run.timeline?.waitingOrdinary).toHaveLength(TIMELINE_STEPS);
    expect(study.representative.replication).toBeGreaterThanOrEqual(0);
    expect(study.representative.replication).toBeLessThan(4);
    expect(study.callers.rogue).toBeGreaterThan(2_000);
    expect(study.callers.genuine).toBeGreaterThan(5_000);
  });

  it("gives the same answer for the same settings, and a different one when the AI plane is down", () => {
    const a = runStudy(settings({ presetId: "silent" }));
    const b = runStudy(settings({ presetId: "silent" }));
    const down = runStudy(settings({ presetId: "silent", aiPlaneUp: false }));
    const compact = (study: ReturnType<typeof runStudy>) => JSON.stringify(study.rungs.map((summary) => [summary.within30.mean, summary.emergenciesNotReached.mean]));
    expect(compact(a)).toBe(compact(b));
    // Without detection the rungs that depend on it fall back to what the operational plane alone can do.
    expect(down.rungs[2].within30.mean).toBeLessThan(a.rungs[2].within30.mean - 0.1);
    expect(down.rungs[0].within30.mean).toBeCloseTo(a.rungs[0].within30.mean, 10);
  });

  it("names when each step happened, the median over the days in which it happened", () => {
    const study = runStudy(settings({ presetId: "silent" }));
    const [r0, r1, r2, r3] = study.rungs;
    expect(r0.timing.overloadDeclaredAt).toBeNull();
    expect(r1.timing.overloadDeclaredAt).toBeGreaterThan(14 * 3_600);
    expect(r2.timing.firstDetectionAt).toBeGreaterThan(14 * 3_600);
    expect(r2.timing.firstDetectionAt).toBeLessThan(14 * 3_600 + 600);
    expect(r3.timing.firstApprovalAt as number).toBeGreaterThan(r3.timing.firstDetectionAt as number);
  });

  it("rejects settings that make no sense", () => {
    expect(() => runStudy(settings({ reps: 0 }))).toThrow(RangeError);
    expect(() => runStudy(settings({ intensity: -1 }))).toThrow(RangeError);
    expect(() => runStudy(settings({ noPositionShare: 2 }))).toThrow(RangeError);
  });

  it("prices a throttle in the genuine callers it cuts off, and no other rung is charged for one", () => {
    const study = runStudy(settings());
    for (const summary of study.rungs.slice(0, 5)) expect(summary.throttled.persons.mean, summary.rung.id).toBe(0);
    const r5 = study.rungs[5];
    expect(r5.throttled.persons.mean).toBeGreaterThan(3);
    // The block removes most of their calls too, so most of them never get through.
    expect(r5.throttled.notReached.mean).toBeGreaterThan(0.4);
    // It helps the headline and it costs people: the emergencies not reached do not fall with it.
    expect(r5.within30.mean).toBeGreaterThan(study.rungs[4].within30.mean);
    expect(r5.emergenciesNotReached.mean).toBeGreaterThan(study.rungs[4].emergenciesNotReached.mean);
  });

  it("counts the calls dialled in the day as the engine saw them, which a defence changes", () => {
    const study = runStudy(settings());
    const dialled = study.rungs.map((summary) => summary.callsDialled.mean);
    for (const count of dialled) {
      expect(count).toBeGreaterThan(5_000);
      expect(count).toBeLessThan(40_000);
    }
    // Callers who are answered sooner dial fewer times.
    expect(dialled[5]).toBeLessThan(dialled[0]);
  });

  it("gives each rung's gain over the rung before it and over doing nothing, day by day on the same draws", () => {
    const study = runStudy(settings());
    expect(study.rungs[0].gain.overPrevious).toBeNull();
    expect(study.rungs[0].gain.overNone.mean).toBe(0);
    study.rungs.slice(1).forEach((summary, index) => {
      const before = study.rungs[index];
      expect(summary.gain.overPrevious?.mean).toBeCloseTo(summary.within30.mean - before.within30.mean, 10);
      expect(summary.gain.overNone.mean).toBeCloseTo(summary.within30.mean - study.rungs[0].within30.mean, 10);
    });
    // Against the rung before it, the campaign lane and the located-first lane both beat noise.
    expect(study.rungs[3].gain.overPrevious!.low).toBeGreaterThan(0);
    expect(study.rungs[4].gain.overPrevious!.low).toBeGreaterThan(0);
  });

  it("RF-37: gives, for the callers who needed a unit, the paired difference over the rung before it: the carrier's block does not lower it", () => {
    const study = runStudy(settings({ reps: 6 }));
    expect(study.rungs[0].gain.needingUnitOverPrevious).toBeNull();
    study.rungs.slice(1).forEach((summary, index) => {
      const before = study.rungs[index];
      expect(summary.gain.needingUnitOverPrevious?.mean, summary.rung.id).toBeCloseTo(summary.emergenciesNotReached.mean - before.emergenciesNotReached.mean, 10);
    });
    // The lanes lower the count, so what they add is below zero; the block raises it, and the difference day by day is above zero.
    expect(study.rungs[3].gain.needingUnitOverPrevious!.high).toBeLessThan(0);
    expect(study.rungs[5].gain.needingUnitOverPrevious!.low).toBeGreaterThan(0);
  });

  it("can be run a day at a time, and gives the same study as running it at once", () => {
    const wanted = settings({ presetId: "tarpit", reps: 3 });
    const steps = studySteps(wanted);
    const progress: number[] = [];
    let next = steps.next();
    while (!next.done) {
      progress.push(next.value.done);
      expect(next.value.of).toBe(3);
      next = steps.next();
    }
    expect(progress).toEqual([1, 2, 3]);
    expect(JSON.stringify(next.value.rungs)).toBe(JSON.stringify(runStudy(wanted).rungs));
  });
});

describe("flood matrix", () => {
  const matrix = runMatrix(settings({ reps: 2 }));
  const cell = (preset: string, rung: string) => matrix.cells.find((item) => item.preset === preset && item.rung === rung)!;

  it("has a cell for every attack and every rung", () => {
    expect(matrix.cells).toHaveLength(presets.length * rungs.length);
    expect(matrix.presets).toEqual(presets.map((preset) => preset.id));
    expect(matrix.rungs).toEqual(rungs.map((rung) => rung.id));
  });

  it("gives, for the attack the study is run on, the very numbers of the study: the screen shows one set of days", () => {
    const wanted = settings({ presetId: "silent", reps: 3 });
    const study = runStudy(wanted);
    const same = runMatrix(wanted);
    for (const summary of study.rungs) {
      const found = same.cells.find((item) => item.preset === "silent" && item.rung === summary.rung.id)!;
      expect(found.within30.mean).toBe(summary.within30.mean);
      expect(found.emergenciesNotReached.mean).toBe(summary.emergenciesNotReached.mean);
      expect(found.unlocatableNotReached.mean).toBe(summary.unlocatable.notReached.mean);
    }
  });

  it("shows that no rung is worse than doing nothing, and that the whole ladder does not save every attack", () => {
    for (const preset of presets) {
      expect(cell(preset.id, "r5").within30.mean, preset.id).toBeGreaterThanOrEqual(cell(preset.id, "r0").within30.mean - 0.02);
    }
    // Real handsets dialling in a burst cannot be sorted away: the burst is over before most measures act.
    expect(cell("autodial", "r5").within30.mean).toBeLessThan(0.9);
    // A silent flood is the one the assistant answers: at the rung that adds it the flood stops costing the day.
    expect(cell("silent", "r2").within30.mean).toBeGreaterThan(cell("silent", "r1").within30.mean + 0.3);
  });
});

/**
 * The 36 results the documentation quotes (docs/rogue-call-flood.md §9.2), at the six days the lab runs: for each attack and rung,
 * the share of genuine callers who got a person within 30 seconds (%), and how many callers who needed a unit never did (a day's
 * mean). Each is pinned to within half a point and one caller, so that a change to the model that moves a published result has to
 * say so: either the table in the documentation and these numbers are regenerated together, or the change is wrong.
 */
const goldens: Record<string, readonly (readonly [number, number])[]> = {
  "ai-voice": [[20.2, 196], [36.0, 103], [51.1, 70], [71.0, 27], [83.7, 16], [87.1, 23]],
  "silent": [[13.5, 192], [13.8, 170], [78.1, 18], [98.5, 1], [98.4, 2], [97.3, 9]],
  "tarpit": [[2.8, 736], [15.3, 559], [90.4, 5], [99.4, 2], [99.2, 3], [98.3, 8]],
  "autodial": [[57.0, 6], [57.0, 6], [58.8, 4], [61.2, 5], [61.5, 5], [61.5, 5]],
  "swatting": [[73.0, 17], [83.0, 12], [84.5, 10], [85.4, 9], [87.4, 8], [88.1, 10]],
  "blended": [[13.5, 361], [16.1, 288], [21.3, 204], [42.6, 102], [76.9, 42], [77.6, 45]]
};

describe("the results the documentation quotes (RF-38)", () => {
  const six = runMatrix(settings({ reps: 6 }));
  const found = (preset: string, rung: string) => six.cells.find((item) => item.preset === preset && item.rung === rung)!;

  it("has a golden for every cell of the matrix", () => {
    expect(Object.keys(goldens).sort()).toEqual(presets.map((preset) => preset.id).sort());
    for (const row of Object.values(goldens)) expect(row).toHaveLength(rungs.length);
  });

  for (const preset of presets) {
    it(`${preset.label}: every rung gives the share and the count in the table, within half a point and one caller`, () => {
      rungs.forEach((rung, index) => {
        const [share, count] = goldens[preset.id][index];
        const cell = found(preset.id, rung.id);
        expect(Math.abs(cell.within30.mean * 100 - share), `${preset.id} ${rung.id} share ${(cell.within30.mean * 100).toFixed(2)}, table ${share}`).toBeLessThanOrEqual(0.5);
        expect(Math.abs(cell.emergenciesNotReached.mean - count), `${preset.id} ${rung.id} count ${cell.emergenciesNotReached.mean.toFixed(2)}, table ${count}`).toBeLessThanOrEqual(1);
      });
    });
  }

  it("shows what the table is for: the throttle raises the share and not the callers who needed a unit, and no rung saves real handsets", () => {
    expect(found("ai-voice", "r5").within30.mean).toBeGreaterThan(found("ai-voice", "r4").within30.mean);
    expect(found("ai-voice", "r5").emergenciesNotReached.mean).toBeGreaterThan(found("ai-voice", "r4").emergenciesNotReached.mean);
    for (const rung of rungs) expect(found("autodial", rung.id).within30.mean, `autodial ${rung.id}`).toBeLessThan(0.7);
  });
});

describe("flood sensitivity", () => {
  it("ranks the unknowns by how far each moves the answer, and says what it moved from", () => {
    const sensitivity = runSensitivity(settings({ presetId: "silent", reps: 2 }), "r3");
    expect(sensitivity.rows).toHaveLength(sensitivityKnobCount);
    const swings = sensitivity.rows.map((row) => row.swing);
    expect(swings).toEqual([...swings].sort((a, b) => b - a));
    expect(sensitivity.base.within30).toBeGreaterThan(0);
    for (const row of sensitivity.rows) {
      expect(Number.isFinite(row.low.within30)).toBe(true);
      expect(Number.isFinite(row.high.within30)).toBe(true);
      expect(row.swing).toBeCloseTo(Math.abs(row.high.within30 - row.low.within30), 10);
      expect(row.priceSwing).toBeCloseTo(Math.abs(row.high.casualties - row.low.casualties), 10);
    }
    // At the campaign lane the answer hangs on how many of the calls the signature catches.
    const evasion = sensitivity.rows.find((row) => row.id === "evasion")!;
    expect(evasion.low.within30).toBeGreaterThan(evasion.high.within30);
  });

  it("starts from the study itself: the base of the ranking is the share and the count the study gives at the same rung on the same days", () => {
    const wanted = settings({ presetId: "ai-voice", reps: 3 });
    const sensitivity = runSensitivity(wanted, "r3");
    const study = runStudy(wanted);
    expect(sensitivity.base.within30).toBeCloseTo(study.rungs[3].within30.mean, 10);
    expect(sensitivity.base.emergenciesNotReached).toBeCloseTo(study.rungs[3].emergenciesNotReached.mean, 10);
  });

  it("names, at the campaign lane against the AI-voice wave, the three unknowns the answer hangs on most: what a fake costs an operator unflagged, how many evade, and what a flagged call costs", () => {
    const sensitivity = runSensitivity(settings({ presetId: "ai-voice", reps: 6 }), "r3");
    expect(sensitivity.rows.slice(0, 3).map((row) => row.id)).toEqual(["unflagged-seconds", "evasion", "flagged-seconds"]);
    // They move the answer by tens of points, where the rest move it by far less.
    expect(sensitivity.rows[2].swing).toBeGreaterThan(0.2);
    expect(sensitivity.rows[3].swing).toBeLessThan(sensitivity.rows[2].swing);
    // The volume that counts as a surge does not move the answer to a flood this size: its price is in the false trips of an ordinary day.
    expect(sensitivity.rows.find((row) => row.id === "overload-volume")!.swing).toBeLessThan(0.02);
  });

  it("ranks the price as well as the benefit: how many genuine callers share the campaign's origin decides who a lane hurts", () => {
    const sensitivity = runSensitivity(settings({ presetId: "ai-voice", reps: 3 }), "r3");
    const shared = sensitivity.rows.find((row) => row.id === "shared-origin")!;
    // The headline share barely moves with it, and the callers hurt multiply.
    expect(shared.swing).toBeLessThan(0.05);
    expect(shared.high.casualties).toBeGreaterThan(shared.low.casualties + 8);
    const byPrice = [...sensitivity.rows].sort((a, b) => b.priceSwing - a.priceSwing);
    expect(byPrice[0].id).toBe("shared-origin");
  });
});
