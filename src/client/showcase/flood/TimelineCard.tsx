import { useEffect, useRef, useState } from "react";
import { TIMELINE_STEP_SECONDS, type FloodRun } from "../../../shared/ministry/flood/engine";
import { archetypeProfiles } from "../../../shared/ministry/flood/profiles";
import type { Study } from "../../../shared/ministry/flood/study";
import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge } from "../core";
import type { Format } from "../capacity/format";

const FALLBACK_WIDTH = 640;
const MIN_WIDTH = 260;
const HEIGHT = 170;
const LEFT = 40;
const RIGHT = 10;
const TOP = 16;
const BOTTOM = 22;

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

/** The next round number at or above `value`: 1, 2, 5 times a power of ten. */
export const niceCeiling = (value: number): number => {
  if (!(value > 0)) return 4;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5, 10].find((factor) => factor * magnitude >= value) ?? 10;
  return Math.max(4, step * magnitude);
};

type MarkKind = "noticed" | "detected" | "approved" | "callin" | "throttle" | "lifted";

interface Mark {
  at: number;
  kind: MarkKind;
  text: string;
}

interface SeriesLine {
  id: string;
  className: string;
  values: readonly number[];
}

interface ChartProps {
  title: string;
  summary: string;
  series: readonly SeriesLine[];
  keyItems: readonly { className: string; label: string }[];
  fromSecond: number;
  toSecond: number;
  window: { startSecond: number; endSecond: number };
  marks: readonly Mark[];
  fmt: Format;
}

function LineChart({ title, summary, series, keyItems, fromSecond, toSecond, window, marks, fmt }: ChartProps) {
  const { tr } = useI18n();
  const { ref, width } = useElementWidth();
  const firstStep = Math.floor(fromSecond / TIMELINE_STEP_SECONDS);
  const lastStep = Math.min(Math.ceil(toSecond / TIMELINE_STEP_SECONDS), (series[0]?.values.length ?? 1) - 1);
  const peak = Math.max(1, ...series.flatMap((line) => line.values.slice(firstStep, lastStep + 1)));
  const top = niceCeiling(peak);
  const x = (second: number) => LEFT + ((second - fromSecond) / (toSecond - fromSecond)) * (width - LEFT - RIGHT);
  const y = (value: number) => TOP + (1 - Math.min(value, top) / top) * (HEIGHT - TOP - BOTTOM);
  const points = (values: readonly number[]) => {
    const out: string[] = [];
    for (let step = firstStep; step <= lastStep; step += 1) out.push(`${x(step * TIMELINE_STEP_SECONDS).toFixed(1)},${y(values[step]).toFixed(1)}`);
    return out.join(" ");
  };
  const hours: number[] = [];
  const spanHours = (toSecond - fromSecond) / 3_600;
  const every = spanHours > 8 ? 2 : 1;
  for (let hour = Math.ceil(fromSecond / 3_600); hour * 3_600 <= toSecond; hour += 1) if (hour % every === 0) hours.push(hour);
  const shadeFrom = Math.max(fromSecond, window.startSecond);
  const shadeTo = Math.min(toSecond, window.endSecond);
  // Marks that fall within a few pixels of each other would print their numbers on top of one another, so each steps down a row.
  const labelRows: number[] = [];
  let lastX = Number.NEGATIVE_INFINITY;
  let row = 0;
  for (const mark of marks) {
    const px = x(mark.at);
    row = px - lastX < 14 ? (row + 1) % 3 : 0;
    lastX = px;
    labelRows.push(row);
  }

  return (
    <figure className="fl-chart">
      <h4>{tr(title)}</h4>
      <ul className="fl-chart-key">
        {keyItems.map((item) => <li key={item.className}><i className={item.className} aria-hidden="true" />{tr(item.label)}</li>)}
        <li><ProvenanceBadge kind="modelled" /></li>
      </ul>
      <div ref={ref}>
        <svg width={width} height={HEIGHT} viewBox={`0 0 ${width} ${HEIGHT}`} role="img" aria-label={summary}>
          {shadeTo > shadeFrom && <rect className="fl-window" x={x(shadeFrom)} y={TOP} width={x(shadeTo) - x(shadeFrom)} height={HEIGHT - TOP - BOTTOM} />}
          {[0, top / 2, top].map((tick) => (
            <g key={tick}>
              <line className="fl-grid" x1={LEFT} x2={width - RIGHT} y1={y(tick)} y2={y(tick)} />
              <text className="fl-axis" x={LEFT - 6} y={y(tick) + 3.5} textAnchor="end">{fmt.number(tick)}</text>
            </g>
          ))}
          {hours.map((hour) => <text key={hour} className="fl-axis" x={x(hour * 3_600)} y={HEIGHT - 6} textAnchor="middle">{String(hour % 24).padStart(2, "0")}</text>)}
          {series.map((line) => <polyline key={line.id} className={`fl-line ${line.className}`} points={points(line.values)} />)}
          {marks.map((mark, index) => mark.at >= fromSecond && mark.at <= toSecond && (
            <g key={`${mark.kind}-${mark.at}`}>
              <line className={`fl-mark fl-mark-${mark.kind}`} x1={x(mark.at)} x2={x(mark.at)} y1={TOP} y2={HEIGHT - BOTTOM} />
              <text className="fl-mark-label" x={x(mark.at) + 3} y={TOP + 9 + labelRows[index] * 11}>{index + 1}</text>
            </g>
          ))}
        </svg>
      </div>
    </figure>
  );
}

const waveLabel = (study: Study, wave: number): string => {
  const archetype = study.scenario.waves[wave]?.archetype;
  return archetype ? archetypeProfiles[archetype].label : "a signature outside the attack";
};

