// @vitest-environment node
import { describe, expect, it } from "vitest";
import { defaultStudySettings, runMatrix, runSensitivity, runStudy, scenarioFor, studySteps, type StudySettings } from "./study.js";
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
    expect(r3.inSlowLane.persons.mean).toBeGreaterThanOrEqual(0);
    expect(r4.inSlowLane.persons.mean).toBeGreaterThan(r3.inSlowLane.persons.mean);
    expect(r4.inSlowLane.notReached.mean).toBeGreaterThan(0);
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
 * The headline results the documentation quotes (docs/rogue-call-flood.md, section 9.2), at the six days the lab runs. Each
 * is pinned to a band around the number in the table, so that a change to the model that moves a published result has to say
 * so: either the band is widened and the table rewritten, or the change is wrong.
 */
describe("the results the documentation quotes", () => {
  const six = runMatrix(settings({ reps: 6 }));
  const share = (preset: string, rung: string): number => six.cells.find((item) => item.preset === preset && item.rung === rung)!.within30.mean * 100;
  const lost = (preset: string, rung: string): number => six.cells.find((item) => item.preset === preset && item.rung === rung)!.emergenciesNotReached.mean;
  const within = (value: number, low: number, high: number, label: string) => {
    expect(value, label).toBeGreaterThanOrEqual(low);
    expect(value, label).toBeLessThanOrEqual(high);
  };

  it("holds for the AI-voice wave: the ladder lifts the share from a fifth to the high eighties, and the last rung raises the share without lowering the emergencies lost", () => {
    within(share("ai-voice", "r0"), 15, 26, "AI-voice R0");
    within(share("ai-voice", "r3"), 65, 77, "AI-voice R3");
    within(share("ai-voice", "r4"), 78, 90, "AI-voice R4");
    within(share("ai-voice", "r5"), 82, 93, "AI-voice R5");
    within(lost("ai-voice", "r0"), 150, 250, "AI-voice emergencies at R0");
    expect(lost("ai-voice", "r5"), "the throttle helps the headline and not the emergencies").toBeGreaterThan(lost("ai-voice", "r4"));
  });

  it("holds for a flood that only holds the seats: recognised, it is cheap to beat", () => {
    within(share("silent", "r0"), 9, 20, "silent R0");
    within(share("silent", "r2"), 70, 88, "silent R2");
    expect(share("silent", "r3")).toBeGreaterThan(94);
    expect(share("tarpit", "r0")).toBeLessThan(9);
    within(share("tarpit", "r2"), 82, 96, "tarpit R2");
    expect(share("tarpit", "r3")).toBeGreaterThan(94);
  });

  it("holds for the attacks no rung beats: real handsets, a hoax that needs a person, and the combined day", () => {
    for (const rung of rungs) within(share("autodial", rung.id), 52, 67, `autodial ${rung.id}`);
    for (const rung of rungs) expect(share("swatting", rung.id), `swatting ${rung.id}`).toBeLessThan(93);
    within(share("swatting", "r0"), 67, 79, "swatting R0");
    expect(share("blended", "r0")).toBeLessThan(19);
    within(share("blended", "r3"), 36, 51, "Midsummer R3");
    within(share("blended", "r4"), 70, 85, "Midsummer R4");
  });
});

describe("flood sensitivity", () => {
  it("ranks the unknowns by how far each moves the answer, and says what it moved from", () => {
    const sensitivity = runSensitivity(settings({ presetId: "silent", reps: 2 }), "r3");
    expect(sensitivity.rows.length).toBeGreaterThanOrEqual(10);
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

  it("ranks the price as well as the benefit: how many genuine callers share the campaign's origin decides who a lane hurts", () => {
    const sensitivity = runSensitivity(settings({ presetId: "ai-voice", reps: 3 }), "r3");
    const shared = sensitivity.rows.find((row) => row.id === "shared-origin")!;
    // The headline share barely moves with it, and the callers hurt multiply.
    expect(shared.swing).toBeLessThan(0.05);
    expect(shared.high.casualties).toBeGreaterThan(shared.low.casualties + 8);
    const byPrice = [...sensitivity.rows].sort((a, b) => b.priceSwing - a.priceSwing);
    expect(byPrice.slice(0, 3).map((row) => row.id)).toContain("shared-origin");
  });
});
