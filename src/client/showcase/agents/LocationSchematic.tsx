import type { AddressCandidate, AmlPoint, HandsetComparison, HandsetThresholds } from "../../../shared/ministry/agents/address";
import { municipalityById } from "../../../shared/ministry/agents/gazetteer";
import { formatDistance } from "../../../shared/ministry/agents/geo";
import { useI18n } from "../../i18n";
import { bearingDegrees } from "./format";

const WIDTH = 560;
const HEIGHT = 380;
const CENTRE = { x: WIDTH / 2, y: HEIGHT / 2 };
const RADIUS = 150;
const NEAR_METRES = 50;

interface Dot {
  id: string;
  label: string;
  /** The true position. */
  x: number;
  y: number;
  /** Where the label sits; moved apart from other labels, while the dot stays put. */
  labelY: number;
  verdict: "agrees" | "unclear" | "conflict" | "none";
  distance?: number;
}

const LABEL_WIDTH = 130;
const LABEL_HEIGHT = 13;

/** Keep labels that would land on top of each other readable by moving the label (not the dot) down, or up near the bottom edge. */
const placeLabels = (dots: Omit<Dot, "labelY">[]): Dot[] => {
  const placed: Dot[] = [];
  for (const dot of [...dots].sort((a, b) => a.y - b.y)) {
    const clash = (y: number) => placed.some((other) => Math.abs(other.x - dot.x) < LABEL_WIDTH && Math.abs(other.labelY - y) < LABEL_HEIGHT);
    let labelY = dot.y;
    for (let guard = 0; guard < 24 && clash(labelY); guard += 1) labelY += LABEL_HEIGHT;
    if (labelY > HEIGHT - 10) {
      labelY = dot.y;
      for (let guard = 0; guard < 24 && clash(labelY); guard += 1) labelY -= LABEL_HEIGHT;
    }
    placed.push({ ...dot, labelY });
  }
  return placed;
};

/**
 * A schematic, not a map: no tiles and no real geography. With a handset position the candidates are drawn around it
 * at their true bearing and at a LOGARITHMIC distance, with rings at the two thresholds; without one they are plotted
 * on a plain latitude/longitude plane.
 */
