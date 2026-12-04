import { memo } from "react";
import { flatRect, groundEllipse, points, project, routePath, makeRoute } from "../iso";
import { ISLAND, plaza, roadSegments } from "../layout";
import { Tree } from "./primitives";

const ROAD = 0.62;
const CURB = 0.84;

/** One stretch of road as a flat strip; both ends are extended by half the width so that corners close. */
const strip = (a: { gx: number; gy: number }, b: { gx: number; gy: number }, width: number): string => {
  const half = width / 2;
  if (a.gx === b.gx) {
    const from = Math.min(a.gy, b.gy) - half;
    return flatRect(a.gx - half, from, width, Math.abs(a.gy - b.gy) + width);
  }
  const from = Math.min(a.gx, b.gx) - half;
  return flatRect(from, a.gy - half, Math.abs(a.gx - b.gx) + width, width);
};

const trees: readonly (readonly [number, number, number?])[] = [
  [0.7, 1.3], [1.7, 0.7, 0.9], [4.2, 1.6, 0.9], [5.1, 0.6], [9.6, 1.5], [10.8, 0.9, 0.9], [11.2, 2.5],
  [11.2, 6.8], [10.2, 7.9, 0.9], [8, 10.9], [9, 11.3, 0.9], [0.7, 5.4], [0.6, 11], [2.4, 10.7, 0.9],
  [3.8, 3.8, 0.8], [8.2, 3.8, 0.8], [3.8, 8.2, 0.8], [8.2, 8.2, 0.8], [8.4, 6.9, 0.7], [3.7, 5.2, 0.7]
];

/** The island, its roads, the operator's plaza and the trees. Static, so it is drawn once. */
export const Ground = memo(function Ground() {
  const top = [project(0, 0), project(ISLAND, 0), project(ISLAND, ISLAND), project(0, ISLAND)];
  const depth = 30;
  const patches: { key: string; points: string; alt: boolean }[] = [];
  for (let gx = 0; gx < ISLAND; gx += 2) {
    for (let gy = 0; gy < ISLAND; gy += 2) {
      patches.push({ key: `${gx}-${gy}`, points: flatRect(gx, gy, 2, 2), alt: (gx / 2 + gy / 2) % 2 === 0 });
    }
  }
  const sorted = [...trees].sort((a, b) => a[0] + a[1] - (b[0] + b[1]));
  const ring = groundEllipse(6, 6, 2.05);
  return (
    <g aria-hidden="true">
      <polygon className="cty-island-left" points={points([top[3], top[2], project(ISLAND, ISLAND, -depth), project(0, ISLAND, -depth)])} />
      <polygon className="cty-island-right" points={points([top[1], top[2], project(ISLAND, ISLAND, -depth), project(ISLAND, 0, -depth)])} />
      <polygon className="cty-island-top" points={points(top)} />
      {patches.map((patch) => <polygon key={patch.key} className={`cty-tile ${patch.alt ? "alt" : ""}`} points={patch.points} />)}
      <g className="cty-roads">
        {roadSegments.map(([a, b], index) => <polygon key={`c${index}`} className="cty-curb" points={strip(a, b, CURB)} />)}
        {roadSegments.map(([a, b], index) => <polygon key={`r${index}`} className="cty-road" points={strip(a, b, ROAD)} />)}
        {roadSegments.map(([a, b], index) => <path key={`l${index}`} className="cty-lane" d={routePath(makeRoute([a, b]))} />)}
      </g>
      <polygon className="cty-plaza" points={flatRect(plaza.gx, plaza.gy, plaza.w, plaza.d)} />
      <ellipse className="cty-plaza-ring" cx={ring.cx} cy={ring.cy} rx={ring.rx} ry={ring.ry} />
      {sorted.map(([gx, gy, scale]) => <Tree key={`${gx}-${gy}`} gx={gx} gy={gy} scale={scale} />)}
    </g>
  );
});
