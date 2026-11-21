import { useId } from "react";
import type { ReferenceMarker, SweepPoint } from "../../../shared/ministry/truth/benchmark";
import type { ChannelId } from "../../../shared/ministry/truth/channel";
import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge, SourceList } from "../core";
import { percent, percentWithRange } from "./format";

export interface OperatingPoint {
  id: ChannelId;
  label: string;
  /** Mean assumed WER over the selected languages. */
  wer: number;
}

const shortNames: Record<ChannelId, string> = {
  studio: "Studio", "telephony-8k": "Telephone", "noisy-street": "Noisy", "overlap-crying": "Overlap"
};

const width = 640;
const height = 356;
const left = 56;
const right = 18;
const accuracyTop = 34;
const accuracyHeight = 168;
const silentTop = 250;
const silentHeight = 62;
const plotWidth = width - left - right;

const ceilTo = (value: number, step: number): number => Math.ceil(value / step - 1e-9) * step;

/** Entity accuracy and silent-error rate against injected WER, with the assumed operating point of each condition marked. */
export function SweepChart({ points, operating, marker }: {
  points: readonly SweepPoint[];
  operating: readonly OperatingPoint[];
  marker: ReferenceMarker;
}) {
  const { tr } = useI18n();
  const titleId = useId();
  const descriptionId = useId();
  const xMax = Math.max(0.1, ...points.map((point) => point.injectedWer));
  const silentMax = Math.max(0.04, ceilTo(Math.max(...points.map((point) => point.summary.silentErrorRate.value)) * 1.4, 0.01));
  const x = (wer: number) => left + (wer / xMax) * plotWidth;
  const yAccuracy = (value: number) => accuracyTop + accuracyHeight * (1 - Math.min(1, Math.max(0, value)));
  const ySilent = (value: number) => silentTop + silentHeight * (1 - Math.min(1, Math.max(0, value / silentMax)));
  const line = (valueOf: (point: SweepPoint) => number, y: (value: number) => number) =>
    points.map((point, index) => `${index ? "L" : "M"}${x(point.injectedWer).toFixed(1)},${y(valueOf(point)).toFixed(1)}`).join(" ");
  const band = (low: (point: SweepPoint) => number, high: (point: SweepPoint) => number, y: (value: number) => number) =>
    `${points.map((point, index) => `${index ? "L" : "M"}${x(point.injectedWer).toFixed(1)},${y(high(point)).toFixed(1)}`).join(" ")} ` +
    `${[...points].reverse().map((point) => `L${x(point.injectedWer).toFixed(1)},${y(low(point)).toFixed(1)}`).join(" ")} Z`;
  const xTicks = Array.from({ length: Math.floor(xMax * 10 + 1e-9) + 1 }, (_unused, index) => index / 10);
  const last = points[points.length - 1];
  const description =
    `${tr("Entity accuracy falls from")} ${percent(points[0].summary.accuracy.value)} ${tr("to")} ${percent(last.summary.accuracy.value)} ` +
    `${tr("as injected WER rises to")} ${percent(last.injectedWer)}. ${tr("The silent-error rate peaks at")} ` +
    `${percent(Math.max(...points.map((point) => point.summary.silentErrorRate.value)), 1)}.`;

  return (
    <Card title="Why a human stays in the loop: accuracy collapses as WER rises" aside={<><ProvenanceBadge kind="measured" /> <ProvenanceBadge kind="modelled" /></>}>
      <div className="truth-scroll">
        <svg className="truth-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-labelledby={`${titleId} ${descriptionId}`}>
          <title id={titleId}>{tr("Entity accuracy and silent-error rate against injected word error rate")}</title>
          <desc id={descriptionId}>{description}</desc>

          {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
            <g key={tick}>
              <line className="truth-grid" x1={left} x2={width - right} y1={yAccuracy(tick)} y2={yAccuracy(tick)} />
              <text className="truth-axis" x={left - 8} y={yAccuracy(tick) + 4} textAnchor="end">{percent(tick)}</text>
            </g>
          ))}
          {[0, 0.5, 1].map((tick) => (
            <g key={tick}>
              <line className="truth-grid" x1={left} x2={width - right} y1={ySilent(tick * silentMax)} y2={ySilent(tick * silentMax)} />
              <text className="truth-axis" x={left - 8} y={ySilent(tick * silentMax) + 4} textAnchor="end">{percent(tick * silentMax, 1)}</text>
            </g>
          ))}
          {xTicks.map((tick) => (
            <text key={tick} className="truth-axis" x={x(tick)} y={silentTop + silentHeight + 20} textAnchor="middle">{percent(tick)}</text>
          ))}
          <text className="truth-axis-title" x={left} y={accuracyTop - 18}>{tr("Entity accuracy")}</text>
          <text className="truth-axis-title" x={left} y={silentTop - 10}>{tr("Silent-error rate (share of entities)")}</text>
          <text className="truth-axis-title" x={width - right} y={height - 6} textAnchor="end">{tr("Injected word error rate")}</text>

          {operating.filter((point) => point.wer <= xMax).map((point, index) => (
            <g key={point.id} className="truth-operating">
              <line x1={x(point.wer)} x2={x(point.wer)} y1={accuracyTop} y2={silentTop + silentHeight} />
              <text x={x(point.wer) + (x(point.wer) > width - 90 ? -4 : 4)} y={accuracyTop + 12 + (index % 2) * 13}
                textAnchor={x(point.wer) > width - 90 ? "end" : "start"}>
                {tr(shortNames[point.id])} {percent(point.wer)}
              </text>
            </g>
          ))}

          <path className="truth-band truth-band-accuracy" d={band((point) => point.summary.accuracy.low, (point) => point.summary.accuracy.high, yAccuracy)} />
          <path className="truth-line truth-line-accuracy" d={line((point) => point.summary.accuracy.value, yAccuracy)} />
          <path className="truth-band truth-band-silent" d={band((point) => point.summary.silentErrorRate.low, (point) => point.summary.silentErrorRate.high, ySilent)} />
          <path className="truth-line truth-line-silent" d={line((point) => point.summary.silentErrorRate.value, ySilent)} />
          {points.map((point) => (
            <g key={point.injectedWer}>
              <circle className="truth-dot truth-dot-accuracy" cx={x(point.injectedWer)} cy={yAccuracy(point.summary.accuracy.value)} r="3.5">
                <title>{`${tr("Injected WER")} ${percent(point.injectedWer)}: ${tr("entity accuracy")} ${percentWithRange(point.summary.accuracy)}`}</title>
              </circle>
              <circle className="truth-dot truth-dot-silent" cx={x(point.injectedWer)} cy={ySilent(point.summary.silentErrorRate.value)} r="3.5">
                <title>{`${tr("Injected WER")} ${percent(point.injectedWer)}: ${tr("silent errors")} ${percentWithRange(point.summary.silentErrorRate, 1)}`}</title>
              </circle>
            </g>
          ))}
        </svg>
      </div>

      <ul className="truth-legend">
        <li><i className="truth-swatch truth-swatch-accuracy" />{tr("Entity accuracy (shaded: 95% interval)")}</li>
        <li><i className="truth-swatch truth-swatch-silent" />{tr("Silent-error rate: wrong and not flagged")}</li>
        <li><i className="truth-swatch truth-swatch-operating" />{tr("Assumed operating point of a channel condition (modelled)")}</li>
      </ul>
      <p className="truth-hint">
        {tr("A silent error needs an entity that is wrong but not flagged. At very high error rates more entities are missing altogether, which the operator sees as an empty field, so the silent-error curve can bend down again.")}
      </p>
      <div className="truth-marker">
        <p><ProvenanceBadge kind="published" /> <strong>{tr(marker.label)}</strong> · {tr("qualitative anchor, not plotted")}</p>
        <p className="truth-hint">{marker.detail}</p>
        <SourceList sources={[marker.source]} />
      </div>

      <details className="truth-table-fallback">
        <summary>{tr("Show the sweep as a table")}</summary>
        <div className="truth-scroll">
          <table className="k-table">
            <thead>
              <tr>
                <th scope="col">{tr("Injected WER")}</th><th scope="col">{tr("Realised WER (95% interval)")}</th>
                <th scope="col">{tr("Entity accuracy (95% interval)")}</th><th scope="col">{tr("Silent errors")}</th>
                <th scope="col">{tr("Wrong")}</th><th scope="col">{tr("Missing")}</th><th scope="col">{tr("Flag burden")}</th>
              </tr>
            </thead>
            <tbody>
              {points.map((point) => (
                <tr key={point.injectedWer}>
                  <th scope="row">{percent(point.injectedWer)}</th>
                  <td>{percentWithRange(point.summary.wer, 1)}</td>
                  <td>{percentWithRange(point.summary.accuracy)}</td>
                  <td>{percent(point.summary.silentErrorRate.value, 1)}</td>
                  <td>{percent(point.summary.wrongRate.value)}</td>
                  <td>{percent(point.summary.missingRate.value)}</td>
                  <td>{percent(point.summary.flagBurden.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Card>
  );
}
