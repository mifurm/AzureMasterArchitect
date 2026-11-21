// @vitest-environment node

import { describe, expect, it } from "vitest";
import { actual2025, centres, illustrativeCentreWeights } from "../core/baseline.js";
import {
  applyCalibration, calibrate, calibrateCached, calibratedModel, calibrationTargets, centreIds, defaultAi, defaultAssumptions, generateDay,
  hourlyShare, impliedOccupancy, intervalOf, normalDay, plannedSeats, publishedNetworkedShare2024, simulateBaseline, simulateDay,
  simulateReplications, tCritical95, type AiParams, type DayDraws, type NetworkModel, type Scenario
} from "./queue-sim.js";

const model: NetworkModel = calibratedModel();
const noAi: AiParams = { handlingReduction: 0, nonBelongingDeflection: 0, aiAvailability: 1 };
const average = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

/** A hand-made day on a network with one seat per centre, so that every call's fate can be worked out on paper. */
const tinyModel: NetworkModel = {
  ...defaultAssumptions, callsPerDay: 1, meanServiceSeconds: 100, minSeatsPerCentre: 1, seatScale: 1, pickupSeconds: 0
};
const craft = (calls: { time: number; home: number; service?: number }[]): DayDraws => ({
  count: calls.length,
  time: Float64Array.from(calls.map((call) => call.time)),
  home: Uint8Array.from(calls.map((call) => call.home)),
  service: Float64Array.from(calls.map((call) => call.service ?? 1)),
  nonBelonging: new Uint8Array(calls.length),
  aiUp: new Float64Array(calls.length).fill(0.5),
  deflect: new Float64Array(calls.length).fill(0.5),
  seatRounding: new Float64Array(centreIds.length * 24).fill(0.5)
});
const log = (draws: DayDraws, overrides: Partial<NetworkModel> = {}) => {
  const day = simulateDay(draws, { ...tinyModel, ...overrides }, normalDay, null, true);
  const calls = day.detail?.calls;
  if (!calls) throw new Error("detail was requested");
  return { day, calls };
};

describe("demand profile and seat plan", () => {
  it("normalises the hourly profile and peaks in the late afternoon above a night trough", () => {
    expect(hourlyShare).toHaveLength(24);
    expect(hourlyShare.reduce((sum, share) => sum + share, 0)).toBeCloseTo(1, 12);
    const peak = hourlyShare.indexOf(Math.max(...hourlyShare));
    const trough = hourlyShare.indexOf(Math.min(...hourlyShare));
    expect([15, 16, 17]).toContain(peak);
    expect([3, 4, 5]).toContain(trough);
    expect(hourlyShare[peak] / hourlyShare[trough]).toBeGreaterThan(3);
    for (let hour = 1; hour < 24; hour += 1) expect(hourlyShare[hour] / hourlyShare[hour - 1]).toBeLessThan(1.5);
  });

  it("sizes the roster from the published 7.3 notifications per operator-hour, so occupancy is about 65%", () => {
    expect(impliedOccupancy(defaultAssumptions)).toBeCloseTo((320 * 7.3) / 3600, 10);
    expect(impliedOccupancy(defaultAssumptions)).toBeGreaterThan(0.64);
    expect(impliedOccupancy(defaultAssumptions)).toBeLessThan(0.66);
    const plan = plannedSeats({ ...defaultAssumptions, seatScale: 1, pickupSeconds: 0 });
    const seatHours = plan.flat().reduce((sum, seats) => sum + seats, 0);
    expect(seatHours).toBeGreaterThan(0.98 * (actual2025.notificationsPerDay / 7.3));
    expect(seatHours).toBeLessThan(1.03 * (actual2025.notificationsPerDay / 7.3));
    const day = simulateDay(generateDay("occupancy", defaultAssumptions), { ...defaultAssumptions, seatScale: 1, pickupSeconds: 0 }, normalDay, null);
    expect(day.occupancy).toBeGreaterThan(0.6);
    expect(day.occupancy).toBeLessThan(0.7);
  });

  it("follows demand with a lag and never drops below the minimum seats", () => {
    const base: NetworkModel = { ...defaultAssumptions, seatScale: 1, pickupSeconds: 0 };
    const plan = plannedSeats(base);
    const kerava = centreIds.indexOf("kerava");
    const expected = (hour: number) => Math.max(2, Math.round((7300 * illustrativeCentreWeights.kerava * hourlyShare[hour]) / 7.3));
    expect(plan[kerava][7]).toBe(expected(6));
    expect(plan[kerava][17]).toBe(expected(16));
    expect(plan[kerava][0]).toBe(expected(23));
    expect(Math.min(...plan.flat())).toBeGreaterThanOrEqual(2);
    expect(plannedSeats({ ...base, seatLagHours: 0 })[kerava][7]).toBe(expected(7));
    expect(plannedSeats({ ...base, seatScale: 2 })[kerava][17]).toBe(Math.round(2 * 7300 * illustrativeCentreWeights.kerava * hourlyShare[16] / 7.3));
  });

  it("removes seats with sick leave, unbiased in expectation", () => {
    const draws = generateDay("sick", model);
    const planned = plannedSeats(model).flat().reduce((sum, seats) => sum + seats, 0);
    const seats = (sickLeave: number) => simulateDay(draws, model, { ...normalDay, sickLeave }, null)
      .centres.flatMap((centre) => centre.seats).reduce((sum, count) => sum + count, 0);
    expect(seats(0)).toBe(planned);
    expect(seats(0.2) / planned).toBeGreaterThan(0.77);
    expect(seats(0.2) / planned).toBeLessThan(0.83);
    expect(seats(0.4)).toBeLessThan(seats(0.2));
  });
});

