import { useState, type KeyboardEvent } from "react";
import { emergencyResponseCentres } from "../../../shared/fleet";
import type { LocationCandidate } from "../../../shared/types";
import { useI18n } from "../../i18n";
import { Icon, IconGlyph, type IconName } from "../icons";
import type { CallView } from "../shift/callView";
import { useOperator } from "../shift/identity";
import { finlandPath, finlandView, meridians, parallels, projectMap } from "../situation/finland-map";
import { candidatePosition, distanceKm, nearestCentre, placeLabels, placeUnits, ringsFor, spreadMarkers, verifiedPosition, type Frame, type LabelSide, type PlacedUnit, type Position } from "../situation/geometry";
import { useFrame } from "../situation/useFrame";
import { Radio, RadioGroup } from "../ui/RadioGroup";
import { spokenAddress } from "./callPresentation";

/** A caption that has to fit a width: cut short with an ellipsis rather than run off the plot. */
const fitCaption = (text: string, widthPx: number): string => {
  const room = Math.max(8, Math.floor(widthPx / 6.8));
  return text.length > room ? `${text.slice(0, room - 1)}…` : text;
};

/** The unit the map leads with: the one that was alerted; before any decision the recommended one; none once the proposal is withdrawn. */
const leadUnitId = (view: CallView): string | undefined =>
  view.alertedUnitId ?? (view.decision === "rejected" || view.decision === "undecided" ? undefined : view.units.find(unit => unit.recommended)?.id);

/** Radius of a distance on the plot. The square root spreads near units apart, so none sits on the incident marker. */
const radiusFor = (frame: Frame, km: number, extentKm: number) => frame.r * Math.sqrt(Math.min(1, Math.max(0, km / extentKm)));

const polar = (frame: Frame, bearing: number, radius: number): [number, number] => {
  const angle = bearing * Math.PI / 180;
  return [frame.cx + radius * Math.sin(angle), frame.cy - radius * Math.cos(angle)];
};

const serviceClass = { Ambulance: "ems", Police: "police", Fire: "fire" } as const;
const serviceGlyph: Record<PlacedUnit["unit"]["type"], IconName> = { Ambulance: "cross", Police: "shield", Fire: "flame" };

/** Where a unit sits on the plot: its distance on the compressed scale, but never so near that it covers the incident marker. */
const unitSpot = (frame: Frame, placed: PlacedUnit, extentKm: number): [number, number] =>
  polar(frame, placed.bearing, Math.max(frame.r >= 60 ? 34 : 26, radiusFor(frame, placed.radiusKm, extentKm)));

const etaLine = (unit: PlacedUnit["unit"]) => `${unit.etaMinutes} min · ${unit.distanceKm.toLocaleString(undefined, { maximumFractionDigits: 1 })} km`;

/** Where a unit's name is drawn, relative to its marker's centre, for each side it can take (the first baseline, the second, the anchor). */
const nameAt = (side: LabelSide, brief: boolean) => {
  switch (side) {
    case "right": return { anchor: "start" as const, x: 17, first: brief ? 4 : -1.5, second: 12 };
    case "left": return { anchor: "end" as const, x: -17, first: brief ? 4 : -1.5, second: 12 };
    case "below": return { anchor: "middle" as const, x: 0, first: 28, second: 41 };
    case "above": return { anchor: "middle" as const, x: 0, first: brief ? -20 : -32, second: -19 };
  }
};

