import { describe, expect, it } from "vitest";
import { scenarios } from "../../../server/data/scenarios";
import {
  arrivalGapMs, callsToOverflow, deskStatus, formatDuration, incidentNumber, languageCode, nextArrivalDelay, nextToAnswer,
  overflowAfterMs, overflowCentreFor, queueTone, seededRandom, shiftMetrics, shiftTemplates, templateAt, type ShiftCall
} from "./model";

const call = (overrides: Partial<ShiftCall> & Pick<ShiftCall, "id">): ShiftCall => ({
  sequence: 1,
  state: "waiting",
  arrivedAt: 0,
  template: { scenarioId: "fi-chest-pain", channel: "voice", number: "+358 40 555 0112", language: "Finnish" },
  ...overrides
});

describe("shift arrivals", () => {
  it("replays the same shift for the same seed and a different one for another seed", () => {
    const run = (seed: number) => { const random = seededRandom(seed); return Array.from({ length: 5 }, () => nextArrivalDelay(random)); };
    expect(run(7)).toEqual(run(7));
    expect(run(7)).not.toEqual(run(8));
  });

  it("keeps every gap between arrivals inside the configured range", () => {
    const random = seededRandom(42);
    for (let index = 0; index < 200; index++) {
      const delay = nextArrivalDelay(random);
      expect(delay).toBeGreaterThanOrEqual(arrivalGapMs.min);
      expect(delay).toBeLessThanOrEqual(arrivalGapMs.max);
    }
  });

  it("plays only scenarios that exist, in the language the queue shows", () => {
    for (const template of shiftTemplates) {
      const scenario = scenarios.find(item => item.id === template.scenarioId);
      expect(scenario, template.scenarioId).toBeDefined();
      expect(template.language, template.scenarioId).toBe(scenario!.language);
    }
  });

  it("rings the two road-accident calls as voice calls, straight after the accident whose place is ambiguous", () => {
    const after = shiftTemplates.findIndex(template => template.scenarioId === "ru-ambiguous-location");
    expect(shiftTemplates.slice(after + 1, after + 3)).toMatchObject([
      { scenarioId: "en-road-accident", channel: "voice", number: "+358 40 555 0151", language: "English", label: "Road accident" },
      { scenarioId: "uk-road-accident", channel: "voice", number: "+358 41 555 0152", language: "Ukrainian", label: "Road accident" }
    ]);
  });

  it("wraps around when a long session runs out of templates", () => {
    expect(templateAt(shiftTemplates.length)).toBe(shiftTemplates[0]);
    expect(templateAt(shiftTemplates.length + 2)).toBe(shiftTemplates[2]);
  });

  it("offers an overflowing call to another centre, never the operator's own", () => {
    for (let sequence = 0; sequence < 12; sequence++) expect(overflowCentreFor("Oulu", sequence)).not.toBe("Oulu");
  });
});

describe("shift formatting", () => {
  it("shows call durations as m:ss, adding hours only when needed", () => {
    expect(formatDuration(0)).toBe("0:00");
    expect(formatDuration(59_999)).toBe("0:59");
    expect(formatDuration(61_000)).toBe("1:01");
    expect(formatDuration(3_600_000)).toBe("1:00:00");
    expect(formatDuration(-5_000)).toBe("0:00");
    expect(formatDuration(Number.NaN)).toBe("0:00");
  });

  it("numbers an incident from the Finnish date, even when the browser zone is a day behind", () => {
    const id = "3f9a1c2e-7b44-4d3a-9c10-0a1b2c3d4e5f";
    const suffix = String(Number.parseInt("3f9a1c2e", 16) % 100_000).padStart(5, "0");
    expect(incidentNumber(Date.parse("2026-11-29T18:31:00Z"), id)).toBe(`112-261129-${suffix}`);
    // 22:30 UTC is already 00:30 the next day in Helsinki (UTC+2 in November).
    expect(incidentNumber("2026-11-29T22:30:00Z", id)).toBe(`112-261130-${suffix}`);
    // The same session always gets the same number, and a different session a different one.
    expect(incidentNumber(0, id)).toBe(incidentNumber(0, id));
    expect(incidentNumber(0, "00000001-0000-0000-0000-000000000000")).toBe("112-700101-00001");
    expect(incidentNumber(0, "not-a-session")).toMatch(/^112-\d{6}-\d{5}$/);
  });

  it("abbreviates caller languages for the queue chip", () => {
    expect(languageCode("Finnish")).toBe("FI");
    expect(languageCode("Sámi")).toBe("SME");
    expect(languageCode("Unsupported")).toBe("??");
  });
});

