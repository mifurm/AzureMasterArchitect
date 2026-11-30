import { emergencyResponseCentres, syntheticFleet, type FleetVehicle } from "../../../shared/fleet";
import type { LocationCandidate, ResponseUnit } from "../../../shared/types";

/** Positions in this file are [longitude, latitude], the order the fleet data and Azure Maps use. */
export type Position = [number, number];

/** The incident plot is drawn in the pixels it is shown in, so its labels keep their size however tall the window is. */
export interface Frame { w: number; h: number; cx: number; cy: number; r: number }

/** The plot for a box of `w` by `h` pixels: centred, with the largest circle that leaves room for labels, between 46 and 124 px. */
export const frameFor = (w: number, h: number): Frame => ({
  w, h, cx: w / 2, cy: h / 2 + 2,
  r: Math.round(Math.min(124, Math.max(46, Math.min(h / 2 - 34, w / 2 - 84))))
});

const earthRadiusKm = 6371;
const radians = (degrees: number) => degrees * Math.PI / 180;

/** Great-circle distance in kilometres. */
export const distanceKm = (from: Position, to: Position): number => {
  const [lon1, lat1] = from;
  const [lon2, lat2] = to;
  const dLat = radians(lat2 - lat1);
  const dLon = radians(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(lat1)) * Math.cos(radians(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * earthRadiusKm * Math.asin(Math.min(1, Math.sqrt(a)));
};

/** Initial compass bearing from one position to another: 0 is north, clockwise, in [0, 360). */
export const bearingDegrees = (from: Position, to: Position): number => {
  const [lon1, lat1] = from;
  const [lon2, lat2] = to;
  const dLon = radians(lon2 - lon1);
  const y = Math.sin(dLon) * Math.cos(radians(lat2));
  const x = Math.cos(radians(lat1)) * Math.sin(radians(lat2)) - Math.sin(radians(lat1)) * Math.cos(radians(lat2)) * Math.cos(dLon);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
};

/** A repeatable angle for a unit whose position the schematic does not know. */
export const stableBearing = (id: string): number => {
  let hash = 2166136261;
  for (const char of id) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619) >>> 0;
  return hash % 360;
};

/** The incident position, when exactly one candidate is verified; the map never guesses between candidates. */
export const verifiedPosition = (locations: readonly LocationCandidate[]): Position | undefined => {
  const verified = locations.filter(location => location.verified);
  // LocationCandidate stores [latitude, longitude]; the map works in [longitude, latitude].
  return verified.length === 1 ? [verified[0].coordinates[1], verified[0].coordinates[0]] : undefined;
};

export const candidatePosition = (location: LocationCandidate): Position => [location.coordinates[1], location.coordinates[0]];

/** The rings drawn around the incident: three evenly spaced circles at a round number of kilometres. */
const ringSteps = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500] as const;
export const ringsFor = (farthestKm: number): { step: number; rings: number[]; extentKm: number } => {
  const needed = Number.isFinite(farthestKm) && farthestKm > 0 ? farthestKm : 1;
  const step = ringSteps.find(candidate => candidate * 3 >= needed * 1.05) ?? ringSteps[ringSteps.length - 1];
  return { step, rings: [step, step * 2, step * 3], extentKm: step * 3 };
};

export interface PlacedUnit {
  unit: ResponseUnit;
  /** Compass bearing of the unit as seen from the incident, after spreading overlapping markers apart. */
  bearing: number;
  /** The distance the proposal states; the schematic draws units at this distance, not at a recomputed one. */
  radiusKm: number;
  /** True when the bearing comes from the unit's real position rather than a stable stand-in. */
  bearingKnown: boolean;
}

const angularGap = (a: number, b: number) => {
  const gap = Math.abs(a - b) % 360;
  return gap > 180 ? 360 - gap : gap;
};