describe("arrivals", () => {
  const days = Array.from({ length: 20 }, (_, index) => generateDay(`arrivals:${index}`, defaultAssumptions));

  it("draws about the chosen notifications per day, split by the illustrative catchment weights", () => {
    expect(average(days.map((day) => day.count))).toBeGreaterThan(7300 * 0.99);
    expect(average(days.map((day) => day.count))).toBeLessThan(7300 * 1.01);
    const total = days.reduce((sum, day) => sum + day.count, 0);
    centreIds.forEach((id, centre) => {
      const homed = days.reduce((sum, day) => sum + day.home.filter((home) => home === centre).length, 0);
      expect(homed / total).toBeCloseTo(illustrativeCentreWeights[id], 1);
      expect(Math.abs(homed / total - illustrativeCentreWeights[id])).toBeLessThan(0.015);
    });
  });

  it("follows the time-of-day profile and the published non-belonging share", () => {
    const inHour = (hour: number) => days.reduce((sum, day) => sum + day.time.filter((time) => Math.floor(time / 3600) === hour).length, 0);
    expect(inHour(17) / inHour(4)).toBeGreaterThan((hourlyShare[17] / hourlyShare[4]) * 0.88);
    expect(inHour(17) / inHour(4)).toBeLessThan((hourlyShare[17] / hourlyShare[4]) * 1.12);
    const nonBelonging = days.reduce((sum, day) => sum + day.nonBelonging.reduce((count, flag) => count + flag, 0), 0);
    expect(nonBelonging / days.reduce((sum, day) => sum + day.count, 0)).toBeCloseTo(505_000 / 2_652_550, 1);
  });

  it("sorts arrivals and rescales the volume with callsPerDay", () => {
    for (const day of days.slice(0, 3)) {
      for (let index = 1; index < day.count; index += 1) expect(day.time[index]).toBeGreaterThanOrEqual(day.time[index - 1]);
      expect(day.time[day.count - 1]).toBeLessThan(86_400);
    }
    const busier = generateDay("scale", { ...defaultAssumptions, callsPerDay: 14_600 });
    expect(busier.count).toBeGreaterThan(14_600 * 0.95);
    expect(busier.count).toBeLessThan(14_600 * 1.05);
  });

  it("is reproducible for a seed and different for another", () => {
    const a = generateDay("same", defaultAssumptions);
    const b = generateDay("same", defaultAssumptions);
    const c = generateDay("other", defaultAssumptions);
    expect(Array.from(a.time)).toEqual(Array.from(b.time));
    expect(Array.from(a.service)).toEqual(Array.from(b.service));
    expect(Array.from(c.time)).not.toEqual(Array.from(a.time));
  });

  it("draws unit-mean log-normal handling multipliers with the configured spread", () => {
    const all = days.flatMap((day) => Array.from(day.service));
    const mean = average(all);
    const variance = average(all.map((value) => (value - mean) ** 2));
    expect(mean).toBeGreaterThan(0.98);
    expect(mean).toBeLessThan(1.02);
    expect(Math.sqrt(variance) / mean).toBeGreaterThan(0.55);
    expect(Math.sqrt(variance) / mean).toBeLessThan(0.65);
  });
});

