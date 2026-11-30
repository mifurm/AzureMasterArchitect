import { describe, expect, it } from "vitest";
import { finlandMainland, finlandPath, finlandView, meridians, parallels, projectMap } from "./finland-map";
import { emergencyResponseCentres, syntheticFleet } from "../../../shared/fleet";

const inside = ([x, y]: [number, number]) =>
  x >= finlandView.x && x <= finlandView.x + finlandView.width && y >= finlandView.y && y <= finlandView.y + finlandView.height;

describe("Finland overview geometry", () => {
  it("keeps the whole mainland, every centre and every unit inside the drawing", () => {
    expect(finlandMainland.length).toBeGreaterThan(400);
    expect(finlandMainland.every(point => inside(projectMap(point)))).toBe(true);
    expect(emergencyResponseCentres.every(centre => inside(projectMap(centre.position)))).toBe(true);
    expect(syntheticFleet.every(unit => inside(projectMap(unit.position)))).toBe(true);
  });

  it("draws a closed outline and a country that is taller than it is wide", () => {
    expect(finlandPath.startsWith("M")).toBe(true);
    expect(finlandPath.endsWith("Z")).toBe(true);
    expect(finlandView.height).toBeGreaterThan(finlandView.width * 1.6);
  });

  it("puts north up and east to the right, with the grid in the same order", () => {
    const [helsinkiX, helsinkiY] = projectMap([24.94, 60.17]);
    const [oulu, rovaniemi] = [projectMap([25.47, 65.01]), projectMap([25.72, 66.5])];
    expect(rovaniemi[1]).toBeLessThan(oulu[1]);
    expect(oulu[1]).toBeLessThan(helsinkiY);
    expect(projectMap([30, 62])[0]).toBeGreaterThan(helsinkiX);
    expect([...parallels]).toEqual([...parallels].sort((a, b) => b - a));
    expect([...meridians]).toEqual([...meridians].sort((a, b) => a - b));
  });

  it("scales a degree of longitude by the latitude, so Finland keeps its shape", () => {
    const [x1] = projectMap([20, 64]);
    const [x2] = projectMap([21, 64]);
    const [, y1] = projectMap([20, 64]);
    const [, y2] = projectMap([20, 65]);
    expect((x2 - x1) / (y1 - y2)).toBeCloseTo(Math.cos((64.5 * Math.PI) / 180), 2);
  });
});
