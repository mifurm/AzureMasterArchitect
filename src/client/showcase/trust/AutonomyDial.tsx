import { useState } from "react";
import {
  advanceWork, autoDemote, createAutonomyState, levelInfo, levelRank, levels, setCeiling, setClassifierPolicy, setLevel,
  setThresholds, takeBack, takeBackAll, taskInfo,
  type Actor, type AutonomyLevel, type AutonomyState, type ChangeResult, type DemotionThresholds, type Readings, type TaskId
} from "../../../shared/ministry/trust/autonomy";
import type { SessionScore } from "../../../shared/ministry/trust/scoring";
import { useI18n } from "../../i18n";
import { Callout, Card, Segmented } from "../core";
import { AuditPanel, InFlightPanel } from "./AuditPanel";
import { becauseText } from "./autonomyText";
import { BreachPanel } from "./BreachPanel";
import { approvalGateFacts } from "./content";
import { PolicyPanel } from "./PolicyPanel";
import { TaskGrid } from "./TaskGrid";

interface Feedback {
  tone: "good" | "bad" | "info";
  lines: string[];
}

type Role = Exclude<Actor, "system">;

/** Part two of the lab: the policy cap, ceiling and level of every task, with instant take-back and automatic demotion. */
export function AutonomyDial({ session }: { session: SessionScore | null }) {
  const { tr } = useI18n();
  const [state, setState] = useState<AutonomyState>(createAutonomyState);
  const [role, setRole] = useState<Role>("operator");
  const [reason, setReason] = useState("");
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const levelName = (level: AutonomyLevel) => `${level} · ${tr(levelInfo[level].label)}`;
  const nameOf = (task: TaskId) => tr(taskInfo[task].label);

  const handbackLine = (returned: number, left: number, review: number): string =>
    returned === 0 && left === 0
      ? tr("No actions were in flight for this task.")
      : `${returned} ${tr("prepared or queued actions went back to the human queue.")} ${left} ${tr("executed actions were left as they are, not undone")}${review > 0 ? `; ${review} ${tr("flagged for human review")}` : ""}.`;

  const denialLine = (result: ChangeResult, task?: TaskId): string => {
    const denied = result.denied;
    if (!denied) return tr("Not allowed.");
    switch (denied.because) {
      case "above-policy-cap":
        return task ? tr(taskInfo[task].capRationale) : tr(becauseText[denied.because]);
      case "above-ceiling":
        return `${tr("The supervisor's ceiling for this task is")} ${denied.ceiling}. ${tr("Only a supervisor can change it.")}`;
      case "locked-after-demotion":
        return tr("This task was demoted automatically. Only a supervisor can raise it again.");
      case "supervisor-only":
        return tr("Only a supervisor can do this.");
      default:
        return tr(becauseText[denied.because]);
    }
  };

  const refuse = (result: ChangeResult, subject: string, task?: TaskId) => {
    setState(result.state);
    setFeedback({ tone: "bad", lines: [`${tr("Not allowed")}: ${subject}. ${denialLine(result, task)}`, tr("The attempt is in the audit log.")] });
  };

  const changeLevel = (task: TaskId, level: AutonomyLevel) => {
    const before = state.levels[task];
    const result = setLevel(state, task, level, role);
    if (!result.ok) return refuse(result, nameOf(task), task);
    if (!result.changed) return setFeedback({ tone: "info", lines: [`${nameOf(task)} ${tr("is already at")} ${levelName(level)}.`] });
    const raised = levelRank(level) > levelRank(before);
    // Work keeps arriving: a task that is raised to L2 or L3 soon has something prepared, which a take-back would hand back.
    setState(raised ? advanceWork(result.state, [task]) : result.state);
    const handback = result.handback;
    return setFeedback({
      tone: "good",
      lines: [
        `${nameOf(task)}: ${raised ? tr("raised to") : tr("lowered to")} ${levelName(level)}.`,
        ...(handback ? [handbackLine(handback.returnedToHuman.length, handback.leftInPlace.length, handback.needsReview.length)] : [])
      ]
    });
  };

  const raise = (task: TaskId) => changeLevel(task, levels[Math.min(levels.length - 1, levelRank(state.levels[task]) + 1)]);
  const lower = (task: TaskId) => changeLevel(task, levels[Math.max(0, levelRank(state.levels[task]) - 1)]);

  const takeBackOne = (task: TaskId) => {
    const result = takeBack(state, task, role, reason);
    setState(result.state);
    if (!result.changed || !result.handback) {
      return setFeedback({ tone: "info", lines: [`${nameOf(task)} ${tr("is already at L1 or lower: nothing to take back. The request is in the audit log.")}`] });
    }
    const { handback } = result;
    return setFeedback({
      tone: "good",
      lines: [
        `${nameOf(task)}: ${tr("control taken back. It is now")} ${levelName("L1")}.`,
        handbackLine(handback.returnedToHuman.length, handback.leftInPlace.length, handback.needsReview.length)
      ]
    });
  };

  const takeBackEverything = () => {
    const { state: next, results } = takeBackAll(state, role, reason);
    setState(next);
    const changed = results.filter((result) => result.changed && result.handback);
    if (changed.length === 0) {
      return setFeedback({ tone: "info", lines: [tr("Every task is already at L1 or lower. The request is in the audit log.")] });
    }
    const sum = (pick: (result: (typeof changed)[number]) => number) => changed.reduce((total, result) => total + pick(result), 0);
    return setFeedback({
      tone: "good",
      lines: [
        `${changed.length} ${tr("tasks taken back to")} ${levelName("L1")}. ${tr("The AI now only recommends; people act.")}`,
        handbackLine(sum((r) => r.handback!.returnedToHuman.length), sum((r) => r.handback!.leftInPlace.length), sum((r) => r.handback!.needsReview.length))
      ]
    });
  };

  const changeCeiling = (task: TaskId, level: AutonomyLevel) => {
    const result = setCeiling(state, task, level, role);
    if (!result.ok) return refuse(result, `${tr("ceiling of")} ${nameOf(task)}`, task);
    setState(result.state);
    if (!result.changed) return setFeedback(null);
    const { handback } = result;
    return setFeedback({
      tone: "good",
      lines: [
        `${nameOf(task)}: ${tr("ceiling set to")} ${level}.`,
        ...(handback ? [`${tr("The task was above the new ceiling and was lowered.")} ${handbackLine(handback.returnedToHuman.length, handback.leftInPlace.length, handback.needsReview.length)}`] : [])
      ]
    });
  };

  const changePolicy = (approved: boolean) => {
    const result = setClassifierPolicy(state, approved, role);
    if (!result.ok) return refuse(result, tr("classifier policy"));
    setState(result.state);
    if (!result.changed) return setFeedback(null);
    const { handback } = result;
    return setFeedback({
      tone: "good",
      lines: approved
        ? [tr("Classifier policy now allows containment. The non-urgent redirect can reach L3 only after a supervisor also raises its ceiling.")]
        : [
            tr("Containment withdrawn. The non-urgent redirect is capped at L2 again."),
            ...(handback ? [handbackLine(handback.returnedToHuman.length, handback.leftInPlace.length, handback.needsReview.length)] : [])
          ]
    });
  };

  const changeThresholds = (next: DemotionThresholds) => {
    const result = setThresholds(state, next, role);
    if (!result.ok) return refuse(result, tr("alarm thresholds"));
    setState(result.state);
    return setFeedback({ tone: "good", lines: [tr("Alarm thresholds updated. They apply to the next metric reading.")] });
  };

  const simulate = (readings: Readings) => {
    const result = autoDemote(state, readings);
    setState(result.state);
    if (result.demotions.length > 0) {
      return setFeedback({
        tone: "bad",
        lines: result.demotions.flatMap((demotion) => [
          `${nameOf(demotion.task)}: ${tr("demoted automatically")} ${demotion.from} → ${demotion.to}. ${demotion.because.map((because) => tr(becauseText[because])).join(", ")}.`,
          ...demotion.evidence,
          handbackLine(demotion.handback.returnedToHuman.length, demotion.handback.leftInPlace.length, demotion.handback.needsReview.length),
          tr("Only a supervisor can raise it again.")
        ])
      });
    }
    if (result.held.length > 0) {
      return setFeedback({
        tone: "info",
        lines: result.held.flatMap((held) => [`${nameOf(held.task)}: ${tr("demotion held")}: ${tr(becauseText[held.because])}.`, ...held.evidence])
      });
    }
    return setFeedback({ tone: "info", lines: [tr("No metric breached its threshold: nothing happens.")] });
  };

  const loadScenario = () => {
    let next = setClassifierPolicy(state, true, "supervisor").state;
    next = setCeiling(next, "non-urgent-redirect", "L3", "supervisor").state;
    next = setLevel(next, "non-urgent-redirect", "L3", "supervisor").state;
    for (let tick = 0; tick < 3; tick += 1) next = advanceWork(next, ["non-urgent-redirect"]);
    setState(next);
    setFeedback({
      tone: "good",
      lines: [tr("Scenario loaded: a supervisor approved containment, raised the ceiling and set the non-urgent redirect to L3. Redirects have been queued and some have already run. Now take back control and read the log.")]
    });
  };

  const reset = () => {
    setState(createAutonomyState());
    setFeedback({ tone: "info", lines: [tr("The demonstration was reset.")] });
  };

  return (
    <div className="trs-dial">
      <Card title="Autonomy dial: who may do what, task by task" aside={tr("Synthetic")}>
        <p>
          {tr("AI autonomy is a dial per task, not one switch. Policy sets a cap that no role can pass, a supervisor sets the ceiling, people set the level, and taking control back is instant. When a monitored metric breaches its threshold the task is demoted automatically, and only a supervisor can raise it again.")}
        </p>
        <div className="trs-dial-bar">
          <Segmented<Role> label="Acting as" value={role} onChange={setRole}
            options={[{ value: "operator", label: "Operator" }, { value: "supervisor", label: "Supervisor" }]} />
          <div className="trs-reason">
            <label htmlFor="trs-reason">{tr("Reason for the log (optional)")}</label>
            <input id="trs-reason" type="text" value={reason} maxLength={200} autoComplete="off" onChange={(event) => setReason(event.target.value)} />
          </div>
          <button type="button" className="trs-btn trs-btn-takeback-all" aria-label={`${tr("Take back control")} (${tr("all tasks")})`} onClick={takeBackEverything}>
            {tr("Take back control")}<small>{tr("all tasks")}</small>
          </button>
        </div>
        <p className="trs-hint">
          {tr("An operator can raise a task within its ceiling, lower it and take control back. Only a supervisor can change ceilings, the classifier policy and the alarm thresholds. Try both: refused attempts are logged too.")}
        </p>
        <div className="trs-feedback-slot" aria-live="polite">
          {feedback && (
            <div className={`trs-feedback is-${feedback.tone}`} role={feedback.tone === "bad" ? "alert" : undefined}>
              {feedback.lines.map((line, index) => <p key={`${index}:${line}`}>{line}</p>)}
            </div>
          )}
        </div>
        <TaskGrid state={state} onSet={changeLevel} onRaise={raise} onLower={lower} onTakeBack={takeBackOne} onCeiling={changeCeiling} />
      </Card>

      <div className="k-grid two">
        <Card title="Work in flight" aside={tr("Synthetic")}>
          <InFlightPanel state={state} />
        </Card>
        <Card title="Audit log, append-only" aside={`${state.audit.length} ${tr("events")}`}>
          <AuditPanel events={state.audit} />
        </Card>
      </div>

      <div className="k-grid two">
        <Card title="Supervisor policy and demonstration controls">
          <PolicyPanel state={state} onPolicy={changePolicy} onThresholds={changeThresholds} onScenario={loadScenario}
            onWork={() => { setState(advanceWork(state)); setFeedback({ tone: "info", lines: [tr("More synthetic calls arrived. Prepared actions wait for approval and a task at L3 keeps running.")] }); }}
            onReset={reset} />
        </Card>
        <Card title="Simulate a metric breach">
          <BreachPanel state={state} session={session} onSimulate={simulate} />
        </Card>
      </div>

      <Card title="How the real approval gate works in this proof of concept">
        <ul className="trs-gate">
          {approvalGateFacts.map((fact) => <li key={fact}>{tr(fact)}</li>)}
        </ul>
        <Callout tone="info" title="Why the cap on dispatch is policy, not a setting">
          {tr("A dispatch proposal never goes above L2 here because the server refuses to dispatch without a person's explicit approval, whatever the interface says. The cap in this grid describes that rule; it is not a preference.")}
        </Callout>
      </Card>
    </div>
  );
}
