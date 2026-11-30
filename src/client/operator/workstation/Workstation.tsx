import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from "react";
import { useI18n } from "../../i18n";
import type { IncidentRecordField } from "../../../shared/types";
import { Icon } from "../icons";
import { useCallActions } from "../shift/actions";
import { buildCallView, type CallView } from "../shift/callView";
import { formatDuration, isWaiting, languageCode, nextToAnswer, shiftMetrics } from "../shift/model";
import { useNow, useShift, useShiftState } from "../shift/ShiftProvider";
import type { CallRuntime } from "../shift/store";
import { rescueFocus, showDecisionEvent } from "../ui/focus";
import { percent } from "../ui/format";
import { useKeyContext } from "../ui/keyContext";
import { LetterKbd, useLetterShortcut } from "../ui/LetterKbd";
import { useHotkeys } from "../useHotkeys";
import { AgentsStrip } from "./AgentsStrip";
import { AuditMini, AuditPanel, isPlaybackStep } from "./AuditPanel";
import { CallHeader } from "./CallHeader";
import { FactsPanel } from "./FactsPanel";
import { GuidancePanel } from "./GuidancePanel";
import { LocationPanel } from "./LocationPanel";
import { QueuePanel } from "./QueuePanel";
import { RecordPanel, ReviewDialog } from "./RecordPanel";
import { ResponsePanel } from "./ResponsePanel";
import { SituationPanel } from "./SituationPanel";
import { TranscriptPanel, type LineHighlight } from "./TranscriptPanel";
import { UnitsPanel } from "./UnitsPanel";
import { StatusChip } from "../ui/StatusChip";
import { formatShortTime } from "../ui/time";
import { answeredTitle, callStateMeta, channelIcon, waitingTitle } from "./callPresentation";

type Tab = "live" | "record" | "audit";

function RecordStrip({ view, onOpenRecord, onReview }: { view: CallView; onOpenRecord(): void; onReview(): void }) {
  const { t, tr, locale } = useI18n();
  const record = view.record;
  const ended = view.call.state === "ended";
  if (!record) {
    return (
      <div className="op-rec-strip empty">
        <span className="op-rs-title">{t("Incident record")}</span>
        <span className="op-sub">{t("Drafted from the confirmed facts as the call goes on.")}</span>
      </div>
    );
  }
  return (
    <div className="op-rec-strip">
      <div className="op-rs-l1">
        <span className="op-rs-title">{t("Incident record")}</span>
        <span className={`op-chip sm ${record.status === "approved" ? "op-t-mint" : "op-t-mute"}`}>{record.status === "approved" ? t("Approved") : t("Draft")}</span>
        <span className="op-meter sm" aria-hidden="true"><i style={{ "--v": `${record.completeness}%` } as React.CSSProperties} /></span>
        <b className="op-rs-pct">{percent(record.completeness, locale)}</b>
        {record.unconfirmedFields.length > 0 && record.status !== "approved" && (
          <button type="button" className="op-rs-warn" title={record.unconfirmedFields.map(field => tr(field)).join(", ")} onClick={onOpenRecord}>
            <Icon name="alert" size={13} />{record.unconfirmedFields.length === 1 ? t("1 open item") : t("{count} open items", { count: record.unconfirmedFields.length })}<span className="op-rs-fields"> · {record.unconfirmedFields.map(field => tr(field)).join(", ")}</span>
          </button>
        )}
      </div>
      {record.status !== "approved" && (
        <div className={`op-rs-action ${ended ? "" : "waiting"}`}>
          {!ended && <span className="op-rs-hint"><Icon name="lock" size={11} />{t("Enabled when the call ends")}</span>}
          <button type="button" className="op-btn sm" disabled={!ended} onClick={onReview}>{t("Review and close incident")}</button>
        </div>
      )}
    </div>
  );
}

function Banner({ tone, icon, children, onDismiss }: { tone: "error" | "warn" | "crit"; icon: "alert" | "alert-circle"; children: React.ReactNode; onDismiss?(): void }) {
  const { t } = useI18n();
  return (
    <div className={`op-banner ${tone}`} role={tone === "warn" ? "status" : "alert"}>
      <Icon name={icon} size={16} />
      <div>{children}</div>
      {onDismiss && <button type="button" className="op-icon-btn sm" aria-label={t("Dismiss")} onClick={onDismiss}><Icon name="x" size={14} /></button>}
    </div>
  );
}