function UnitMarker({ placed, at, side, brief, lead, selected, withdrawn, tabStop, onSelect }: {
  placed: PlacedUnit; at: [number, number]; side: LabelSide | "none"; brief: boolean; lead: boolean; selected: boolean; withdrawn: boolean; tabStop: boolean; onSelect(): void;
}) {
  const { t } = useI18n();
  const { unit } = placed;
  const [x, y] = at;
  const name = side === "none" ? undefined : nameAt(side, brief);
  const state = !unit.available ? "off" : !unit.eligible ? "no" : lead ? "rec" : "ok";
  const label = `${unit.id} ${etaLine(unit)}`;
  const status = !unit.available ? t("unavailable") : !unit.eligible ? t("not eligible") : lead ? (withdrawn ? "" : t("recommended")) : "";
  return (
    <g
      className={`op-m-unit ${state} ${selected ? "sel" : ""}`}
      transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}
      role="button"
      tabIndex={tabStop ? 0 : -1}
      data-unit={unit.id}
      aria-pressed={selected}
      aria-label={`${label}${status ? ` · ${status}` : ""}`}
      onClick={onSelect}
      onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(); } }}
    >
      <title>{`${label}${status ? ` · ${status}` : ""}`}</title>
      <rect className="op-m-ring" x="-16" y="-16" width="32" height="32" rx="9" />
      {lead && <circle className="op-m-halo" r="19" />}
      <rect className={`op-m-sq ${serviceClass[unit.type]}`} x="-11" y="-11" width="22" height="22" rx="6" />
      <g className="op-m-glyph"><IconGlyph name={serviceGlyph[unit.type]} x={-6.5} y={-6.5} size={13} strokeWidth={2.6} /></g>
      {state !== "ok" && (
        <g className={`op-m-flag ${state}`} transform="translate(9 9)">
          <circle r="6.5" />
          <g className="op-m-glyph"><IconGlyph name={state === "rec" ? "check" : state === "no" ? "x" : "lock"} x={-3.6} y={-3.6} size={7.2} strokeWidth={3.4} /></g>
        </g>
      )}
      {name && (
        <text textAnchor={name.anchor}>
          <tspan className="op-m-t" x={name.x} y={name.first}>{unit.id}</tspan>{" "}
          {!brief && (
            <tspan className={`op-m-s ${lead ? "eta" : ""}`} x={name.x} y={name.second}>{etaLine(unit)}</tspan>
          )}
        </text>
      )}
    </g>
  );
}

/** The units placed around the incident and the rings that measure them: one plan for the plot and its legend. */
const radialPlan = (view: CallView, position: Position) => {
  const placed = placeUnits(position, view.units);
  const farthest = placed.reduce((far, item) => Math.max(far, item.radiusKm), 0);
  return { placed, ...ringsFor(farthest) };
};

