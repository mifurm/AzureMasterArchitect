import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  AuditEvent,
  EvaluationReport,
  ExecutiveReport,
  Fact,
  FactReview,
  Guidance,
  HumanRole,
  IncidentRecordField,
  LocationCandidate,
  ResponseUnit,
  RecordReview,
  SessionSummary,
  ShadowReviewInput,
  SimulationSession,
  TranscriptLine
} from "../../shared/types";
import { api, type ScenarioSummary } from "../api";
import {
  automatedActors,
  getHumanRole,
  humanRoles,
  type RoleView
} from "../roles";
import { SpeechDemo } from "../SpeechDemo";
import { interfaceLanguages, useI18n } from "../i18n";
import { IncidentEditor } from "../IncidentEditor";
import { canDecideSimulatedResponse, rankResponseUnits } from "../../shared/resources";
import { CallEvidence } from "../CallEvidence";
import { clearManualDraft, readManualDraft, saveManualDraft } from "../call-outbox";
import { ContinuousSpeech } from "../ContinuousSpeech";
import { FleetMap } from "../FleetMap";
import { EvaluationDashboard, ExecutiveDashboard } from "../ministry-reports";
import { Showcase } from "../showcase/Showcase";
import { CityPanel, RecordedCity, StoryPicker, loadRecording, storyById } from "../showcase/city";
import { plainFailure } from "./failure";
import { stageStatesOf } from "./stage";
import type { StoryId } from "../../shared/ministry/city/recording";
import { usePrefersReducedMotion } from "../showcase/channels/useReducedMotion";
import { ModeSwitch } from "../ModeSwitch";
import { ThemeSwitcher } from "../ThemePicker";

type View = RoleView;

const formatPercent = (value: number, locale: string) =>
  value.toLocaleString(locale, { style: "percent", maximumFractionDigits: 0 });

const initials = (actor: AuditEvent["actor"]) =>
  actor
    .split(" ")
    .map((word) => word[0])
    .join("")
    .slice(0, 2);

function StatusPill({ status }: { status: SimulationSession["status"] }) {
  const { tr } = useI18n();
  const labels: Record<SimulationSession["status"], string> = {
    ready: "Ready",
    active: "Call active",
    "awaiting-approval": "Human decision required",
    completed: "Completed",
    escalated: "Escalated",
    manual: "Manual mode"
  };
  return <span className={`status-pill status-${status}`}>{tr(labels[status])}</span>;
}

function Transcript({ lines }: { lines: TranscriptLine[] }) {
  const { t, tr, locale } = useI18n();
  if (!lines.length) {
    return (
      <div className="empty-state">
        <span className="empty-icon">◌</span>
        <strong>{t("Waiting for simulated audio")}</strong>
        <p>{t("Advance the scenario to stream the first caller turn.")}</p>
      </div>
    );
  }
  return (
    <div className="transcript-list" aria-live="polite">
      {lines.map((line) => (
        <article className={`transcript-line speaker-${line.speaker.toLowerCase().replace(" ", "-")}`} key={line.id}>
          <header>
            <strong>{tr(line.speaker)}</strong>
            <span>{String(line.atSeconds).padStart(2, "0")}s</span>
            <span className={line.confidence < 0.8 ? "confidence low" : "confidence"}>
              {formatPercent(line.confidence, locale)}
            </span>
          </header>
          <p>{line.original}</p>
          {line.translated && line.translated !== line.original && (
            <p className="translation">
              <span>{t("TRANSLATION")}{line.translationLanguage ? ` · ${tr(line.translationLanguage)}` : ""}</span>
              {line.translated}
            </p>
          )}
        </article>
      ))}
    </div>
  );
}

function Facts({ facts, busy, onConfirm }: {
  facts: Fact[];
  busy: boolean;
  onConfirm?: (key: string, value: string, review?: FactReview) => Promise<boolean>;
}) {
  const { t, tr, locale } = useI18n();
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [assertions, setAssertions] = useState<Record<string, "present" | "absent" | "uncertain">>({});
  const [reviewedSources, setReviewedSources] = useState<Record<string, string>>({});
  const resetReview = (key: string) => {
    setEdits(current => { const next = { ...current }; delete next[key]; return next; });
    setAssertions(current => { const next = { ...current }; delete next[key]; return next; });
    setReviewedSources(current => { const next = { ...current }; delete next[key]; return next; });
  };
  return (
    <div className="fact-grid">
      {facts.length ? (
        facts.map((fact) => (
          <article className={`fact-card fact-${fact.status}`} key={fact.key}>
            <div>
              <span className="eyebrow">{tr(fact.label)}</span>
              <strong>{fact.value}</strong>
            </div>
            {fact.evidenceText && <p className="muted">{fact.evidenceText}</p>}
            <div className="fact-meta">
              <span>{formatPercent(fact.confidence, locale)}</span>
              <span>{tr(fact.status)}</span>
              <span>{t("source")} {fact.sourceLineId}</span>
            </div>
            {!!fact.history?.length && <details>
              <summary>{t("Previous values")}</summary>
              {fact.history.map((item, index) => <p key={`${item.sourceLineId}-${index}`}>{item.value} · {tr(item.status)} · {item.sourceLineId}</p>)}
            </details>}
            {onConfirm && <label className="fact-review">
              <span>{t("Reviewed value")}</span>
              <input value={edits[fact.key] ?? fact.value} onChange={event => {
                setReviewedSources(current => ({ ...current, [fact.key]: current[fact.key] ?? fact.sourceLineId }));
                setEdits(current => ({ ...current, [fact.key]: event.target.value }));
              }} />
              {fact.assertion && <select aria-label={`${t("Finding assertion")}: ${tr(fact.label)}`}
                value={assertions[fact.key] ?? fact.assertion}
                onChange={event => {
                  const value = event.target.value;
                  if (value === "present" || value === "absent" || value === "uncertain") {
                    setReviewedSources(current => ({ ...current, [fact.key]: current[fact.key] ?? fact.sourceLineId }));
                    setAssertions(current => ({ ...current, [fact.key]: value }));
                  }
                }}>
                <option value="uncertain">{t("Uncertain meaning")}</option>
                <option value="present">{t("Reported present")}</option>
                <option value="absent">{t("Reported absent")}</option>
              </select>}
              {reviewedSources[fact.key] && reviewedSources[fact.key] !== fact.sourceLineId && <>
                <span>{t("The fact source changed. Reload this review before confirming.")}</span>
                <button className="ghost-button" type="button" onClick={() => resetReview(fact.key)}>{t("Reload latest fact")}</button>
              </>}
              <button className="secondary-button" type="button" disabled={busy || !(edits[fact.key] ?? fact.value).trim() ||
                (!!reviewedSources[fact.key] && reviewedSources[fact.key] !== fact.sourceLineId) ||
                (assertions[fact.key] ?? fact.assertion) === "uncertain" ||
                (fact.assertion === "uncertain" && (edits[fact.key] ?? fact.value) === fact.value)}
                onClick={() => {
                  const assertion = assertions[fact.key] ?? fact.assertion;
                  if (assertion === "uncertain") return;
                  void onConfirm(fact.key, edits[fact.key] ?? fact.value, {
                    assertion, expectedSourceLineId: reviewedSources[fact.key] ?? fact.sourceLineId
                  }).then(success => { if (success) resetReview(fact.key); });
                }}>{t("Confirm fact")}</button>
            </label>}
          </article>
        ))
      ) : (
        <p className="muted">{t("Structured facts will appear with source evidence.")}</p>
      )}
    </div>
  );
}