const marksOf = (study: Study, run: FloodRun, tr: (text: string) => string): Mark[] => {
  const { mitigation, window } = run;
  // A step of the response that came before the flood began was set off by an ordinary morning: the model's own false alarm.
  const before = (at: number): string => (at < window.startSecond ? ` (${tr("before the flood began")})` : "");
  const marks: Mark[] = [];
  for (const at of mitigation.overloads.slice(0, 4)) marks.push({ at, kind: "noticed", text: `${tr("The overload is noticed")}${before(at)}` });
  for (const detection of mitigation.detections.slice(0, 3)) {
    marks.push({ at: detection.at, kind: "detected", text: `${tr("A campaign is found")}: ${tr(waveLabel(study, detection.wave))}` });
  }
  for (const approval of mitigation.approvals.slice(0, 4)) {
    marks.push({
      at: approval.at, kind: "approved",
      text: `${approval.target === "signature" ? tr("A supervisor approves the campaign lane") : tr("A supervisor approves the located-first lane")}${before(approval.at)}`
    });
  }
  for (const at of mitigation.callIns.slice(0, 3)) marks.push({ at, kind: "callin", text: `${tr("Called-in staff arrive")}${before(at)}` });
  for (const throttle of mitigation.throttles.slice(0, 2)) marks.push({ at: throttle.at, kind: "throttle", text: `${tr("The carrier throttles")}: ${tr(waveLabel(study, throttle.wave))}` });
  for (const lift of mitigation.lifts.slice(0, 2)) marks.push({ at: lift.at, kind: "lifted", text: `${tr("The carrier lifts the block")}: ${tr(waveLabel(study, lift.wave))}` });
  return marks.sort((a, b) => a.at - b.at);
};

interface TimelineCardProps {
  study: Study;
  selected: number;
  fmt: Format;
}

/** The day around the flood on the representative simulated day: how many callers waited, how long, and when each measure took effect. */
export function TimelineCard({ study, selected, fmt }: TimelineCardProps) {
  const { t, tr } = useI18n();
  const runs = study.representative.runs;
  const today = runs[0];
  const chosen = runs[selected];
  const todayLine = today.timeline;
  const chosenLine = chosen.timeline;
  if (!todayLine || !chosenLine) return null;
  const { window } = today;
  const fromSecond = Math.max(0, Math.floor((window.startSecond - 3_600) / 3_600) * 3_600);
  const toSecond = Math.min(86_400, Math.ceil((window.endSecond + 7_200) / 3_600) * 3_600);
  const marks = marksOf(study, chosen, tr);
  const separate = selected !== 0;
  const peak = (values: readonly number[]) => Math.max(...values);
  const label = study.rungs[selected].rung.label;

  return (
    <Card title="The day around the flood" aside={<span>{tr("Representative day")} {study.representative.replication + 1} {tr("of")} {study.settings.reps}</span>}>
      <div className="fl-two">
        <LineChart
          title="Ordinary callers waiting"
          summary={t("{title}: peak {today} with no extra defence, {chosen} with {rung}", { title: tr("Ordinary callers waiting"), today: peak(todayLine.waitingOrdinary), chosen: peak(chosenLine.waitingOrdinary), rung: tr(label) })}
          series={[
            { id: "today", className: "fl-line-today", values: todayLine.waitingOrdinary },
            ...(separate ? [{ id: "chosen", className: "fl-line-chosen", values: chosenLine.waitingOrdinary }] : []),
            { id: "rogue", className: "fl-line-rogue", values: chosenLine.waitingRogue }
          ]}
          keyItems={[
            { className: "fl-key-today", label: separate ? "Ordinary callers, with no extra defence" : "Ordinary callers" },
            ...(separate ? [{ className: "fl-key-chosen", label: "Ordinary callers, with the chosen rung" }] : []),
            { className: "fl-key-rogue", label: "Fake calls" }
          ]}
          fromSecond={fromSecond} toSecond={toSecond} window={window} marks={marks} fmt={fmt}
        />
        <LineChart
          title="How long ordinary callers waited (95th percentile, seconds)"
          summary={t("{title}: peak {today} with no extra defence, {chosen} with {rung}", { title: tr("How long ordinary callers waited (95th percentile, seconds)"), today: fmt.seconds(peak(todayLine.ordinaryP95Wait)), chosen: fmt.seconds(peak(chosenLine.ordinaryP95Wait)), rung: tr(label) })}
          series={[
            { id: "today", className: "fl-line-today", values: todayLine.ordinaryP95Wait },
            ...(separate ? [{ id: "chosen", className: "fl-line-chosen", values: chosenLine.ordinaryP95Wait }] : [])
          ]}
          keyItems={[
            { className: "fl-key-today", label: separate ? "With no extra defence" : "Ordinary callers" },
            ...(separate ? [{ className: "fl-key-chosen", label: "With the chosen rung" }] : [])
          ]}
          fromSecond={fromSecond} toSecond={toSecond} window={window} marks={marks} fmt={fmt}
        />
      </div>
      <ol className="fl-events" aria-label={tr("What happened, in order")}>
        {marks.length === 0 && <li>{tr("With this rung nothing was noticed, found or approved: no step of the response was triggered.")}</li>}
        {marks.map((mark, index) => <li key={`${mark.kind}-${mark.at}`}><b>{index + 1}</b> {fmt.time(mark.at)} {mark.text}</li>)}
      </ol>
      <p className="fl-note">
        {tr("The shaded band is the flood and the half hour after it. Each number is a step of the response on the chosen rung; the clock is the representative day's.")}{" "}
        {tr("The waits are those of the callers who were answered: a caller who hung up is in the queue but not in the wait, so a long wait can mean that many callers gave up before it.")}
      </p>
    </Card>
  );
}
