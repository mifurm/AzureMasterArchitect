// @vitest-environment node

import { describe, expect, it } from "vitest";
import { homeHubFor } from "../../../shared/ministry/resilience/topology";
import {
  canvas, centrePlacements, governanceBox, hubAnchor, hubBoxes, operationalBoxes, pipRect, project, separatorY, type Point
} from "./layout";

const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
const segmentsIntersect = (p1: Point, p2: Point, p3: Point, p4: Point): boolean => {
  const d1 = cross(p3, p4, p1);
  const d2 = cross(p3, p4, p2);
  const d3 = cross(p1, p2, p3);
  const d4 = cross(p1, p2, p4);
  return d1 * d2 < 0 && d3 * d4 < 0;
};

const placement = (id: string) => {
  const found = centrePlacements.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`No centre ${id}`);
  return found;
};

describe("schematic geometry", () => {
  it("projects latitude and longitude onto a map that keeps north up and east right", () => {
    expect(project(65, 25).y).toBeLessThan(project(60, 25).y);
    expect(project(62, 28).x).toBeGreaterThan(project(62, 22).x);
  });

  it("places all six centres on the map, in their real geographic order", () => {
    expect(centrePlacements).toHaveLength(6);
    for (const { point } of centrePlacements) {
      expect(point.x).toBeGreaterThan(0);
      expect(point.x).toBeLessThan(canvas.width);
      expect(point.y).toBeGreaterThan(separatorY);
      expect(point.y).toBeLessThan(operationalBoxes[0].rect.y);
    }
    const byNorth = [...centrePlacements].sort((a, b) => a.point.y - b.point.y).map((entry) => entry.id);
    expect(byNorth[0]).toBe("oulu");
    expect(["kerava", "turku"]).toContain(byNorth[5]);
    expect(placement("vaasa").point.x).toBeLessThan(placement("kuopio").point.x);
    expect(placement("kuopio").point.x).toBeGreaterThan(placement("oulu").point.x);
  });

  it("follows the home-hub assignment and keeps every centre's link to its hub clear of the other hub's links", () => {
    for (const entry of centrePlacements) expect(entry.hub).toBe(homeHubFor(entry.id));
    const links = centrePlacements.map((entry) => ({ hub: entry.hub, from: entry.point, to: hubAnchor(entry.hub) }));
    for (const first of links) {
      for (const second of links.filter((candidate) => candidate.hub !== first.hub)) {
        expect(segmentsIntersect(first.from, first.to, second.from, second.to)).toBe(false);
      }
    }
  });

  it("keeps the AI plane above the separator and the operational plane below it", () => {
    for (const box of Object.values(hubBoxes)) expect(box.y + box.height).toBeLessThan(separatorY);
    expect(governanceBox.y + governanceBox.height).toBeLessThan(hubBoxes.A.y);
    expect(hubBoxes.B.x + hubBoxes.B.width).toBeLessThan(hubBoxes.A.x);
    for (const box of operationalBoxes) {
      expect(box.rect.y).toBeGreaterThan(separatorY);
      expect(box.rect.y + box.rect.height).toBeLessThanOrEqual(canvas.height);
    }
    expect(operationalBoxes.map((box) => box.id)).toEqual(["telephony", "erica", "dispatch"]);
  });

  it("fits the five dependency pips inside each hub box without overlap", () => {
    for (const hub of ["A", "B"] as const) {
      const rects = (["asr", "translation", "extraction", "geocoder", "erica-adapter"] as const).map((dependency) => pipRect(hub, dependency));
      const box = hubBoxes[hub];
      rects.forEach((rect, index) => {
        expect(rect.x).toBeGreaterThanOrEqual(box.x);
        expect(rect.x + rect.width).toBeLessThanOrEqual(box.x + box.width);
        if (index > 0) expect(rect.x).toBeGreaterThan(rects[index - 1].x + rects[index - 1].width);
      });
    }
  });
});