function GuidancePanel({ guidance }: { guidance: Guidance[] }) {
  const { t } = useI18n();
  return (
    <div className="guidance-list">
      {guidance.length ? (
        guidance.map((item) => (
          <article className="guidance-card" key={item.id}>
            <div className="guidance-number">{t("AI")}</div>
            <div>
              <span className="eyebrow">{item.mandatory ? t("Required next question") : t("Suggested question")}</span>
              <h4>{item.question}</h4>
              <p>{item.rationale}</p>
              <button className="citation-button" type="button">
                ↗ {item.citation} · {item.protocolVersion}
              </button>
              {item.approval && <small>{t("Reviewed by")} {item.approval.owner} · {item.approval.approvedAt}</small>}
              {!!item.sourceLineIds?.length && <small>{t("source")} {item.sourceLineIds.join(", ")}</small>}
            </div>
          </article>
        ))
      ) : (
        <p className="muted">{t("No protocol guidance at this step.")}</p>
      )}
    </div>
  );
}

function LocationPanel({ locations, busy, onVerify }: {
  locations: LocationCandidate[];
  busy: boolean;
  onVerify?: (id: string) => void;
}) {
  const { t, locale } = useI18n();
  return (
    <div className="location-list">
      {locations.length ? (
        locations.map((location) => (
          <article className="location-card" key={location.id}>
            <div className="map-pin">⌖</div>
            <div className="location-copy">
              <strong>{location.label}</strong>
              <span>{location.coordinates.join(", ")}</span>
              <span>{location.source}</span>
            </div>
            <div className="location-score">
              <strong>{formatPercent(location.confidence, locale)}</strong>
              <span>{location.verified ? t("Verified") : t("Needs verification")}</span>
              {onVerify && !location.verified && <button className="secondary-button" type="button" disabled={busy}
                onClick={() => onVerify(location.id)}>{t("Confirm this location")}</button>}
            </div>
          </article>
        ))
      ) : (
        <p className="muted">{t("No verified location yet. Resource proposals stay locked.")}</p>
      )}
    </div>
  );
}

function ResourcePanel({
  resources,
  canApprove,
  onApprove,
  onReject,
  busy
}: {
  resources: ResponseUnit[];
  canApprove: boolean;
  onApprove: (unitId: string, overrideReason?: string) => void;
  onReject: (reason: string) => Promise<boolean>;
  busy: boolean;
}) {
  const { t, tr, locale } = useI18n();
  const [reason, setReason] = useState("");
  return (
    <div className="resource-list">
      {resources.length ? (
        resources.map((unit) => (
          <article
            className={`resource-card ${unit.recommended ? "recommended" : ""} ${!unit.available ? "unavailable" : ""}`}
            key={unit.id}
          >
            <div className="unit-badge">{unit.type === "Ambulance" ? "✚" : "◆"}</div>
            <div className="unit-copy">
              <div>
                <strong>{unit.label}</strong>
                {unit.recommended && <span className="recommended-label">{t("RECOMMENDED")}</span>}
              </div>
              <span>{unit.capabilities.join(" · ")}</span>
              <p>{unit.reason}</p>
            </div>
            <div className="unit-eta">
              <strong>{unit.etaMinutes.toLocaleString(locale)} {t("min")}</strong>
              <span>{unit.distanceKm.toLocaleString(locale)} {t("km")}</span>
              {unit.available && unit.eligible !== false && canApprove && (
                <button
                  className="approve-button"
                  disabled={busy || (!unit.recommended && !reason.trim())}
                  onClick={() => onApprove(unit.id, unit.recommended ? undefined : reason)}
                  type="button"
                >{t("Approve unit")}</button>
              )}
            </div>
            {unit.exclusionReason && <p className="inline-warning">{unit.exclusionReason}</p>}
          </article>
        ))
      ) : (
        <p className="muted">{t("No eligible resource proposal is available.")}</p>
      )}
      {canApprove && <div className="review-checklist">
        <label><span>{t("Rejection or alternative-unit reason")}</span>
          <textarea value={reason} maxLength={500} onChange={event => setReason(event.target.value)} />
        </label>
        <button className="danger-button" type="button" disabled={busy || !reason.trim()}
          onClick={() => void onReject(reason).then(success => { if (success) setReason(""); })}>{t("Reject proposal and continue manually")}</button>
      </div>}
    </div>
  );
}

