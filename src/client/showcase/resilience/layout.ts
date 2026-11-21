import { centres } from "../../../shared/ministry/core/baseline";
import { dependencyNames, homeHubFor, type CentreId, type DependencyName, type HubId } from "../../../shared/ministry/resilience/topology";

/** Geometry of the "Pull the plug" schematic: the AI plane above a bold line, the operational plane below it. */

export interface Point {
  x: number;
  y: number;
}

export interface Rect extends Point {
  width: number;
  height: number;
}

export const canvas = { width: 720, height: 660 } as const;

const mapOrigin: Point = { x: 288, y: 292 };
const pixelsPerDegree = 27;
const westEdgeLon = 19.5;
const northEdgeLat = 70.1;
const longitudeScale = Math.cos((64.9 * Math.PI) / 180);

const round1 = (value: number): number => Math.round(value * 10) / 10;

/** Equirectangular projection with the longitude scaled by the cosine of the mid-latitude. Schematic, not for navigation. */
export const project = (lat: number, lon: number): Point => ({
  x: round1(mapOrigin.x + (lon - westEdgeLon) * longitudeScale * pixelsPerDegree),
  y: round1(mapOrigin.y + (northEdgeLat - lat) * pixelsPerDegree)
});

/** Simplified outline of Finland as [longitude, latitude] pairs. */
const finlandOutline: readonly (readonly [number, number])[] = [
  [20.55, 69.05], [21, 69.2], [21.65, 69.05], [22.4, 68.7], [23.8, 68.85], [24.9, 68.58], [25.7, 69.2], [26.45, 69.95],
  [27.95, 70.08], [28.85, 69.75], [28.4, 68.9], [28.8, 68.2], [30, 67.65], [29.1, 66.9], [29.9, 66.15], [29.65, 65.65],
  [29.85, 65.2], [30.2, 64.9], [30.05, 64.2], [30.55, 63.75], [31.55, 63.3], [31.1, 62.75], [29.7, 61.65], [27.8, 60.55],
  [26.5, 60.4], [25.1, 60.15], [23, 59.8], [22.5, 60.2], [21.4, 60.6], [21.3, 61.5], [21.1, 62.4], [21.6, 63.2], [22.6, 63.65],
  [24.6, 64.8], [25.35, 65.05], [24.65, 65.7], [24.15, 65.85], [23.7, 66.3], [23.6, 67.2], [23.1, 67.9], [22.4, 68.45]
];

export const finlandOutlinePath = `M${finlandOutline.map(([lon, lat]) => {
  const { x, y } = project(lat, lon);
  return `${x},${y}`;
}).join(" L")} Z`;

export const separatorY = 232;

export const hubBoxes: Record<HubId, Rect> = {
  B: { x: 8, y: 92, width: 244, height: 118 },
  A: { x: 468, y: 92, width: 244, height: 118 }
};

export const governanceBox: Rect = { x: 262, y: 12, width: 196, height: 50 };

export const hubAnchor = (hub: HubId): Point => ({ x: hubBoxes[hub].x + hubBoxes[hub].width / 2, y: hubBoxes[hub].y + hubBoxes[hub].height });

export interface CentrePlacement {
  id: CentreId;
  name: string;
  point: Point;
  hub: HubId;
  /** Labels of the east/north hub's centres go to the right of the dot, the west coast's to the left, so the links stay clear. */
  labelSide: "left" | "right";
}

export const centrePlacements: readonly CentrePlacement[] = centres.map((centre) => {
  const hub = homeHubFor(centre.id);
  return { id: centre.id, name: centre.name, point: project(centre.position[0], centre.position[1]), hub, labelSide: hub === "A" ? "right" : "left" };
});

export const pipLabels: Record<DependencyName, string> = {
  asr: "ASR",
  translation: "TRN",
  extraction: "EXT",
  geocoder: "GEO",
  "erica-adapter": "ERICA"
};

const pipWidth = 42;
const pipGap = 6;

export const pipRect = (hub: HubId, dependency: DependencyName): Rect => {
  const box = hubBoxes[hub];
  const index = dependencyNames.indexOf(dependency);
  const rowWidth = dependencyNames.length * pipWidth + (dependencyNames.length - 1) * pipGap;
  return { x: box.x + (box.width - rowWidth) / 2 + index * (pipWidth + pipGap), y: box.y + 52, width: pipWidth, height: 30 };
};

export interface OperationalBox {
  id: "telephony" | "erica" | "dispatch";
  label: string;
  caption: string;
  rect: Rect;
}

export const operationalBoxes: readonly OperationalBox[] = [
  { id: "telephony", label: "Telephony", caption: "112 calls and audio", rect: { x: 20, y: 598, width: 210, height: 48 } },
  { id: "erica", label: "ERICA", caption: "Call handling and dispatch proposals", rect: { x: 255, y: 598, width: 210, height: 48 } },
  { id: "dispatch", label: "Dispatch", caption: "Operators decide every dispatch", rect: { x: 490, y: 598, width: 210, height: 48 } }
];
