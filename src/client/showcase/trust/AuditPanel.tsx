import { isDenied, taskIds, taskInfo, type AuditEvent, type AutonomyState, type InFlightAction } from "../../../shared/ministry/trust/autonomy";
import { useI18n } from "../../i18n";
import { actorText, becauseText, detailText, kindText } from "./autonomyText";

const taskOrder = new Map(taskIds.map((task, index) => [task, index]));

function actionStatus(action: InFlightAction): { text: string; tone: "wait" | "auto" | "done" | "human" | "review" } {
  if (action.status === "returned-to-human") return { text: "returned to the human queue", tone: "human" };
  if (action.status === "pending") {
    return action.level === "L2"
      ? { text: "waiting for an operator to approve", tone: "wait" }
      : { text: "queued: runs without approval", tone: "auto" };
  }
  if (action.afterTakeBack === "needs-review") return { text: "carried out, left in place, needs review", tone: "review" };
  if (action.afterTakeBack === "left-in-place") return { text: "carried out, left in place", tone: "done" };
  return { text: "carried out", tone: "done" };
}

/** Synthetic work in flight, so that a take-back has something to hand back. */
export function InFlightPanel({ state }: { state: AutonomyState }) {
  const { tr } = useI18n();
  const actions = [...state.inFlight].sort((a, b) => (taskOrder.get(a.task) ?? 0) - (taskOrder.get(b.task) ?? 0) || a.id.localeCompare(b.id, "en", { numeric: true }));
  if (actions.length === 0) return <p className="trs-hint">{tr("Nothing is in flight: every task is at L1 or L0.")}</p>;
  return (
    <ul className="trs-inflight" aria-label={tr("Work in flight")}>
      {actions.map((action) => {
        const status = actionStatus(action);
        return (
          <li key={action.id} className={`is-${status.tone}`}>
            <span className="trs-inflight-what"><strong>{tr(taskInfo[action.task].work)}</strong> · {action.call}</span>
            <span className="trs-inflight-run">{action.level === "L3" ? "L3" : "L2"}</span>
            <span className="trs-inflight-status">{tr(status.text)}</span>
          </li>
        );
      })}
    </ul>
  );
}

function AuditRow({ event }: { event: AuditEvent }) {
  const { tr } = useI18n();
  const denied = isDenied(event);
  const detail = event.detail?.split(",").map((part) => tr(detailText[part] ?? part)).join(", ");
  return (
    <li className={`trs-audit-row is-${denied ? "denied" : event.actor === "system" ? "system" : "applied"}`}>
      <span className="trs-audit-seq">#{event.seq}</span>
      <span className={`trs-actor is-${event.actor}`}>{tr(actorText[event.actor])}</span>
      <span className="trs-audit-what">
        <strong>{tr(kindText[event.kind])}</strong>
        {event.task && <> · {tr(taskInfo[event.task].label)}</>}
        {event.from && event.to && <> · {event.from} → {event.to}</>}
      </span>
      {event.because && event.because.length > 0 && (
        <span className="trs-audit-why">{tr("because")}: {event.because.map((reason) => tr(becauseText[reason])).join(", ")}</span>
      )}
      {detail && <span className="trs-audit-why">{detail}</span>}
      {event.returned !== undefined && (
        <span className="trs-audit-counts">
          {tr("Returned to the human queue")}: {event.returned} · {tr("Executed, left in place, not undone")}: {event.leftInPlace ?? 0}
          {(event.needsReview ?? 0) > 0 && <> · {tr("Flagged for review")}: {event.needsReview}</>}
        </span>
      )}
      {event.note && <span className="trs-audit-note">“{event.note}”</span>}
      {event.evidence?.map((line) => <span key={line} className="trs-audit-note">{line}</span>)}
    </li>
  );
}

/** The append-only audit trail, newest first. Denied attempts are in it too. */
export function AuditPanel({ events }: { events: readonly AuditEvent[] }) {
  const { tr } = useI18n();
  if (events.length === 0) return <p className="trs-hint">{tr("Nothing logged yet. Every change, refusal and take-back will appear here.")}</p>;
  return (
    <ol className="trs-audit" aria-label={tr("Audit log")}>
      {[...events].reverse().map((event) => <AuditRow key={event.seq} event={event} />)}
    </ol>
  );
}
