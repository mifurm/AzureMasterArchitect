import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useI18n } from "../../i18n";
import type { ResponseUnit } from "../../../shared/types";
import { Icon } from "../icons";
import type { CallActions } from "../shift/actions";
import { unitsAlertedElsewhere, type CallView } from "../shift/callView";
import { useShiftState } from "../shift/ShiftProvider";
import { Dialog } from "../ui/Dialog";
import { emphasise, nowrap } from "../ui/emphasis";
import { ServiceBadge } from "../ui/ServiceBadge";
import { Elapsed, formatTimeOfDay, useElapsedSeconds } from "../ui/time";
import { useHotkeys } from "../useHotkeys";
import { exclusionText, spokenAddress } from "./callPresentation";

/** How long the operator has to confirm an armed alert before it disarms by itself. Long enough to read the sentence, short enough that a forgotten arm cannot linger. */
const armSeconds = 10;
/** The first moment after arming, when the confirm button ignores input so a double-click cannot arm and send in one go. */
const confirmLockMs = 600;

const unitType = { Ambulance: "Ambulance", Police: "Police", Fire: "Fire engine" } as const;

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;

/** The same bar the server applies to an override, so the dialog refuses before the request is made. */
export const overrideReasonValid = (reason: string): boolean => reason.trim().length >= 10 && words(reason) >= 2;
/** A rejection stays in the audit trail for good, so "x" does not do: it needs a reason someone can read later. */
export const rejectReasonValid = overrideReasonValid;

function ReasonDialog({ mode, unit, where, error, busy, onSubmit, onClose }: {
  mode: "override" | "reject"; unit?: ResponseUnit; where?: string; error?: string; busy: boolean; onSubmit(reason: string): Promise<boolean>; onClose(): void;
}) {
  const { t, tr } = useI18n();
  const [reason, setReason] = useState("");
  const [attempted, setAttempted] = useState(false);
  const valid = mode === "override" ? overrideReasonValid(reason) : rejectReasonValid(reason);
  const submit = async () => {
    setAttempted(true);
    if (!valid || busy) return;
    if (await onSubmit(reason.trim())) onClose();
  };
  return (
    <Dialog
      title={mode === "override" ? t("Alert {unit} instead of the recommendation", { unit: unit?.id ?? "" }) : t("Reject the proposal")}
      onClose={onClose}
      width={500}
      footer={<>
        <button type="button" className="op-btn ghost" onClick={onClose}>{t("Cancel")}</button>
        <button type="button" className={`op-btn ${mode === "override" ? "primary" : "danger"}`} disabled={!valid || busy} onClick={() => void submit()}>
          {mode === "override" ? t("Alert {unit}", { unit: unit?.id ?? "" }) : t("Reject and continue by hand")}
        </button>
      </>}>
      {mode === "override" && unit && where && (
        // What will happen is restated here as it is before any alert: the unit, the place and the time it takes.
        <p className="op-dialog-summary">
          {emphasise(
            t("Alert {unit} to {location}? ETA {eta}.", { unit: "{unit}", location: "{location}", eta: "{eta}" }),
            { unit: unit.id, location: spokenAddress(tr(where)), eta: `${unit.etaMinutes}\u00A0${t("min")}` }
          )}
        </p>
      )}
      <p className="op-dialog-note">
        {mode === "override"
          ? t("The assistant recommended another unit. Say why this one is the better choice; the reason is kept in the audit trail.")
          : t("No unit will be alerted from this proposal and the call continues by hand. Say why; the reason is kept in the audit trail.")}
      </p>
      <label className="op-field">
        <span>{t("Reason")}</span>
        <textarea data-autofocus className="op-input" rows={4} maxLength={500} value={reason} onChange={event => setReason(event.target.value)}
          aria-invalid={attempted && !valid} onKeyDown={event => { if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void submit(); }} />
      </label>
      <p className={`op-field-hint ${attempted && !valid ? "bad" : ""}`}>
        {t("At least 10 characters and two words.")} <span>{reason.trim().length}/500</span>
      </p>
      {error && <p className="op-field-hint bad" role="alert"><Icon name="alert" size={13} />{tr(error)}</p>}
    </Dialog>
  );
}