/** Pushes markers that would sit on top of each other apart, keeping each as close to its bearing as it can. */
export const spreadBearings = <T extends { bearing: number }>(items: T[], minimumGap: number): T[] => {
  const ordered = [...items].sort((a, b) => a.bearing - b.bearing);
  if (ordered.length < 2) return ordered;
  for (let pass = 0; pass < 24; pass++) {
    let moved = false;
    for (let index = 0; index < ordered.length; index++) {
      const next = ordered[(index + 1) % ordered.length];
      const current = ordered[index];
      const gap = (next.bearing - current.bearing + 360) % 360;
      if (gap < minimumGap && ordered.length * minimumGap <= 360) {
        const push = (minimumGap - gap) / 2 + 0.01;
        current.bearing = (current.bearing - push + 360) % 360;
        next.bearing = (next.bearing + push) % 360;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return ordered;
};

/**
 * Where each proposed unit sits around the incident. The distance is the proposal's own figure, so the schematic
 * and the decision card never disagree; only the bearing comes from where the vehicle really is.
 */
export const placeUnits = (
  incident: Position | undefined,
  units: readonly ResponseUnit[],
  fleet: readonly FleetVehicle[] = syntheticFleet
): PlacedUnit[] => {
  const placed = units.map(unit => {
    const vehicle = fleet.find(item => item.id === unit.id);
    const bearingKnown = !!incident && !!vehicle;
    return {
      unit,
      radiusKm: Number.isFinite(unit.distanceKm) && unit.distanceKm >= 0 ? unit.distanceKm : 0,
      bearing: bearingKnown ? bearingDegrees(incident!, vehicle!.position) : stableBearing(unit.id),
      bearingKnown
    };
  });
  return spreadBearings(placed, 26);
};

/** The mainland centre closest to a position: the one ERICA would normally route that caller to. */
export const nearestCentre = (position: Position) =>
  emergencyResponseCentres.reduce((best, centre) =>
    distanceKm(position, centre.position) < distanceKm(position, best.position) ? centre : best);

/** Where a name can sit around its marker. */
export type LabelSide = "right" | "left" | "below" | "above";

/** A name to be drawn beside a marker. */
export interface LabelRequest {
  /** The marker's centre, in the plot's own units. */
  x: number;
  y: number;
  /** The size of the name. */
  width: number;
  height: number;
  /** The side it would rather take. */
  prefer: "left" | "right";
  /** A name that matters (the recommended unit, the selected one) is placed first and is never left out. */
  keep?: boolean;
  /** How far from the marker's centre the name starts, and how far the marker itself reaches. They default to the unit markers' 17 and 15. */
  reach?: number;
  half?: number;
}

export interface Box { x0: number; y0: number; x1: number; y1: number }
const overlap = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
const overlapArea = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));

/** The box a name takes on a side of its marker. */
export const labelBox = (request: Pick<LabelRequest, "x" | "y" | "width" | "height" | "reach">, side: LabelSide): Box => {
  const { x, y, width, height } = request;
  const reach = request.reach ?? 17;
  switch (side) {
    case "right": return { x0: x + reach, y0: y - height / 2, x1: x + reach + width, y1: y + height / 2 };
    case "left": return { x0: x - reach - width, y0: y - height / 2, x1: x - reach, y1: y + height / 2 };
    case "below": return { x0: x - width / 2, y0: y + reach, x1: x + width / 2, y1: y + reach + height };
    case "above": return { x0: x - width / 2, y0: y - reach - height, x1: x + width / 2, y1: y - reach };
  }
};

/**
 * Chooses the side of each marker its name goes on, so that no name runs into another name, into a marker, into a fixed
 * caption or off the plot. The preferred side is tried first, then the opposite one, then under and over the marker. A name
 * that fits nowhere is left out (the marker keeps its tooltip and its spoken name), unless it must be kept: then it takes
 * the side where it covers the least. Deterministic: the same markers always give the same sides.
 */
export const placeLabels = (
  requests: readonly LabelRequest[],
  bounds: { w: number; h: number },
  blocked: readonly Box[] = []
): (LabelSide | "none")[] => {
  const sides: (LabelSide | "none")[] = requests.map(() => "none");
  const fixed: Box[] = [
    ...blocked,
    ...requests.map(({ x, y, half = 15 }) => ({ x0: x - half, y0: y - half, x1: x + half, y1: y + half }))
  ];
  const placed: Box[] = [];
  const order = requests.map((_, index) => index).sort((a, b) => Number(!!requests[b].keep) - Number(!!requests[a].keep) || a - b);
  const inside = (box: Box) => box.x0 >= 0 && box.x1 <= bounds.w && box.y0 >= 0 && box.y1 <= bounds.h;
  // How much of the name would be lost or covered there: off the plot, or over anything already on it.
  const cost = (box: Box) => {
    const area = (box.x1 - box.x0) * (box.y1 - box.y0);
    const within = overlapArea(box, { x0: 0, y0: 0, x1: bounds.w, y1: bounds.h });
    return (area - within) + [...fixed, ...placed].reduce((sum, other) => sum + overlapArea(box, other), 0);
  };
  for (const index of order) {
    const request = requests[index];
    const preferred: LabelSide[] = request.prefer === "right" ? ["right", "left", "below", "above"] : ["left", "right", "below", "above"];
    const free = preferred.find(side => {
      const box = labelBox(request, side);
      return inside(box) && ![...fixed, ...placed].some(other => overlap(box, other));
    });
    const side = free ?? (request.keep ? preferred.reduce((best, candidate) => cost(labelBox(request, candidate)) < cost(labelBox(request, best)) ? candidate : best) : undefined);
    if (!side) continue;
    sides[index] = side;
    placed.push(labelBox(request, side));
  }
  return sides;
};

/**
 * Eases markers apart that would sit on one another, so each stays a target of its own. Positions are in the markers'
 * own units (a marker's diameter is about `gap`); the result keeps every marker as near its true place as the gap allows.
 * The same input always gives the same output.
 */
export const spreadMarkers = (points: readonly (readonly [number, number])[], gap: number, rounds = 60): [number, number][] => {
  const placed = points.map(([x, y]): [number, number] => [x, y]);
  for (let round = 0; round < rounds; round++) {
    let moved = false;
    for (let a = 0; a < placed.length; a++) {
      for (let b = a + 1; b < placed.length; b++) {
        const dx = placed[b][0] - placed[a][0];
        const dy = placed[b][1] - placed[a][1];
        const distance = Math.hypot(dx, dy);
        if (distance >= gap) continue;
        // Two markers on exactly the same spot are pushed apart along a fixed direction, not a random one.
        const [ux, uy] = distance > 1e-6 ? [dx / distance, dy / distance] : [1, 0];
        const push = (gap - distance) / 2;
        placed[a][0] -= ux * push; placed[a][1] -= uy * push;
        placed[b][0] += ux * push; placed[b][1] += uy * push;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return placed;
};