describe("scenario events", () => {
  const normal = generateDay("events", defaultAssumptions);
  const inWindow = (day: DayDraws, from: number, to: number, centre?: number) => {
    let count = 0;
    for (let index = 0; index < day.count; index += 1) {
      if (day.time[index] >= from * 3600 && day.time[index] < to * 3600 && (centre === undefined || day.home[index] === centre)) count += 1;
    }
    return count;
  };

  it("multiplies arrivals inside a network-wide surge only", () => {
    const surge: Scenario = { sickLeave: 0, surges: [{ multiplier: 2, startHour: 10, durationHours: 6 }], bursts: [] };
    const surged = generateDay("events", defaultAssumptions, surge);
    expect(inWindow(surged, 10, 16)).toBeGreaterThan(inWindow(normal, 10, 16) * 1.8);
    expect(inWindow(surged, 10, 16)).toBeLessThan(inWindow(normal, 10, 16) * 2.2);
    expect(inWindow(surged, 0, 10)).toBe(inWindow(normal, 0, 10));
    expect(inWindow(surged, 16, 24)).toBe(inWindow(normal, 16, 24));
  });

  it("confines a storm to one centre and leaves the other centres' arrivals untouched", () => {
    const oulu = centreIds.indexOf("oulu");
    const storm: Scenario = { sickLeave: 0, surges: [{ multiplier: 3, startHour: 15, durationHours: 4, focusCentre: "oulu" }], bursts: [] };
    const stormy = generateDay("events", defaultAssumptions, storm);
    expect(inWindow(stormy, 15, 19, oulu)).toBeGreaterThan(inWindow(normal, 15, 19, oulu) * 2.5);
    for (const centre of centreIds.keys()) {
      if (centre === oulu) continue;
      expect(inWindow(stormy, 0, 24, centre)).toBe(inWindow(normal, 0, 24, centre));
    }
  });

  it("adds exactly the burst's extra calls inside its window", () => {
    const burst: Scenario = { sickLeave: 0, surges: [], bursts: [{ extraCalls: 250, startHour: 14, withinMinutes: 5 }] };
    const spiked = generateDay("events", defaultAssumptions, burst);
    expect(spiked.count - normal.count).toBe(250);
    expect(inWindow(spiked, 14, 14 + 5 / 60) - inWindow(normal, 14, 14 + 5 / 60)).toBe(250);
    const focused = generateDay("events", defaultAssumptions, { ...burst, bursts: [{ ...burst.bursts[0], focusCentre: "turku" }] });
    const turku = centreIds.indexOf("turku");
    expect(inWindow(focused, 14, 14 + 5 / 60, turku) - inWindow(normal, 14, 14 + 5 / 60, turku)).toBe(250);
  });

  it("rejects impossible scenarios", () => {
    const bad = (scenario: Scenario) => () => generateDay("bad", defaultAssumptions, scenario);
    expect(bad({ ...normalDay, sickLeave: 0.95 })).toThrow(RangeError);
    expect(bad({ ...normalDay, sickLeave: -0.1 })).toThrow(RangeError);
    expect(bad({ ...normalDay, surges: [{ multiplier: -1, startHour: 1, durationHours: 1 }] })).toThrow(RangeError);
    expect(bad({ ...normalDay, surges: [{ multiplier: 2, startHour: 24, durationHours: 1 }] })).toThrow(RangeError);
    expect(bad({ ...normalDay, bursts: [{ extraCalls: 1.5, startHour: 1, withinMinutes: 5 }] })).toThrow(RangeError);
    expect(bad({ ...normalDay, bursts: [{ extraCalls: 10, startHour: 1, withinMinutes: 0 }] })).toThrow(RangeError);
    expect(() => generateDay("bad", { ...defaultAssumptions, callsPerDay: 0 })).toThrow(RangeError);
    expect(() => simulateDay(normal, model, normalDay, { ...defaultAi, aiAvailability: 1.2 })).toThrow(RangeError);
  });
});

