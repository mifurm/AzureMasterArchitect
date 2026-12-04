import type { NodeId } from "../../../shared/ministry/city/beats";
import { makeRoute, project, type Box, type Grid, type Point, type Route } from "./iso";

/**
 * Where everything stands on the 12 x 12 island, and the road network the travellers drive on.
 * Roads are axis-aligned in grid space so that, drawn isometrically, every road is a clean diagonal.
 */
export const ISLAND = 12;

export interface Plot extends Box {
  /** The road junction a traveller leaves from and arrives at. */
  door: Grid;
}

/** The operator's plaza is a paved square around the pavilion; the pavilion stands in its middle. */
export const plaza = { gx: 4.5, gy: 4.5, w: 3, d: 3 } as const;

export const plots: Record<NodeId, Plot> = {
  caller: { gx: 0.5, gy: 8.5, w: 1, d: 1, h: 20, door: { gx: 1.5, gy: 9 } },
  assist: { gx: 1.4, gy: 6.85, w: 1.3, d: 1.3, h: 26, door: { gx: 2.7, gy: 7.5 } },
  triage: { gx: 1.15, gy: 3.15, w: 1.5, d: 1.5, h: 40, door: { gx: 2.65, gy: 3.9 } },
  nonurgent: { gx: 4.35, gy: 10, w: 1.3, d: 1.3, h: 62, door: { gx: 5, gy: 9.5 } },
  dispatch: { gx: 10.1, gy: 3.7, w: 1.7, d: 1.3, h: 30, door: { gx: 10.6, gy: 5.4 } },
  record: { gx: 6.7, gy: 1.0, w: 1.6, d: 1.5, h: 44, door: { gx: 7.4, gy: 2.5 } },
  operator: { gx: 5.25, gy: 5.25, w: 1.5, d: 1.5, h: 40, door: { gx: 6, gy: 6 } },
  incident: { gx: 9.85, gy: 9.7, w: 1.3, d: 1.3, h: 18, door: { gx: 10.5, gy: 9.7 } }
};

/** The fenced yard of the non-urgent agent: inside it the agent may act on its own. */
export const yard: Box = { gx: 3.45, gy: 9.5, w: 3.2, d: 2.05, h: 0 };

/** Where the boom barrier of the dispatch depot stands, on its own driveway. */
export const barrierAt: Grid = { gx: 9.6, gy: 5.4 };

/** Where the gate of the yard stands. */
export const gateAt: Grid = { gx: 5, gy: 9.5 };

const j = (gx: number, gy: number): Grid => ({ gx, gy });

/** Named junctions of the road network. */
export const junctions = {
  N: j(3, 3), E: j(9, 3), S: j(9, 9), W: j(3, 9),
  NE: j(6, 3), SE: j(9, 6), SW: j(6, 9), NW: j(3, 6),
  plazaW: j(4.5, 6), plazaN: j(6, 4.5), plazaE: j(7.5, 6), plazaS: j(6, 7.5),
  assistJ: j(3, 7.5), triageJ: j(3, 3.9), recordJ: j(7.4, 3), dispatchJ: j(9, 5.4), nuJ: j(5, 9), incidentJ: j(10.5, 9),
  callerDoor: j(1.5, 9),
  assistDoor: j(2.7, 7.5), triageDoor: j(2.65, 3.9), recordDoor: j(7.4, 2.5), dispatchDoor: j(10.6, 5.4), nuDoor: j(5, 9.5), incidentDoor: j(10.5, 9.7),
  hall: j(6, 6)
} as const;

type JunctionId = keyof typeof junctions;

/** Every stretch of road, as pairs of junctions that share a row or a column of the grid. */
export const roadEdges: readonly (readonly [JunctionId, JunctionId])[] = [
  ["N", "NE"], ["NE", "recordJ"], ["recordJ", "E"],
  ["E", "dispatchJ"], ["dispatchJ", "SE"], ["SE", "S"],
  ["S", "SW"], ["SW", "nuJ"], ["nuJ", "W"],
  ["W", "assistJ"], ["assistJ", "NW"], ["NW", "triageJ"], ["triageJ", "N"],
  ["NW", "plazaW"], ["NE", "plazaN"], ["SE", "plazaE"], ["SW", "plazaS"],
  ["plazaW", "hall"], ["plazaN", "hall"], ["plazaE", "hall"], ["plazaS", "hall"],
  ["callerDoor", "W"], ["assistJ", "assistDoor"], ["triageJ", "triageDoor"], ["recordJ", "recordDoor"],
  ["dispatchJ", "dispatchDoor"], ["nuJ", "nuDoor"], ["S", "incidentJ"], ["incidentJ", "incidentDoor"]
];