describe("shift metrics and ordering", () => {
  it("reports the desk as on a call, in wrap-up, on a break or ready, in that order of importance", () => {
    expect(deskStatus([call({ id: "a", state: "active" }), call({ id: "b", state: "ended" })], "break")).toBe("on-call");
    expect(deskStatus([call({ id: "a", state: "held" })], "ready")).toBe("on-call");
    expect(deskStatus([call({ id: "b", state: "ended" })], "break")).toBe("wrap-up");
    expect(deskStatus([call({ id: "c", state: "closed" })], "break")).toBe("break");
    expect(deskStatus([call({ id: "w" })], "ready")).toBe("ready");
    expect(deskStatus([], "ready")).toBe("ready");
  });

  it("raises the queue tone only for a wait that matters", () => {
    expect(queueTone(0)).toBe("calm");
    expect(queueTone(19_999)).toBe("calm");
    expect(queueTone(20_000)).toBe("attention");
    expect(queueTone(35_000)).toBe("urgent");
    // It speaks loudest just before the overflow hands the call to another centre.
    expect(queueTone(overflowAfterMs - 1)).toBe("urgent");
  });

  it("counts waiting, open and finished calls and averages answer and handling time", () => {
    const calls = [
      call({ id: "a", state: "waiting", arrivedAt: 70_000 }),
      call({ id: "b", state: "active", arrivedAt: 0, answeredAt: 6_000 }),
      call({ id: "c", state: "held", arrivedAt: 10_000, answeredAt: 20_000 }),
      call({ id: "d", state: "ended", arrivedAt: 0, answeredAt: 2_000, endedAt: 50_000 }),
      call({ id: "e", state: "closed", arrivedAt: 0, answeredAt: 4_000, closedAt: 64_000 }),
      call({ id: "f", state: "overflowed", arrivedAt: 0, overflowedAt: 45_000 })
    ];
    const metrics = shiftMetrics(calls, 100_000);
    expect(metrics).toMatchObject({ waiting: 1, longestWaitMs: 30_000, open: 2, wrapUp: 1, answered: 4, overflowed: 1, closed: 1 });
    expect(metrics.averageAnswerMs).toBe((6_000 + 10_000 + 2_000 + 4_000) / 4);
    expect(metrics.averageHandlingMs).toBe(60_000);
  });

  it("reports no averages before anything has been answered", () => {
    const metrics = shiftMetrics([call({ id: "a" })], 5_000);
    expect(metrics.averageAnswerMs).toBeUndefined();
    expect(metrics.averageHandlingMs).toBeUndefined();
  });

  it("hands only calls past the overflow limit to another centre", () => {
    const calls = [call({ id: "fresh", arrivedAt: 100_000 }), call({ id: "stale", arrivedAt: 100_000 - overflowAfterMs }), call({ id: "busy", state: "active", arrivedAt: 0 })];
    expect(callsToOverflow(calls, 100_000).map(item => item.id)).toEqual(["stale"]);
  });

  it("answers a channel-raised priority first, then the longest wait", () => {
    const calls = [
      call({ id: "old", arrivedAt: 0 }),
      call({ id: "ecall", arrivedAt: 20_000, template: { scenarioId: "sv-fall", channel: "ecall", number: "eCall", language: "Swedish", highPriority: true } }),
      call({ id: "newer", arrivedAt: 10_000 })
    ];
    expect(nextToAnswer(calls)?.id).toBe("ecall");
    expect(nextToAnswer(calls.filter(item => item.id !== "ecall"))?.id).toBe("old");
    expect(nextToAnswer([call({ id: "x", state: "active" })])).toBeUndefined();
  });
});
