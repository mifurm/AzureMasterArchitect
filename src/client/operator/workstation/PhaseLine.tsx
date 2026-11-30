import { useI18n } from "../../i18n";
import { Icon } from "../icons";
import type { CallView, PhaseId, PhaseState } from "../shift/callView";

const labels: Record<PhaseId, "Receive" | "Locate" | "Assess" | "Alert" | "Wrap-up"> = {
  receive: "Receive", locate: "Locate", assess: "Assess", alert: "Alert", close: "Wrap-up"
};

/**
 * Where the call stands in the 112 process: receive, locate, assess, alert, close. It only reports; nothing here
 * gates or reorders the work, because units can be alerted during the call and the operator may loop back.
 */
export function PhaseLine({ view }: { view: CallView }) {
  const { t } = useI18n();
  const facts = view.factGroups.reduce((count, group) => count + group.facts.length, 0);

  const criterion = (id: PhaseId): string | undefined => {
    switch (id) {
      case "locate": return view.verifiedLocation ? (view.locationByOperator ? t("verified") : t("matched")) : view.locatedByHand ? t("by hand") : view.locations.length ? t("pick the address") : view.nonUrgent ? t("not needed") : undefined;
      case "assess": return facts ? t("{confirmed}/{total} facts", { confirmed: facts - view.openFacts, total: facts }) : undefined;
      case "alert": return view.decision === "approved" ? t("approved") : view.decision === "undecided" ? t("not decided") : view.decision === "rejected" || view.byHand ? t("by hand")
        : view.decision === "awaiting" ? t("your decision") : view.decision === "blocked" ? t("blocked") : view.nonUrgent ? t("not needed") : undefined;
      case "close": return view.call.state === "closed" ? t("done") : view.call.state === "ended" ? t("review the record") : undefined;
      default: return undefined;
    }
  };

  const mark = (state: PhaseState) => state === "done" ? "check" as const : state === "blocked" ? "alert-circle" as const : undefined;

  return (
    <ol className="op-phases" aria-label={t("Call progress")}>
      {view.phases.map(phase => {
        const note = criterion(phase.id);
        const icon = mark(phase.state);
        return (
          <li key={phase.id} className={`op-phase ${phase.state}`} aria-current={phase.state === "current" ? "step" : undefined}>
            <span className="op-phase-mark" aria-hidden="true">{icon ? <Icon name={icon} size={12} strokeWidth={2.6} /> : phase.state === "current" ? <i /> : null}</span>
            <span className="op-phase-label">{t(labels[phase.id])}</span>
            {note && <span className="op-phase-note">{note}</span>}
            <span className="op-sr-only">{phase.state === "done" ? t("done") : phase.state === "current" ? t("in progress") : phase.state === "blocked" ? t("blocked") : t("to do")}</span>
          </li>
        );
      })}
    </ol>
  );
}