describe("queueing and the overflow rule", () => {
  it("serves a single seat first-come-first-served when overflow is switched off", () => {
    const draws = craft([{ time: 0, home: 0 }, { time: 1, home: 0 }, { time: 2, home: 0 }]);
    const { calls } = log(draws, { overflowAfterSeconds: 1e9 });
    expect(Array.from(calls.start)).toEqual([0, 100, 200]);
    expect(Array.from(calls.end)).toEqual([100, 200, 300]);
    expect(Array.from(calls.transferred)).toEqual([0, 0, 0]);
  });

  it("keeps a call at home while its wait is within the threshold", () => {
    const { calls } = log(craft([{ time: 0, home: 0, service: 0.1 }, { time: 1, home: 0 }]));
    expect(calls.start[1]).toBe(10);
    expect(Array.from(calls.transferred)).toEqual([0, 0]);
  });

  it("transfers a call above the threshold and charges the transfer penalty", () => {
    const { calls, day } = log(craft([{ time: 0, home: 0 }, { time: 1, home: 0 }]));
    expect(calls.transferred[1]).toBe(1);
    expect(calls.served[1]).not.toBe(0);
    expect(calls.queuedAt[1]).toBe(4);
    expect(calls.start[1] - calls.arrival[1]).toBe(3);
    expect(day.overflowShare).toBe(0.5);
    expect(day.centres[0].transferredOut).toBe(1);
    expect(day.centres.reduce((sum, centre) => sum + centre.transferredIn, 0)).toBe(1);
  });

  it("uses the configured threshold and penalty", () => {
    const draws = craft([{ time: 0, home: 0 }, { time: 1, home: 0 }]);
    expect(log(draws, { overflowAfterSeconds: 120 }).calls.transferred[1]).toBe(0);
    expect(log(draws, { overflowAfterSeconds: 98 }).calls.transferred[1]).toBe(1);
    expect(log(draws, { overflowAfterSeconds: 99.5 }).calls.transferred[1]).toBe(0);
    expect(log(draws, { transferPenaltySeconds: 7 }).calls.start[1]).toBe(8);
  });

  it("sends an overflowing call to the centre that can answer soonest", () => {
    const draws = craft([
      { time: 0, home: 1 }, { time: 0.1, home: 2 }, { time: 0.2, home: 3 }, { time: 0.3, home: 4 }, { time: 0.4, home: 5 },
      { time: 0.5, home: 0, service: 0.5 }, { time: 1, home: 0 }
    ]);
    const { calls } = log(draws);
    expect(calls.start[5]).toBe(0.5);
    expect(calls.transferred[6]).toBe(0);
    expect(calls.start[6]).toBe(50.5);
  });

  it("does not transfer when no other centre would answer sooner, even above the threshold", () => {
    const draws = craft([0, 1, 2, 3, 4, 5].map((home) => ({ time: home * 0.1, home })).concat([{ time: 1, home: 0 }]));
    const { calls } = log(draws);
    expect(calls.start[6] - calls.arrival[6]).toBeGreaterThan(10);
    expect(calls.transferred[6]).toBe(0);
    expect(calls.served[6]).toBe(0);
  });

  it("never transfers when seats are plentiful, and transfers more when seats are scarce", () => {
    const draws = generateDay("overflow", model);
    const roomy = simulateDay(draws, { ...model, seatScale: 4 }, normalDay, null);
    const tight = simulateDay(draws, { ...model, seatScale: 0.85 }, normalDay, null);
    const normal = simulateDay(draws, model, normalDay, null);
    expect(roomy.overflowShare).toBe(0);
    expect(tight.overflowShare).toBeGreaterThan(normal.overflowShare);
    expect(simulateDay(draws, { ...model, overflowAfterSeconds: 1e9 }, normalDay, null).overflowShare).toBe(0);
  });

  it("adds the constant pickup time to every answer", () => {
    const draws = craft([{ time: 0, home: 0 }, { time: 500, home: 1 }]);
    const without = simulateDay(draws, { ...tinyModel, pickupSeconds: 0 }, normalDay, null);
    const withPickup = simulateDay(draws, { ...tinyModel, pickupSeconds: 4.5 }, normalDay, null);
    expect(without.meanAnswerSeconds).toBe(0);
    expect(withPickup.meanAnswerSeconds).toBe(4.5);
    expect(withPickup.within30Percent).toBe(100);
  });
});

