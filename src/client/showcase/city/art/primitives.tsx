import type { ReactElement } from "react";
import { boxFaces, faceRect, groundEllipse, project, type Box } from "../iso";

/** An isometric box. Colours come from CSS (class `cty-block` plus a material class), never from here. */
export function Block({ box, className = "" }: { box: Box; className?: string }) {
  const faces = boxFaces(box);
  return (
    <g className={`cty-block ${className}`}>
      <polygon className="cty-fl" points={faces.left} />
      <polygon className="cty-fr" points={faces.right} />
      <polygon className="cty-ft" points={faces.top} />
    </g>
  );
}

/** A row of windows on one face, evenly spaced; `lit` windows glow while the agent behind them works. */
export function Windows({ box, face, columns, rows = 1, lit = false, inset = 0.14, band = [0.22, 0.78] }: {
  box: Box;
  face: "left" | "right";
  columns: number;
  rows?: number;
  lit?: boolean;
  inset?: number;
  /** Vertical extent of the window band inside one storey, as fractions of the storey height. */
  band?: readonly [number, number];
}) {
  const cells: ReactElement[] = [];
  const storey = 1 / rows;
  const pitch = (1 - inset * 2) / columns;
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const u0 = inset + column * pitch + pitch * 0.18;
      const u1 = inset + (column + 1) * pitch - pitch * 0.18;
      cells.push(
        <polygon
          key={`${row}-${column}`}
          className={`cty-win${lit ? " lit" : ""}`}
          style={lit ? { animationDelay: `${((row * columns + column) % 5) * 0.23}s` } : undefined}
          points={faceRect(box, face, u0, u1, row * storey + storey * band[0], row * storey + storey * band[1])}
        />
      );
    }
  }
  return <g>{cells}</g>;
}

/** A door on one face. */
export function Door({ box, face, at = 0.5, width = 0.26, height = 0.62 }: { box: Box; face: "left" | "right"; at?: number; width?: number; height?: number }) {
  return <polygon className="cty-door" points={faceRect(box, face, at - width / 2, at + width / 2, 0, height)} />;
}

/** Horizontal lines on both faces at every storey boundary, so a building reads as that many storeys. */
export function StoreyLines({ box, storeys }: { box: Box; storeys: number }) {
  const lines: ReactElement[] = [];
  for (let storey = 1; storey < storeys; storey++) {
    const v = storey / storeys;
    for (const face of ["left", "right"] as const) {
      lines.push(<polygon key={`${face}${storey}`} className="cty-storey" points={faceRect(box, face, 0, 1, v - 0.012, v + 0.012)} />);
    }
  }
  return <g>{lines}</g>;
}

export function Tree({ gx, gy, scale = 1 }: { gx: number; gy: number; scale?: number }) {
  const base = project(gx, gy);
  return (
    <g className="cty-tree" transform={`translate(${base.x} ${base.y}) scale(${scale})`}>
      <ellipse className="cty-shadow" cx={2} cy={2} rx={13} ry={6} />
      <rect className="cty-trunk" x={-1.6} y={-12} width={3.2} height={13} rx={1} />
      <ellipse className="cty-leaf-dark" cx={0} cy={-22} rx={13} ry={11} />
      <ellipse className="cty-leaf" cx={-2.5} cy={-26} rx={10} ry={8} />
    </g>
  );
}

/** A soft pad under a building: where its working state shows as a ring on the ground. */
export function Pad({ gx, gy, r, className = "" }: { gx: number; gy: number; r: number; className?: string }) {
  const ellipse = groundEllipse(gx, gy, r);
  return <ellipse className={`cty-pad ${className}`} cx={ellipse.cx} cy={ellipse.cy} rx={ellipse.rx} ry={ellipse.ry} />;
}

/** A small vehicle seen from above and the side; `axis` is the grid axis it drives along. */
export function Vehicle({ gx, gy, axis, kind, lifted = 0, beacon = false }: {
  gx: number;
  gy: number;
  axis: "gx" | "gy";
  kind: "ems" | "police" | "fire";
  lifted?: number;
  beacon?: boolean;
}) {
  const long = kind === "fire" ? 0.78 : 0.66;
  const w = axis === "gx" ? long : 0.34;
  const d = axis === "gx" ? 0.34 : long;
  const body: Box = { gx: gx - w / 2, gy: gy - d / 2, w, d, h: 9, z0: lifted };
  const cab: Box = axis === "gx"
    ? { gx: gx - w / 2 + w * 0.12, gy: gy - d / 2 + 0.04, w: w * 0.42, d: d - 0.08, h: 7, z0: lifted + 9 }
    : { gx: gx - w / 2 + 0.04, gy: gy - d / 2 + d * 0.12, w: w - 0.08, d: d * 0.42, h: 7, z0: lifted + 9 };
  const top = project(gx, gy, lifted + 17);
  return (
    <g className={`cty-vehicle veh-${kind}`}>
      <ellipse className="cty-shadow" cx={project(gx, gy, lifted).x + 2} cy={project(gx, gy, lifted).y + 1} rx={20} ry={9} />
      <Block box={body} className={`veh-${kind}`} />
      <Block box={cab} className="veh-cab" />
      {beacon && <circle className="cty-siren" cx={top.x} cy={top.y} r={3.6} />}
    </g>
  );
}
