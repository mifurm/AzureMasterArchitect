// @vitest-environment node

import { describe, expect, it } from "vitest";
import { calibratedModel, generateDay, normalDay, simulateDay, centreIds } from "../../../shared/ministry/capacity/queue-sim";
import { presets, scenarioFromForm } from "../../../shared/ministry/capacity/presets";
import { createFormat } from "./format";
import { frameAt, FLOW_WINDOW_STEPS, MAX_ARCS, pressureOf, prepareFrames } from "./playback";
import { centrePoints, MAP_HEIGHT, MAP_WIDTH, outlinePath, project } from "./finland";

const model = calibratedModel();
const stormForm = presets.find((preset) => preset.id === "storm")?.form;

const stormDay = () => {
  if (!stormForm) throw new Error("storm preset is missing");
  const scenario = scenarioFromForm(stormForm);
  return simulateDay(generateDay("frames", model, scenario), model, scenario, null, true);
};

describe("playback frames", () => {
  const day = stormDay();
  const frames = prepareFrames(day);

  it("cuts the day into one frame per five minutes with a value for every centre", () => {
    expect(frames).toHaveLength(288);
    for (const frame of frames) {
      expect(frame.seats).toHaveLength(6);
      expect(frame.busy).toHaveLength(6);
      expect(frame.queue).toHaveLength(6);
      expect(frame.networkQueue).toBeGreaterThanOrEqual(Math.max(...frame.queue));
      expect(frame.networkQueue).toBeLessThanOrEqual(frame.queue.reduce((sum, length) => sum + length, 0));
      for (const seats of frame.seats) expect(seats).toBeGreaterThanOrEqual(1);
    }
  });

  it("takes seats from the roster hour that contains the step", () => {
    centreIds.forEach((_id, centre) => {
      expect(frames[0].seats[centre]).toBe(day.centres[centre].seats[0]);
      expect(frames[12 * 17].seats[centre]).toBe(day.centres[centre].seats[17]);
      expect(frames[287].seats[centre]).toBe(day.centres[centre].seats[23]);
    });
  });

  it("keeps the longest network queue of each step, so the chart peak is the day's peak", () => {
    expect(Math.max(...frames.map((frame) => frame.networkQueue))).toBe(day.peakQueue);
    expect(day.peakQueue).toBeGreaterThan(0);
    expect(frames[Math.floor(day.peakQueueAtSecond / 300)].networkQueue).toBe(day.peakQueue);
  });

  it("shows transfers in a sliding 15-minute window and conserves their count", () => {
    expect(FLOW_WINDOW_STEPS).toBe(3);
    const detail = day.detail;
    if (!detail) throw new Error("detail was requested");
    expect(detail.transfers.length).toBeGreaterThan(0);
    const inWindow = (step: number) => detail.transfers.filter((transfer) => {
      const at = Math.floor(transfer.atSecond / 300);
      return at <= step && at > step - FLOW_WINDOW_STEPS;
    }).length;
    for (const step of [0, 100, 205, 230, 287]) expect(frames[step].transfers).toBe(inWindow(step));
    const busiest = frames.findIndex((frame) => frame.transfers === Math.max(...frames.map((candidate) => candidate.transfers)));
    const arcs = frames[busiest].flows;
    expect(arcs.length).toBeGreaterThan(0);
    for (const arc of arcs) {
      expect(arc.from).not.toBe(arc.to);
      expect(arc.count).toBeGreaterThan(0);
    }
    expect(arcs.length).toBeLessThanOrEqual(MAX_ARCS);
    expect(arcs.map((arc) => arc.count)).toEqual([...arcs.map((arc) => arc.count)].sort((a, b) => b - a));
    expect(arcs.reduce((sum, arc) => sum + arc.count, 0)).toBeLessThanOrEqual(frames[busiest].transfers);
  });

  it("looks frames up by clock time and clamps at both ends", () => {
    expect(frameAt(frames, 0)).toBe(frames[0]);
    expect(frameAt(frames, 299)).toBe(frames[0]);
    expect(frameAt(frames, 300)).toBe(frames[1]);
    expect(frameAt(frames, 17 * 3600)).toBe(frames[204]);
    expect(frameAt(frames, 86_400)).toBe(frames[287]);
    expect(frameAt(frames, -5)).toBe(frames[0]);
  });

  it("refuses a day that was simulated without detail", () => {
    const plain = simulateDay(generateDay("plain", model), model, normalDay, null);
    expect(() => prepareFrames(plain)).toThrow("detail");
  });
});