function Capabilities({ unit, required }: { unit: ResponseUnit; required: string[] }) {
  const { tr } = useI18n();
  const need = new Set(required.map(item => item.toLowerCase()));
  return (
    <span className="op-u-caps">
      {unit.capabilities.map(capability => need.has(capability.toLowerCase())
        ? <span key={capability} className="op-cap ok"><Icon name="check" size={12} strokeWidth={2.6} />{tr(capability)}</span>
        : <span key={capability} className="op-cap">{tr(capability)}</span>)}
    </span>
  );
}

interface ResponsePanelProps {
  view: CallView;
  actions: CallActions;
  busy: boolean;
  readOnly: boolean;
  /** The last thing the server refused on this call, shown inside a dialog that is waiting on it. */
  error?: string;
  selectedUnit?: string;
  onSelectUnit(id: string): void;
  /** The unit whose alert is armed and waiting for a second, deliberate confirmation. */
  armed?: string;
  onArm(unitId: string | undefined): void;
  /** After a rejection the response is the operator's to write: this takes them to the record. */
  onRecordResponse(): void;
}

/**
 * The second step of an alert. It owns its own clock: the confirm button ignores input for a moment, the seconds count
 * down in words (not only in a bar that reduced motion removes), and running out is reported rather than silent.
 */
function ArmedStep({ unit, location, busy, onConfirm, onCancel, onLapse }: {
  unit: ResponseUnit; location: string; busy: boolean; onConfirm(): void; onCancel(): void; onLapse(): void;
}) {
  const { t, tr } = useI18n();
  const confirmButton = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);
  const [left, setLeft] = useState(armSeconds);

  useEffect(() => {
    confirmButton.current?.focus();
    const unlock = window.setTimeout(() => setReady(true), confirmLockMs);
    const tick = window.setInterval(() => setLeft(seconds => seconds - 1), 1000);
    return () => { window.clearTimeout(unlock); window.clearInterval(tick); };
  }, []);
  useEffect(() => { if (left <= 0) onLapse(); }, [left, onLapse]);

  // The legend, the button and the help all promise "Enter confirms the alert", so it does so wherever the keyboard happens
  // to be, except on another control, where Enter must go on doing what that control does. Typing is never touched.
  useHotkeys([
    {
      key: "Enter",
      when: ready && !busy,
      handler: event => {
        const target = event.target as HTMLElement | null;
        if (target && target !== confirmButton.current && target.closest("button, a, summary, select, [role='button'], [role='tab'], [role='menuitem'], [role='radio']")) return false;
        if (!event.repeat) onConfirm();
      }
    },
    { key: "Escape", inText: true, handler: () => onCancel() }
  ]);

  return (
    <div className="op-armed" onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); onCancel(); } }}>
      <div className="op-armed-actions">
        <button
          ref={confirmButton}
          type="button"
          className={`op-btn alert ${ready ? "" : "locked"}`}
          disabled={busy}
          aria-disabled={!ready || busy}
          aria-describedby="op-armed-msg"
          onClick={() => { if (ready) onConfirm(); }}
        >
          <Icon name="siren" size={18} /><span>{emphasise(t("Confirm alert {unit}", { unit: "{unit}" }), { unit: unit.id }, nowrap)}</span><kbd className="op-kbd">Enter</kbd>
        </button>
        <button type="button" className="op-btn ghost" aria-keyshortcuts="Escape" onClick={onCancel}>
          {t("Cancel")}
          {/* The clock sits on the button that stops it, so the sentence keeps the same two lines as before the alert was armed. */}
          <span className="op-armed-timer" aria-hidden="true" title={t("Cancels in {seconds} s", { seconds: Math.max(0, left) })}>{t("{seconds} s", { seconds: Math.max(0, left) })}</span>
          <kbd className="op-kbd">Esc</kbd>
        </button>
      </div>
      <DecisionSentence unit={unit} location={location} armed />
      <span className="op-arm-bar" style={{ animationDuration: `${armSeconds}s` }} aria-hidden="true" />
    </div>
  );
}