function RadialMap({ view, position, selectedUnit, onSelectUnit }: { view: CallView; position: Position; selectedUnit?: string; onSelectUnit(id: string): void }) {
  const { t, tr } = useI18n();
  const { ref, frame } = useFrame();
  const { placed, rings, extentKm } = radialPlan(view, position);
  const withdrawn = view.decision === "rejected" || view.decision === "undecided";
  const leadId = leadUnitId(view);
  // Markers that would sit on one another are eased apart so each stays a target of its own, and each name goes where it meets nothing.
  const spots = spreadMarkers(placed.map(item => unitSpot(frame, item, extentKm)), 34);
  const caption = fitCaption(spokenAddress(tr(view.verifiedLocation?.label ?? ""), 2), frame.w - 52);
  // The caption takes the top-left corner, or the bottom-left one when a marker would sit under it; when both are taken it is
  // left out (the address is in the panel below, and on the incident marker's tooltip).
  const captionBox = (top: boolean) => ({ x0: 8, y0: top ? 8 : frame.h - 28, x1: 14 + caption.length * 6.8, y1: top ? 28 : frame.h - 8 });
  const free = (box: ReturnType<typeof captionBox>) => spots.every(([x, y]) => !(x + 15 > box.x0 && x - 15 < box.x1 && y + 15 > box.y0 && y - 15 < box.y1));
  const captionAt = free(captionBox(true)) ? "top" : free(captionBox(false)) ? "bottom" : undefined;
  const brief = frame.r < 76;
  // A small plot has no room for a second line under every unit; smaller still, only the lead and the selected unit are named.
  const named = frame.r >= 60;
  const sides = placeLabels(placed.map((item, index) => {
    const keep = item.unit.id === leadId || item.unit.id === selectedUnit;
    const show = named || keep;
    return {
      x: spots[index][0], y: spots[index][1], keep, prefer: spots[index][0] > frame.cx + 24 ? "left" as const : "right" as const,
      width: show ? Math.max(item.unit.id.length, brief ? 0 : etaLine(item.unit).length) * 6.8 + 2 : 0, height: show ? (brief ? 14 : 26) : 0
    };
  }), { w: frame.w, h: frame.h }, [
    ...(captionAt ? [captionBox(captionAt === "top")] : []),
    { x0: frame.cx - 20, y0: frame.cy - 20, x1: frame.cx + 20, y1: frame.cy + 20 }
  ]);
  const leadIndex = placed.findIndex(item => item.unit.id === leadId);
  const route = leadIndex >= 0 ? spots[leadIndex] : undefined;
  const dx = route ? route[0] - frame.cx : 0;
  const dy = route ? route[1] - frame.cy : 0;
  const length = Math.hypot(dx, dy) || 1;
  const stop = placed.find(item => item.unit.id === selectedUnit)?.unit.id ?? leadId ?? placed[0]?.unit.id;
  const moveAmongUnits = (event: KeyboardEvent<SVGGElement>) => {
    if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(event.key)) return;
    const pins = [...event.currentTarget.querySelectorAll<SVGGElement>("[data-unit]")];
    const index = pins.indexOf(document.activeElement as SVGGElement);
    if (index < 0) return;
    event.preventDefault();
    const step = event.key === "ArrowRight" || event.key === "ArrowDown" ? 1 : -1;
    pins[(index + step + pins.length) % pins.length].focus();
  };

  return (
    <svg ref={ref} className="op-map" viewBox={`0 0 ${frame.w} ${frame.h}`} role="group" aria-label={t("Incident-centred schematic map")} preserveAspectRatio="xMidYMid meet">
      <g className="op-m-axes">
        <line x1={frame.cx - frame.r - 10} y1={frame.cy} x2={frame.cx + frame.r + 10} y2={frame.cy} />
        <line x1={frame.cx} y1={frame.cy - frame.r - 10} x2={frame.cx} y2={frame.cy + frame.r + 10} />
      </g>
      <g className="op-m-rings">
        {rings.map(km => <circle key={km} cx={frame.cx} cy={frame.cy} r={radiusFor(frame, km, extentKm)} />)}
      </g>
      <g className="op-m-north" transform={`translate(${frame.w - 26} 26)`}>
        <circle r="13" /><path d="M0 -8l4.5 8h-9z" /><text y="21">N</text>
      </g>
      {route && (
        <line className="op-m-route" x1={frame.cx + (dx / length) * 11} y1={frame.cy + (dy / length) * 11} x2={route[0] - (dx / length) * 13} y2={route[1] - (dy / length) * 13} />
      )}
      <g className="op-m-incident" transform={`translate(${frame.cx} ${frame.cy})`}>
        <title>{spokenAddress(tr(view.verifiedLocation?.label ?? ""))}</title>
        <circle className="op-m-pulse" r="12" />
        <path className="op-m-tick" d="M0 -17v6M0 17v-6M-17 0h6M17 0h-6" />
        <circle className="op-m-core" r="5.5" />
      </g>
      {captionAt && <text className="op-m-t op-m-place" x="12" y={captionAt === "top" ? 20 : frame.h - 12}>{caption}</text>}
      {/* The markers are one stop for the keyboard (the selected unit, else the lead one) and the arrows move among them. */}
      <g role="group" aria-label={t("Units around the incident")} onKeyDown={moveAmongUnits}>
        {placed.map((item, index) => {
          const keep = item.unit.id === leadId || item.unit.id === selectedUnit;
          return (
            <UnitMarker key={item.unit.id} placed={item} at={spots[index]} side={named || keep ? sides[index] : "none"} brief={brief} lead={item.unit.id === leadId}
              selected={selectedUnit === item.unit.id} withdrawn={withdrawn} tabStop={item.unit.id === stop} onSelect={() => onSelectUnit(item.unit.id)} />
          );
        })}
      </g>
    </svg>
  );
}

/**
 * The candidate addresses on a map fitted to them. Pins that are 150 km apart cannot be told from each other on a map of the
 * whole country, so the view closes in on them and says how far apart they are: that distance is why the call is ambiguous.
 */
