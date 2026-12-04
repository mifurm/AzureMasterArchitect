/**
 * Isometric helpers for the city scene: a 2:1 dimetric grid drawn in a 1200 x 700 viewBox.
 * Grid coordinates (gx, gy) are in tiles; +gx runs down and to the right on screen, +gy down and to the left, z is height.
 * Everything here is pure geometry so the scene and its tests share one definition of where things are.
 */
export const VIEW = { width: 1200, height: 700 } as const;

const TILE_W = 96;
const TILE_H = 48;
const ORIGIN = { x: 600, y: 58 } as const;

export interface Point { x: number; y: number }
export interface Grid { gx: number; gy: number }

const round = (value: number): number => Math.round(value * 10) / 10;

export const project = (gx: number, gy: number, z = 0): Point => ({
  x: ORIGIN.x + (gx - gy) * (TILE_W / 2),
  y: ORIGIN.y + (gx + gy) * (TILE_H / 2) - z
});

export const points = (list: readonly Point[]): string => list.map((point) => `${round(point.x)},${round(point.y)}`).join(" ");

/** A box that occupies [gx, gx + w] x [gy, gy + d] from height z0 to z0 + h. */
export interface Box { gx: number; gy: number; w: number; d: number; h: number; z0?: number }

export interface BoxFaces { top: string; left: string; right: string }

/** The three faces of a box that face the viewer: the top, the one toward +gy (left on screen) and the one toward +gx (right). */
export const boxFaces = ({ gx, gy, w, d, h, z0 = 0 }: Box): BoxFaces => ({
  top: points([project(gx, gy, z0 + h), project(gx + w, gy, z0 + h), project(gx + w, gy + d, z0 + h), project(gx, gy + d, z0 + h)]),
  left: points([project(gx, gy + d, z0 + h), project(gx + w, gy + d, z0 + h), project(gx + w, gy + d, z0), project(gx, gy + d, z0)]),
  right: points([project(gx + w, gy, z0 + h), project(gx + w, gy + d, z0 + h), project(gx + w, gy + d, z0), project(gx + w, gy, z0)])
});

/** A rectangle drawn on a face of a box (a window, a door, a sign). u runs along the face from 0 to 1, v runs up from the bottom. */
export const faceRect = (box: Box, face: "left" | "right", u0: number, u1: number, v0: number, v1: number): string => {
  const { gx, gy, w, d, h, z0 = 0 } = box;
  const at = (u: number, v: number): Point => face === "left"
    ? project(gx + w * u, gy + d, z0 + h * v)
    : project(gx + w, gy + d * (1 - u), z0 + h * v);
  return points([at(u0, v1), at(u1, v1), at(u1, v0), at(u0, v0)]);
};

/** A flat rectangle on the ground (or at height z). */
export const flatRect = (gx: number, gy: number, w: number, d: number, z = 0): string =>
  points([project(gx, gy, z), project(gx + w, gy, z), project(gx + w, gy + d, z), project(gx, gy + d, z)]);

/** A circle of radius r tiles on the ground is an ellipse on screen. */
export const groundEllipse = (gx: number, gy: number, r: number, z = 0): { cx: number; cy: number; rx: number; ry: number } => {
  const centre = project(gx, gy, z);
  return { cx: round(centre.x), cy: round(centre.y), rx: round(r * (TILE_W / 2) * Math.SQRT2), ry: round(r * (TILE_H / 2) * Math.SQRT2) };
};

export interface Route {
  waypoints: readonly Grid[];
  /** Cumulative length in grid tiles at each waypoint; roads are axis-aligned, so this is also the driving distance. */
  cumulative: readonly number[];
  total: number;
}

export const makeRoute = (waypoints: readonly Grid[]): Route => {
  const cumulative = [0];
  for (let index = 1; index < waypoints.length; index++) {
    const from = waypoints[index - 1];
    const to = waypoints[index];
    cumulative.push(cumulative[index - 1] + Math.abs(to.gx - from.gx) + Math.abs(to.gy - from.gy));
  }
  return { waypoints, cumulative, total: cumulative[cumulative.length - 1] };
};

export interface Placement { x: number; y: number; gx: number; gy: number; axis: "gx" | "gy"; direction: 1 | -1 }

/** Where a traveller is after covering `progress` (0..1) of a route, and which way it faces. */
export const placeAlong = (route: Route, progress: number): Placement => {
  const { waypoints, cumulative, total } = route;
  const clamped = Math.min(1, Math.max(0, progress));
  if (waypoints.length === 1 || total === 0) {
    const only = waypoints[0];
    return { ...project(only.gx, only.gy), gx: only.gx, gy: only.gy, axis: "gx", direction: 1 };
  }
  const distance = clamped * total;
  let segment = 1;
  while (segment < waypoints.length - 1 && cumulative[segment] < distance) segment++;
  const from = waypoints[segment - 1];
  const to = waypoints[segment];
  const length = cumulative[segment] - cumulative[segment - 1];
  const along = length === 0 ? 1 : (distance - cumulative[segment - 1]) / length;
  const gx = from.gx + (to.gx - from.gx) * along;
  const gy = from.gy + (to.gy - from.gy) * along;
  const axis = Math.abs(to.gx - from.gx) >= Math.abs(to.gy - from.gy) ? "gx" : "gy";
  const direction = (axis === "gx" ? to.gx - from.gx : to.gy - from.gy) >= 0 ? 1 : -1;
  return { ...project(gx, gy), gx, gy, axis, direction };
};

/** SVG path through the waypoints, for road surfaces and dashed lanes. */
export const routePath = (route: Route, z = 0): string =>
  route.waypoints.map((waypoint, index) => {
    const point = project(waypoint.gx, waypoint.gy, z);
    return `${index === 0 ? "M" : "L"}${round(point.x)} ${round(point.y)}`;
  }).join(" ");

/** Joins routes end to end, dropping the duplicated junction point. */
export const joinRoutes = (...parts: readonly (readonly Grid[])[]): Grid[] =>
  parts.reduce<Grid[]>((all, part) => {
    const last = all[all.length - 1];
    const start = part[0];
    return last && start && last.gx === start.gx && last.gy === start.gy ? [...all, ...part.slice(1)] : [...all, ...part];
  }, []);