/**
 * What the alert would do before it is armed, and what confirming it asks once it is. The two are the same size in every
 * language and for every address: each carries an invisible copy of the other in the same grid cell, so the cell is as tall
 * as the taller one and arming moves nothing on the screen.
 */
function DecisionSentence({ unit, location, armed }: { unit: ResponseUnit; location: string; armed: boolean }) {
  const { t, tr } = useI18n();
  const values = { unit: unit.id, location: spokenAddress(tr(location)), eta: `${unit.etaMinutes}\u00A0${t("min")}` };
  const slots = { unit: "{unit}", location: "{location}", eta: "{eta}" };
  const ask = emphasise(t("Alert {unit} to {location}? ETA {eta}.", slots), values);
  const preview = emphasise(t("{unit} would go to {location}. ETA {eta}.", slots), values);
  return (
    <p id={armed ? "op-armed-msg" : undefined} className={`op-armed-msg ${armed ? "" : "preview"}`}>
      <span className="op-sentence">{armed ? ask : preview}</span>
      <span className="op-sentence op-ghost" aria-hidden="true">{armed ? preview : ask}</span>
      {armed && <span className="op-sr-only"> {t("Cancels automatically after {seconds} seconds.", { seconds: armSeconds })}</span>}
    </p>
  );
}

