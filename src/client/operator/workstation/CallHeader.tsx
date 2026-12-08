import { useState } from "react";
import { useI18n } from "../../i18n";
import { Icon } from "../icons";
import { useCallActions } from "../shift/actions";
import type { CallView } from "../shift/callView";
import { formatDuration } from "../shift/model";
import { useShift } from "../shift/ShiftProvider";
import { Dialog } from "../ui/Dialog";
import { focusSoon } from "../ui/focus";
import { percent } from "../ui/format";
import { useKeyContext } from "../ui/keyContext";
import { LetterKbd, useLetterShortcut } from "../ui/LetterKbd";
import { MenuButton, type MenuEntry } from "../ui/Menu";
import { Radio, RadioGroup } from "../ui/RadioGroup";
import { Elapsed, formatShortTime } from "../ui/time";
import { useHotkeys } from "../useHotkeys";
import { PhaseLine } from "./PhaseLine";
import { AudioMenu } from "../voice/CallAudioControls";
import { answeredTitle, channelIcon, channelLabel, priorityIcon, priorityLabel, spokenAddress, translationTarget, waitingTitle } from "./callPresentation";

type Fallback = "request-repeat" | "interpreter" | "text-channel";

/** Asking for a repeat, an interpreter or a text channel switches the assistant off, which pauses a proposal the operator may be about to decide. */
function FallbackDialog({ view, onClose, onConfirm }: { view: CallView; onClose(): void; onConfirm(): void }) {
  const { t } = useI18n();
  return (
    <Dialog title={t("Turn the assistant off?")} onClose={onClose} width={440}
      footer={<>
        <button type="button" className="op-btn ghost" data-autofocus onClick={onClose}>{t("Keep the assistant on")}</button>
        <button type="button" className="op-btn primary" onClick={onConfirm}>{t("Switch it off and continue")}</button>
      </>}>
      <p className="op-dialog-note">
        {t("This switches the assistant off for this call. The proposed response ({unit}) is paused until you turn AI assist back on.", { unit: view.recommended?.id ?? "" })}
      </p>
    </Dialog>
  );
}

function EndCallDialog({ view, onClose, onEnd }: { view: CallView; onClose(): void; onEnd(): void }) {
  const { t } = useI18n();
  const pending = view.decision === "awaiting";
  // The record's own count, so this dialog, the record strip and the review say the same number.
  const open = view.record?.unconfirmedFields.length ?? view.openFacts;
  return (
    <Dialog title={t("End this call?")} onClose={onClose} width={440}
      footer={<>
        <button type="button" className="op-btn ghost" data-autofocus onClick={onClose}>{t("Keep the call open")}</button>
        <button type="button" className="op-btn danger" onClick={onEnd}>{t("End call")}</button>
      </>}>
      <ul className="op-checks">
        <li className={pending ? "warn" : "ok"}>
          <Icon name={pending ? "alert" : "check-circle"} size={16} />
          {pending ? t("A response is still awaiting your decision.") : view.decision === "approved" ? t("The response was approved.") : t("No response is waiting for a decision.")}
        </li>
        <li className={open ? "warn" : "ok"}>
          <Icon name={open ? "alert" : "check-circle"} size={16} />
          {open === 1 ? t("1 item is still open.") : open ? t("{count} items are still open.", { count: open }) : t("Nothing is open.")}
        </li>
      </ul>
      <p className="op-dialog-note">{t("The incident record stays open for your review after the call.")}</p>
    </Dialog>
  );
}