/** Which side of the plaza an arriving or departing traveller uses, by where the other end of the trip is. */
const plazaDoorFor: Record<NodeId, JunctionId> = {
  caller: "plazaW", assist: "plazaW", triage: "plazaW", record: "plazaN", dispatch: "plazaE", incident: "plazaE", nonurgent: "plazaS", operator: "plazaS"
};

const doorOf = (node: NodeId, other: NodeId): JunctionId => {
  if (node === "operator") return plazaDoorFor[other];
  return ({
    caller: "callerDoor", assist: "assistDoor", triage: "triageDoor", nonurgent: "nuDoor",
    dispatch: "dispatchDoor", record: "recordDoor", incident: "incidentDoor"
  } as const)[node];
};

const length = (a: Grid, b: Grid): number => Math.abs(a.gx - b.gx) + Math.abs(a.gy - b.gy);

const adjacency = (): Map<JunctionId, JunctionId[]> => {
  const map = new Map<JunctionId, JunctionId[]>();
  for (const [a, b] of roadEdges) {
    map.set(a, [...(map.get(a) ?? []), b]);
    map.set(b, [...(map.get(b) ?? []), a]);
  }
  return map;
};

/** Shortest drive between two junctions (Dijkstra on a graph of about thirty nodes). */
const shortestPath = (from: JunctionId, to: JunctionId): JunctionId[] => {
  const neighbours = adjacency();
  const distance = new Map<JunctionId, number>([[from, 0]]);
  const previous = new Map<JunctionId, JunctionId>();
  const open = new Set<JunctionId>([from]);
  while (open.size) {
    const current = [...open].reduce((best, candidate) => (distance.get(candidate)! < distance.get(best)! ? candidate : best));
    open.delete(current);
    if (current === to) break;
    for (const next of neighbours.get(current) ?? []) {
      const candidate = distance.get(current)! + length(junctions[current], junctions[next]);
      if (candidate < (distance.get(next) ?? Infinity)) {
        distance.set(next, candidate);
        previous.set(next, current);
        open.add(next);
      }
    }
  }
  const path: JunctionId[] = [to];
  while (path[0] !== from) {
    const before = previous.get(path[0]);
    if (!before) throw new Error(`No road from ${from} to ${to}`);
    path.unshift(before);
  }
  return path;
};

/** Collapses waypoints that lie on one straight stretch, so a route has a corner only where it turns. */
const simplify = (waypoints: Grid[]): Grid[] =>
  waypoints.filter((point, index, all) => {
    if (index === 0 || index === all.length - 1) return true;
    const before = all[index - 1];
    const after = all[index + 1];
    return !((before.gx === point.gx && point.gx === after.gx) || (before.gy === point.gy && point.gy === after.gy));
  });

const cache = new Map<string, Route>();

/** The route a traveller takes from one building to another. A node to itself is a spot on the spot (a caption). */
export const routeBetween = (from: NodeId, to: NodeId): Route => {
  const key = `${from}>${to}`;
  const cached = cache.get(key);
  if (cached) return cached;
  const start = doorOf(from, to);
  const end = doorOf(to, from);
  const path = start === end ? [start] : shortestPath(start, end);
  const route = makeRoute(simplify(path.map((id) => junctions[id])));
  cache.set(key, route);
  return route;
};

/** Screen position of a building's roof centre, for labels and captions. */
export const roofCentre = (node: NodeId): Point => {
  const { gx, gy, w, d, h } = plots[node];
  return project(gx + w / 2, gy + d / 2, h);
};

/** The road surfaces to draw: every edge once. */
export const roadSegments: readonly (readonly [Grid, Grid])[] = roadEdges.map(([a, b]) => [junctions[a], junctions[b]] as const);