describe("conservation and capacity", () => {
  const scenario: Scenario = { sickLeave: 0.1, surges: [{ multiplier: 1.4, startHour: 12, durationHours: 8 }], bursts: [{ extraCalls: 120, startHour: 9, withinMinutes: 5 }] };
  const draws = generateDay("conservation", model, scenario);

  for (const [name, ai] of [["without AI", null], ["with AI", defaultAi]] as const) {
    it(`answers every arrival exactly once ${name}`, () => {
      const day = simulateDay(draws, model, scenario, ai, true);
      const calls = day.detail?.calls;
      expect(calls).toBeDefined();
      if (!calls) return;
      expect(day.arrivals).toBe(draws.count);
      expect(day.answered + day.deflected).toBe(draws.count);
      expect(day.centres.reduce((sum, centre) => sum + centre.answered, 0)).toBe(day.answered);
      expect(day.centres.reduce((sum, centre) => sum + centre.offered, 0)).toBe(day.answered);
      let operator = 0;
      for (let index = 0; index < draws.count; index += 1) {
        if (calls.served[index] < 0) continue;
        operator += 1;
        expect(calls.queuedAt[index]).toBeGreaterThanOrEqual(calls.arrival[index]);
        expect(calls.start[index]).toBeGreaterThanOrEqual(calls.queuedAt[index]);
        expect(calls.end[index]).toBeGreaterThan(calls.start[index]);
      }
      expect(operator).toBe(day.answered);
      if (ai === null) expect(day.deflected).toBe(0);
    });

    it(`never has more calls in service at a centre than it has seats ${name}`, () => {
      const day = simulateDay(draws, model, scenario, ai, true);
      const calls = day.detail?.calls;
      if (!calls) throw new Error("detail was requested");
      day.centres.forEach((centre, index) => {
        const events: [number, number][] = [];
        for (let call = 0; call < draws.count; call += 1) {
          if (calls.served[call] !== index) continue;
          events.push([calls.start[call], 1], [calls.end[call], -1]);
        }
        events.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
        let running = 0;
        let peak = 0;
        for (const [, change] of events) {
          running += change;
          peak = Math.max(peak, running);
        }
        expect(peak).toBeLessThanOrEqual(Math.max(...centre.seats));
      });
    });
  }

  it("keeps utilisation, queue and timeline outputs well formed", () => {
    const day = simulateDay(draws, model, scenario, null, true);
    for (const centre of day.centres) {
      expect(centre.utilisation).toHaveLength(24);
      for (const value of centre.utilisation) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(1);
      }
      expect(centre.peakQueue).toBeLessThanOrEqual(day.peakQueue);
    }
    const timeline = day.detail?.timeline;
    expect(timeline?.stepSeconds).toBe(300);
    expect(timeline?.queue).toHaveLength(6);
    expect(timeline?.queue[0]).toHaveLength(288);
    expect(timeline?.busy[0]).toHaveLength(288);
    expect(timeline?.network).toHaveLength(288);
    expect(Math.max(...(timeline?.network ?? []))).toBe(day.peakQueue);
    (timeline?.network ?? []).forEach((total, step) => {
      const perCentre = (timeline?.queue ?? []).map((row) => row[step]);
      expect(total).toBeGreaterThanOrEqual(Math.max(...perCentre));
      expect(total).toBeLessThanOrEqual(perCentre.reduce((sum, length) => sum + length, 0));
    });
    expect(day.peakQueue).toBeGreaterThan(20);
    expect(day.peakQueueAtSecond).toBeGreaterThanOrEqual(9 * 3600);
    expect(day.p50AnswerSeconds).toBeLessThanOrEqual(day.p95AnswerSeconds);
    expect(day.p95AnswerSeconds).toBeLessThanOrEqual(day.p99AnswerSeconds);
    expect(day.over60Share).toBeGreaterThan(0);
    expect(day.within30Percent).toBeLessThan(100);
  });

  it("shows busier seats at the busier hours", () => {
    const quiet = simulateDay(generateDay("hours", model), model, normalDay, null);
    const kerava = quiet.centres[centreIds.indexOf("kerava")];
    expect(average(kerava.utilisation.slice(11, 19))).toBeGreaterThan(0.4);
    expect(average(kerava.utilisation.slice(11, 19))).toBeLessThan(0.9);
  });
});

