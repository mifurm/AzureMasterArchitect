import { useEffect, useRef, useState } from "react";
import { DAY_SECONDS } from "../../../shared/ministry/capacity/queue-sim";
import { useI18n } from "../../i18n";
import { ProvenanceBadge } from "../core";
import type { Format } from "./format";
import type { MapFrame } from "./playback";
import "./capacity.css";

const FALLBACK_WIDTH = 640;
const MIN_WIDTH = 260;
const HEIGHT = 150;
const LEFT = 34;
const RIGHT = 10;
const TOP = 10;
const BOTTOM = 22;
const TICK_HOURS = [0, 6, 12, 18, 24];

/** Tracks the rendered width so the chart is drawn in real pixels and its text stays one size at every screen width. */
const useElementWidth = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(FALLBACK_WIDTH);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(MIN_WIDTH, Math.round(entry.contentRect.width))));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { ref, width };
};

interface QueueChartProps {
  baseline: readonly MapFrame[];
  assisted: readonly MapFrame[];
  secondsOfDay: number;
  fmt: Format;
}

/** Calls waiting across the whole network through the day, with and without AI, and the playhead. */
export function QueueChart({ baseline, assisted, secondsOfDay, fmt }: QueueChartProps) {
  const { tr } = useI18n();
  const { ref, width } = useElementWidth();
  const peakBaseline = Math.max(...baseline.map((frame) => frame.networkQueue));
  const peakAssisted = Math.max(...assisted.map((frame) => frame.networkQueue));
  const top = Math.max(4, Math.ceil(Math.max(peakBaseline, peakAssisted) / 4) * 4);
  const x = (seconds: number) => LEFT + (seconds / DAY_SECONDS) * (width - LEFT - RIGHT);
  const y = (queue: number) => TOP + (1 - queue / top) * (HEIGHT - TOP - BOTTOM);
  const line = (frames: readonly MapFrame[]) =>
    frames.map((frame, index) => `${x((index * DAY_SECONDS) / frames.length).toFixed(1)},${y(frame.networkQueue).toFixed(1)}`).join(" ");

  return (
    <section className="cap-chart" aria-label={tr("Calls waiting across the network")}>
      <header className="cap-chart-head">
        <h4>{tr("Calls waiting across the network")}</h4>
        <ul className="cap-chart-key">
          <li><i className="cap-key-baseline" aria-hidden="true" />{tr("Without AI")}</li>
          <li><i className="cap-key-assisted" aria-hidden="true" />{tr("With AI")}</li>
          <li><ProvenanceBadge kind="modelled" /></li>
        </ul>
      </header>
      <div ref={ref} className="cap-chart-plot">
        <svg
          width={width}
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label={`${tr("Calls waiting across the network")}: ${tr("peak")} ${peakBaseline} ${tr("without AI")}, ${peakAssisted} ${tr("with AI")}`}
        >
          {[0, top / 2, top].map((tick) => (
            <g key={tick}>
              <line className="cap-grid" x1={LEFT} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} />
              <text className="cap-axis" x={LEFT - 6} y={y(tick) + 3.5} textAnchor="end">{fmt.number(tick)}</text>
            </g>
          ))}
          {TICK_HOURS.map((hour) => (
            <text key={hour} className="cap-axis" x={x(hour * 3_600)} y={HEIGHT - 6} textAnchor="middle">{String(hour % 24).padStart(2, "0")}</text>
          ))}
          <polyline className="cap-line cap-line-baseline" fill="none" points={line(baseline)} />
          <polyline className="cap-line cap-line-assisted" fill="none" points={line(assisted)} />
          <line className="cap-playhead" x1={x(secondsOfDay)} x2={x(secondsOfDay)} y1={TOP} y2={HEIGHT - BOTTOM} />
        </svg>
      </div>
    </section>
  );
}