export function CallHeader({ view, onReview }: { view: CallView; onReview(): void }) {
  const { t, tr, locale, language } = useI18n();
  const store = useShift();
  const holdKey = useLetterShortcut("H");
  const endKey = useLetterShortcut("X");
  const actions = useCallActions(view.call.id);
  const { context: keys } = useKeyContext();
  const [ending, setEnding] = useState(false);
  const [fallback, setFallback] = useState<Fallback>();
  const [copied, setCopied] = useState(false);
  const { call, session } = view;
  const open = call.state === "active" || call.state === "held";
  // Ending a call only asks; the dialog opens on "Keep the call open". While an alert waits for its confirmation the key is set aside, like H.
  useHotkeys([{ key: "x", when: open && keys !== "armed", handler: () => setEnding(true) }]);
  const held = call.state === "held";
  const ended = call.state === "ended";
  const closed = call.state === "closed";
  const manual = view.assistOff;
  // Once the policy layer has stopped the automation the operator cannot hand the call back to it.
  const stopped = session?.status === "escalated";
  const target = translationTarget(view, language, tr);
  const sameLanguage = !target;
  const crumbs = (view.classification ?? "").split("/").map(part => part.trim()).filter(Boolean);
  const reported = crumbs.length ? undefined : answeredTitle(view, tr);
  // What the assistant has read from the call is shown as a suggestion until the operator confirms the incident.
  const suggested = view.priority !== "unassessed" && !view.assessmentConfirmed;

  const copy = () => {
    if (!view.incidentNumber) return;
    void navigator.clipboard?.writeText(view.incidentNumber).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    }).catch(() => undefined);
  };

  // With a response waiting for the operator's decision the switch costs something visible, so it is asked about first.
  const askFor = (action: Fallback) => {
    if (view.decision === "awaiting" && !view.assistOff) setFallback(action);
    else void actions.fallback(action);
  };
  const moreItems: MenuEntry[] = [
    { kind: "heading", label: t("These switch the assistant off; you carry the call by hand.") },
    { id: "repeat", label: t("Ask the caller to repeat"), icon: "refresh", onSelect: () => askFor("request-repeat") },
    { id: "interpreter", label: t("Add an interpreter"), icon: "user-plus", onSelect: () => askFor("interpreter") },
    { id: "text", label: t("Ask for a text channel"), icon: "message", onSelect: () => askFor("text-channel") }
  ];

  const statusText = closed ? t("Closed") : ended ? t("Wrap-up") : held ? t("On hold") : t("On call");
  const response = (() => {
    if (view.decision === "approved") return { tone: "ok", icon: "check-circle" as const, text: t("Alerted {unit}", { unit: view.alertedUnitId ?? "" }) };
    if (view.decision === "rejected") return { tone: "warn", icon: "alert-circle" as const, text: t("Rejected · handled by hand") };
    if (view.decision === "undecided") return { tone: "warn", icon: "alert-circle" as const, text: t("Closed without a decision") };
    if (view.byHand) return { tone: "warn", icon: "alert-circle" as const, text: view.byHand === "escalated" ? t("Automation stopped · by hand") : t("No unit proposed · by hand") };
    if (view.decision === "awaiting") return { tone: "wait", icon: "hourglass" as const, text: t("Awaiting your decision") };
    if (view.decision === "blocked") return { tone: "warn", icon: "alert-circle" as const, text: view.blockedBy === "location" ? t("Verify the location first") : view.blockedBy === "manual" ? t("Assist is off") : t("No eligible unit") };
    if (view.nonUrgent) return { tone: "", icon: "check-circle" as const, text: t("No unit needed") };
    return { tone: "", icon: "hourglass" as const, text: t("Not proposed yet") };
  })();

  return (
    <section className="op-panel op-call-head" aria-label={view.incidentNumber ? t("Call {incident}", { incident: view.incidentNumber }) : t("Call")}>
      <div className="op-ch-top">
        <span className={`op-ch-icon ${held ? "held" : closed || ended ? "done" : ""}`} aria-hidden="true"><Icon name={call.template.channel === "ecall" ? "car" : "phone"} size={20} /></span>
        <div className="op-ch-ident">
          <div className="op-ch-l1">
            <div className="op-crumbs op-nature" role="group" aria-label={t("Classification")}>
              {crumbs.length ? crumbs.map((part, index) => (
                <span key={part} className={`op-crumb ${suggested ? "suggested" : ""}`}>
                  {index > 0 && <Icon name="chevron-right" size={13} />}
                  {index === 0 && suggested && <Icon name="sparkles" size={14} />}
                  {tr(part)}
                </span>
              )) : reported ? (
                // Nobody has classified the call yet, but the caller has said what it is about: shown as the assistant's reading, not as a classification.
                <span className={`op-crumb ${suggested ? "suggested" : ""}`}>{suggested && <Icon name="sparkles" size={14} />}{reported}</span>
              ) : <span className="op-crumb muted">{t("Classification not set yet")}</span>}
            </div>
            <span
              className={`op-chip ${view.priority === "critical" ? "op-t-red" : view.priority === "urgent" ? "op-t-amber" : "op-t-mute"} ${view.priority === "critical" && view.assessmentConfirmed ? "solid" : ""} ${suggested ? "suggest" : ""}`}
              title={suggested ? t("Suggested by the assistant. It becomes firm when you confirm the incident.") : undefined}
            >
              <Icon name={suggested ? "sparkles" : priorityIcon[view.priority]} size={14} />{t(priorityLabel[view.priority])}
              {suggested && <span className="op-sr-only"> ({t("suggested")})</span>}
            </span>
          </div>
          <div className="op-ch-l2">
            <h2 className="op-inc-id">{view.incidentNumber ?? t("Connecting…")}</h2>
            {view.incidentNumber && (
              <button type="button" className="op-icon-btn sm" aria-label={t("Copy incident number")} onClick={copy}>
                <Icon name={copied ? "check" : "copy"} size={14} />
              </button>
            )}
            {view.verifiedLocation
              ? <span className="op-ch-addr" dir="auto" title={tr(view.verifiedLocation.label)}><Icon name="map-pin" size={13} />{spokenAddress(tr(view.verifiedLocation.label))}</span>
              : view.writtenLocation
                ? <span className="op-ch-addr written" dir="auto" title={t("Written in the record by you; not matched to the map")}><Icon name="edit" size={13} />{view.writtenLocation}</span>
                : null}
          </div>
        </div>
        <div className="op-ch-timer" role="timer" aria-label={t("Call duration")}>
          <strong>
            {closed || ended
              ? formatDuration((call.endedAt ?? 0) - (call.answeredAt ?? 0))
              : <Elapsed since={call.answeredAt ?? call.arrivedAt} />}
          </strong>
          <span className={held ? "held" : ended || closed ? "done" : "live"}>
            <i className={`op-dot sm ${held ? "warn" : ended || closed ? "off" : "live"}`} />{statusText}
          </span>
        </div>
      </div>

      <dl className="op-ch-meta">
        <div className="op-mc"><dt>{t("Caller")}</dt><dd className="op-num"><Icon name={channelIcon[call.template.channel]} size={14} className="op-mc-ico" />{tr(waitingTitle(call))}{t(channelLabel[call.template.channel]) !== tr(waitingTitle(call)) && <span className="op-mc-sub">{t(channelLabel[call.template.channel])}</span>}</dd></div>
        <div className="op-mc">
          <dt>{t("Language · live translation")}</dt>
          <dd>
            <Icon name="languages" size={14} className="op-mc-ico" />
            <span dir="auto">{tr(call.template.language)}</span>
            {target && <><Icon name="arrow-right" size={13} /><span>{tr(target)}</span></>}
            <span className={`op-chip sm ${manual ? "op-t-amber" : sameLanguage ? "op-t-mute" : "op-t-cyan"}`}>{manual ? t("Off") : sameLanguage ? t("Not needed") : t("On")}</span>
          </dd>
        </div>
        <div className="op-mc">
          <dt>{t("Location")}</dt>
          <dd>
            {view.verifiedLocation
              ? <><Icon name="check-circle" size={14} className="ok" />{percent(view.verifiedLocation.confidence * 100, locale)} · {view.locationByOperator ? t("verified") : t("matched")}</>
              : view.locatedByHand
                ? <><Icon name="edit" size={14} className="op-mc-ico" />{t("Written by you")}</>
                : view.locations.length
                  ? <span className="op-amber"><Icon name="alert-circle" size={14} />{t("Needs verification")}</span>
                  : <span className="op-muted">—</span>}
          </dd>
        </div>
        <div className="op-mc op-mc-grow">
          <dt>{t("Response")}</dt>
          <dd className={`op-resp ${response.tone}`}><Icon name={response.icon} size={14} />{response.text}</dd>
        </div>
      </dl>

      <PhaseLine view={view} />

      <div className="op-ch-controls" role="toolbar" aria-label={t("Call controls")}>
        {open && (
          <>
            <button type="button" className="op-btn" aria-keyshortcuts={holdKey} onClick={() => held ? store.resume(call.id) : store.hold(call.id)}>
              <Icon name={held ? "play" : "pause"} size={16} />{held ? t("Resume") : t("Hold")}<LetterKbd>H</LetterKbd>
            </button>
            <MenuButton label={t("More call actions")} items={moreItems} className="op-btn">
              <Icon name="more" size={16} />{t("More")}
            </MenuButton>
            <AudioMenu live={open} />
            <span className="op-grow" />
            <RadioGroup label={t("Assistance")} className="op-seg op-seg-assist">
              <Radio checked={!manual} disabled={held || stopped} title={stopped ? t("The assistant has stopped for this call; you carry it by hand.") : undefined} onSelect={() => void actions.setAssist(true)}><Icon name="sparkles" size={13} />{t("AI assist")}</Radio>
              <Radio checked={manual} disabled={held} onSelect={() => void actions.setAssist(false)}>{t("By hand")}</Radio>
            </RadioGroup>
            <button type="button" className="op-btn danger op-end" aria-keyshortcuts={endKey} onClick={() => setEnding(true)}>
              <Icon name="phone-end" size={16} />{t("End call")}<LetterKbd>X</LetterKbd>
            </button>
          </>
        )}
        {ended && (
          <>
            <span className="op-ch-note"><Icon name="file-text" size={15} />{t("The line is closed. Review the record to close the incident.")}</span>
            <span className="op-grow" />
            <button type="button" className="op-btn primary" data-focus="review" onClick={onReview}><Icon name="clipboard" size={16} />{t("Review and close incident")}</button>
          </>
        )}
        {closed && (
          <span className="op-ch-note"><Icon name="check-circle" size={15} className="ok" />{t("Incident closed at {time}. This view is read-only.", { time: formatShortTime(call.closedAt ?? call.arrivedAt, locale) })}</span>
        )}
      </div>

      {ending && <EndCallDialog view={view} onClose={() => setEnding(false)} onEnd={() => { setEnding(false); store.endCall(call.id); focusSoon('[data-focus="review"]'); }} />}
      {fallback && (
        <FallbackDialog view={view} onClose={() => setFallback(undefined)}
          onConfirm={() => { const action = fallback; setFallback(undefined); void actions.fallback(action); }} />
      )}
    </section>
  );
}