function CandidateMap({ locations }: { locations: readonly LocationCandidate[] }) {
  const { t, tr } = useI18n();
  const { ref, frame } = useFrame();
  const points = locations.map((candidate, index) => {
    const position = candidatePosition(candidate);
    return { candidate, index, position, at: projectMap(position) };
  });
  const xs = points.map(point => point.at[0]);
  const ys = points.map(point => point.at[1]);
  const spanX = Math.max(...xs) - Math.min(...xs);
  const spanY = Math.max(...ys) - Math.min(...ys);
  // Drawing units per pixel: the pins take about half the width, with a floor so a single address still shows its surroundings.
  const unit = Math.max(spanX * 1.9 / frame.w, spanY * 2.6 / frame.h, 40 / frame.w);
  const width = frame.w * unit;
  const height = frame.h * unit;
  const centreX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const centreY = (Math.min(...ys) + Math.max(...ys)) / 2 + 6 * unit;
  const left = centreX - width / 2;
  const top = centreY - height / 2;
  const pixel = (at: [number, number]) => [(at[0] - left) / unit, (at[1] - top) / unit] as const;
  // Candidates in one building share a point: each pin is eased aside so both can be read and pressed.
  const eased = spreadMarkers(points.map(point => pixel(point.at)), 34);
  const drawn = eased.map(([px, py]): [number, number] => [left + px * unit, top + py * unit]);
  let closest = Infinity;
  eased.forEach((point, index) => eased.slice(index + 1).forEach(other => {
    closest = Math.min(closest, Math.hypot(point[0] - other[0], point[1] - other[1]));
  }));
  const sideLabels = closest < 120;
  // Each pin is named by what tells it from the others: the town when the towns differ, otherwise whatever part of the address does.
  const parts = points.map(point => spokenAddress(point.candidate.label).split(", "));
  const differs = (at: number) => parts.some(list => list[at] !== parts[0][at]);
  const nameOf = (index: number) => {
    const list = parts[index];
    const told = list.length > 1 && differs(1) ? [list[1]] : list.filter((_, at) => differs(at));
    return (told.length ? told : list).map(part => tr(part)).join(", ");
  };
  const pair = points.length === 2 ? points : undefined;

  return (
    <svg ref={ref} className="op-map finland" viewBox={`${left} ${top} ${width} ${height}`} role="group" aria-label={t("Map of the candidate addresses")} preserveAspectRatio="xMidYMid meet">
      <path className="op-m-land" d={finlandPath} />
      {emergencyResponseCentres.map(centre => {
        const [cx, cy] = projectMap(centre.position);
        const [px, py] = pixel([cx, cy]);
        if (px < 8 || py < 8 || px > frame.w - 8 || py > frame.h - 8) return null;
        // A centre's name gives way to a pin that is close to it; its marker stays.
        const crowded = eased.some(point => Math.hypot(point[0] - px, point[1] - py) < 70);
        return (
          <g key={centre.id} className="op-m-centre" transform={`translate(${cx.toFixed(2)} ${cy.toFixed(2)}) scale(${unit.toFixed(4)})`}>
            <title>{tr(centre.city)}</title>
            <rect x="-6" y="-6" width="12" height="12" rx="3" />
            {!crowded && <text x="11" y="4.5">{tr(centre.city)}</text>}
          </g>
        );
      })}
      {pair && (() => {
        const [a, b] = pair;
        const [ax, ay] = drawn[0];
        const [bx, by] = drawn[1];
        const km = distanceKm(a.position, b.position);
        // Pins in one building are metres apart, not "0 km": say so in the unit that means something at that distance.
        const metres = Math.round(km * 1000);
        const gap = km >= 1 ? t("{km} km apart", { km: Math.round(km) }) : metres < 30 ? t("Same spot") : t("{m} m apart", { m: metres });
        // The pill is as wide as its words, so it reads the same in Finnish and Swedish as in English.
        const half = Math.ceil(gap.length * 3.4 + 9);
        // Pins that stand close together would hide a pill between them: it goes under them instead.
        const below = closest < 120;
        const mx = (ax + bx) / 2;
        const my = below ? Math.max(ay, by) + 34 * unit : (ay + by) / 2;
        return (
          <g>
            {!below && <line className="op-m-link" x1={ax} y1={ay} x2={bx} y2={by} style={{ strokeWidth: 1.5 * unit, strokeDasharray: `${5 * unit} ${4 * unit}` }} />}
            <g className="op-m-gap" transform={`translate(${mx.toFixed(2)} ${my.toFixed(2)}) scale(${unit.toFixed(4)})`}>
              <rect x={-half} y="-9" width={half * 2} height="18" rx="9" />
              <text y="4.5" textAnchor="middle">{gap}</text>
            </g>
          </g>
        );
      })()}
      {points.map(({ candidate, index }) => {
        const [x, y] = drawn[index];
        // Pins far apart name themselves underneath; pins close together name themselves to the side, each outward from the other.
        const meanX = drawn.reduce((sum, [px]) => sum + px, 0) / drawn.length;
        const side = !sideLabels ? 0 : x < meanX ? -1 : x > meanX ? 1 : (index % 2 === 0 ? -1 : 1);
        return (
          <g key={candidate.id} className="op-m-pin" transform={`translate(${x.toFixed(2)} ${y.toFixed(2)}) scale(${unit.toFixed(4)})`}>
            <title>{`${String.fromCharCode(65 + index)}: ${tr(candidate.label)}`}</title>
            <path className="op-m-stem" d="M0 0V-10" />
            <circle className="op-m-dot" r="3" />
            <circle cy="-21" r="11" />
            <text y="-16.5" textAnchor="middle">{String.fromCharCode(65 + index)}</text>
            <text className="op-m-t" x={side * 18} y={side === 0 ? 19 : -17} textAnchor={side === 0 ? "middle" : side > 0 ? "start" : "end"}>{nameOf(index)}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** A schematic of Finland with the six centres, the incident and any candidate addresses still to be verified. */
function FinlandMap({ locations, position }: { locations: readonly LocationCandidate[]; position?: Position }) {
  const { t, tr } = useI18n();
  const { centre: home } = useOperator();
  const { ref, frame } = useFrame();
  const nearest = position ? nearestCentre(position) : undefined;
  const { x, y, width, height } = finlandView;
  // The country is scaled to fit its box; markers and labels are drawn at the reciprocal, so they keep their size on screen.
  const unit = 1 / Math.min(frame.w / width, frame.h / height);
  // A plot this small has room for one name: the centre that takes the incident, or this desk's own. The rest keep their markers and tooltips.
  const sparse = frame.h < 210;
  // Where a point of the country lands in the box, in pixels: the country is centred, so a wide box has margins at the sides.
  const scale = 1 / unit;
  const pixelOf = ([px, py]: [number, number]): [number, number] => [(frame.w - width * scale) / 2 + (px - x) * scale, (frame.h - height * scale) / 2 + (py - y) * scale];
  const shown = emergencyResponseCentres.map(centre => {
    const here = nearest?.id === centre.id;
    return { centre, here, key: here || (!nearest && centre.city === home), named: !sparse || here || (!nearest && centre.city === home) };
  });
  // Each name goes where it meets no other marker, name or address pin and stays inside the box: Turku, beside Kerava and at the
  // foot of the country, goes to the side that is free. The names that matter are never dropped; the others give way.
  const named = shown.filter(item => item.named);
  const pins = locations.map(candidate => pixelOf(projectMap(candidatePosition(candidate))));
  // A centre without a name is still a marker that no name may cover.
  const bare = shown.filter(item => !item.named).map(item => {
    const [px, py] = pixelOf(projectMap(item.centre.position));
    return { x0: px - 7, y0: py - 7, x1: px + 7, y1: py + 7 };
  });
  const placed = placeLabels(named.map(item => {
    const [px, py] = pixelOf(projectMap(item.centre.position));
    return { x: px, y: py, width: tr(item.centre.city).length * 7.4 + 2, height: 14, prefer: "right" as const, keep: item.key, reach: 11, half: 7 };
  }), { w: frame.w, h: frame.h }, [...bare, ...pins.map(([px, py]) => ({ x0: px - 11, y0: py - 32, x1: px + 11, y1: py }))]);
  const sideOf = new Map(named.map((item, index) => [item.centre.id, placed[index]] as const));
  const namePlace = { right: { x: 11, y: 4.5, anchor: "start" }, left: { x: -11, y: 4.5, anchor: "end" }, below: { x: 0, y: 22, anchor: "middle" }, above: { x: 0, y: -13, anchor: "middle" } } as const;
  return (
    <svg ref={ref} className="op-map finland" viewBox={`${x} ${y} ${width} ${height}`} role="group" aria-label={t("Finland overview")} preserveAspectRatio="xMidYMid meet">
      <g className="op-m-grat" aria-hidden="true">
        {parallels.map(position => <line key={`p${position}`} x1={x} x2={x + width} y1={position} y2={position} />)}
        {meridians.map(position => <line key={`m${position}`} y1={y} y2={y + height} x1={position} x2={position} />)}
      </g>
      <path className="op-m-land" d={finlandPath} />
      {shown.map(({ centre, here }) => {
        const [cx, cy] = projectMap(centre.position);
        const side = sideOf.get(centre.id);
        const at = side && side !== "none" ? namePlace[side] : undefined;
        return (
          <g key={centre.id} className={`op-m-centre ${here ? "near" : ""}`} transform={`translate(${cx.toFixed(1)} ${cy.toFixed(1)}) scale(${unit.toFixed(3)})`}>
            <title>{tr(centre.city)}</title>
            <rect x="-6" y="-6" width="12" height="12" rx="3" />
            {at && <text x={at.x} y={at.y} textAnchor={at.anchor}>{tr(centre.city)}</text>}
          </g>
        );
      })}
      {position && nearest && (() => {
        const [x1, y1] = projectMap(position);
        const [x2, y2] = projectMap(nearest.position);
        return <line className="op-m-route" x1={x1} y1={y1} x2={x2} y2={y2} style={{ strokeWidth: 2 * unit }} />;
      })()}
      {locations.map((candidate: LocationCandidate, index) => {
        const [px, py] = projectMap(candidatePosition(candidate));
        return (
          <g key={candidate.id} className={`op-m-pin ${candidate.verified ? "ok" : ""}`} transform={`translate(${px.toFixed(1)} ${py.toFixed(1)}) scale(${unit.toFixed(3)})`}>
            <path className="op-m-stem" d="M0 0V-10" />
            <circle className="op-m-dot" r="3" />
            <circle cy="-21" r="11" />
            <text y="-16.5" textAnchor="middle">{String.fromCharCode(65 + index)}</text>
          </g>
        );
      })}
    </svg>
  );
}

export function SituationPanel({ view, selectedUnit, onSelectUnit }: { view?: CallView; selectedUnit?: string; onSelectUnit(id: string): void }) {
  const { t } = useI18n();
  const [mode, setMode] = useState<"incident" | "finland">("incident");
  const position = view ? verifiedPosition(view.locations) : undefined;
  const candidates = view?.locations ?? [];
  // A verified address centres the plot on the incident; candidates still to be told apart get a map fitted to them; otherwise the country.
  const effective = mode === "finland" ? "finland" : position ? "incident" : candidates.length ? "candidates" : "finland";
  const note = position ? undefined : candidates.length ? t("Verify the address to centre the map on the incident.")
    : view?.writtenLocation ? t("The address you wrote is not placed on the map.") : t("No incident location yet.");
  const rings = view && position ? radialPlan(view, position).rings : [];
  // What the units on the plot are called follows what has become of the proposal.
  const unitLegend = view?.decision === "approved" ? t("Alerted unit") : view?.decision === "rejected" || view?.decision === "undecided" ? t("Units considered") : t("Proposed unit");

  return (
    <section className="op-panel op-situation" aria-labelledby="op-sit-h">
      <header className="op-panel-h">
        <h2 id="op-sit-h"><Icon name="map" size={16} />{t("Situation")}</h2>
        <span className="op-chip sm op-t-mute" title={t("Distances come from the proposal; directions are approximate. Not a route.")}>{t("Schematic")}</span>
        <RadioGroup className="op-seg op-push" label={t("Map view")}>
          <Radio checked={effective !== "finland"} disabled={!position && !candidates.length} onSelect={() => setMode("incident")}>{position || !candidates.length ? t("Incident") : t("Candidates")}</Radio>
          <Radio checked={effective === "finland"} onSelect={() => setMode("finland")}>{t("Finland")}</Radio>
        </RadioGroup>
      </header>
      <div className="op-map-wrap">
        {view && effective === "incident" && position
          ? <RadialMap view={view} position={position} selectedUnit={selectedUnit} onSelectUnit={onSelectUnit} />
          : effective === "candidates"
            ? <CandidateMap locations={candidates} />
            : <FinlandMap locations={candidates} position={position} />}
      </div>
      <p className="op-map-legend">
        {effective === "incident"
          ? <><span><i className="inc" />{t("Incident")}</span><span><i className="unit" />{unitLegend}</span>{view && leadUnitId(view) && <span><i className="line" />{t("Straight line, not a route")}</span>}
            {rings.length > 0 && <span title={t("Distance is drawn on a compressed scale, so near units do not sit on the incident.")}><i className="ring" />{t("Rings: {km} km, compressed scale", { km: rings.join(" · ") })}</span>}</>
          : <><span><i className="centre" />{t("112 centre")}</span>{candidates.length > 0 && <span><i className="pin" />{t("Address candidate")}</span>}</>}
        {note && <span className="op-map-note">{note}</span>}
      </p>
    </section>
  );
}