function CallColumn({ view, runtime, onShowCall }: { view: CallView; runtime?: CallRuntime; onShowCall(): void }) {
  const { t, tr, locale } = useI18n();
  const store = useShift();
  const actions = useCallActions(view.call.id);
  const { setContext: publishKeys } = useKeyContext();
  const [tab, setTab] = useState<Tab>("live");
  const [cursor, setCursor] = useState<string>();
  const [armed, setArmed] = useState<string>();
  const [selectedUnit, setSelectedUnit] = useState<string>();
  const [reviewing, setReviewing] = useState(false);
  const [highlight, setHighlight] = useState<LineHighlight>();
  const [edit, setEdit] = useState<{ field: IncidentRecordField; nonce: number }>();
  const busy = (runtime?.pending ?? 0) > 0;
  const { call } = view;
  const open = call.state === "active" || call.state === "held";
  const readOnly = call.state === "closed";
  const awaiting = view.decision === "awaiting";

  // The status bar's key legend follows the call: while an alert waits for its confirmation, Enter confirms that and not a fact.
  const keys = armed ? "armed" : awaiting && !!view.recommended && !readOnly ? "deciding" : open ? "call" : "none";
  useEffect(() => {
    publishKeys(keys);
    return () => publishKeys("none");
  }, [keys, publishKeys]);

  // When the line closes the next job is the record, so the workspace goes there.
  useEffect(() => { if (call.state === "ended") setTab("record"); }, [call.state]);

  // The control that answered this call goes away with the queue item it was on, or disables itself once a call is on the desk:
  // the keyboard goes to the call, not to the page. Asked for after the screen has settled, because the button is still
  // focused (and enabled) at the moment this call mounts.
  useEffect(() => { rescueFocus("#op-tab-live"); }, []);

  // After a rejection the response is the operator's to write, so the record opens with that field ready.
  const recordResponse = useCallback(() => { onShowCall(); setTab("record"); setEdit({ field: "response", nonce: Date.now() }); }, [onShowCall]);

  const focusFact = useCallback((key: string) => {
    setTab("live");
    setCursor(key);
    window.requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-fact="${typeof CSS !== "undefined" && CSS.escape ? CSS.escape(key) : key}"]`)?.focus());
  }, []);
  const showSource = useCallback((id: string) => { setTab("live"); setHighlight({ id, nonce: Date.now() }); }, []);
  const firstOpenFact = view.factGroups.flatMap(group => group.facts).find(item => item.fact.status !== "confirmed");

  // While an alert waits for its confirmation the keyboard belongs to it: Enter confirms, Esc cancels, and nothing else may
  // put the call on hold or move to a fact, because the operator would lose the alert without a word.
  useHotkeys([
    { key: "h", when: open && !armed, handler: () => call.state === "held" ? store.resume(call.id) : store.hold(call.id) },
    { key: "f", when: !readOnly && !armed && !!view.factGroups.length, handler: () => { const target = firstOpenFact ?? view.factGroups[0]?.facts[0]; if (target) focusFact(target.fact.key); } },
    { key: "Enter", shift: true, when: awaiting && !!view.recommended && !armed && !busy, handler: () => setArmed(view.recommended!.id) }
  ]);

  const onTabKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const order: Tab[] = ["live", "record", "audit"];
    const index = order.indexOf(tab);
    const next = event.key === "ArrowRight" ? order[(index + 1) % order.length] : event.key === "ArrowLeft" ? order[(index + order.length - 1) % order.length] : undefined;
    if (!next) return;
    event.preventDefault();
    setTab(next);
    window.requestAnimationFrame(() => document.getElementById(`op-tab-${next}`)?.focus());
  };

  const record = view.record;
  // A closed call keeps its history in the audit trail; a notice about a state that is over would read as a live one.
  const warning = readOnly ? undefined : view.warning;
  const escalated = view.session?.status === "escalated";

  return (
    <>
      <div className="op-col op-col-call">
        <CallHeader view={view} onReview={() => setReviewing(true)} />
        {runtime?.error && <Banner tone="error" icon="alert" onDismiss={() => store.dismissError(call.id)}><strong>{t("Action blocked:")}</strong> {tr(runtime.error)}</Banner>}
        {warning && <Banner tone={escalated ? "crit" : "warn"} icon="alert-circle"><strong>{t("Safety intervention")}</strong> {tr(warning)}</Banner>}

        <section className="op-panel op-workspace" aria-label={t("Call workspace")}>
          <div className="op-tabs" role="tablist" aria-label={t("Call workspace")} onKeyDown={onTabKey}>
            <button id="op-tab-live" type="button" role="tab" aria-selected={tab === "live"} aria-controls="op-pane-live" tabIndex={tab === "live" ? 0 : -1} onClick={() => setTab("live")}>
              <Icon name="activity" size={15} />{t("Live call")}
            </button>
            <button id="op-tab-record" type="button" role="tab" aria-selected={tab === "record"} aria-controls="op-pane-record" tabIndex={tab === "record" ? 0 : -1} onClick={() => setTab("record")}>
              <Icon name="file-text" size={15} />{t("Incident record")}{record && <span className="op-pill">{percent(record.completeness, locale)}</span>}
            </button>
            <button id="op-tab-audit" type="button" role="tab" aria-selected={tab === "audit"} aria-controls="op-pane-audit" tabIndex={tab === "audit" ? 0 : -1} onClick={() => setTab("audit")}>
              <Icon name="history" size={15} />{t("Audit trail")}<span className="op-pill">{view.audit.filter(event => !isPlaybackStep(event)).length}</span>
            </button>
          </div>

          <div id="op-pane-live" role="tabpanel" aria-labelledby="op-tab-live" className="op-live" hidden={tab !== "live"}>
            <TranscriptPanel view={view} actions={actions} busy={busy} highlight={highlight} onSelectFact={focusFact} />
            <div className="op-lower">
              <FactsPanel view={view} actions={actions} busy={busy} readOnly={readOnly} cursor={cursor} onCursor={setCursor} onShowSource={showSource} />
              <GuidancePanel view={view} />
            </div>
            <RecordStrip view={view} onOpenRecord={() => setTab("record")} onReview={() => setReviewing(true)} />
          </div>
          <div id="op-pane-record" role="tabpanel" aria-labelledby="op-tab-record" className="op-pane" hidden={tab !== "record"}>
            <RecordPanel view={view} actions={actions} busy={busy} readOnly={readOnly} edit={edit} />
          </div>
          <div id="op-pane-audit" role="tabpanel" aria-labelledby="op-tab-audit" className="op-pane" hidden={tab !== "audit"}>
            <AuditPanel view={view} />
          </div>
        </section>

        {reviewing && record && (
          <ReviewDialog view={view} record={record} actions={actions} busy={busy} error={runtime?.error} onClose={() => setReviewing(false)} />
        )}
      </div>
      <SideColumn view={view} runtime={runtime} readOnly={readOnly} busy={busy} selectedUnit={selectedUnit ?? view.recommended?.id} onSelectUnit={setSelectedUnit}
        armed={armed} onArm={setArmed} onRecordResponse={recordResponse} onOpenAudit={() => setTab("audit")} />
    </>
  );
}

/** The right-hand column of a call: where it is, which unit goes, and what has been recorded. Rendered into the third grid cell. */
function SideColumn({ view, runtime, readOnly, busy, selectedUnit, onSelectUnit, armed, onArm, onRecordResponse, onOpenAudit }: {
  view: CallView; runtime?: CallRuntime; readOnly: boolean; busy: boolean; selectedUnit?: string; onSelectUnit(id: string): void; armed?: string; onArm(id: string | undefined): void; onRecordResponse(): void; onOpenAudit(): void;
}) {
  const actions = useCallActions(view.call.id);
  return (
    <div className="op-col op-col-side" data-slot="side">
      <SituationPanel view={view} selectedUnit={selectedUnit} onSelectUnit={onSelectUnit} />
      <LocationPanel view={view} actions={actions} busy={busy} readOnly={readOnly} />
      <ResponsePanel view={view} actions={actions} busy={busy} readOnly={readOnly} error={runtime?.error} selectedUnit={selectedUnit} onSelectUnit={onSelectUnit} armed={armed} onArm={onArm} onRecordResponse={onRecordResponse} />
      <div className="op-audit-slot"><AuditMini view={view} onOpen={onOpenAudit} /></div>
    </div>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return <div className="op-tile"><span>{label}</span><strong>{value}</strong>{sub && <small>{sub}</small>}</div>;
}

function IdleState() {
  const { t, tr, locale } = useI18n();
  const store = useShift();
  const answerKey = useLetterShortcut("A");
  const { calls, runtime, presence } = useShiftState();
  const now = useNow();
  const metrics = shiftMetrics(calls, now);
  const next = nextToAnswer(calls);
  const onBreak = presence === "break";
  const recent = useMemo(
    () => calls.filter(call => call.state !== "waiting").slice(-6).reverse().map(call => ({ call, view: buildCallView(call, runtime[call.id]) })),
    [calls, runtime]
  );
  return (
    <section className="op-panel op-idle" aria-label={t("Ready for calls")}>
      <div className="op-idle-main">
        <span className={`op-idle-icon ${onBreak ? "break" : ""}`}><Icon name={onBreak ? "coffee" : "headset"} size={34} /></span>
        <h2>{onBreak ? t("You are on a break") : next ? t("{count} waiting", { count: metrics.waiting }) : t("Ready for calls")}</h2>
        <p>
          {onBreak ? t("New calls go to other centres. Set yourself available to take calls again.")
            : next ? t("Next: {title} · {language}", { title: tr(waitingTitle(next)), language: languageCode(next.template.language) })
              : t("You are available. New calls appear in the queue.")}
        </p>
        {onBreak
          ? <button type="button" className="op-btn primary lg" onClick={() => store.setPresence("ready")}><Icon name="check" size={18} />{t("Back to available")}</button>
          : <button type="button" className="op-btn primary lg" disabled={!next} aria-keyshortcuts={answerKey} data-focus="answer-next" data-focus-next="#op-tab-live" onClick={() => void store.answerNext()}><Icon name="phone-incoming" size={20} />{t("Answer next call")}<LetterKbd>A</LetterKbd></button>}
      </div>
      <div className="op-tiles">
        <Tile label={t("Answered")} value={String(metrics.answered)} />
        <Tile label={t("Average answer time")} value={metrics.averageAnswerMs === undefined ? "—" : formatDuration(metrics.averageAnswerMs)} />
        <Tile label={t("Incidents closed")} value={String(metrics.closed)} sub={metrics.wrapUp ? t("{count} in wrap-up", { count: metrics.wrapUp }) : undefined} />
        <Tile label={t("Handed to other centres")} value={String(metrics.overflowed)} />
      </div>
      <div className="op-idle-recent">
        <h2>{t("Contacts this shift")}</h2>
        {recent.length === 0 ? <p className="op-empty-line">{t("Calls arrive on their own while you are available.")}</p> : (
          <ul>
            {recent.map(({ call, view }) => (
              <li key={call.id}>
                <Icon name={channelIcon[call.template.channel]} size={15} />
                <span className="op-num">{view.incidentNumber ?? tr(waitingTitle(call))}</span>
                <span className="op-lang">{languageCode(call.template.language)}</span>
                <span className="op-recent-what">{answeredTitle(view, tr) ?? t("Assessing…")}</span>
                <StatusChip tone={callStateMeta[call.state].tone}>{t(callStateMeta[call.state].label)}</StatusChip>
                <time>{formatShortTime(call.arrivedAt, locale)}</time>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

type Pane = "queue" | "call" | "decision";

/**
 * On a narrow window the three columns cannot sit side by side, so one of them is shown at a time.
 * Hidden on a wide screen. The decision tab carries a dot while a response waits for the operator.
 */
function PaneBar({ pane, onPane, waiting, deciding }: { pane: Pane; onPane(pane: Pane): void; waiting: number; deciding: boolean }) {
  const { t } = useI18n();
  const tab = (id: Pane, label: string, extra?: React.ReactNode) => (
    <button type="button" className={`op-pane-tab op-pane-${id}`} aria-pressed={pane === id} onClick={() => onPane(id)}>{label}{extra}</button>
  );
  return (
    <nav className="op-panebar" aria-label={t("Workstation panes")}>
      {tab("queue", t("Queue"), waiting > 0 ? <span className="op-pill">{waiting}</span> : undefined)}
      {tab("call", t("Call"))}
      {tab("decision", t("Decision"), deciding ? <i className="op-dot sm live" aria-label={t("Awaiting your decision")} /> : undefined)}
    </nav>
  );
}

/** The call workstation: queue and resources on the left, the call in the middle, the situation and the decision on the right. */
export function Workstation({ onOpenUnits }: { onOpenUnits(): void }) {
  const { t } = useI18n();
  const { calls, runtime, focusId } = useShiftState();
  const [pane, setPane] = useState<Pane>("call");
  const call = calls.find(item => item.id === focusId);
  const callRuntime = call ? runtime[call.id] : undefined;
  const view = useMemo(() => call ? buildCallView(call, callRuntime) : undefined, [call, callRuntime]);
  // A call that never reached a session (answering failed, or it is not a call yet) is not shown as one.
  const showing = view && call && call.state !== "waiting" && call.state !== "overflowed" ? view : undefined;
  const showingId = showing?.call.id;

  // Answering or opening a call brings the call itself forward.
  useEffect(() => { if (showingId) setPane("call"); }, [showingId]);

  // The skip link in the page chrome cannot know which pane holds the decision.
  useEffect(() => {
    const show = () => setPane("decision");
    window.addEventListener(showDecisionEvent, show);
    return () => window.removeEventListener(showDecisionEvent, show);
  }, []);

  return (
    <div className="op-triptych" data-pane={pane}>
      <h1 className="op-sr-only">{t("Calls")}</h1>
      <PaneBar pane={pane} onPane={setPane} waiting={calls.filter(isWaiting).length} deciding={showing?.decision === "awaiting"} />
      <div className="op-col op-col-queue">
        <QueuePanel idleScreen={!showing} />
        <UnitsPanel onOpenUnits={onOpenUnits} />
        <AgentsStrip view={showing} />
      </div>
      {showing ? (
        <CallColumn key={showing.call.id} view={showing} runtime={callRuntime} onShowCall={() => setPane("call")} />
      ) : (
        <>
          <div className="op-col op-col-call"><IdleState /></div>
          <div className="op-col op-col-side"><SituationPanel selectedUnit={undefined} onSelectUnit={() => undefined} /></div>
        </>
      )}
    </div>
  );
}