describe("AI assistance on common random numbers", () => {
  it("changes nothing when the AI does nothing", () => {
    const draws = generateDay("zero", model);
    const base = simulateDay(draws, model, normalDay, null);
    expect(simulateDay(draws, model, normalDay, noAi)).toEqual(base);
    expect(simulateDay(draws, model, normalDay, { ...defaultAi, aiAvailability: 0 })).toEqual(base);
  });

  it("never makes the mean wait worse, in a normal day and under stress", () => {
    const scenarios: Scenario[] = [
      normalDay,
      { ...normalDay, sickLeave: 0.15 },
      { sickLeave: 0, surges: [{ multiplier: 1.4, startHour: 12, durationHours: 10 }], bursts: [] },
      { sickLeave: 0, surges: [], bursts: [{ extraCalls: 200, startHour: 14, withinMinutes: 5 }] }
    ];
    for (const scenario of scenarios) {
      for (const seed of ["a", "b", "c", "d", "e"]) {
        const draws = generateDay(seed, model, scenario);
        const base = simulateDay(draws, model, scenario, null);
        const assisted = simulateDay(draws, model, scenario, defaultAi);
        expect(assisted.meanAnswerSeconds).toBeLessThanOrEqual(base.meanAnswerSeconds);
        expect(assisted.workSeconds).toBeLessThan(base.workSeconds);
        expect(assisted.peakQueue).toBeLessThanOrEqual(base.peakQueue);
      }
    }
  });

  it("improves monotonically with the handling-time reduction and the availability", () => {
    const scenario: Scenario = { ...normalDay, sickLeave: 0.12 };
    const draws = Array.from({ length: 6 }, (_, index) => generateDay(`mono:${index}`, model, scenario));
    const meanWait = (ai: AiParams) => average(draws.map((day) => simulateDay(day, model, scenario, ai).meanAnswerSeconds));
    const reductions = [0, 0.1, 0.2, 0.3].map((handlingReduction) => meanWait({ ...noAi, handlingReduction }));
    for (let index = 1; index < reductions.length; index += 1) expect(reductions[index]).toBeLessThanOrEqual(reductions[index - 1]);
    expect(reductions[3]).toBeLessThan(reductions[0]);
    const availabilities = [1, 0.7, 0.3, 0].map((aiAvailability) => meanWait({ ...defaultAi, aiAvailability }));
    for (let index = 1; index < availabilities.length; index += 1) expect(availabilities[index]).toBeGreaterThanOrEqual(availabilities[index - 1]);
    expect(availabilities[3]).toBeGreaterThan(availabilities[0]);
  });

  it("deflects the stated share of non-belonging calls and reports them apart from the answer statistics", () => {
    const draws = generateDay("deflect", model);
    const deflecting: AiParams = { handlingReduction: 0, nonBelongingDeflection: 0.3, aiAvailability: 1 };
    const day = simulateDay(draws, model, normalDay, deflecting);
    const nonBelonging = draws.nonBelonging.reduce((sum, flag) => sum + flag, 0);
    expect(day.deflected).toBeGreaterThan(0.24 * nonBelonging);
    expect(day.deflected).toBeLessThan(0.36 * nonBelonging);
    expect(day.answered).toBe(draws.count - day.deflected);
    const half = simulateDay(draws, model, normalDay, { ...deflecting, aiAvailability: 0.5 });
    expect(half.deflected).toBeLessThan(day.deflected);
    expect(half.deflected).toBeGreaterThan(0.35 * day.deflected);
  });

  it("measures a workload reduction close to the analytic expectation", () => {
    const summary = simulateReplications({ seed: "work", reps: 10, model });
    const expected = 0.99 * (1 - 0.85 * (1 - (505_000 / 2_652_550) * 0.3));
    expect(summary.workloadReduction.mean).toBeGreaterThan(expected - 0.01);
    expect(summary.workloadReduction.mean).toBeLessThan(expected + 0.01);
  });

  it("makes more sick leave raise the wait, and the AI lower it, with a paired confidence interval that excludes zero", () => {
    const meanOf = (sickLeave: number) => simulateReplications({ seed: "sick-sweep", reps: 8, model, scenario: { ...normalDay, sickLeave } });
    const sweep = [0, 0.1, 0.2].map(meanOf);
    expect(sweep[1].baseline.meanAnswerSeconds.mean).toBeGreaterThan(sweep[0].baseline.meanAnswerSeconds.mean);
    expect(sweep[2].baseline.meanAnswerSeconds.mean).toBeGreaterThan(sweep[1].baseline.meanAnswerSeconds.mean);
    expect(sweep[2].baseline.within30Percent.mean).toBeLessThan(sweep[0].baseline.within30Percent.mean);
    for (const result of sweep) {
      expect(result.assisted.meanAnswerSeconds.mean).toBeLessThan(result.baseline.meanAnswerSeconds.mean);
      expect(result.difference.meanAnswerSeconds.high).toBeLessThan(0);
    }
  });
});