export function LocationSchematic({ candidates, comparisons, aml, thresholds, selectedId, confirmedId }: {
  candidates: readonly AddressCandidate[];
  comparisons: readonly HandsetComparison[];
  aml?: AmlPoint;
  thresholds: HandsetThresholds;
  selectedId: string | null;
  confirmedId: string | null;
}) {
  const { tr } = useI18n();
  const radial = Boolean(aml) && comparisons.length === candidates.length && candidates.length > 0;
  let dots: Dot[] = [];
  let rings: { radius: number; label: string; tone: "agree" | "conflict" }[] = [];
  let outer = 0;

  if (radial && aml) {
    const farthest = Math.max(thresholds.conflictMeters * 10, ...comparisons.map((item) => item.distanceMeters));
    const scale = (metres: number) => (RADIUS * Math.log1p(metres / NEAR_METRES)) / Math.log1p(farthest / NEAR_METRES);
    outer = RADIUS;
    rings = [
      { radius: scale(thresholds.agreeMeters), label: `≤ ${formatDistance(thresholds.agreeMeters)}`, tone: "agree" },
      { radius: scale(thresholds.conflictMeters), label: `> ${formatDistance(thresholds.conflictMeters)}`, tone: "conflict" }
    ];
    dots = placeLabels(comparisons.map((item): Omit<Dot, "labelY"> => {
      const bearing = (bearingDegrees([aml.lat, aml.lon], item.candidate.entry.position) * Math.PI) / 180;
      const radius = scale(item.distanceMeters);
      return {
        id: item.candidate.entry.id,
        label: municipalityById(item.candidate.entry.municipalityId).fi,
        x: CENTRE.x + radius * Math.sin(bearing),
        y: CENTRE.y - radius * Math.cos(bearing),
        verdict: item.verdict,
        distance: item.distanceMeters
      };
    }));
  } else if (candidates.length) {
    const lats = candidates.map((candidate) => candidate.entry.position[0]);
    const lons = candidates.map((candidate) => candidate.entry.position[1]);
    const meanLat = (Math.min(...lats) + Math.max(...lats)) / 2;
    const widthDeg = Math.max((Math.max(...lons) - Math.min(...lons)) * Math.cos((meanLat * Math.PI) / 180), 0.02);
    const heightDeg = Math.max(Math.max(...lats) - Math.min(...lats), 0.02);
    const scale = Math.min((WIDTH - 140) / widthDeg, (HEIGHT - 110) / heightDeg);
    dots = placeLabels(candidates.map((candidate): Omit<Dot, "labelY"> => ({
      id: candidate.entry.id,
      label: municipalityById(candidate.entry.municipalityId).fi,
      x: CENTRE.x + (candidate.entry.position[1] - (Math.min(...lons) + Math.max(...lons)) / 2) * Math.cos((meanLat * Math.PI) / 180) * scale,
      y: CENTRE.y - (candidate.entry.position[0] - meanLat) * scale,
      verdict: "none"
    })));
  }

  return (
    <figure className="agt-schematic">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img"
        aria-label={tr(radial ? "Schematic of the candidates around the handset position, drawn at a logarithmic distance" : "Schematic of the candidate positions")}>
        {radial && (
          <>
            <circle className="agt-zone-outer" cx={CENTRE.x} cy={CENTRE.y} r={outer} />
            <circle className="agt-zone-conflict" cx={CENTRE.x} cy={CENTRE.y} r={rings[1].radius} />
            <circle className="agt-zone-agree" cx={CENTRE.x} cy={CENTRE.y} r={rings[0].radius} />
            {rings.map((ring) => (
              <g key={ring.tone}>
                <circle className={`agt-ring agt-ring-${ring.tone}`} cx={CENTRE.x} cy={CENTRE.y} r={ring.radius} />
                <text className={`agt-ring-label agt-ring-label-${ring.tone}`} x={CENTRE.x + 4} y={CENTRE.y - ring.radius - 4}>{ring.label}</text>
              </g>
            ))}
            <circle className="agt-handset" cx={CENTRE.x} cy={CENTRE.y} r={6} />
            <g className="agt-legend-svg" transform="translate(14 20)">
              <circle className="agt-handset" cx={5} cy={0} r={5} />
              <text className="agt-handset-label" x={16} y={4}>{tr("Handset (AML)")}</text>
              {(["agrees", "unclear", "conflict"] as const).map((verdict, index) => (
                <g key={verdict} transform={`translate(0 ${(index + 1) * 18})`} className={`agt-dot agt-dot-${verdict}`}>
                  <circle cx={5} cy={0} r={5} />
                  <text className="agt-dot-label" x={16} y={4}>{tr(verdict)}</text>
                </g>
              ))}
            </g>
          </>
        )}
        {dots.map((dot) => {
          // Labels point away from the middle so that a cluster of far-away candidates spreads out.
          const anchor = dot.x > WIDTH - 150 ? "end" : dot.x < 150 ? "start" : dot.x < CENTRE.x ? "end" : "start";
          return (
            <g key={dot.id} className={`agt-dot agt-dot-${dot.verdict}${dot.id === selectedId ? " selected" : ""}${dot.id === confirmedId ? " confirmed" : ""}`}>
              {Math.abs(dot.labelY - dot.y) > 6 && (
                <line className="agt-leader" x1={dot.x} y1={dot.y} x2={dot.x + (anchor === "end" ? -8 : 8)} y2={dot.labelY} />
              )}
              <circle cx={dot.x} cy={dot.y} r={dot.id === confirmedId ? 8 : 6} />
              {dot.id === confirmedId && <text className="agt-dot-check" x={dot.x} y={dot.y + 3.5} textAnchor="middle">✓</text>}
              <text className="agt-dot-label" x={dot.x + (anchor === "end" ? -10 : 10)} y={dot.labelY + 4} textAnchor={anchor}>
                {dot.label}{dot.distance !== undefined ? ` ${formatDistance(dot.distance)}` : ""}
              </text>
            </g>
          );
        })}
        {!dots.length && <text className="agt-empty" x={CENTRE.x} y={CENTRE.y} textAnchor="middle">{tr("No candidates to draw")}</text>}
      </svg>
      <figcaption>
        {radial
          ? tr("Schematic, not a map: bearing is true, distance is logarithmic. Rings mark the editable thresholds. All positions are synthetic.")
          : tr("Schematic, not a map: no handset position, so distances cannot be checked. All positions are synthetic.")}
      </figcaption>
    </figure>
  );
}
