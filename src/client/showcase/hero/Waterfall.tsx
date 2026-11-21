import type { LaneResult, TaskActor, TimelineTask } from "../../../shared/ministry/core/call-model";
import { formatClock, formatDuration } from "../core/clock";
import { useI18n } from "../../i18n";

const actorOrder: TaskActor[] = ["operator", "ai", "caller", "interpreter"];
const actorLabel: Record<TaskActor, string> = {
  operator: "Operator", ai: "AI", caller: "Caller waiting", interpreter: "Interpreter"
};

const afterCallTasks = new Set(["write-record", "review-record"]);

const rowsFor = (tasks: TimelineTask[]): { actor: TaskActor; tasks: TimelineTask[] }[] =>
  actorOrder
    .map((actor) => ({ actor, tasks: tasks.filter((task) => task.actor === actor && !afterCallTasks.has(task.id)) }))
    .filter((row) => row.tasks.length > 0);

/** Answer-to-alarm timelines for both lanes on one shared time axis, with the playhead and the published 2:00 median target. */
export function Waterfall({ today, assisted, nowMs, targetMs }: {
  today: LaneResult;
  assisted: LaneResult;
  nowMs: number;
  targetMs: number;
}) {
  const { tr } = useI18n();
  const slowest = Math.max(today.alarmAtMs, assisted.alarmAtMs);
  const scaleMs = Math.max(slowest * 1.12, 20_000);
  const percent = (ms: number) => `${Math.min(100, (ms / scaleMs) * 100)}%`;
  const showTarget = targetMs <= scaleMs * 1.02;
  const step = scaleMs > 90_000 ? 30_000 : 10_000;
  const ticks = Array.from({ length: Math.floor(scaleMs / step) + 1 }, (_, index) => index * step);

  return (
    <div className="hero-waterfall" role="group" aria-label={tr("Answer to alarm timeline for both lanes")}>
      <div className="hero-wf-head hero-wf-axis" aria-hidden="true">
        <div className="hero-plot">
          {ticks.map((tick) => <span key={tick} style={{ left: percent(tick) }}>{formatClock(tick)}</span>)}
        </div>
      </div>
      {[today, assisted].map((lane) => (
        <div className={`hero-wf-lane hero-wf-${lane.lane}`} key={lane.lane}>
          <div className="hero-wf-head">
            <h4>{tr(lane.lane === "today" ? "Today" : "With AI assist")}</h4>
            <div className="hero-plot">
              <span className="hero-alarm-flag" style={{ left: percent(lane.alarmAtMs) }}>
                {tr("ALARM")} {formatDuration(lane.alarmAtMs)}
              </span>
            </div>
          </div>
          {rowsFor(lane.tasks).map((row) => (
            <div className="hero-wf-row" key={row.actor}>
              <span className="hero-wf-actor">{tr(actorLabel[row.actor])}</span>
              <div className="hero-wf-track">
                {row.tasks.map((task) => (
                  <i key={task.id}
                    className={`hero-task hero-task-${task.actor} ${nowMs >= task.endMs ? "done" : nowMs >= task.startMs ? "active" : ""}`}
                    style={{ left: percent(task.startMs), width: `max(3px, ${percent(Math.min(task.endMs, scaleMs) - task.startMs)})` }}
                    title={`${tr(task.label)} · ${formatClock(task.startMs, true)}–${formatClock(task.endMs, true)}`} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ))}
      <div className="hero-overlay" aria-hidden="true">
        <div className="hero-plot">
          {showTarget && (
            <span className="hero-target-line" style={{ left: percent(targetMs) }}>
              <b>{formatClock(targetMs)}</b> {tr("published EMS A-task median target")}
            </span>
          )}
          <span className="hero-playhead" style={{ left: percent(Math.min(nowMs, scaleMs)) }} />
        </div>
      </div>
    </div>
  );
}