describe("replications and confidence intervals", () => {
  it("is reproducible and returns means with 95% intervals that contain them", () => {
    const a = simulateReplications({ seed: "repro", reps: 6, model });
    const b = simulateReplications({ seed: "repro", reps: 6, model });
    expect(a.baseline).toEqual(b.baseline);
    expect(a.assisted).toEqual(b.assisted);
    expect(simulateReplications({ seed: "different", reps: 6, model }).baseline).not.toEqual(a.baseline);
    for (const kpi of [a.baseline.meanAnswerSeconds, a.assisted.within30Percent, a.baseline.p95AnswerSeconds]) {
      expect(kpi.low).toBeLessThanOrEqual(kpi.mean);
      expect(kpi.high).toBeGreaterThanOrEqual(kpi.mean);
      expect(kpi.n).toBe(6);
    }
  });

  it("narrows the interval as replications increase", () => {
    const width = (reps: number) => {
      const interval = simulateReplications({ seed: "width", reps, model }).baseline.meanAnswerSeconds;
      return interval.high - interval.low;
    };
    expect(width(40)).toBeLessThan(width(6) * 0.7);
  });

  it("picks a representative replication with the full timeline for animation", () => {
    const summary = simulateReplications({ seed: "rep", reps: 9, model });
    expect(summary.representative.replication).toBeGreaterThanOrEqual(0);
    expect(summary.representative.replication).toBeLessThan(9);
    expect(summary.representative.baseline.detail?.timeline.queue).toHaveLength(6);
    expect(summary.representative.assisted.detail?.calls.arrival).toBe(summary.representative.baseline.detail?.calls.arrival);
    expect(summary.representative.baseline.arrivals).toBe(summary.representative.assisted.arrivals);
  });

  it("rejects a non-positive replication count", () => {
    expect(() => simulateReplications({ seed: 1, reps: 0, model })).toThrow(RangeError);
    expect(() => simulateBaseline({ seed: 1, reps: 1.5, model })).toThrow(RangeError);
  });

  it("computes Student-t intervals", () => {
    expect(tCritical95(1)).toBeCloseTo(12.706, 3);
    expect(tCritical95(29)).toBeCloseTo(2.045, 3);
    expect(tCritical95(40)).toBeCloseTo(2.021, 2);
    expect(tCritical95(1000)).toBeCloseTo(1.962, 2);
    expect(Number.isNaN(tCritical95(0))).toBe(true);
    const interval = intervalOf([1, 2, 3, 4, 5]);
    expect(interval.mean).toBe(3);
    expect(interval.sd).toBeCloseTo(Math.sqrt(2.5), 10);
    expect(interval.high - interval.mean).toBeCloseTo((2.776 * Math.sqrt(2.5)) / Math.sqrt(5), 3);
    expect(intervalOf([7])).toEqual({ mean: 7, low: 7, high: 7, sd: 0, n: 1 });
  });
});

