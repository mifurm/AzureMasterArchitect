import type { Position } from "./geometry";
import { finlandMainland } from "./finland-coast";

export { finlandMainland };

const unitsPerDegree = 60;
/** A degree of longitude is shorter this far north; the mean latitude of Finland keeps the shape true. */
const unitsPerLongitudeDegree = unitsPerDegree * Math.cos((64.5 * Math.PI) / 180);
const west = 20.2;
const north = 70.3;

/** Longitude and latitude to the drawing space of the overview (equirectangular, true aspect at 64.5 N). */
export const projectMap = ([longitude, latitude]: Position): [number, number] =>
  [(longitude - west) * unitsPerLongitudeDegree, (north - latitude) * unitsPerDegree];

export const finlandPath = `M${finlandMainland.map(point => projectMap(point).map(value => value.toFixed(1)).join(",")).join(" L")} Z`;

const outer = finlandMainland.map(projectMap);
const horizontalPadding = 30;
const verticalPadding = 14;
const left = Math.min(...outer.map(point => point[0])) - horizontalPadding;
const right = Math.max(...outer.map(point => point[0])) + horizontalPadding;
const top = Math.min(...outer.map(point => point[1])) - verticalPadding;
const bottom = Math.max(...outer.map(point => point[1])) + verticalPadding;

export const finlandView = { x: left, y: top, width: right - left, height: bottom - top } as const;

const range = (from: number, to: number, step: number) => {
  const values: number[] = [];
  for (let value = from; value <= to; value += step) values.push(value);
  return values;
};

/** Drawing-space positions of the parallels and meridians every two degrees, for a sense of scale and direction. */
export const parallels: number[] = range(60, 70, 2).map(at => projectMap([west, at])[1]);
export const meridians: number[] = range(20, 32, 2).map(at => projectMap([at, north])[0]);