function AuditTimeline({ events }: { events: AuditEvent[] }) {
  const { locale } = useI18n();
  return (
    <div className="timeline">
      {[...events].reverse().map((event) => (
        <article className={`timeline-event event-${event.level}`} key={event.id}>
          <div className="actor-avatar">{initials(event.actor)}</div>
          <div>
            <header>
              <strong>{event.action}</strong>
              <time>{new Date(event.timestamp).toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time>
            </header>
            <span className="event-actor">{event.actor}</span>
            <p>{event.detail}</p>
            {event.evidence && <code>{event.evidence}</code>}
          </div>
        </article>
      ))}
    </div>
  );
}

function TranscriptionFallback({
  note,
  onNoteChange,
  onSubmit,
  onAction,
  busy,
  degraded = true
}: {
  note: string;
  onNoteChange: (value: string) => void;
  onSubmit: () => void;
  onAction: (action: "request-repeat" | "interpreter" | "text-channel") => void;
  busy: boolean;
  degraded?: boolean;
}) {
  const { t, tr, locale } = useI18n();
  return (
    <section className="fallback-panel" aria-label={t("Transcription fallback controls")}>
      <div className="fallback-heading">
        <div className="fallback-icon">!</div>
        <div>
          <span className="eyebrow">{t("Degraded transcription workflow")}</span>
          <h3>{t(degraded ? "AI transcript unavailable or below the safe confidence threshold" : "Operator fallback note")}</h3>
          <p>{t("The operator remains in control. Choose an approved recovery path and capture critical information manually.")}</p>
        </div>
      </div>
      <div className="fallback-actions">
        <button disabled={busy} onClick={() => onAction("request-repeat")} type="button">
          <b>01</b><span><strong>{t("Request repeat")}</strong><small>{t("Ask the caller to repeat critical facts slowly.")}</small></span>
        </button>
        <button disabled={busy} onClick={() => onAction("interpreter")} type="button">
          <b>02</b><span><strong>{t("Human interpreter")}</strong><small>{t("Escalate unsupported language or translation doubt.")}</small></span>
        </button>
        <button disabled={busy} onClick={() => onAction("text-channel")} type="button">
          <b>03</b><span><strong>{t("Alternative text")}</strong><small>{t("Capture location through an approved text channel.")}</small></span>
        </button>
      </div>
      <div className="manual-entry">
        <label htmlFor="manual-transcript">{t("Operator fallback note")}</label>
        <textarea
          id="manual-transcript"
          onChange={(event) => onNoteChange(event.target.value)}
          placeholder={t("Enter only confirmed caller information. The note is marked as operator-entered evidence.")}
          rows={2}
          value={note}
          maxLength={2000}
          disabled={busy}
        />
        <button className="secondary-button" disabled={busy || !degraded || !note.trim()} onClick={onSubmit} type="button">{t("Add audited note")}</button>
      </div>
      {!degraded && <p className="muted">{t("Enable manual mode before saving an operator note; its browser draft is retained meanwhile.")}</p>}
      <p className="muted">{t("Unsaved synthetic notes are plaintext browser drafts; clear only after server acknowledgement. Not secure offline storage.")}</p>
    </section>
  );
}

function OperatorWorkspace({
  scenarios,
  role,
  embedded = false,
  demoScenarioId,
  autoStart = false,
  showPane,
  onSessionChange,
  onFailure
}: {
  scenarios: ScenarioSummary[];
  role: HumanRole;
  embedded?: boolean;
  demoScenarioId?: string;
  autoStart?: boolean;
  /** The guided demo asking for a pane to be put in front of the person. Only a request made after this workspace was mounted counts. */
  showPane?: { pane: "assist" | "record"; tick: number };
  onSessionChange?: (session: SimulationSession | undefined) => void;
  /** Told when the call could not start or could not move on by itself: the guided demo then offers a recording. */
  onFailure?: (message: string) => void;
}) {
  const { t, tr, locale } = useI18n();
  const reportFailure = useRef(onFailure);
  reportFailure.current = onFailure;
  const [scenarioId, setScenarioId] = useState(demoScenarioId ?? scenarios[0]?.id ?? "");
  const [scenarioSearch, setScenarioSearch] = useState("");
  const [session, setSession] = useState<SimulationSession>();
  const [busy, setBusy] = useState(false);
  const [autoPlay, setAutoPlay] = useState(autoStart);
  const [error, setError] = useState<string>();
  const [activePane, setActivePane] = useState<"assist" | "record" | "audit">("assist");
  const [manualNote, setManualNote] = useState("");
  const [savedSessions, setSavedSessions] = useState<SessionSummary[]>([]);
  const [savedSessionId, setSavedSessionId] = useState("");
  const [liveListening, setLiveListening] = useState(false);
  const acceptedSession = useRef<SimulationSession | undefined>(undefined);
  // A call that starts again mounts a new workspace: it must open on its first pane, not on wherever the last one was left.
  const paneRequestSeen = useRef(showPane?.tick ?? 0);
  useEffect(() => {
    if (showPane && showPane.tick !== paneRequestSeen.current) {
      paneRequestSeen.current = showPane.tick;
      setActivePane(showPane.pane);
    }
  }, [showPane]);

  const selectedScenario = scenarios.find((scenario) => scenario.id === scenarioId);
  const visibleScenarios = scenarios
    .map((scenario, index) => ({ scenario, index }))
    .filter(({ scenario }) => [
      scenario.id, tr(scenario.title), tr(scenario.shortTitle), tr(scenario.description),
      tr(scenario.language), tr(scenario.kind), ...scenario.tags
    ].join(" ").toLocaleLowerCase().includes(scenarioSearch.trim().toLocaleLowerCase()));
  const roleProfile = getHumanRole(role);
  const shadow = session?.assistanceMode === "shadow";

  const applySession = useCallback(
    (next: SimulationSession | undefined) => {
      const previous = acceptedSession.current;
      if (next && previous?.id === next.id && (
        Date.parse(next.updatedAt) < Date.parse(previous.updatedAt) ||
        next.audit.length < previous.audit.length ||
        next.transcript.length < previous.transcript.length ||
        (next.record?.revision ?? 0) < (previous.record?.revision ?? 0)
      )) return;
      acceptedSession.current = next;
      setSession(next);
      onSessionChange?.(next);
      if (next) {
        const summary: SessionSummary = {
          id: next.id,
          scenarioId: next.scenarioId,
          createdAt: next.createdAt,
          updatedAt: next.updatedAt,
          status: next.status,
          transcriptLines: next.transcript.length
        };
        setSavedSessions((current) => [
          summary, ...current.filter((item) => item.id !== next.id)
        ].slice(0, 50));
        setSavedSessionId(next.id);
      }
    },
    [onSessionChange]
  );

  const perform = useCallback(
    async (operation: () => Promise<SimulationSession>, reportFailed = false) => {
      setBusy(true);
      setError(undefined);
      try {
        applySession(await operation());
        return true;
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : "Action failed.";
        setError(plainFailure(message));
        if (reportFailed) reportFailure.current?.(message);
        return false;
      } finally {
        setBusy(false);
      }
    },
    [applySession]
  );

  const start = useCallback(async () => {
    if (!scenarioId) return;
    setBusy(true);
    setError(undefined);
    try {
      const created = await api.createSession(scenarioId);
      const firstStep = await api.advance(created.id);
      applySession(firstStep);
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Unable to start scenario.";
      setError(plainFailure(message));
      reportFailure.current?.(message);
    } finally {
      setBusy(false);
    }
  }, [scenarioId, applySession]);

  // One automatic start per mounted workspace: a failed start is retried by the person (a new run), never by this effect re-running.
  const autoStarted = useRef(false);
  useEffect(() => {
    if (autoStart && !session && scenarioId && !autoStarted.current) {
      autoStarted.current = true;
      void start();
    }
  }, [autoStart, scenarioId, session, start]);

  useEffect(() => {
    if (
      !autoPlay ||
      !session ||
      busy ||
      ["awaiting-approval", "completed", "escalated", "manual"].includes(session.status)
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      void perform(() => api.advance(session.id), true);
    }, embedded ? 3600 : 1800);
    return () => window.clearTimeout(timer);
  }, [autoPlay, session, busy, perform, embedded]);

  const refreshSavedSessions = useCallback(async () => {
    setError(undefined);
    try {
      setSavedSessions(await api.sessions());
    } catch (caught) {
      setError(caught instanceof Error ? plainFailure(caught.message) : "Unable to load saved calls.");
    }
  }, []);

  useEffect(() => {
    if (!embedded) void refreshSavedSessions();
  }, [embedded, refreshSavedSessions]);

  useEffect(() => {
    try {
      setManualNote(session && session.assistanceMode !== "shadow" ? readManualDraft(session.id) : "");
    } catch (caught) {
      console.error("The pending synthetic operator note could not be restored.", caught);
      setError(caught instanceof Error ? caught.message : "The pending operator note could not be restored.");
    }
  }, [session?.id, session?.assistanceMode]);

  const editManualNote = (value: string) => {
    setManualNote(value);
    if (!session || session.assistanceMode === "shadow") return;
    try {
      saveManualDraft(session.id, value);
    } catch (caught) {
      console.error("The synthetic operator note could not be retained in browser storage.", caught);
      setError(caught instanceof Error ? caught.message : "The operator note could not be retained in browser storage.");
    }
  };

  const resumeSavedSession = () => {
    if (!savedSessionId) return;
    setAutoPlay(false);
    setManualNote("");
    void perform(async () => {
      const restored = await api.session(savedSessionId);
      setScenarioId(restored.scenarioId);
      return restored;
    });
  };

  const nextStep = () => session && perform(() => api.advance(session.id));
  const decisionEvidence = () =>
    session?.workflowMode === "live" && !session.callClosed ? session.audit.at(-1)?.id : undefined;
  const approve = (unitId: string, overrideReason?: string) =>
    session && perform(() => api.approveDispatch(session.id, unitId, role, overrideReason, decisionEvidence()));
  const approveRecord = async (review: RecordReview) =>
    session ? perform(() => api.approveRecord(session.id, review)) : false;
  const saveRecord = async (changes: Partial<Record<IncidentRecordField, string>>, revision: number) =>
    session ? perform(() => api.updateRecord(session.id, changes, role, revision)) : false;
  const confirmFact = async (key: string, value: string, review?: FactReview) =>
    session ? perform(() => api.confirmFact(session.id, key, value, role, review)) : false;
  const verifyLocation = (candidateId: string) =>
    session && perform(() => api.verifyLocation(session.id, candidateId, role));
  const reject = async (reason: string) =>
    session ? perform(() => api.rejectDispatch(session.id, reason, role, decisionEvidence())) : false;
  const reassess = async (note: string) =>
    session ? perform(() => api.reassessLiveCall(session.id, role, note)) : false;
  const reviewResponseUpdates = async (note: string, sourceLineId: string) =>
    session ? perform(() => api.reviewDispatchUpdates(session.id, role, note, sourceLineId)) : false;
  const reviewShadow = async (review: ShadowReviewInput) =>
    session ? perform(() => api.addShadowReview(session.id, role, review)) : false;
  const startLiveCall = async (assistanceMode: "demonstration" | "shadow") => {
    if (!scenarioId) throw new Error("Select a scenario before starting a live synthetic call.");
    setAutoPlay(false);
    setBusy(true);
    try {
      const created = await api.createSession(scenarioId, "live", assistanceMode);
      applySession(created);
      return created;
    } finally {
      setBusy(false);
    }
  };
  const toggleManual = () =>
    session && perform(() => api.setManual(session.id, !session.manualMode));
  const submitManualNote = async () => {
    if (!session || !manualNote.trim()) return;
    const note = manualNote;
    if (await perform(() => api.addManualTranscript(session.id, note))) {
      setManualNote("");
      try {
        clearManualDraft(session.id);
      } catch (caught) {
        console.error("The note was saved but its browser draft could not be cleared.", caught);
        setError("The note was saved but its browser draft could not be cleared.");
      }
    }
  };
  const fallbackAction = (
    action: "request-repeat" | "interpreter" | "text-channel"
  ) => session && perform(() => api.recordFallback(session.id, action));

  return (
    <div className={embedded ? "workspace embedded-workspace" : "workspace"}>
      {!embedded && (
        <aside className="scenario-rail">
          <div className="rail-title">
            <span className="eyebrow">{t("Synthetic scenario lab")}</span>
            <h2>{t("Synthetic example library")}</h2>
          </div>
          <label className="scenario-search">
            {t("Search synthetic examples")}
            <input
              type="search"
              value={scenarioSearch}
              onChange={event => setScenarioSearch(event.target.value)}
              placeholder={t("Search by title, language, or case ID")}
            />
          </label>
          <p className="scenario-count" role="status">
            {t("Showing {shown} of {total} synthetic examples", {
              shown: new Intl.NumberFormat(locale).format(visibleScenarios.length),
              total: new Intl.NumberFormat(locale).format(scenarios.length)
            })}
          </p>
          <p className="scenario-library-note">{t("Expanded cases and translations are exploratory and unvalidated, not part of the scored evaluation suite.")}</p>
          <div className="scenario-list">
            {visibleScenarios.map(({ scenario, index }) => (
              <button
                className={scenario.id === scenarioId ? "scenario-item active" : "scenario-item"}
                key={scenario.id}
                disabled={busy || liveListening || (session?.workflowMode === "live" && !session.callClosed)}
                onClick={() => {
                  setScenarioId(scenario.id);
                  applySession(undefined);
                  setAutoPlay(false);
                  setManualNote("");
                }}
                type="button"
              >
                <span className="scenario-index">{String(index + 1).padStart(2, "0")}</span>
                <span>
                  <strong>{tr(scenario.shortTitle)}</strong>
                  <small>{tr(scenario.language)} · {tr(scenario.kind)}{scenario.tags.includes("expanded-example") ? ` · ${t("Expanded example")}` : ""}</small>
                </span>
                <i className={`risk-dot risk-${scenario.risk}`} />
              </button>
            ))}
            {visibleScenarios.length === 0 && <p className="muted scenario-no-results">{t("No synthetic examples match this search.")}</p>}
          </div>
          <section className="saved-calls" aria-label={t("Saved synthetic calls")}>
            <h3>{t("Saved synthetic calls")}</h3>
            <p>{t("Latest 50 synthetic calls, including transcripts and decisions. Recording is optional and disabled by default.")}</p>
            <label>{t("Saved call")}<select
                value={savedSessionId}
                disabled={busy || liveListening || (session?.workflowMode === "live" && !session.callClosed)}
                onChange={(event) => setSavedSessionId(event.target.value)}
              >
                <option value="">{t("Choose a saved call")}</option>
                {savedSessions.map((saved) => (
                  <option key={saved.id} value={saved.id}>
                    {tr(scenarios.find((item) => item.id === saved.scenarioId)?.shortTitle ?? saved.scenarioId)}
                    {" - "}{new Date(saved.updatedAt).toLocaleString(locale)}
                    {" - "}{tr(saved.status)}
                  </option>
                ))}
              </select>
            </label>
            <button className="secondary-button" disabled={busy || liveListening || !savedSessionId || (session?.workflowMode === "live" && !session.callClosed)}
              onClick={resumeSavedSession} type="button">{t("Open saved call")}</button>
            <button className="ghost-button" disabled={busy}
              onClick={() => void refreshSavedSessions()} type="button">{t("Refresh saved calls")}</button>
          </section>
        </aside>
      )}

      <main className="operator-console">
        <header className="console-header">
          <div>
            <span className="eyebrow">{t("Call simulation · synthetic data")}</span>
            <h2>{selectedScenario ? tr(selectedScenario.title) : t("Select a scenario")}</h2>
            <p>{selectedScenario && tr(selectedScenario.description)}</p>
            <span className="role-perspective">{t("Viewing as")} <b>{tr(roleProfile.label)}</b> · {tr(roleProfile.organization)}
            </span>
          </div>
          <div className="console-actions">
            {session && <StatusPill status={session.status} />}
            {session && (
              <a className="ghost-button" href={`/api/sessions/${encodeURIComponent(session.id)}/export`}>{t("Export saved call")}</a>
            )}
            {!session ? (
              <button className="primary-button" disabled={busy} onClick={start} type="button">
                <span>▶</span> {t("Start simulation")}</button>
            ) : (
              <>
                {!shadow && <button
                  className={session.manualMode ? "danger-button" : "ghost-button"}
                  disabled={busy}
                  onClick={toggleManual}
                  type="button"
                >
                  {session.manualMode ? t("Resume AI assist") : t("Manual mode")}
                </button>}
                <button
                  className="ghost-button"
                  disabled={busy || session.workflowMode === "live" || ["completed", "escalated", "manual", "awaiting-approval"].includes(session.status)}
                  onClick={() => setAutoPlay((value) => !value)}
                  type="button"
                >
                  {autoPlay ? t("Pause") : t("Auto-run")}
                </button>
                <button
                  className="primary-button"
                  disabled={busy || session.workflowMode === "live" || ["completed", "escalated", "manual", "awaiting-approval"].includes(session.status)}
                  onClick={nextStep}
                  type="button"
                >{t("Next event →")}</button>
              </>
            )}
          </div>
        </header>

        {error && <div className="error-banner"><strong>{t("Action blocked:")}</strong> {tr(error)}</div>}
        {shadow && <div className="warning-banner">{t("Synthetic shadow evaluation: review-only outputs, no caller automation or simulated dispatch. This is not an operational ERICA integration.")}</div>}
        {session?.warning && <div className="warning-banner"><strong>{t("Safety intervention")}</strong>{session.warning}</div>}
        {session?.workflowMode === "live" && !session.callClosed && session.dispatchApproved &&
          <div className="warning-banner">{t("A simulated response was approved while the call remains open. No real unit was alerted.")}</div>}
        {session?.gaps?.some(gap => gap.id === "dispatch:review" && gap.status === "open") &&
          <div className="warning-banner" role="alert">{t("New evidence requires review of the simulated response in Audit trail.")}</div>}
        {!shadow && (session?.manualMode || session?.workflowMode === "live") && (
          <TranscriptionFallback
            degraded={!!session?.manualMode}
            note={manualNote}
            onNoteChange={editManualNote}
            onSubmit={submitManualNote}
            onAction={fallbackAction}
            busy={busy}
          />
        )}

        <div className="console-tabs">
          <button className={activePane === "assist" ? "active" : ""} onClick={() => setActivePane("assist")} type="button">{t("Live assist")}</button>
          <button className={activePane === "record" ? "active" : ""} onClick={() => setActivePane("record")} type="button">{t("Incident record")} {session?.record && <span>{session.record.completeness}%</span>}
          </button>
          <button className={activePane === "audit" ? "active" : ""} onClick={() => setActivePane("audit")} type="button">{t("Audit trail")} {session && <span>{session.audit.length}</span>}
          </button>
        </div>

        {embedded ? (
          <details className="panel lab-drawer" hidden={activePane !== "assist"}>
            <summary>{tr("Speech lab (engineering tools)")}</summary>
            <ContinuousSpeech disabled={busy} session={session} onStart={startLiveCall} onSessionChange={applySession} onListeningChange={setLiveListening} />
            {!shadow && <SpeechDemo disabled={liveListening} />}
          </details>
        ) : (
          <div className="continuous-speech-region" hidden={activePane !== "assist"}>
            <ContinuousSpeech disabled={busy} session={session} onStart={startLiveCall} onSessionChange={applySession} onListeningChange={setLiveListening} />
          </div>
        )}
        {activePane === "assist" && (
          <div className="assist-layout">
            {!shadow && !embedded && <SpeechDemo disabled={liveListening} />}
            <section className="panel transcript-panel">
              <div className="panel-heading">
                <div><span className="live-dot" /><h3>{t("Live transcript")}</h3></div>
                <span>{tr(session?.transcript.at(-1)?.language ?? "—")}</span>
              </div>
              <Transcript lines={session?.transcript ?? []} />
            </section>

            <div className="assist-stack">
              <section className="panel">
                <div className="panel-heading"><h3>{t("Structured facts")}</h3><span>{t("source-linked")}</span></div>
                <Facts key={session?.id ?? "no-call"} facts={session?.facts ?? []} busy={busy} onConfirm={!shadow && roleProfile.canApproveDispatch ? confirmFact : undefined} />
              </section>
              {!shadow && <section className="panel">
                <div className="panel-heading"><h3>{t("Protocol guidance")}</h3><span>{t("POC corpus · clinical approval required")}</span></div>
                {session?.protocolEvidence && <p className="inline-warning">{session.protocolEvidence.explanation}</p>}
                <GuidancePanel guidance={session?.guidance ?? []} />
              </section>}
            </div>

            {!shadow && <div className="full-width-stack">
              <FleetMap key={session?.id ?? "national-fleet"} session={session} />
              <section className="panel">
                <div className="panel-heading"><h3>{t("Location verification")}</h3><span>{t("dispatch prerequisite")}</span></div>
                <LocationPanel locations={session?.locations ?? []} busy={busy} onVerify={roleProfile.canApproveDispatch ? verifyLocation : undefined} />
              </section>
              <section className="panel" id="response-proposal" tabIndex={-1}>
                <div className="panel-heading">
                  <h3>{t("Response proposal")}</h3>
                  <span className="human-badge">{t("HUMAN APPROVAL REQUIRED")}</span>
                </div>
                {session?.workflowMode === "live" && !session.callClosed &&
                  <button type="button" className="ghost-button" disabled={busy}
                    onClick={() => void perform(() => api.session(session.id))}>{t("Refresh latest call evidence")}</button>}
                <ResourcePanel
                  resources={rankResponseUnits(session?.resources ?? [], session?.requiredCapabilities ?? selectedScenario?.requiredCapabilities ?? [])}
                  canApprove={
                    !!session && canDecideSimulatedResponse(session) && roleProfile.canApproveDispatch
                  }
                  onApprove={approve}
                  onReject={reject}
                  busy={busy}
                />
              </section>
            </div>}
          </div>
        )}

        {activePane === "record" && (
          <section className="panel pane-panel" id="record-pane" tabIndex={-1}>
            <div className="panel-heading"><h3>{t("Structured incident draft")}</h3><span>{t(shadow ? "evaluation-only draft" : "operator-owned record")}</span></div>
            <IncidentEditor record={session?.record} role={role} canEdit={!shadow && roleProfile.canApproveDispatch}
              liveOpen={session?.workflowMode === "live" && !session.callClosed} readOnlyEvaluation={shadow}
              onSave={saveRecord} onApprove={approveRecord} busy={busy} />
          </section>
        )}

        {activePane === "audit" && (
          <section className="panel pane-panel">
            <div className="panel-heading"><h3>{t("Persisted decision timeline")}</h3><span>{t("POC audit evidence")}</span></div>
            <AuditTimeline events={session?.audit ?? []} />
            {session && <CallEvidence key={session.id} session={session}
              onReassess={!shadow && roleProfile.canApproveDispatch ? reassess : undefined}
              onReviewResponse={!shadow && roleProfile.canApproveDispatch ? reviewResponseUpdates : undefined}
              onShadowReview={shadow && ["operator", "dispatcher", "supervisor", "quality", "language-specialist"].includes(role) ? reviewShadow : undefined}
              busy={busy} />}
          </section>
        )}
      </main>
    </div>
  );
}

