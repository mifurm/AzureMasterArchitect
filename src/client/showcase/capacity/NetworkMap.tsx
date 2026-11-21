import { useId } from "react";
import { centreIds } from "../../../shared/ministry/capacity/queue-sim";
import { useI18n } from "../../i18n";
import { ProvenanceBadge } from "../core";
import { centrePoints, MAP_HEIGHT, MAP_WIDTH, outlinePath, type CentrePoint } from "./finland";
import type { Format } from "./format";
import { pressureOf, type MapFrame, type Pressure } from "./playback";
import "./capacity.css";

const pressureText: Record<Pressure, string> = { ok: "calm", busy: "strained", full: "saturated" };

const nodeRadius = (seats: number): number => 6 + Math.sqrt(seats) * 1.5;

/** A curved arrow between two centres, pulled back from each marker so the arrowhead stays visible. */
const arcPath = (from: CentrePoint, to: CentrePoint, fromRadius: number, toRadius: number): string => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  const startX = from.x + (dx / length) * fromRadius;
  const startY = from.y + (dy / length) * fromRadius;
  const endX = to.x - (dx / length) * (toRadius + 3);
  const endY = to.y - (dy / length) * (toRadius + 3);
  const controlX = (from.x + to.x) / 2 - dy * 0.22;
  const controlY = (from.y + to.y) / 2 + dx * 0.22;
  return `M${startX.toFixed(1)},${startY.toFixed(1)} Q${controlX.toFixed(1)},${controlY.toFixed(1)} ${endX.toFixed(1)},${endY.toFixed(1)}`;
};

interface NetworkMapProps {
  title: string;
  tone: "baseline" | "assisted";
  frame: MapFrame;
  secondsOfDay: number;
  peak: { queue: number; atSecond: number };
  fmt: Format;
}

/** The six centres at one moment of the simulated day: seats, queue pressure and live overflow arcs. */
export function NetworkMap({ title, tone, frame, secondsOfDay, peak, fmt }: NetworkMapProps) {
  const { tr } = useI18n();
  const markerId = useId();
  const summary = `${tr(title)}, ${fmt.time(secondsOfDay)}: ${frame.networkQueue} ${tr("calls waiting")}, ` +
    `${frame.transfers} ${tr("transfers in the last 15 minutes")}`;

  return (
    <figure className={`cap-panel cap-panel-${tone}`} aria-label={tr(title)}>
      <figcaption className="cap-panel-head">
        <h4>{tr(title)}</h4>
        <span className="cap-panel-peak">
          {tr("Peak queue")} <b>{peak.queue}</b> {tr("at")} {fmt.time(peak.atSecond)} <ProvenanceBadge kind="modelled" />
        </span>
      </figcaption>
      <div className="cap-panel-body">
        <svg className="cap-map" viewBox={`0 0 ${MAP_WIDTH} ${MAP_HEIGHT}`} role="img" aria-label={summary}>
          <defs>
            <marker id={markerId} viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto">
              <path className="cap-arrow" d="M0,0 L6,3 L0,6 Z" />
            </marker>
          </defs>
          <path className="cap-land" d={outlinePath} />
          {frame.flows.map((arc) => (
            <path
              key={`${arc.from}-${arc.to}`}
              className="cap-arc"
              d={arcPath(centrePoints[arc.from], centrePoints[arc.to], nodeRadius(frame.seats[arc.from]), nodeRadius(frame.seats[arc.to]))}
              strokeWidth={Math.min(4.5, 1 + arc.count * 0.35)}
              strokeOpacity={Math.min(1, 0.4 + arc.count * 0.08)}
              markerEnd={`url(#${markerId})`}
            />
          ))}
          {centrePoints.map((point, index) => {
            const radius = nodeRadius(frame.seats[index]);
            const pressure = pressureOf(frame.busy[index], frame.queue[index], frame.seats[index]);
            const side = point.labelSide === "left" ? -1 : 1;
            return (
              <g key={point.id} transform={`translate(${point.x.toFixed(1)},${point.y.toFixed(1)})`}>
                <title>
                  {`${point.name}: ${frame.seats[index]} ${tr("seats")}, ${fmt.number(frame.busy[index], 1)} ${tr("in service")}, ${frame.queue[index]} ${tr("waiting")}`}
                </title>
                <circle className={`cap-node cap-node-${pressure}`} r={radius} />
                {frame.queue[index] > 0 && (
                  <text className="cap-node-queue" textAnchor="middle" dy="3.5">{frame.queue[index] > 99 ? "99+" : frame.queue[index]}</text>
                )}
                <text className="cap-node-name" x={side * (radius + 4)} dy="3" textAnchor={side < 0 ? "end" : "start"}>{point.name}</text>
              </g>
            );
          })}
        </svg>
        <table className="cap-board">
          <caption className="cap-sr">{tr("Centre status at the selected time")}</caption>
          <thead>
            <tr>
              <th scope="col">{tr("Centre")}</th>
              <th scope="col">{tr("Seats")}</th>
              <th scope="col">{tr("In service")}</th>
              <th scope="col">{tr("Waiting")}</th>
            </tr>
          </thead>
          <tbody>
            {centreIds.map((id, index) => {
              const pressure = pressureOf(frame.busy[index], frame.queue[index], frame.seats[index]);
              return (
                <tr key={id}>
                  <th scope="row">
                    <span className={`cap-dot cap-dot-${pressure}`} aria-hidden="true" />
                    {centrePoints[index].name}
                    <span className="cap-sr"> ({tr(pressureText[pressure])})</span>
                  </th>
                  <td>{frame.seats[index]}</td>
                  <td>{fmt.number(frame.busy[index], 1)}</td>
                  <td className={frame.queue[index] > 0 ? "cap-hot" : undefined}>{frame.queue[index]}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