describe("calibration to the published 2025 answer times", () => {
  const calibration = calibrate();

  it("targets only the two published figures", () => {
    expect(calibrationTargets).toEqual({ meanAnswerSeconds: 6, within30Percent: 98 });
    expect(Object.keys(calibration.targets).sort()).toEqual(["meanAnswerSeconds", "within30Percent"]);
  });

  it("converges and reproduces 6 s and 98% on the days it was fitted to", () => {
    expect(calibration.converged).toBe(true);
    expect(Math.abs(calibration.achieved.meanAnswerSeconds - 6)).toBeLessThan(0.15);
    expect(Math.abs(calibration.achieved.within30Percent - 98)).toBeLessThan(0.5);
    expect(calibration.pickupSeconds).toBeGreaterThan(2);
    expect(calibration.pickupSeconds).toBeLessThan(6);
  });

  it("lands within +/-0.5 s of 6 s and +/-1.5 pp of 98% on independent days", () => {
    const check = simulateBaseline({ seed: "independent-days", reps: 30, model: applyCalibration(defaultAssumptions, calibration) });
    expect(Math.abs(check.meanAnswerSeconds.mean - 6)).toBeLessThan(0.5);
    expect(Math.abs(check.within30Percent.mean - 98)).toBeLessThan(1.5);
  });

  it("needs almost no seat scaling, which supports the 320 s handling assumption", () => {
    expect(calibration.seatScale).toBeGreaterThan(0.9);
    expect(calibration.seatScale).toBeLessThan(1.15);
  });

  it("is reproducible and caches by assumptions", () => {
    expect(calibrate()).toEqual(calibration);
    expect(calibrateCached()).toBe(calibrateCached());
    expect(calibratedModel()).toEqual(calibratedModel());
    expect(calibratedModel().pickupSeconds).toBe(calibration.pickupSeconds);
    expect(calibratedModel().seatScale).toBe(calibration.seatScale);
  });

  it("refits when the handling-time assumption changes: longer handling needs more seats to match the same speed", () => {
    const longer = calibrate({ ...defaultAssumptions, meanServiceSeconds: 400 });
    expect(longer.converged).toBe(true);
    expect(longer.seatScale).toBeGreaterThan(calibration.seatScale);
    expect(Math.abs(longer.achieved.meanAnswerSeconds - 6)).toBeLessThan(0.2);
  });

  it("is not fitted to the overflow share: the baseline lands near the published 13% for 2024", () => {
    expect(publishedNetworkedShare2024.share).toBe(0.13);
    const check = simulateBaseline({ seed: "overflow-check", reps: 20, model });
    expect(Math.abs(check.overflowShare.mean - publishedNetworkedShare2024.share)).toBeLessThan(0.05);
    expect(centres).toHaveLength(6);
  });

  it("converges across the handling times the screen offers", () => {
    for (const meanServiceSeconds of [240, 420]) {
      expect(calibrate({ ...defaultAssumptions, meanServiceSeconds }, { reps: 12 }).converged).toBe(true);
    }
  });

  it("says so when it cannot reach the published speed instead of reporting a fit", () => {
    const hopeless = calibrate({ ...defaultAssumptions, meanServiceSeconds: 30 }, { reps: 6 });
    expect(hopeless.converged).toBe(false);
    expect(Math.abs(hopeless.achieved.within30Percent - 98)).toBeGreaterThan(0.5);
  });
});

describe("performance", () => {
  const timed = <T>(run: () => T): [T, number] => {
    const start = performance.now();
    const value = run();
    return [value, performance.now() - start];
  };

  it("simulates a day of about 7,300 calls in under 150 ms", () => {
    const durations = [0, 1, 2].map((index) => timed(() => {
      const draws = generateDay(`perf:${index}`, model);
      return simulateDay(draws, model, normalDay, defaultAi);
    })[1]);
    expect(Math.min(...durations)).toBeLessThan(150);
  });

  it("runs 30 replications of both scenarios in under 1.5 s", () => {
    const [summary, duration] = timed(() => simulateReplications({ seed: "perf", reps: 30, model }));
    expect(summary.reps).toBe(30);
    expect(duration).toBeLessThan(1500);
  });

  it("recalibrates in well under the click budget", () => {
    const [, duration] = timed(() => calibrate({ ...defaultAssumptions, meanServiceSeconds: 350 }));
    expect(duration).toBeLessThan(1500);
  });
});
