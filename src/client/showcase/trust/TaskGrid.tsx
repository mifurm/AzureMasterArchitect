import {
  capOf, ceilingOf, levelInfo, levelRank, levels, taskIds, taskInfo, type AutonomyLevel, type AutonomyState, type TaskId
} from "../../../shared/ministry/trust/autonomy";
import { useI18n } from "../../i18n";

type CellState = "current" | "allowed" | "above-ceiling" | "above-cap";

const cellGlyph: Record<CellState, string> = { current: "●", allowed: "○", "above-ceiling": "▨", "above-cap": "✕" };

const cellText: Record<CellState, string> = {
  current: "current level",
  allowed: "allowed",
  "above-ceiling": "above the supervisor's ceiling",
  "above-cap": "above the policy cap"
};

/** What the AI does for a task at a given level, in the words of the policy table. */
export const meaningAt = (task: TaskId, level: AutonomyLevel): string => {
  const info = taskInfo[task];
  if (level === "L1") return info.atL1;
  if (level === "L2") return info.atL2;
  if (level === "L3") return info.atL3 ?? levelInfo.L3.meaning;
  return levelInfo.L0.meaning;
};

export interface TaskGridProps {
  state: AutonomyState;
  onSet(task: TaskId, level: AutonomyLevel): void;
  onRaise(task: TaskId): void;
  onLower(task: TaskId): void;
  onTakeBack(task: TaskId): void;
  onCeiling(task: TaskId, level: AutonomyLevel): void;
}

/** Task by level: the policy cap, the supervisor's ceiling and the current level of every task, with the controls to change them. */
export function TaskGrid({ state, onSet, onRaise, onLower, onTakeBack, onCeiling }: TaskGridProps) {
  const { tr } = useI18n();
  const stateOf = (task: TaskId, level: AutonomyLevel): CellState => {
    if (state.levels[task] === level) return "current";
    if (levelRank(level) > levelRank(capOf(state, task))) return "above-cap";
    if (levelRank(level) > levelRank(ceilingOf(state, task))) return "above-ceiling";
    return "allowed";
  };

  return (
    <>
      <div className="trs-scroll">
        <table className="trs-grid">
          <caption className="trs-sr">{tr("Autonomy level, ceiling and controls for every task")}</caption>
          <thead>
            <tr>
              <th scope="col">{tr("Task")}</th>
              {levels.map((level) => (
                <th key={level} scope="col" className="trs-level-head" title={tr(levelInfo[level].meaning)}>
                  {level}<small>{tr(levelInfo[level].label)}</small>
                </th>
              ))}
              <th scope="col">{tr("Ceiling")}</th>
              <th scope="col">{tr("Controls")}</th>
            </tr>
          </thead>
          <tbody>
            {taskIds.map((task) => {
              const info = taskInfo[task];
              const label = tr(info.label);
              const level = state.levels[task];
              return (
                <tr key={task} data-task={task}>
                  <th scope="row">
                    <strong>{label}</strong>
                    <small>{tr(info.summary)}</small>
                    <small className="trs-now"><span>{tr("Now")} · {level}:</span> {tr(meaningAt(task, level))}</small>
                  </th>
                  {levels.map((candidate) => {
                    const cell = stateOf(task, candidate);
                    return (
                      <td key={candidate} className={`trs-cell is-${cell}`}>
                        <button type="button" tabIndex={-1} aria-label={`${label}: ${tr("set to")} ${candidate}`} aria-current={cell === "current" ? "true" : undefined}
                          onClick={() => onSet(task, candidate)}>
                          <span aria-hidden="true">{cellGlyph[cell]}</span>
                          <span className="trs-sr">{tr(cellText[cell])}</span>
                        </button>
                      </td>
                    );
                  })}
                  <td className="trs-ceiling">
                    <select aria-label={`${tr("Ceiling for")} ${label}`} value={ceilingOf(state, task)}
                      title={tr("Only a supervisor can change a ceiling, and no ceiling can pass the policy cap.")}
                      onChange={(event) => onCeiling(task, event.target.value as AutonomyLevel)}>
                      {levels.map((candidate) => <option key={candidate} value={candidate}>{candidate}</option>)}
                    </select>
                    <small>{tr("cap")} {capOf(state, task)}</small>
                  </td>
                  <td className="trs-controls">
                    <div>
                      <button type="button" className="trs-btn trs-btn-small" aria-label={`${tr("Lower")} ${label}`} onClick={() => onLower(task)}>▼ {tr("Lower")}</button>
                      <button type="button" className="trs-btn trs-btn-small" aria-label={`${tr("Raise")} ${label}`} onClick={() => onRaise(task)}>▲ {tr("Raise")}</button>
                    </div>
                    <button type="button" className="trs-btn trs-btn-takeback" aria-label={`${tr("Take back control")}: ${label}`} onClick={() => onTakeBack(task)}>
                      {tr("Take back control")}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <ul className="trs-legend" aria-label={tr("How to read the grid")}>
        <li><span aria-hidden="true">●</span> {tr("current level")}</li>
        <li><span aria-hidden="true">○</span> {tr("allowed")}</li>
        <li><span aria-hidden="true">▨</span> {tr("above the supervisor's ceiling")}</li>
        <li><span aria-hidden="true">✕</span> {tr("above the policy cap: no role can set it")}</li>
      </ul>
    </>
  );
}