export function ResponsePanel({ view, actions, busy, readOnly, error, selectedUnit, onSelectUnit, armed, onArm, onRecordResponse }: ResponsePanelProps) {
  const { t, tr, locale } = useI18n();
  const [reasonFor, setReasonFor] = useState<{ mode: "override"; unit: ResponseUnit } | { mode: "reject" }>();
  // Why an armed alert went away without being sent: the time ran out, or the address it was about changed.
  const [lost, setLost] = useState<"timeout" | "address">();
  const panel = useRef<HTMLElement>(null);
  const alertButton = useRef<HTMLButtonElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const awaiting = view.decision === "awaiting" && !readOnly;
  const required = view.session?.requiredCapabilities ?? view.scenario?.requiredCapabilities ?? [];
  const pendingEvent = [...view.audit].reverse().find(event => event.action === "Human decision required");
  const pendingSince = pendingEvent ? Date.parse(pendingEvent.timestamp) : view.session ? Date.parse(view.session.updatedAt) : undefined;
  const waited = useElapsedSeconds(awaiting ? pendingSince : undefined);
  const alertEvent = [...view.audit].reverse().find(event => event.action === "Simulated dispatch approved");
  const rejectEvent = [...view.audit].reverse().find(event => event.action === "Dispatch proposal rejected");
  const eligibleAlternatives = view.units.filter(unit => unit.eligible && !unit.recommended);
  // The shift already knows which units it has alerted; the scenarios do not, so a unit can be proposed again. It is said, not hidden.
  const { calls, runtime } = useShiftState();
  const elsewhere = useMemo(() => unitsAlertedElsewhere(calls, runtime, view.call.id), [calls, runtime, view.call.id]);

  useEffect(() => { if (!awaiting && armed) onArm(undefined); }, [awaiting, armed, onArm]);
  useEffect(() => { if (armed) setLost(undefined); }, [armed]);
  useEffect(() => {
    if (!lost) return;
    const timer = window.setTimeout(() => setLost(undefined), 8000);
    return () => window.clearTimeout(timer);
  }, [lost]);
  const lapse = useCallback(() => { setLost("timeout"); onArm(undefined); }, [onArm]);
  // An alert that is on its way says so on the button; a disabled "Alert" would look as if nothing had happened.
  const [sending, setSending] = useState<string>();
  const send = (unitId: string) => { setSending(unitId); void actions.alertUnit(unitId).finally(() => setSending(undefined)); };

  // The sentence the operator is confirming names the address. If the address changes while it waits, what they were about to
  // confirm is no longer what they read, so the alert is withdrawn and they are told.
  const addressId = view.verifiedLocation?.id;
  const armedFor = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!armed) { armedFor.current = undefined; return; }
    if (armedFor.current === undefined) { armedFor.current = addressId ?? ""; return; }
    if (armedFor.current !== (addressId ?? "")) { armedFor.current = undefined; setLost("address"); onArm(undefined); }
  }, [armed, addressId, onArm]);

  // The keyboard stays where the operator was: leaving the armed step (cancelled, lapsed or sent) returns to Alert, and a
  // settled decision moves to its own status, instead of dropping focus to the top of the page.
  const homeless = () => {
    const active = document.activeElement;
    return !active || active === document.body || !!panel.current?.contains(active);
  };
  const wasArmed = useRef(armed);
  // Alert is disabled while the request runs, and a disabled button cannot take focus: when the request fails (or the alert is
  // simply withdrawn) the keyboard waits for the button to come back.
  const wantsAlert = useRef(false);
  useEffect(() => {
    const before = wasArmed.current;
    wasArmed.current = armed;
    if (before && !armed && homeless()) {
      if (alertButton.current && !alertButton.current.disabled) alertButton.current.focus();
      else wantsAlert.current = true;
    }
  }, [armed]);
  useEffect(() => {
    if (!wantsAlert.current || busy) return;
    wantsAlert.current = false;
    if (awaiting && alertButton.current && homeless()) alertButton.current.focus();
  }, [busy, awaiting]);
  const wasDeciding = useRef(view.decision === "awaiting");
  const settling = useRef(false);
  useEffect(() => {
    if (wasDeciding.current && (view.decision === "approved" || view.decision === "rejected")) settling.current = true;
    wasDeciding.current = view.decision === "awaiting";
    // A dialog that is still closing has the keyboard until it hands it back.
    if (!settling.current || reasonFor) return;
    settling.current = false;
    if (homeless()) status.current?.focus();
  }, [view.decision, reasonFor]);

  const recommended = view.recommended;
  const location = view.verifiedLocation?.label ?? "";
  // Once a unit is alerted or rejected the others are history: one line says they were considered, and a disclosure lists them.
  const alertedUnit = view.units.find(unit => unit.id === view.alertedUnitId);
  const rejected = view.decision === "rejected";
  // An incident closed over a proposal nobody decided: the unit stays on the card as what was proposed, and says it was not alerted.
  const lapsedDecision = view.decision === "undecided";
  const byHand = rejected || !!view.byHand;
  // With assistance switched off the proposal is paused, not withdrawn: the unit that was recommended says so.
  const paused = view.decision === "blocked" && view.blockedBy === "manual";
  const settledUnit = alertedUnit ?? (rejected || lapsedDecision ? recommended : undefined);
  const collapse = (view.decision === "approved" || rejected || lapsedDecision) && !!settledUnit && view.units.length > 1;
  const shownUnits = collapse ? [settledUnit] : view.units;
  const others = collapse ? view.units.filter(unit => unit.id !== settledUnit.id) : [];

  // A proposal that arrives while the operator is looking elsewhere must be heard as well as seen.
  const [announced, setAnnounced] = useState("");
  const lostText = lost === "address" ? t("Alert not sent: the address changed. Check it and alert again.") : lost === "timeout" ? t("Alert not sent: the confirmation timed out.") : "";
  const proposed = awaiting ? recommended : undefined;
  useEffect(() => {
    setAnnounced(proposed ? t("Response proposed: {unit}, {eta} min. Awaiting your decision.", { unit: proposed.id, eta: proposed.etaMinutes }) : "");
  }, [proposed?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section ref={panel} className={`op-panel op-proposal ${awaiting ? "awaiting" : ""}`} aria-labelledby="op-prop-h">
      <header className="op-panel-h">
        <h2 id="op-prop-h"><Icon name="send" size={16} />{t("Response proposal")}</h2>
        {view.decision === "approved" ? <span className="op-chip sm op-t-mint"><Icon name="check-circle" size={12} />{t("You alerted")}</span>
          : rejected ? <span className="op-chip sm op-t-amber"><Icon name="alert-circle" size={12} />{t("You rejected")}</span>
            : lapsedDecision ? <span className="op-chip sm op-t-amber"><Icon name="alert-circle" size={12} />{t("Not decided")}</span>
              : view.byHand ? <span className="op-chip sm op-t-amber"><Icon name="alert-circle" size={12} />{t("By hand")}</span>
                : view.nonUrgent ? <span className="op-chip sm op-t-mute">{t("No unit needed")}</span>
                  : <span className="op-chip sm op-t-violet"><span className="op-ai-part"><Icon name="sparkles" size={12} />{t("AI proposes")}<Icon name="chevron-right" size={11} /></span>{t("You decide")}</span>}
      </header>
      <p className="op-sr-only" role="status">{announced}</p>

      {view.units.length === 0 ? (
        byHand ? null : (
          <p className="op-empty-line">
            {view.nonUrgent ? t("No unit is proposed for a non-urgent contact. If anyone is in danger, the assistant stops and hands the call to you.")
              : view.decision === "blocked" ? t("No proposal can be made yet.") : t("Units are proposed once the address is verified and the situation is understood.")}
          </p>
        )
      ) : (
        <>
          {required.length > 0 && (
            <p className="op-prop-req">{t("Required")}{required.map(item => <span key={item} className="op-cap">{tr(item)}</span>)}</p>
          )}
          <ul className="op-u-list">
            {shownUnits.map(unit => {
              const alerted = view.alertedUnitId === unit.id;
              const turnedDown = rejected && unit.id === settledUnit?.id;
              const notAlerted = lapsedDecision && unit.id === settledUnit?.id;
              const onHold = paused && unit.recommended;
              const state = alerted ? "alerted" : turnedDown || notAlerted ? "rejected" : onHold ? "paused" : !unit.available ? "off" : !unit.eligible ? "no" : unit.recommended ? "rec" : "alt";
              const flag = alerted || (unit.recommended && !turnedDown && !notAlerted && !onHold) ? "check" : turnedDown || notAlerted ? "x" : onHold ? "pause" : !unit.available ? "lock" : !unit.eligible ? "x" : "check";
              const reason = !alerted && !unit.eligible
                ? (unit.exclusionReason
                  ? exclusionText(unit.exclusionReason, capabilities => t("Missing: {capabilities}", { capabilities }), tr)
                  : tr(unit.reason))
                : undefined;
              const away = !alerted && unit.eligible && unit.available ? elsewhere.get(unit.id) : undefined;
              return (
                <li key={unit.id} className={`op-u ${state} ${selectedUnit === unit.id ? "sel" : ""}`}>
                  {/* Choosing a unit only shows it on the map, so the keyboard does not stop on every card on the way to the decision. */}
                  <button type="button" className="op-u-select" tabIndex={-1} aria-pressed={selectedUnit === unit.id} aria-label={`${unit.id}, ${unit.etaMinutes} min, ${unit.distanceKm} km`} title={reason} onClick={() => onSelectUnit(unit.id)} />
                  <div className="op-u-head">
                    <span className="op-u-badge">
                      <ServiceBadge service={unit.type} size={28} off={!unit.available} />
                      <span className="op-u-flag" aria-hidden="true"><Icon name={flag} size={9} strokeWidth={3} /></span>
                    </span>
                    <div className="op-u-main">
                      <div className="op-u-l1">
                        <span className="op-u-id">{unit.id}</span>
                        <span className="op-u-type">{t(unitType[unit.type])}</span>
                        {alerted ? <span className="op-chip op-t-mint"><Icon name="check-circle" size={13} />{t("Alerted")}{alertEvent ? ` ${formatTimeOfDay(alertEvent.timestamp, locale)}` : ""}</span>
                          : turnedDown ? <span className="op-chip op-t-amber"><Icon name="x" size={13} />{t("Rejected by you")}</span>
                            : notAlerted ? <span className="op-chip op-t-amber"><Icon name="x" size={13} />{t("Not alerted")}</span>
                            : onHold ? <span className="op-chip op-t-mute"><Icon name="pause" size={12} />{t("Recommended · paused")}</span>
                              : unit.recommended ? <span className="op-chip op-t-accent"><Icon name="sparkles" size={13} />{t("Recommended")}</span>
                                : !unit.available ? <span className="op-chip op-t-mute"><Icon name="lock" size={12} />{t("Unavailable")}</span>
                                  : !unit.eligible ? <span className="op-chip op-t-amber"><Icon name="alert" size={12} />{t("Not eligible")}</span>
                                    : <span className="op-chip op-t-mute">{t("Eligible alternative")}</span>}
                      </div>
                      <div className="op-u-l2">
                        {unit.eligible ? <Capabilities unit={unit} required={required} /> : (
                          <span className="op-u-why">{reason}</span>
                        )}
                      </div>
                      {away && (
                        <p className="op-u-away" title={away.open ? t("That incident is still open.") : undefined}>
                          <Icon name="alert-circle" size={12} />
                          {t("Already alerted to {incident} at {time}. Check that it is free.", { incident: away.incident, time: formatTimeOfDay(away.at, locale) })}
                        </p>
                      )}
                    </div>
                    <div className="op-u-eta"><strong>{unit.etaMinutes.toLocaleString(locale)} {t("min")}</strong><span>{unit.distanceKm.toLocaleString(locale)} {t("km")}</span></div>
                  </div>

                  {awaiting && unit.recommended && (
                    <div className="op-u-decide">
                      <p className="op-gate" aria-label={t("Conditions for alerting")}>
                        <span className="ok"><Icon name="check-circle" size={13} />{view.locationByOperator ? t("Location verified by you") : t("Address matched")}</span>
                        <span className={`wait ${waited >= 120 ? "urgent" : waited >= 60 ? "long" : ""}`} title={t("Time since the proposal was ready")}>
                          <Icon name="hourglass" size={13} />{t("Awaiting your decision")}
                          {pendingSince && <Elapsed since={pendingSince} className="op-pending" />}
                        </span>
                      </p>
                      {armed === unit.id ? (
                        <ArmedStep unit={unit} location={location} busy={busy} onCancel={() => onArm(undefined)} onLapse={lapse}
                          onConfirm={() => { onArm(undefined); send(unit.id); }} />
                      ) : (
                        <>
                          <button ref={alertButton} type="button" className="op-btn alert" disabled={busy} aria-busy={sending === unit.id || undefined} aria-keyshortcuts="Shift+Enter" onClick={() => onArm(unit.id)}>
                            <Icon name="siren" size={18} />
                            {sending === unit.id ? t("Alerting {unit}…", { unit: unit.id }) : <>{t("Alert {unit}", { unit: unit.id })}<kbd className="op-kbd">Shift+Enter</kbd></>}
                          </button>
                          {/* Where it would go is said before the first press, in the place the second step's sentence takes, so arming moves nothing. */}
                          <DecisionSentence unit={unit} location={location} armed={false} />
                        </>
                      )}
                      {/* The live region is always there, so a screen reader hears it fill in; the visible notice is only drawn when it applies. */}
                      <p className="op-sr-only" role="status">{sending === unit.id ? t("Alerting {unit}…", { unit: unit.id }) : lostText}</p>
                      {lost && <p className="op-lapse" aria-hidden="true"><Icon name="alert-circle" size={13} />{lostText}</p>}
                      <p className="op-sim-note"><Icon name="shield-check" size={12} />{t("Simulated: nothing is sent to ERICA or a real unit.")}</p>
                    </div>
                  )}
                  {awaiting && !unit.recommended && unit.eligible && (
                    <div className="op-u-alt">
                      <button type="button" className="op-btn sm" disabled={busy} onClick={() => setReasonFor({ mode: "override", unit })}>
                        {t("Alert this one instead")}
                      </button>
                      <span className="op-reason-req"><Icon name="edit" size={12} />{t("Reason required")}</span>
                    </div>
                  )}
                </li>
              );
            })}
            {others.length > 0 && (
              <li className="op-u-others">
                <details>
                  <summary>{others.length === 1 ? t("1 other unit was considered") : t("{count} other units were considered", { count: others.length })}</summary>
                  <ul>
                    {others.map(unit => (
                      <li key={unit.id}>
                        <span className="op-u-id">{unit.id}</span>
                        <span className="op-u-type">{t(unitType[unit.type])}</span>
                        <span className={`op-chip sm ${!unit.available ? "op-t-mute" : !unit.eligible ? "op-t-amber" : "op-t-mute"}`}>
                          {!unit.available ? t("Unavailable") : !unit.eligible ? t("Not eligible") : t("Eligible alternative")}
                        </span>
                        <span className="op-u-eta-inline">{unit.etaMinutes.toLocaleString(locale)} {t("min")}</span>
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            )}
          </ul>
        </>
      )}

      {awaiting && (
        <div className="op-prop-actions">
          <p className="op-prop-alt">
            {eligibleAlternatives.length ? t("Choosing another eligible unit needs a written reason.") : t("There is no other eligible unit.")}
          </p>
          <button type="button" className="op-btn sm ghost danger-text" disabled={busy} onClick={() => setReasonFor({ mode: "reject" })}>
            <Icon name="x" size={14} />{t("Reject proposal and continue by hand")}<span className="op-reason-req">{t("Reason required")}</span>
          </button>
        </div>
      )}

      {view.decision === "approved" && alertEvent && (
        <div ref={status} tabIndex={-1} role="status" className="op-prop-status ok">
          <Icon name="check-circle" size={14} />
          <p><span className="op-sr-only">{alertedUnit ? `${t("Alerted {unit}", { unit: alertedUnit.id })}. ` : ""}</span>{t("Simulated: nothing was sent to ERICA or a real unit.")}</p>
        </div>
      )}
      {byHand && (
        <div ref={status} tabIndex={-1} role="status" className="op-prop-status warn by-hand">
          <Icon name="alert-circle" size={14} />
          <div className="op-ps-body">
            <p>
              <b>{rejected ? t("You rejected the proposal") : view.byHand === "escalated" ? t("Automation has stopped for this call") : t("No unit is proposed for this call")}</b>
              {rejected && rejectEvent ? ` · ${formatTimeOfDay(rejectEvent.timestamp, locale)}` : ""}
            </p>
            {rejected && rejectEvent && <p className="op-ps-reason" dir="auto">“{rejectEvent.detail}”</p>}
            {view.recordedResponse ? (
              <>
                <p>{t("Response recorded:")} <span className="op-ps-reason" dir="auto">“{tr(view.recordedResponse)}”</span></p>
                {!readOnly && <button type="button" className="op-btn sm" onClick={onRecordResponse}><Icon name="edit" size={14} />{t("Edit the response")}</button>}
              </>
            ) : (
              <>
                <p>
                  {readOnly ? t("The incident is closed. No unit was alerted from this system.")
                    : rejected ? t("Alert a unit yourself in ERICA, then record the response here.")
                      : view.byHand === "escalated" ? t("This call needs you: get the address, alert a unit yourself in ERICA, then record the response here.")
                        : t("If a unit is needed, alert it yourself in ERICA, then record the response here.")}
                </p>
                {!readOnly && <button type="button" className="op-btn sm" onClick={onRecordResponse}><Icon name="edit" size={14} />{t("Record the response")}</button>}
              </>
            )}
          </div>
        </div>
      )}
      {lapsedDecision && (
        <p ref={status as never} className="op-prop-status warn" role="status">
          <Icon name="alert-circle" size={14} />{t("The incident was closed without a decision on this response. No unit was alerted from this system.")}
        </p>
      )}
      {view.decision === "blocked" && (
        <p className="op-prop-status warn"><Icon name="alert-circle" size={14} />
          {view.blockedBy === "location" ? t("Verify exactly one address before a unit can be alerted.")
            : view.blockedBy === "manual" ? t("Assistance is off, so proposals are paused. Resume AI assist, or alert by hand outside this screen.")
              : t("No eligible unit is available. Handle the exception by hand and note it in the record.")}
        </p>
      )}

      {reasonFor && (
        <ReasonDialog
          mode={reasonFor.mode}
          unit={reasonFor.mode === "override" ? reasonFor.unit : undefined}
          where={location}
          error={error}
          busy={busy}
          onClose={() => setReasonFor(undefined)}
          onSubmit={reason => reasonFor.mode === "override" ? actions.alertUnit(reasonFor.unit.id, reason) : actions.rejectProposal(reason)}
        />
      )}
    </section>
  );
}
