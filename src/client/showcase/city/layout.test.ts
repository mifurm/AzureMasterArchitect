import { describe, expect, it } from "vitest";
import type { NodeId } from "../../../shared/ministry/city/beats";
import { boxFaces, faceRect, joinRoutes, makeRoute, placeAlong, project } from "./iso";
import { junctions, plots, roadEdges, routeBetween } from "./layout";

describe("isometric geometry", () => {
  it("projects the grid on a 2:1 diamond: +gx goes down and right, +gy down and left, z goes up", () => {
    const origin = project(0, 0);
    expect(project(1, 0)).toEqual({ x: origin.x + 48, y: origin.y + 24 });
    expect(project(0, 1)).toEqual({ x: origin.x - 48, y: origin.y + 24 });
    expect(project(0, 0, 10)).toEqual({ x: origin.x, y: origin.y - 10 });
  });

  it("draws the three faces of a box that face the viewer, the top highest", () => {
    const faces = boxFaces({ gx: 1, gy: 1, w: 1, d: 1, h: 20 });
    const ys = (polygon: string) => polygon.split(" ").map((pair) => Number(pair.split(",")[1]));
    expect(Math.min(...ys(faces.top))).toBeLessThan(Math.min(...ys(faces.left)));
    expect(Math.max(...ys(faces.left))).toBe(Math.max(...ys(faces.right)));
  });

  it("keeps a window on the face it is drawn on", () => {
    const box = { gx: 2, gy: 2, w: 2, d: 2, h: 30 };
    const face = boxFaces(box).left.split(" ").map((pair) => pair.split(",").map(Number));
    const xs = face.map(([x]) => x);
    for (const pair of faceRect(box, "left", 0.2, 0.8, 0.2, 0.8).split(" ")) {
      const [x] = pair.split(",").map(Number);
      expect(x).toBeGreaterThanOrEqual(Math.min(...xs));
      expect(x).toBeLessThanOrEqual(Math.max(...xs));
    }
  });
});

describe("routes", () => {
  const route = makeRoute([{ gx: 0, gy: 0 }, { gx: 4, gy: 0 }, { gx: 4, gy: 2 }]);

  it("measure their length in tiles and place a traveller along them facing the way it drives", () => {
    expect(route.total).toBe(6);
    expect(placeAlong(route, 0)).toMatchObject({ gx: 0, gy: 0, axis: "gx", direction: 1 });
    expect(placeAlong(route, 4 / 6)).toMatchObject({ gx: 4, gy: 0 });
    expect(placeAlong(route, 1)).toMatchObject({ gx: 4, gy: 2, axis: "gy", direction: 1 });
    expect(placeAlong(route, 5)).toMatchObject({ gx: 4, gy: 2 });
  });

  it("join end to end without repeating the junction", () => {
    expect(joinRoutes([{ gx: 0, gy: 0 }, { gx: 1, gy: 0 }], [{ gx: 1, gy: 0 }, { gx: 1, gy: 1 }])).toHaveLength(3);
  });
});

describe("the road network", () => {
  const nodes = Object.keys(plots) as NodeId[];

  it("only joins junctions that share a row or a column, so every road is a clean diagonal", () => {
    for (const [a, b] of roadEdges) {
      const from = junctions[a];
      const to = junctions[b];
      expect(from.gx === to.gx || from.gy === to.gy, `${a}-${b}`).toBe(true);
    }
  });

  it("links every building to every other, over axis-aligned segments", () => {
    for (const from of nodes) {
      for (const to of nodes) {
        if (from === to) continue;
        const route = routeBetween(from, to);
        expect(route.total, `${from}>${to}`).toBeGreaterThan(0);
        route.waypoints.forEach((point, index) => {
          if (index === 0) return;
          const before = route.waypoints[index - 1];
          expect(point.gx === before.gx || point.gy === before.gy, `${from}>${to} #${index}`).toBe(true);
        });
      }
    }
  });

  it("brings what is addressed to the operator to the plaza, on the side of the sender", () => {
    expect(routeBetween("assist", "operator").waypoints.at(-1)).toEqual(junctions.plazaW);
    expect(routeBetween("record", "operator").waypoints.at(-1)).toEqual(junctions.plazaN);
    expect(routeBetween("dispatch", "operator").waypoints.at(-1)).toEqual(junctions.plazaE);
    expect(routeBetween("nonurgent", "operator").waypoints.at(-1)).toEqual(junctions.plazaS);
  });

  it("sends the approved unit from the depot, through the barrier's road, out to the incident", () => {
    const route = routeBetween("dispatch", "incident");
    expect(route.waypoints[0]).toEqual(junctions.dispatchDoor);
    expect(route.waypoints.at(-1)).toEqual(junctions.incidentDoor);
    expect(route.waypoints.some((point) => point.gy === 5.4 && point.gx <= 9.6)).toBe(true);
  });

  it("keeps every building on the island", () => {
    for (const node of nodes) {
      const { gx, gy, w, d } = plots[node];
      expect(gx, node).toBeGreaterThanOrEqual(0);
      expect(gy, node).toBeGreaterThanOrEqual(0);
      expect(gx + w, node).toBeLessThanOrEqual(12);
      expect(gy + d, node).toBeLessThanOrEqual(12);
    }
  });
});
