import { centres } from "../../../shared/ministry/core/baseline";
import type { CentreId } from "../../../shared/ministry/capacity/queue-sim";

/** A schematic of southern and central Finland, cut off in Lapland; not for navigation. */
export const MAP_WIDTH = 254;
export const MAP_HEIGHT = 306;

const WEST = 18;
const NORTH = 66.9;
const PIXELS_PER_DEGREE = 42;
const LONGITUDE_SCALE = Math.cos((64 * Math.PI) / 180);

export const project = (latitude: number, longitude: number): [number, number] => [
  (longitude - WEST) * LONGITUDE_SCALE * PIXELS_PER_DEGREE,
  (NORTH - latitude) * PIXELS_PER_DEGREE
];

/** Coarse national outline as [longitude, latitude]. */
const outline: readonly (readonly [number, number])[] = [
  [20.55, 69.05], [21, 69.2], [21.65, 69.05], [22.4, 68.7], [23.8, 68.85],
  [24.9, 68.58], [25.7, 69.2], [26.45, 69.95], [27.95, 70.08], [28.85, 69.75],
  [28.4, 68.9], [28.8, 68.2], [30, 67.65], [29.1, 66.9], [29.9, 66.15],
  [29.65, 65.65], [29.85, 65.2], [30.2, 64.9], [30.05, 64.2], [30.55, 63.75],
  [31.55, 63.3], [31.1, 62.75], [29.7, 61.65], [27.8, 60.55], [26.5, 60.4],
  [25.1, 60.15], [23, 59.8], [22.5, 60.2], [21.4, 60.6], [21.3, 61.5],
  [21.1, 62.4], [21.6, 63.2], [22.6, 63.65], [24.6, 64.8], [25.35, 65.05],
  [24.65, 65.7], [24.15, 65.85], [23.7, 66.3], [23.6, 67.2], [23.1, 67.9],
  [22.4, 68.45], [20.55, 69.05]
];

export const outlinePath = `M${outline
  .map(([longitude, latitude]) => project(latitude, longitude).map((value) => value.toFixed(1)).join(","))
  .join(" L")} Z`;

export interface CentrePoint {
  id: CentreId;
  name: string;
  x: number;
  y: number;
  /** Which side the name sits on, chosen so the six labels never overlap. */
  labelSide: "left" | "right";
}

const labelSides: Record<CentreId, CentrePoint["labelSide"]> = {
  kerava: "right", turku: "left", pori: "left", vaasa: "left", kuopio: "right", oulu: "right"
};

export const centrePoints: readonly CentrePoint[] = centres.map((centre) => {
  const [x, y] = project(centre.position[0], centre.position[1]);
  return { id: centre.id, name: centre.name, x, y, labelSide: labelSides[centre.id] };
});
