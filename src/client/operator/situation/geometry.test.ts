import { describe, expect, it } from "vitest";
import type { LocationCandidate, ResponseUnit } from "../../../shared/types";
import { bearingDegrees, distanceKm, frameFor, labelBox, nearestCentre, placeLabels, placeUnits, ringsFor, spreadBearings, spreadMarkers, stableBearing, verifiedPosition } from "./geometry";

const helsinki: [number, number] = [24.9384, 60.1699];
const turku: [number, number] = [22.2666, 60.4518];

const unit = (id: string, distance: number): ResponseUnit => ({
  id, label: id, type: "Ambulance", etaMinutes: 4, distanceKm: distance, capabilities: [], available: true, recommended: false, reason: ""
});

describe("incident geometry", () => {
  it("measures great-circle distance and compass bearing", () => {
    expect(distanceKm(helsinki, turku)).toBeGreaterThan(145);
    expect(distanceKm(helsinki, turku)).toBeLessThan(160);
    expect(distanceKm(helsinki, helsinki)).toBe(0);
    // Turku is west and a little north of Helsinki; Helsinki is east and a little south of Turku.
    expect(bearingDegrees(helsinki, turku)).toBeGreaterThan(270);
    expect(bearingDegrees(helsinki, turku)).toBeLessThan(300);
    expect(bearingDegrees(turku, helsinki)).toBeGreaterThan(90);
    expect(bearingDegrees(turku, helsinki)).toBeLessThan(120);
    expect(bearingDegrees([25, 60], [25, 61])).toBeCloseTo(0, 5);
  });

  it("uses a location only when exactly one candidate is verified, and flips latitude and longitude", () => {
    const candidate = (id: string, verified: boolean): LocationCandidate => ({
      id, label: id, coordinates: [60.1719, 24.9325], confidence: 0.9, verified, source: "test"
    });
    expect(verifiedPosition([candidate("a", true)])).toEqual([24.9325, 60.1719]);
    expect(verifiedPosition([candidate("a", true), candidate("b", true)])).toBeUndefined();
    expect(verifiedPosition([candidate("a", false), candidate("b", false)])).toBeUndefined();
    expect(verifiedPosition([])).toBeUndefined();
  });

  it("chooses three rings at round distances that contain the farthest unit", () => {
    expect(ringsFor(1.8)).toEqual({ step: 1, rings: [1, 2, 3], extentKm: 3 });
    expect(ringsFor(4.9)).toMatchObject({ step: 2, extentKm: 6 });
    expect(ringsFor(0)).toMatchObject({ step: 0.5 });
    expect(ringsFor(Number.NaN)).toMatchObject({ step: 0.5 });
    expect(ringsFor(5000).step).toBe(500);
    // Never so tight that the farthest unit sits on the outer ring.
    expect(ringsFor(3).extentKm).toBeGreaterThan(3);
  });

  it("draws each unit at the proposal's distance and at its real bearing when the vehicle is known", () => {
    const placed = placeUnits(helsinki, [unit("MED-214", 1.8), unit("UNKNOWN-1", 3.2)]);
    const known = placed.find(item => item.unit.id === "MED-214")!;
    expect(known.radiusKm).toBe(1.8);
    expect(known.bearingKnown).toBe(true);
    const guessed = placed.find(item => item.unit.id === "UNKNOWN-1")!;
    expect(guessed.bearingKnown).toBe(false);
    expect(guessed.bearing).toBe(stableBearing("UNKNOWN-1"));
  });

  it("falls back to a stable bearing for every unit while no location is verified", () => {
    const placed = placeUnits(undefined, [unit("MED-214", 1.8)]);
    expect(placed[0].bearingKnown).toBe(false);
    expect(placeUnits(undefined, [unit("MED-214", 1.8)])[0].bearing).toBe(placed[0].bearing);
  });

  it("keeps overlapping markers a minimum angle apart without moving them far", () => {
    const spread = spreadBearings([{ bearing: 100 }, { bearing: 101 }, { bearing: 102 }], 26);
    const gaps = spread.map((item, index) => (spread[(index + 1) % spread.length].bearing - item.bearing + 360) % 360);
    expect(Math.min(...gaps.slice(0, 2))).toBeGreaterThanOrEqual(25);
    expect(Math.abs(spread[1].bearing - 101)).toBeLessThan(30);
    // Too many markers to separate: left alone rather than looping.
    expect(spreadBearings(Array.from({ length: 20 }, (_, index) => ({ bearing: index })), 26)).toHaveLength(20);
  });

  it("eases markers that sit on one another apart, deterministically, and leaves distant ones where they are", () => {
    const crowd: [number, number][] = [[100, 100], [108, 103], [104, 96], [300, 300]];
    const spread = spreadMarkers(crowd, 28);
    for (let a = 0; a < 3; a++) for (let b = a + 1; b < 3; b++) {
      expect(Math.hypot(spread[a][0] - spread[b][0], spread[a][1] - spread[b][1])).toBeGreaterThanOrEqual(27);
    }
    // Nobody is sent far from where they belong, and a marker with no neighbour does not move at all.
    expect(Math.max(...spread.slice(0, 3).map(([x, y], index) => Math.hypot(x - crowd[index][0], y - crowd[index][1])))).toBeLessThan(30);
    expect(spread[3]).toEqual([300, 300]);
    expect(spreadMarkers(crowd, 28)).toEqual(spread);
    // Markers on exactly the same spot still come apart.
    const same = spreadMarkers([[50, 50], [50, 50]], 28);
    expect(Math.hypot(same[0][0] - same[1][0], same[0][1] - same[1][1])).toBeGreaterThanOrEqual(27);
  });

  it("places each name where it meets no other name, marker or caption: beside its marker, then under or over it, and drops one that fits nowhere", () => {
    const bounds = { w: 300, h: 200 };
    // Two markers on one row: the left one's name goes outward, so the right one's name does not run into it.
    const row = placeLabels([
      { x: 120, y: 100, width: 60, height: 14, prefer: "right" },
      { x: 170, y: 100, width: 60, height: 14, prefer: "left" }
    ], bounds);
    expect(row).toEqual(["left", "right"]);
    // A name never leaves the plot: at the right edge it turns inward.
    expect(placeLabels([{ x: 280, y: 60, width: 60, height: 14, prefer: "right" }], bounds)).toEqual(["left"]);
    // A fixed caption is as much in the way as another name: the name goes under its marker instead.
    expect(placeLabels([{ x: 40, y: 20, width: 60, height: 14, prefer: "right" }], bounds, [{ x0: 50, y0: 10, x1: 140, y1: 30 }])).toEqual(["below"]);
    // A name that fits on no side is left out.
    expect(placeLabels([{ x: 40, y: 20, width: 60, height: 14, prefer: "right" }], { w: 80, h: 40 })).toEqual(["none"]);
    expect(placeLabels([{ x: 120, y: 100, width: 60, height: 14, prefer: "right" }], bounds)).toEqual(["right"]);
  });

  it("gives the name that matters the first choice, and never drops it: where nothing is free it takes the side that loses least", () => {
    // Two markers on one spot in a narrow plot: neither can go sideways, so the kept one takes under, the other over.
    const crowded = placeLabels([
      { x: 30, y: 100, width: 40, height: 14, prefer: "left" },
      { x: 30, y: 100, width: 40, height: 14, prefer: "left", keep: true }
    ], { w: 60, h: 200 });
    expect(crowded).toEqual(["above", "below"]);
    // In a plot too small for any side the kept name is still drawn, where least of it is lost.
    expect(placeLabels([{ x: 30, y: 20, width: 40, height: 14, prefer: "left", keep: true }], { w: 60, h: 40 })).toEqual(["left"]);
    expect(placeLabels([{ x: 30, y: 20, width: 40, height: 14, prefer: "left" }], { w: 60, h: 40 })).toEqual(["none"]);
  });

  it("measures a name's box on each side of its marker, from the distance the name starts at", () => {
    const request = { x: 100, y: 50, width: 40, height: 14, reach: 11 };
    expect(labelBox(request, "right")).toEqual({ x0: 111, y0: 43, x1: 151, y1: 57 });
    expect(labelBox(request, "left")).toEqual({ x0: 49, y0: 43, x1: 89, y1: 57 });
    expect(labelBox(request, "below")).toEqual({ x0: 80, y0: 61, x1: 120, y1: 75 });
    expect(labelBox(request, "above")).toEqual({ x0: 80, y0: 25, x1: 120, y1: 39 });
  });

  it("finds the mainland centre a caller would normally be routed to", () => {
    expect(nearestCentre(helsinki).city).toBe("Kerava");
    expect(nearestCentre(turku).city).toBe("Turku");
    expect(nearestCentre([25.4651, 65.0121]).city).toBe("Oulu");
  });

  it("draws the incident plot in the box it is given, never smaller than 46 px or larger than 124 px", () => {
    expect(frameFor(428, 160).r).toBe(46);
    expect(frameFor(428, 290)).toMatchObject({ w: 428, h: 290, cx: 214, r: 111 });
    expect(frameFor(428, 700).r).toBe(124);
    // A narrow box is limited by its width: the unit labels need room on both sides.
    expect(frameFor(260, 500).r).toBe(46);
  });
});