function AssuranceView({ report }: { report?: EvaluationReport }) {
  const { t, tr, locale } = useI18n();
  const actors = [
    ["Caller", "Synthetic voice or scripted input"],
    ["Call Assist", "Transcribe, translate, extract"],
    ["Triage Guidance", "Retrieve and cite protocol"],
    ["Location", "Resolve and verify candidates"],
    ["Dispatch Proposal", "Rank eligible simulated units"],
    ["Human Operator", "Own every emergency decision"],
    ["Incident Record", "Draft, never silently finalize"]
  ];
  return (
    <main className="page-shell assurance-page">
      <header className="page-header">
        <div><span className="eyebrow">{t("Implementation evidence")}</span><h1>{t("Architecture & assurance")}</h1><p>{t("How the POC constrains probabilistic AI with deterministic policy and human authority.")}</p></div>
      </header>
      <section className="architecture-flow">
        {actors.map(([name, detail], index) => (
          <div className="architecture-node" key={name}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            <strong>{tr(name)}</strong>
            <small>{tr(detail)}</small>
            {index < actors.length - 1 && <i>→</i>}
          </div>
        ))}
      </section>
      <section className="assurance-grid">
        <article className="panel">
          <div className="panel-heading"><h3>{t("Implemented control evidence")}</h3><span>{t("policy as code")}</span></div>
          <div className="control-list">
            {report?.controls.map((control) => (
              <div className="control-row" key={control.id}>
                <span className={control.status === "pass" ? "control-pass" : "control-review"}>{control.status === "pass" ? "✓" : "!"}</span>
                <div><strong>{tr(control.name)}</strong><p>{tr(control.evidence)}</p><code>{control.id}</code></div>
              </div>
            ))}
          </div>
        </article>
        <article className="panel">
          <div className="panel-heading"><h3>{t("POC boundary")}</h3><span>{t("simulation mode")}</span></div>
          <ul className="boundary-list">
            <li><b>✓</b> {t("Synthetic calls, locations, units, and records only")}</li>
            <li><b>✓</b> {t("Human approval enforced by server-side code")}</li>
            <li><b>✓</b> {t("Versioned protocol citations and evidence")}</li>
            <li><b>✓</b> {t("Manual fallback and circuit-breaker behavior")}</li>
            <li><b>✓</b> {t("Language claims separated by evidence tier")}</li>
            <li><b>×</b> {t("No live telephony or dispatch execution")}</li>
            <li><b>×</b> {t("No autonomous medical disposition")}</li>
            <li><b>×</b> {t("Not certified for operational use")}</li>
          </ul>
        </article>
      </section>
    </main>
  );
}