describe("centre pressure", () => {
  it("is calm below three quarters of the seats, strained above, and saturated when anyone waits or every seat is taken", () => {
    expect(pressureOf(5, 0, 10)).toBe("ok");
    expect(pressureOf(7.4, 0, 10)).toBe("ok");
    expect(pressureOf(8, 0, 10)).toBe("busy");
    expect(pressureOf(9.5, 0, 10)).toBe("busy");
    expect(pressureOf(10, 0, 10)).toBe("full");
    expect(pressureOf(2, 1, 10)).toBe("full");
  });
});

describe("map geometry", () => {
  it("places the six centres inside the map in their true north-south order", () => {
    expect(centrePoints).toHaveLength(6);
    for (const point of centrePoints) {
      expect(point.x).toBeGreaterThan(0);
      expect(point.x).toBeLessThan(MAP_WIDTH);
      expect(point.y).toBeGreaterThan(0);
      expect(point.y).toBeLessThan(MAP_HEIGHT);
    }
    const byId = Object.fromEntries(centrePoints.map((point) => [point.id, point]));
    expect(byId.oulu.y).toBeLessThan(byId.vaasa.y);
    expect(byId.vaasa.y).toBeLessThan(byId.pori.y);
    expect(byId.kuopio.x).toBeGreaterThan(byId.kerava.x);
    expect(byId.turku.x).toBeLessThan(byId.kerava.x);
  });

  it("projects latitude upwards and longitude eastwards, and draws a closed outline", () => {
    expect(project(65, 25)[1]).toBeLessThan(project(60, 25)[1]);
    expect(project(62, 28)[0]).toBeGreaterThan(project(62, 22)[0]);
    expect(outlinePath.startsWith("M")).toBe(true);
    expect(outlinePath.endsWith("Z")).toBe(true);
  });

  it("gives neighbouring centres opposite label sides where they would collide", () => {
    const sides = Object.fromEntries(centrePoints.map((point) => [point.id, point.labelSide]));
    expect(sides.turku).not.toBe(sides.kerava);
  });
});

describe("number formatting", () => {
  const en = createFormat("en-GB");

  it("switches seconds to minutes and hours so a collapsed queue stays readable", () => {
    expect(en.seconds(5.84)).toBe("5.8 s");
    expect(en.seconds(119.9)).toBe("119.9 s");
    expect(en.seconds(150)).toBe("2.5 min");
    expect(en.seconds(5_400)).toBe("90.0 min");
    expect(en.seconds(9_000)).toBe("2.5 h");
    expect(en.secondsRange(5.5, 6.1)).toBe("5.5–6.1 s");
    expect(en.secondsRange(100, 300)).toBe("1.7–5.0 min");
  });

  it("formats percentages, shares, euros and clock times", () => {
    expect(en.percent(98.34)).toBe("98.3%");
    expect(en.share(0.117)).toBe("11.7%");
    expect(en.share(0.13, 0)).toBe("13%");
    expect(en.euroMillions(2_785_000)).toBe("€2.79M");
    expect(en.euroMillions(9_281_000, 3)).toBe("€9.281M");
    expect(en.number(5_591)).toBe("5,591");
    expect(en.time(0)).toBe("00:00");
    expect(en.time(17 * 3600 + 40 * 60 + 59)).toBe("17:40");
    expect(en.time(86_400)).toBe("00:00");
    expect(en.number(Number.NaN)).toBe("–");
  });

  it("follows the interface language for separators", () => {
    expect(createFormat("fi-FI").number(5.84, 1)).toBe("5,8");
    expect(createFormat("fi-FI").percent(98.3)).toBe("98,3%");
  });
});
