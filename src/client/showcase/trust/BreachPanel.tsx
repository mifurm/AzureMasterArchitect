import { useId, useMemo, useState } from "react";
import { autoDemote, taskIds, taskInfo, type AutonomyState, type Readings, type TaskId } from "../../../shared/ministry/trust/autonomy";
import type { SessionScore } from "../../../shared/ministry/trust/scoring";
import { useI18n } from "../../i18n";
import { ProvenanceBadge, Slider } from "../core";
import { formatPercent } from "./format";

type Metric = "silent" | "override" | "canary";

const metricLabels: Record<Metric, string> = {
  silent: "Silent-error alarm",
  override: "Override rate",
  canary: "Planted-error miss rate (canary)"
};

const buildReadings = (task: TaskId, metric: Metric, percent: number, cases: number): Readings => {
  if (metric === "silent") return { [task]: { silentErrorAlarm: true } };
  const hits = Math.round((percent / 100) * cases);
  return metric === "override"
    ? { [task]: { override: { overridden: hits, proposals: cases } } }
    : { [task]: { canary: { missed: hits, planted: cases } } };
};

/** Feed a metric reading to the automatic demotion and see what it does, including the case where the sample is too small to act on. */
export function BreachPanel({ state, session, onSimulate }: {
  state: AutonomyState; session: SessionScore | null; onSimulate(readings: Readings): void;
}) {
  const { tr } = useI18n();
  const id = useId();
  const [task, setTask] = useState<TaskId>("incident-record-draft");
  const [metric, setMetric] = useState<Metric>("canary");
  const [percent, setPercent] = useState(60);
  const [cases, setCases] = useState(5);
  const { thresholds } = state;

  const readings = useMemo(() => buildReadings(task, metric, percent, cases), [task, metric, percent, cases]);
  const preview = useMemo(() => autoDemote(state, readings), [state, readings]);
  const previewText = preview.demotions.length > 0
    ? "This reading would demote the task by one level."
    : preview.held[0]?.because === "too-few-cases"
      ? "This reading would be held: too few cases to act on."
      : preview.held[0]?.because === "already-at-floor"
        ? "The task is already at L0: there is nothing left to demote."
        : "This reading is within its threshold: nothing would happen.";

  const useMySession = () => {
    if (!session || session.planted === 0) return;
    setTask("incident-record-draft");
    setMetric("canary");
    setCases(session.planted);
    setPercent(Math.round(((session.planted - session.caught.successes) / session.planted) * 100));
  };

  return (
    <div className="trs-breach">
      <p className="trs-hint">
        <ProvenanceBadge kind="modelled" /> {tr("Override rate above")} {formatPercent(thresholds.overrideRate)} {tr("with at least")} {thresholds.overrideMinProposals} {tr("proposals; planted-error miss rate above")} {formatPercent(thresholds.canaryMissRate)} {tr("with at least")} {thresholds.canaryMinPlanted} {tr("planted errors. A silent-error alarm demotes at once. A supervisor sets these thresholds; the pilot should replace them with measured values.")}
      </p>
      <div className="trs-breach-form">
        <div className="trs-select">
          <label htmlFor={`${id}-task`}>{tr("Task")}</label>
          <select id={`${id}-task`} value={task} onChange={(event) => setTask(event.target.value as TaskId)}>
            {taskIds.map((candidate) => <option key={candidate} value={candidate}>{tr(taskInfo[candidate].label)}</option>)}
          </select>
        </div>
        <div className="trs-select">
          <label htmlFor={`${id}-metric`}>{tr("Metric")}</label>
          <select id={`${id}-metric`} value={metric} onChange={(event) => setMetric(event.target.value as Metric)}>
            {(Object.keys(metricLabels) as Metric[]).map((candidate) => <option key={candidate} value={candidate}>{tr(metricLabels[candidate])}</option>)}
          </select>
        </div>
        {metric !== "silent" && (
          <>
            <Slider id={`${id}-rate`} label={metric === "override" ? "Share of proposals overridden" : "Share of planted errors missed"}
              value={percent} min={0} max={100} step={5} unit="%" onChange={setPercent} />
            <Slider id={`${id}-cases`} label={metric === "override" ? "Proposals behind the rate" : "Planted errors behind the rate"}
              value={cases} min={1} max={metric === "override" ? 100 : 30} onChange={setCases} />
          </>
        )}
      </div>
      <p className="trs-preview" role="status">{tr(previewText)}</p>
      <div className="trs-actions">
        <button type="button" className="trs-btn trs-btn-warn" onClick={() => onSimulate(readings)}>{tr("Simulate a metric breach")}</button>
        <button type="button" className="trs-btn trs-btn-ghost" disabled={!session || session.planted === 0} onClick={useMySession}
          title={session ? undefined : tr("Finish the challenge first.")}>
          {tr("Use my challenge result")}
        </button>
      </div>
      {session && session.planted > 0 && (
        <p className="trs-hint">
          {tr("From your session:")} {session.planted - session.caught.successes} {tr("of")} {session.planted} {tr("planted errors reached the record uncorrected.")}
        </p>
      )}
    </div>
  );
}