function RoleLab({
  activeRole,
  onSimulate
}: {
  activeRole: HumanRole;
  onSimulate: (role: HumanRole) => void;
}) {
  const { t, tr, locale } = useI18n();
  return (
    <main className="page-shell role-lab-page">
      <header className="page-header">
        <div>
          <span className="eyebrow">{t("Whole-system simulation")}</span>
          <h1>{t("Actors & role simulator")}</h1>
          <p>{t("Enter every human perspective in the scenario, then observe the bounded AI actors that support—but never silently replace—them.")}</p>
        </div>
        <div className="role-count">
          <strong>{humanRoles.length + automatedActors.length}</strong>
          <span>{t("implemented actors")}</span>
          <small>{humanRoles.length} {t("human ·")} {automatedActors.length} {t("automated")}</small>
        </div>
      </header>

      <section className="role-journey">
        <div><span>01</span><strong>{t("Caller")}</strong><small>{t("Reports need")}</small></div>
        <i>→</i>
        <div><span>02</span><strong>{t("Call taker + AI")}</strong><small>{t("Understands and guides")}</small></div>
        <i>→</i>
        <div><span>03</span><strong>{t("Dispatcher")}</strong><small>{t("Human response decision")}</small></div>
        <i>→</i>
        <div><span>04</span><strong>{t("Hospital")}</strong><small>{t("Receives structured pre-alert")}</small></div>
        <i>→</i>
        <div><span>05</span><strong>{t("Assurance")}</strong><small>{t("Measures and governs")}</small></div>
      </section>

      <section className="role-section">
        <div className="role-section-heading">
          <div><span className="eyebrow">{t("Human authority")}</span><h2>{t("Simulate a stakeholder perspective")}</h2></div>
          <p>{t("The selected persona changes the default workspace and whether dispatch approval is available.")}</p>
        </div>
        <div className="human-role-grid">
          {humanRoles.map((role) => (
            <article className={role.id === activeRole ? "human-role-card active" : "human-role-card"} key={role.id}>
              <header>
                <span className="role-avatar">{role.initials}</span>
                <div><strong>{tr(role.label)}</strong><small>{tr(role.organization)}</small></div>
                {role.canApproveDispatch && <b className="authority-badge">{t("DECISION AUTHORITY")}</b>}
              </header>
              <p>{tr(role.summary)}</p>
              <div className="role-details">
                <div><span>{t("RESPONSIBILITIES")}</span>{role.responsibilities.slice(0, 3).map((item) => <small key={item}>• {tr(item)}</small>)}</div>
                <div><span>{t("POC ACCESS")}</span>{role.permissions.slice(0, 3).map((item) => <small key={item}>• {tr(item)}</small>)}</div>
              </div>
              <button onClick={() => onSimulate(role.id)} type="button">
                {role.id === activeRole ? t("Active perspective") : t("Simulate {role}", { role: tr(role.label) })} →
              </button>
            </article>
          ))}
        </div>
      </section>

      <section className="role-section automated-section">
        <div className="role-section-heading">
          <div><span className="eyebrow">{t("Bounded automation")}</span><h2>{t("Observe every AI actor")}</h2></div>
          <p>{t("Each automated actor has a narrow contract, typed output, and an explicit prohibition.")}</p>
        </div>
        <div className="automated-actor-grid">
          {automatedActors.map((actor, index) => (
            <article className="automated-actor-card" key={actor.actor}>
              <header><span>{String(index + 1).padStart(2, "0")}</span><strong>{tr(actor.actor)}</strong><i>{t("ACTIVE")}</i></header>
              <p>{tr(actor.summary)}</p>
              <div><b>{t("INPUTS")}</b><span>{actor.inputs.map(tr).join(" · ")}</span></div>
              <div><b>{t("OUTPUTS")}</b><span>{actor.outputs.map(tr).join(" · ")}</span></div>
              <footer><b>{t("BOUNDARY")}</b>{tr(actor.boundary)}</footer>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

/** A person's decision that has just reached the session: the guided demo then brings the city back into view to show what it set moving. */
const decisionLanded = (before: SimulationSession, after: SimulationSession): boolean =>
  (!before.dispatchApproved && after.dispatchApproved) ||
  (!before.dispatchRejected && after.dispatchRejected) ||
  (before.record?.status !== "approved" && after.record?.status === "approved");

function BusinessDemo({ scenarios, onSessionChange, apiProblem, onRetry }: {
  scenarios: ScenarioSummary[];
  onSessionChange: (session: SimulationSession | undefined) => void;
  /** Why the demo's own data could not be loaded, when it could not. The live call is out of reach then; the recording is not. */
  apiProblem?: string;
  /** Asks for that data again. Resolves true when it came. */
  onRetry?: () => Promise<boolean>;
}) {
  const { t, tr, locale } = useI18n();
  const reducedMotion = usePrefersReducedMotion();
  const [session, setSession] = useState<SimulationSession>();
  const [run, setRun] = useState(0);
  const [story, setStory] = useState<StoryId>("emergency");
  const [paneRequest, setPaneRequest] = useState<{ pane: "assist" | "record"; tick: number }>({ pane: "assist", tick: 0 });
  /** Why the live call could not start or go on, until it does. */
  const [failure, setFailure] = useState<string>();
  /** True while the city plays the recording of the real API in place of the live call. */
  const [playback, setPlayback] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [stillDown, setStillDown] = useState(false);
  /** The recording that is playing, once it has begun: the strip under the city follows it as it follows a live call. */
  const [recordedSession, setRecordedSession] = useState<SimulationSession>();
  /** Counts the presses of the offline button, so that pressing it again takes the recording back to its start. */
  const [recordedRun, setRecordedRun] = useState(0);
  const latestRun = useRef(0);
  latestRun.current = run;
  // `begin` is also called from an answer that arrives later: it must start the story that is chosen then, not the one chosen when it was asked.
  const storyRef = useRef(story);
  storyRef.current = story;
  // A workspace that was unmounted when the recording started may still be answered: its call is not the one on the stage.
  const playing = useRef(false);
  playing.current = playback;
  const lastSeen = useRef<SimulationSession | undefined>(undefined);
  const cityRef = useRef<HTMLElement>(null);
  const storyDefinition = storyById(story);
  const callOpen = session?.workflowMode === "live" && !session.callClosed;
  const offline = apiProblem !== undefined;
  const problem = failure ?? apiProblem;
  const behavior: ScrollBehavior = reducedMotion ? "auto" : "smooth";
  // The recording that stands in for a live call that fails is fetched now, while the network is there, not when it is needed.
  useEffect(() => {
    loadRecording().catch(() => undefined);
  }, []);
  const begin = (next: StoryId = storyRef.current) => {
    setStory(next);
    setSession(undefined);
    setFailure(undefined);
    setPlayback(false);
    lastSeen.current = undefined;
    onSessionChange(undefined);
    setRun((value) => value + 1);
  };
  // Without the API there is no live call to begin: ask for the data again, and begin when it has come.
  const retry = () => {
    setRetrying(true);
    setStillDown(false);
    void (onRetry?.() ?? Promise.resolve(false))
      .then((loaded) => { if (loaded) begin(); else setStillDown(true); })
      .finally(() => setRetrying(false));
  };
  // `focus` is for after a decision: the button that made it is gone from the page, and the keyboard would otherwise be left on nothing.
  const showCity = useCallback((focus = false) => {
    const frame = cityRef.current?.querySelector<HTMLElement>(".cty-frame");
    frame?.scrollIntoView?.({ behavior, block: "start" });
    if (focus) frame?.focus?.({ preventScroll: true });
  }, [behavior]);
  useEffect(() => {
    if (run) showCity();
  }, [run, showCity]);
  // A call that was asked for and never answered is a failure too, not a city that says "Starting the call…" for ever.
  const starting = run > 0 && !session && failure === undefined && !playback;
  useEffect(() => {
    if (!starting) return;
    const timer = window.setTimeout(() => setFailure("The server did not answer in time."), 10_000);
    return () => window.clearTimeout(timer);
  }, [starting, run]);
  // The notice that the live call failed, or that a recording is playing, sits above the city: bring it into view when it appears.
  useEffect(() => {
    if (problem !== undefined || playback) cityRef.current?.querySelector(".demo-failure")?.scrollIntoView?.({ behavior, block: "start" });
  }, [problem, playback, behavior]);
  /** Takes the presenter to where the person decides, and puts the keyboard there too. */
  const goTo = useCallback((id: string) => {
    const target = document.getElementById(id);
    target?.scrollIntoView?.({ behavior, block: "center" });
    target?.focus?.({ preventScroll: true });
  }, [behavior]);
  const decide = useCallback((decision: "dispatch" | "record") => {
    const target = decision === "dispatch" ? "response-proposal" : "record-pane";
    if (document.getElementById(target)) {
      goTo(target);
      return;
    }
    // The decision is made in a pane of the workspace that is not the one open (the presenter may have looked at another): open it, then take the presenter there.
    setPaneRequest(({ tick }) => ({ pane: decision === "dispatch" ? "assist" : "record", tick: tick + 1 }));
    window.setTimeout(() => goTo(target), 120);
  }, [goTo]);
  const followCall = (next: SimulationSession | undefined) => {
    // A call that was replaced while a request was still in flight must not move the city or the strip, nor one answered while a recording plays.
    if (latestRun.current !== run || playing.current) return;
    const before = lastSeen.current;
    lastSeen.current = next;
    if (next) setFailure(undefined);
    if (before && next && before.id === next.id && decisionLanded(before, next)) window.setTimeout(() => showCity(true), 250);
    setSession(next);
    onSessionChange(next);
  };
  const stages = [
    ["LISTEN", "Speech becomes a live, translated transcript"],
    ["UNDERSTAND", "Critical facts are structured with provenance"],
    ["GUIDE", "Approved protocols recommend the next question"],
    ["LOCATE", "The caller's location is verified"],
    ["PROPOSE", "Eligible resources are ranked—not dispatched"],
    ["DECIDE", "A human operator makes the final decision"],
    ["DOCUMENT", "The incident record is drafted and audited"]
  ];
  // The strip follows the call on the stage: the live one, or the recording that stands in for it.
  const stageStates = stageStatesOf(playback ? recordedSession : session, stages.length);
  return (
    <main className="demo-page">
      <header className={run ? "demo-hero compact" : "demo-hero"}>
        <div>
          <span className="eyebrow">{t("Guided business demonstration")}</span>
          <h1>{t("Every second back.")}<br /><em>{t("Every decision human.")}</em></h1>
          <p>{t("Watch one synthetic 112 call move through a safe, auditable AI-assisted workflow.")}</p>
          <StoryPicker value={story} disabled={callOpen} onPick={(next) => (run && !playback ? begin(next) : setStory(next))} />
        </div>
        <button className="demo-launch" disabled={callOpen || retrying} type="button"
          onClick={() => { if (offline) { setPlayback(true); setRecordedRun((value) => value + 1); } else begin(); }}>
          <span>▶</span>
          {offline ? tr("Play the recorded run") : run ? t("Replay the story") : t("Run the story")}
        </button>
      </header>
      <details className="panel business-context">
        <summary>{t("Customer context and value hypothesis")}</summary>
        <div className="panel-content">
          <p>{t("Case-study context: Finland's bilingual national 112 service handles about 2.7 million annual calls across six centres, with operator shortages and multilingual and alternative-channel challenges.")}</p>
          <p>{t("Why now: staffing pressure, changing emergency communications and high-risk AI conformity require early, human-led evaluation. These are supplied case-study assumptions, not independently verified agency findings.")}</p>
          <p>{t("Stakeholders: the agency Director-General is the executive sponsor; the Finnish Ministry of the Interior is the government stakeholder. Primary users are call takers and dispatch personnel. Affected callers include multilingual people and alternative-channel users.")}</p>
          <ul>
            <li>{t("Call Assist aims to reduce repeated entry through transcription, translation and sourced facts; critical meaning still requires human validation.")}</li>
            <li>{t("Triage Guidance aims to reduce protocol lookup effort with cited questions; clinical responsibility stays with the operator.")}</li>
            <li>{t("Non-Urgent Contact targets safe scripted deflection; uncertainty returns the accumulated context to a human.")}</li>
            <li>{t("Dispatch Proposal explains eligibility and alternatives for human resource selection, never autonomous dispatch.")}</li>
            <li>{t("Incident Record drafts documentation; reporting value depends on measured correction effort, factual accuracy and independent acceptance.")}</li>
          </ul>
          <p>{t("The 18-operator illustration assumes 2.7 million annual calls, 320 seconds per call, 15% lower handling time and 2,000 productive hours per FTE. It is not observed staffing capacity, measured savings or a hiring commitment.")}</p>
          <p>{t("All value targets remain unvalidated. Measure comparable time, safe-completion denominators, quality, exclusions and operator correction burden before claiming improvement.")}</p>
          {!offline && <p>{t("Available reproducible safety scenarios: {count}", { count: new Intl.NumberFormat(locale).format(scenarios.length) })}</p>}
        </div>
      </details>
      <section className="demo-city" ref={cityRef} aria-label={tr("Northstar City")}>
        {problem !== undefined && !playback && (
          <div className="demo-failure" role="alert">
            <div>
              <strong>{tr(offline ? "The demo cannot reach its API" : session ? "The live call was interrupted" : "The live call could not start")}</strong>
              <span>{tr(plainFailure(problem))}</span>
              <small>{tr(offline ? "Nothing was started. A recording of the real API can be played instead."
                : session ? "The city shows the last state it received. The demo keeps asking for the next step."
                  : "Nothing was recorded. The agents are standing by.")}</small>
              {offline && stillDown && <small>{tr("The API still does not answer.")}</small>}
            </div>
            <div className="demo-failure-actions">
              <button className="secondary-button" type="button" disabled={retrying} onClick={() => (offline ? retry() : begin())}>{tr(offline ? "Try again" : "Try the call again")}</button>
              <button className="primary-button" type="button" onClick={() => setPlayback(true)}>{tr("Play the recorded run")}</button>
            </div>
          </div>
        )}
        {playback ? (
          <>
            <div className="demo-failure recorded" role="status">
              <div>
                <strong>{tr("Playing a recording of the real API")}</strong>
                <span>{tr("This is not a live call. The live demo needs the API and its database.")}</span>
                {stillDown && <small>{tr("The API still does not answer.")}</small>}
              </div>
              <div className="demo-failure-actions">
                <button className="secondary-button" type="button" disabled={retrying} onClick={() => (offline ? retry() : begin())}>{tr("Back to the live call")}</button>
              </div>
            </div>
            <RecordedCity key={`${story}:${recordedRun}`} story={story} onSession={setRecordedSession} />
          </>
        ) : (
          <CityPanel session={session} onDecide={decide} onStart={run || callOpen || offline ? undefined : () => begin()} starting={starting} unreachable={offline} />
        )}
      </section>
      <section className="demo-stage-strip">
        {stages.map(([name, detail], index) => {
          const state = stageStates[index];
          // A stage that does not run is marked with a dash instead of a number, and says why.
          const notRun = state === "skipped" || state === "stopped";
          return (
            <div className={state === "pending" ? "" : state} key={name}>
              <span aria-hidden={notRun || undefined}>{state === "complete" ? "✓" : notRun ? "–" : index + 1}</span>
              <strong>{tr(name)}</strong>
              <small>{tr(state === "skipped" ? "Not needed on this call" : state === "stopped" ? "Stopped: a person has the call" : detail)}</small>
            </div>
          );
        })}
      </section>
      <section className="demo-workspace">
        {run && !playback ? (
          <OperatorWorkspace
            key={run}
            scenarios={scenarios}
            role="operator"
            embedded
            demoScenarioId={storyDefinition.scenarioId}
            autoStart
            showPane={paneRequest}
            onSessionChange={followCall}
            onFailure={(message) => { if (latestRun.current === run && !playing.current) setFailure(message); }}
          />
        ) : (
          <div className="demo-placeholder">
            <div className="pulse-rings"><span /><span /><span /><b>112</b></div>
            <h2>{t("A complete call in under one minute")}</h2>
            <p>{t("The demo uses the same functional API, agents, policy gates, and audit engine as the operator workspace.")}</p>
          </div>
        )}
      </section>
      <section className="demo-value-ribbon">
        <div><strong>15%</strong><span>{t("handling-time target — unvalidated")}</span></div>
        <div><strong>30%</strong><span>{t("safe non-urgent deflection target — unvalidated")}</span></div>
        <div><strong>60%</strong><span>{t("reporting-effort target — unvalidated")}</span></div>
        <div><strong>{t("Human")}</strong><span>{t("dispatch approval required")}</span></div>
      </section>
    </main>
  );
}

export function DemoApplication() {
  const { t, tr, language, setLanguage, storageWarning } = useI18n();
  const [view, setView] = useState<View>("showcase");
  const [activeRole, setActiveRole] = useState<HumanRole>("operator");
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [report, setReport] = useState<EvaluationReport>();
  const [executiveReport, setExecutiveReport] = useState<ExecutiveReport>();
  const [loadingError, setLoadingError] = useState<string>();
  const [liveCallOpen, setLiveCallOpen] = useState(false);
  const trackCall = useCallback((session: SimulationSession | undefined) => {
    setLiveCallOpen(session?.workflowMode === "live" && !session.callClosed);
  }, []);
  const activeRoleProfile = getHumanRole(activeRole);

  const simulateRole = (role: HumanRole) => {
    const profile = getHumanRole(role);
    setActiveRole(role);
    setView(profile.defaultView);
  };

  /** Loads what the views need. The business demo does not wait for it to succeed: it can play its recording without it. */
  const load = useCallback(async (): Promise<boolean> => {
    try {
      const [scenarioData, evaluation, executive] = await Promise.all([api.scenarios(), api.evaluation(), api.executiveReport()]);
      setScenarios(scenarioData);
      setReport(evaluation);
      setExecutiveReport(executive);
      setLoadingError(undefined);
      return true;
    } catch (error: unknown) {
      setLoadingError(error instanceof Error ? error.message : "Unable to load the POC.");
      return false;
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const navigation = useMemo(
    () => [
      ["showcase", "★", "Ministry showcase"],
      ["demo", "▶", "Business demo"],
      ["executive", "▥", "Executive"],
      ["evaluation", "◎", "Evaluation"],
      ["assurance", "◇", "Assurance"],
      ["operations", "◫", "Scenario lab"],
      ["roles", "◉", "Roles"]
    ] as const,
    []
  );

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" disabled={liveCallOpen} onClick={() => setView("showcase")} type="button">
          <span className="brand-mark">N</span>
          <span><strong>NORTHSTAR 112</strong><small>{t("AI OPERATIONS POC")}</small></span>
        </button>
        <ModeSwitch disabled={liveCallOpen} />
        <nav aria-label={t("Primary navigation")}>
          {navigation.map(([id, icon, label]) => (
            <button className={view === id ? "active" : ""} data-view={id} disabled={liveCallOpen} key={id} onClick={() => setView(id)} type="button">
              <span>{icon}</span>{tr(label)}
            </button>
          ))}
        </nav>
        <label className="language-switcher">
          <span>{t("Interface language")}</span>
          <select value={language} onChange={(event) => setLanguage(event.target.value)}>
            {interfaceLanguages.map(item => (
              <option key={item.id} value={item.id} lang={item.id}>{item.name}</option>
            ))}
          </select>
        </label>
        <ThemeSwitcher />
        <div className="environment-badge">
          <span /> {t("SIMULATION · SYNTHETIC DATA")}</div>
        <label className="role-switcher">
          <span className="role-switcher-avatar">{activeRoleProfile.initials}</span>
          <span className="role-switcher-copy">
            <small>{t("SIMULATED ROLE")}</small>
            <select
              aria-label={t("Simulated role")}
              onChange={(event) => simulateRole(event.target.value as HumanRole)}
              value={activeRole}
              disabled={liveCallOpen}
            >
              {humanRoles.map((role) => (
                <option key={role.id} value={role.id}>{tr(role.label)}</option>
              ))}
            </select>
          </span>
        </label>
      </header>
      <p className="locale-notice">{t("Source evidence stays in its recorded language. UI translations are for demonstration, not clinically validated.")}</p>
      {liveCallOpen && <p className="locale-notice">{t("End the live call and save pending evidence before switching workspace or role.")}</p>}
      {storageWarning && <p className="warning-banner" role="status">{t("Language preference could not be saved in this browser.")}</p>}

      {view === "showcase" ? <Showcase /> : view === "demo" && (scenarios.length > 0 || loadingError !== undefined) ? (
        <BusinessDemo scenarios={scenarios} apiProblem={loadingError} onRetry={load} onSessionChange={trackCall} />
      ) : loadingError ? (
        <div className="fatal-error"><h1>{t("POC service unavailable")}</h1><p>{tr(plainFailure(loadingError))}</p></div>
      ) : !scenarios.length ? (
        <div className="loading-state">{t("Initializing secure simulation environment…")}</div>
      ) : (
        <>
          {view === "operations" && <OperatorWorkspace scenarios={scenarios} role={activeRole} onSessionChange={trackCall} />}
          {view === "executive" && <ExecutiveDashboard report={executiveReport} />}
          {view === "evaluation" && <EvaluationDashboard report={report} />}
          {view === "assurance" && <AssuranceView report={report} />}
          {view === "roles" && <RoleLab activeRole={activeRole} onSimulate={simulateRole} />}
        </>
      )}
    </div>
  );
}
