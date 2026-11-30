import { useEffect, useState } from "react";
import { useI18n } from "../../i18n";
import { Icon } from "../icons";
import { buildCallView } from "../shift/callView";
import { isOpen } from "../shift/model";
import { useShift, useShiftState } from "../shift/ShiftProvider";
import { Elapsed } from "../ui/time";
import { answeredTitle, waitingTitle } from "../workstation/callPresentation";

/** A call is still on the desk while the operator looks at another page: which one, for how long, and the way back. */
export function CallStrip({ onReturn }: { onReturn(): void }) {
  const { t, tr } = useI18n();
  const store = useShift();
  const { calls, runtime, focusId } = useShiftState();
  const onDesk = (call: (typeof calls)[number]) => isOpen(call) || call.state === "ended";
  const call = calls.find(item => item.id === focusId && onDesk(item)) ?? calls.find(isOpen) ?? calls.find(item => item.state === "ended");
  const view = call ? buildCallView(call, runtime[call.id]) : undefined;
  // A proposal that becomes ready while another page is open has to be heard as well as seen; the workstation announces its own.
  const awaiting = view?.decision === "awaiting";
  const [announced, setAnnounced] = useState("");
  useEffect(() => { setAnnounced(awaiting ? t("A response proposal is waiting for your decision.") : ""); }, [awaiting]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!call || !view) return null;

  const held = call.state === "held";
  const ended = call.state === "ended";
  const state = ended ? t("Wrap-up") : held ? t("On hold") : t("On call");

  return (
    <div className={`op-callstrip ${held ? "held" : ended ? "ended" : ""}`} role="region" aria-label={t("Call in progress")}>
      <i className={`op-dot sm ${held || ended ? "warn" : "live"}`} aria-hidden="true" />
      <strong>{state}</strong>
      <span className="op-num">{view.incidentNumber ?? tr(waitingTitle(call))}</span>
      <span className="op-cs-what">{answeredTitle(view, tr) ?? (view.session ? t("Assessing…") : t("Connecting…"))}</span>
      {!ended && <Elapsed since={call.answeredAt ?? call.arrivedAt} className="op-num op-cs-time" />}
      {ended && <span className="op-cs-what">{t("The record is waiting for your review.")}</span>}
      {awaiting && <span className="op-chip sm op-t-amber op-cs-decide"><Icon name="hourglass" size={12} />{t("Awaiting your decision")}</span>}
      <span className="op-sr-only" role="status">{announced}</span>
      <span className="op-grow" />
      {!ended && (
        <button type="button" className="op-btn sm" onClick={() => (held ? store.resume(call.id) : store.hold(call.id))}>
          <Icon name={held ? "play" : "pause"} size={14} />{held ? t("Resume") : t("Hold")}
        </button>
      )}
      <button type="button" className="op-btn sm primary" onClick={onReturn}>{t("Return to call")}<Icon name="arrow-right" size={14} /></button>
    </div>
  );
}
