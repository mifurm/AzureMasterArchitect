import type { LaneResult, TaskActor, TimelineTask } from "../../../shared/ministry/core/call-model";
import { useI18n } from "../../i18n";
import { formatClock } from "../core";
import type { InterpreterPlan } from "./timeline";

export interface TimelineLane {
  key: "today" | "bridge";
  title: string;
  lane: LaneResult;
  /** With the bridge the interpreter is requested at once and connects in parallel: shown as a hatched bar. */
  interpreter?: InterpreterPlan;
}

export type RowKind = TaskActor | "connecting";

interface Segment {
  id: string;
  label: string;
  startMs: number;
  endMs: number;
  kind: RowKind;
}

const afterCall = new Set(["write-record", "review-record"]);
const actorOrder: TaskActor[] = ["operator", "ai", "caller", "interpreter"];
const actorLabel: Record<TaskActor, string> = {
  operator: "Operator", ai: "AI", caller: "Caller waiting", interpreter: "Interpreter"
};

const segmentsFor = (lane: TimelineLane): { actor: TaskActor; segments: Segment[] }[] => {
  const fromTask = (task: TimelineTask): Segment => ({ id: task.id, label: task.label, startMs: task.startMs, endMs: task.endMs, kind: task.actor });
  const tasks = lane.lane.tasks.filter((task) => !afterCall.has(task.id)).map(fromTask);
  if (lane.interpreter) {
    tasks.push({
      id: "interpreter-connecting", label: "Interpreter requested and connecting",
      startMs: lane.interpreter.requestedAtMs, endMs: lane.interpreter.joinsAtMs, kind: "connecting"
    });
  }
  return actorOrder
    .map((actor) => ({
      actor,
      segments: tasks.filter((segment) => segment.kind === actor || (actor === "interpreter" && segment.kind === "connecting"))
    }))
    .filter((row) => row.segments.length > 0);
};

/** The kinds of bar the lanes contain, so that the legend names only what is drawn. */
export const timelineKinds = (lanes: readonly TimelineLane[]): ReadonlySet<RowKind> =>
  new Set(lanes.flatMap((lane) => segmentsFor(lane).flatMap((row) => row.segments.map((segment) => segment.kind))));

/**
 * Answer-to-alarm timelines of the lanes on one time axis. In the Today lane the interval from the interpreter request
 * to the interpreter joining is time the caller waits with no usable information; with the bridge the same interval is
 * covered, and the interpreter's arrival is a marker, not a precondition.
 */
export function BridgeTimeline({ lanes, nowMs, targetMs }: { lanes: TimelineLane[]; nowMs: number; targetMs: number }) {
  const { tr } = useI18n();
  const slowest = Math.max(...lanes.flatMap((entry) => [entry.lane.alarmAtMs, entry.interpreter?.joinsAtMs ?? 0]));
  const scaleMs = Math.max(slowest * 1.08, 20_000);
  const percent = (ms: number) => `${Math.min(100, (ms / scaleMs) * 100)}%`;
  const step = scaleMs > 90_000 ? 30_000 : 10_000;
  const ticks = Array.from({ length: Math.floor(scaleMs / step) + 1 }, (_, index) => index * step);
  const showTarget = targetMs <= scaleMs * 1.02;
  // Near the left edge a flag is anchored at its left, near the right edge the target label goes to the left of its line.
  const flagLeft = (ms: number) => ms / scaleMs < 0.16;
  const targetLeft = targetMs / scaleMs > 0.58;

  return (
    <div className="lng-tl" role="group" aria-label={tr("Answer to alarm timeline for both lanes")}>
      <div className="lng-tl-axis" aria-hidden="true">
        <div className="lng-tl-plot">{ticks.map((tick) => <span key={tick} style={{ left: percent(tick) }}>{formatClock(tick)}</span>)}</div>
      </div>
      {lanes.map((entry) => (
        <div className={`lng-tl-lane lng-tl-${entry.key}`} key={entry.key}>
          <div className="lng-tl-head">
            <h4>{tr(entry.title)}</h4>
            <div className="lng-tl-plot">
              <span className={`lng-tl-flag ${flagLeft(entry.lane.alarmAtMs) ? "start" : ""}`} style={{ left: percent(entry.lane.alarmAtMs) }}>
                {tr("ALARM")} {formatClock(entry.lane.alarmAtMs)}
              </span>
            </div>
          </div>
          {segmentsFor(entry).map((row) => (
            <div className="lng-tl-row" key={row.actor}>
              <span className="lng-tl-actor">{tr(actorLabel[row.actor])}</span>
              <div className="lng-tl-track">
                {row.segments.map((segment) => (
                  <i key={segment.id}
                    className={`lng-seg lng-seg-${segment.kind} ${nowMs >= segment.endMs ? "done" : nowMs >= segment.startMs ? "active" : ""}`}
                    style={{ left: percent(segment.startMs), width: `max(3px, ${percent(Math.min(segment.endMs, scaleMs) - segment.startMs)})` }}
                    title={`${tr(segment.label)} · ${formatClock(segment.startMs, true)}–${formatClock(segment.endMs, true)}`} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ))}
      <div className="lng-tl-overlay" aria-hidden="true">
        <div className="lng-tl-plot">
          {showTarget && (
            <span className={`lng-tl-target ${targetLeft ? "left" : ""}`} style={{ left: percent(targetMs) }}>
              <b>{formatClock(targetMs)}</b> {tr("published EMS A-task median target")}
            </span>
          )}
          <span className="lng-tl-playhead" style={{ left: percent(Math.min(nowMs, scaleMs)) }} />
        </div>
      </div>
    </div>
  );
}
