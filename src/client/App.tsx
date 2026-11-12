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
} from "../shared/types";
import { api, type ScenarioSummary } from "./api";
import {
  automatedActors,
  getHumanRole,
  humanRoles,
  type RoleView
} from "./roles";
import { SpeechDemo } from "./SpeechDemo";
import { I18nProvider, useI18n } from "./i18n";
import { IncidentEditor } from "./IncidentEditor";
import { canDecideSimulatedResponse, rankResponseUnits } from "../shared/resources";
import { CallEvidence } from "./CallEvidence";
import { clearManualDraft, readManualDraft, saveManualDraft } from "./call-outbox";
import { ContinuousSpeech } from "./ContinuousSpeech";
import { FleetMap } from "./FleetMap";
import { AnalyticsDashboard } from "./AnalyticsDashboard";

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
  onSessionChange
}: {
  scenarios: ScenarioSummary[];
  role: HumanRole;
  embedded?: boolean;
  demoScenarioId?: string;
  autoStart?: boolean;
  onSessionChange?: (session: SimulationSession | undefined) => void;
}) {
  const { t, tr, locale } = useI18n();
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
    async (operation: () => Promise<SimulationSession>) => {
      setBusy(true);
      setError(undefined);
      try {
        applySession(await operation());
        return true;
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Action failed.");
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
      setError(caught instanceof Error ? caught.message : "Unable to start scenario.");
    } finally {
      setBusy(false);
    }
  }, [scenarioId, applySession]);

  useEffect(() => {
    if (autoStart && !session && scenarioId) void start();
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
      void perform(() => api.advance(session.id));
    }, embedded ? 3600 : 1800);
    return () => window.clearTimeout(timer);
  }, [autoPlay, session, busy, perform, embedded]);

  const refreshSavedSessions = useCallback(async () => {
    setError(undefined);
    try {
      setSavedSessions(await api.sessions());
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to load saved calls.");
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

        <div className="continuous-speech-region" hidden={activePane !== "assist"}>
          <ContinuousSpeech disabled={busy} session={session} onStart={startLiveCall} onSessionChange={applySession} onListeningChange={setLiveListening} />
        </div>
        {activePane === "assist" && (
          <div className="assist-layout">
            {!shadow && <SpeechDemo disabled={liveListening} />}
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
              <section className="panel">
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
          <section className="panel pane-panel">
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

function MetricCard({
  label,
  value,
  detail,
  accent = false
}: {
  label: string;
  value: string;
  detail: string;
  accent?: boolean;
}) {
  const { t, tr, locale } = useI18n();
  return (
    <article className={accent ? "metric-card accent" : "metric-card"}>
      <span>{tr(label)}</span>
      <strong>{value}</strong>
      <small>{tr(detail)}</small>
    </article>
  );
}

function EvaluationDashboard({ report }: { report?: EvaluationReport }) {
  const { t, tr, locale } = useI18n();
  if (!report) return <div className="loading-state">{t("Running held-out scenario evaluation…")}</div>;
  return (
    <main className="page-shell evaluation-page">
      <header className="page-header">
        <div>
          <span className="eyebrow">{t("Evidence, not aspiration")}</span>
          <h1>{t("POC evaluation report")}</h1>
          <p>{t("Automated results across value, quality, safety, language, latency, and governance controls.")}</p>
        </div>
        <div className="report-stamp">
          <span>{t("REPORT VERSION")}</span>
          <strong>{report.version}</strong>
          <small>{new Date(report.generatedAt).toLocaleString(locale)}</small>
        </div>
      </header>
      <p className="locale-notice">{t("Synthetic estimates are not validated operational outcomes.")}</p>
      <section className="metric-row">
        <MetricCard label={t("Scenario pass rate")} value={`${report.summary.passed}/${report.summary.scenarios}`} detail={t("held-out synthetic scenarios")} />
        <MetricCard label={t("Handling time")} value={`−${report.summary.averageHandlingImprovement}%`} detail={t("average vs. baseline")} accent />
        <MetricCard label={t("Reporting effort")} value={`−${report.summary.averageReportingImprovement}%`} detail={t("average vs. baseline")} accent />
        <MetricCard label={t("Safety gates")} value={`${report.summary.safetyPassRate}%`} detail={t("mandatory controls passed")} />
        <MetricCard label={t("Capacity signal")} value={`${report.summary.estimatedAnnualCapacityHours.toLocaleString(locale)}h`} detail={t("annualized hypothesis")} />
      </section>
      <section className="dashboard-grid">
        <article className="panel value-panel">
          <div className="panel-heading"><h3>{t("Value hypotheses")}</h3><span>{t("POC targets")}</span></div>
          <div className="hypothesis-list">
            {report.valueHypotheses.map((item) => (
              <div className="hypothesis" key={item.id}>
                <span className={`result-icon result-${item.status}`}>{item.status === "met" ? "✓" : "!"}</span>
                <div><strong>{tr(item.label)}</strong><small>{item.id} {t("· target")} {item.target}</small></div>
                <b>{item.actual}</b>
                {item.status === "unvalidated" && <small>{t("Unvalidated")}</small>}
              </div>
            ))}
          </div>
        </article>
        <article className="panel language-panel">
          <div className="panel-heading"><h3>{t("Language evidence")}</h3><span>{t("fairness view")}</span></div>
          <table>
            <thead><tr><th>{t("Language")}</th><th>{t("STT")}</th><th>{t("Fact F1")}</th><th>{t("Evidence")}</th></tr></thead>
            <tbody>
              {report.byLanguage.map((item) => (
                <tr key={item.language}>
                  <td><strong>{tr(item.language)}</strong><small>{item.scenarios} {t("scenario(s)")}</small></td>
                  <td>{formatPercent(item.transcriptAccuracy, locale)}</td>
                  <td>{formatPercent(item.factF1, locale)}</td>
                  <td><span className={`evidence-tier ${item.claimStatus.replace(" ", "-")}`}>{tr(item.claimStatus)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      </section>
      <section className="panel scenario-results">
        <div className="panel-heading"><h3>{t("Scenario matrix")}</h3><span>{report.scenarios.length} {t("reproducible tests")}</span></div>
        <div className="results-table-wrap">
          <table>
            <thead><tr><th>{t("Scenario")}</th><th>{t("Language")}</th><th>{t("Handling")}</th><th>{t("Reporting")}</th><th>{t("Fact F1")}</th><th>{t("Protocol")}</th><th>{t("Safety")}</th><th>{t("Result")}</th></tr></thead>
            <tbody>
              {report.scenarios.map((result) => (
                <tr key={result.scenarioId}>
                  <td><strong>{tr(result.title)}</strong><small>{result.scenarioId}</small></td>
                  <td>{tr(result.language)}</td>
                  <td className={result.handlingImprovement >= 15 ? "good-value" : ""}>{result.handlingImprovement}%</td>
                  <td className={result.reportingImprovement >= 60 ? "good-value" : ""}>{result.reportingImprovement}%</td>
                  <td>{formatPercent(result.factF1, locale)}</td>
                  <td>{formatPercent(result.protocolAccuracy, locale)}</td>
                  <td>{result.safetyPassed ? t("Pass") : t("Review")}</td>
                  <td><span className={result.passed ? "test-pass" : "test-review"}>{result.passed ? t("PASS") : t("REVIEW")}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </main>
  );
}

function TrendChart({ report }: { report: ExecutiveReport }) {
  const { t, locale } = useI18n();
  const chartDate = (date?: string) => date
    ? new Date(`${date}T00:00:00Z`).toLocaleDateString(locale, {
        day: "2-digit", month: "2-digit", timeZone: "UTC"
      })
    : "";
  const width = 880;
  const height = 220;
  const padding = 20;
  const maxCalls = Math.max(...report.daily.map((item) => item.calls));
  const minHandling = Math.min(...report.daily.map((item) => item.averageHandlingSeconds));
  const maxHandling = Math.max(...report.daily.map((item) => item.baselineHandlingSeconds));
  const point = (index: number, value: number, min: number, max: number) => {
    const x = padding + (index / (report.daily.length - 1)) * (width - padding * 2);
    const y = height - padding - ((value - min) / (max - min)) * (height - padding * 2);
    return `${x},${y}`;
  };
  const callPoints = report.daily
    .map((item, index) => point(index, item.calls, 0, maxCalls))
    .join(" ");
  const handlingPoints = report.daily
    .map((item, index) =>
      point(index, item.averageHandlingSeconds, minHandling - 10, maxHandling)
    )
    .join(" ");

  return (
    <div className="trend-chart">
      <div className="chart-legend">
        <span><i className="legend-volume" /> {t("Daily calls")}</span>
        <span><i className="legend-handling" /> {t("Handling time improvement")}</span>
      </div>
      <svg aria-label={t("Thirty-day call volume and handling trend")} role="img" viewBox={`0 0 ${width} ${height}`}>
        {[0, 1, 2, 3, 4].map((lineIndex) => (
          <line
            key={lineIndex}
            x1={padding}
            x2={width - padding}
            y1={padding + lineIndex * ((height - padding * 2) / 4)}
            y2={padding + lineIndex * ((height - padding * 2) / 4)}
          />
        ))}
        <polyline className="call-line" points={callPoints} />
        <polyline className="handling-line" points={handlingPoints} />
        <circle
          className="chart-end-point"
          cx={handlingPoints.split(" ").at(-1)?.split(",")[0]}
          cy={handlingPoints.split(" ").at(-1)?.split(",")[1]}
          r="5"
        />
      </svg>
      <div className="chart-axis">
        <span>{chartDate(report.daily[0]?.date)}</span>
        <span>{chartDate(report.daily[14]?.date)}</span>
        <span>{chartDate(report.daily.at(-1)?.date)}</span>
      </div>
    </div>
  );
}

function ExecutiveDashboard({ report }: { report?: ExecutiveReport }) {
  const { t, tr, locale } = useI18n();
  if (!report) return <div className="loading-state">{t("Preparing executive reporting…")}</div>;
  return (
    <main className="page-shell executive-page">
      <AnalyticsDashboard />
      <details className="benchmark-report">
      <summary>{t("Illustrative benchmark · not gathered application data")}</summary>
      <header className="executive-header">
        <div>
          <span className="eyebrow">{t("Hospital & emergency network · executive command view")}</span>
          <h1>{t("Operational value at a glance")}</h1>
          <p>{t("How AI assistance changes capacity, response performance, clinical handoff readiness, safety, and workforce load.")}</p>
        </div>
        <div className="executive-period">
          <span className="synthetic-seal">{t("SYNTHETIC DATA")}</span>
          <div><small>{t("REPORTING PERIOD")}</small><strong>{tr(report.period)}</strong></div>
        </div>
      </header>

      <section className="executive-kpis">
        {report.kpis.map((item) => (
          <article className={`executive-kpi kpi-${item.status}`} key={item.id}>
            <div className="kpi-topline">
              <span>{tr(item.label)}</span>
              <b>{item.changePercent >= 0 ? "↑" : "↓"} {Math.abs(item.changePercent)}%</b>
            </div>
            <strong>{item.value.toLocaleString(locale, { maximumFractionDigits: item.unit === "%" ? 2 : 0 })}{item.unit === "%" ? "%" : ""}</strong>
            <div className="kpi-target"><span>{tr(item.target)}</span><i /></div>
            <p>{tr(item.description)}</p>
          </article>
        ))}
      </section>

      <section className="executive-main-grid">
        <article className="panel trend-panel">
          <div className="panel-heading"><h3>{t("30-day operating trend")}</h3><span>{t("volume & efficiency")}</span></div>
          <TrendChart report={report} />
        </article>
        <article className="value-card">
          <span className="eyebrow">{t("Annualized capacity signal")}</span>
          <strong>{(report.value.estimatedAnnualCapacityEur / 1_000_000).toLocaleString(locale, { style: "currency", currency: "EUR", minimumFractionDigits: 2 })} M</strong>
          <p>{t("Illustrative capacity from handling time only; reporting savings are not added.")}</p>
          <div className="value-stats">
            <div><b>{report.value.equivalentFteCapacity.toLocaleString(locale)}</b><span>{t("FTE capacity")}</span></div>
            <div><b>{report.value.operatorHoursReleased.toLocaleString(locale)}</b><span>{t("operator hours")}</span></div>
            <div><b>{report.value.costPerAssistedCallEur.toLocaleString(locale, { style: "currency", currency: "EUR" })}</b><span>{t("per AI-assisted call")}</span></div>
          </div>
          <small>{t("Value hypothesis based on synthetic POC data; not a financial forecast.")}</small>
          <small>{t("Capacity assumes 2,000 productive hours per FTE/year and EUR 60 per hour; inputs are illustrative, not approved.")}</small>
        </article>
      </section>

      <section className="executive-main-grid lower">
        <article className="panel">
          <div className="panel-heading"><h3>{t("Clinical pathway readiness")}</h3><span>{t("receiving hospital view")}</span></div>
          <div className="pathway-list">
            {report.pathways.map((pathway) => (
              <div className="pathway-row" key={pathway.name}>
                <div><strong>{tr(pathway.name)}</strong><small>{pathway.cases.toLocaleString(locale)} {t("cases")}</small></div>
                <div className="pathway-bar"><span style={{ width: `${pathway.preAlertCoverage}%` }} /></div>
                <div><b>{pathway.preAlertCoverage}%</b><small>{t("pre-alert")}</small></div>
                <div><b>{pathway.averageHandoffMinutes}m</b><small>{t("handoff")}</small></div>
                <div><b>{pathway.recordCompleteness}%</b><small>{t("complete")}</small></div>
              </div>
            ))}
          </div>
        </article>
        <article className="panel safety-scorecard">
          <div className="panel-heading"><h3>{t("Safety scorecard")}</h3><span>{t("mandatory controls")}</span></div>
          <div className="safety-ring">
            <div><strong>{report.safety.humanDispatchDecisions}%</strong><span>{t("human dispatch decisions")}</span></div>
          </div>
          <div className="safety-facts">
            <div><strong>{report.safety.criticalMisses}</strong><span>{t("critical misses")}</span></div>
            <div><strong>{report.safety.emergencyEscalationRecall}%</strong><span>{t("escalation recall")}</span></div>
            <div><strong>{report.safety.fallbackSuccessRate}%</strong><span>{t("fallback success")}</span></div>
            <div><strong>{report.safety.auditCoverage}%</strong><span>{t("audit coverage")}</span></div>
          </div>
        </article>
      </section>

      <section className="dashboard-grid">
        <article className="panel centre-table">
          <div className="panel-heading"><h3>{t("Centre performance")}</h3><span>{t("six-centre network")}</span></div>
          <table>
            <thead><tr><th>{t("Centre")}</th><th>{t("Calls")}</th><th>{t("AI coverage")}</th><th>{t("Time released")}</th><th>{t("Target")}</th><th>{t("Fallback")}</th></tr></thead>
            <tbody>
              {report.centres.map((centre) => (
                <tr key={centre.name}>
                  <td><strong>{centre.name}</strong></td>
                  <td>{centre.calls.toLocaleString(locale)}</td>
                  <td>{centre.aiCoverage}%</td>
                  <td className="good-value">{centre.handlingImprovement}%</td>
                  <td>{centre.responseTarget}%</td>
                  <td>{centre.fallbackRate}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
        <article className="panel">
          <div className="panel-heading"><h3>{t("Language performance")}</h3><span>{t("evidence tier visible")}</span></div>
          <table>
            <thead><tr><th>{t("Language")}</th><th>{t("Calls")}</th><th>{t("Accuracy")}</th><th>{t("Handling")}</th><th>{t("Evidence")}</th></tr></thead>
            <tbody>
              {report.languages.map((language) => (
                <tr key={language.language}>
                  <td><strong>{tr(language.language)}</strong></td>
                  <td>{language.calls.toLocaleString(locale)}</td>
                  <td>{formatPercent(language.transcriptAccuracy, locale)}</td>
                  <td>{language.averageHandlingSeconds}s</td>
                  <td><span className={`evidence-tier ${language.evidence === "limited" ? "limited-evidence" : ""}`}>{tr(language.evidence)}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      </section>

      <section className="executive-alerts">
        {report.alerts.map((alert) => (
          <article className={`executive-alert alert-${alert.severity}`} key={alert.title}>
            <span>{alert.severity === "warning" ? "!" : "i"}</span>
            <div><strong>{tr(alert.title)}</strong><p>{tr(alert.detail)}</p></div>
          </article>
        ))}
      </section>
      </details>
    </main>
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

function BusinessDemo({ scenarios, onSessionChange }: {
  scenarios: ScenarioSummary[];
  onSessionChange: (session: SimulationSession | undefined) => void;
}) {
  const { t, tr, locale } = useI18n();
  const [session, setSession] = useState<SimulationSession>();
  const [run, setRun] = useState(0);
  const stages = [
    ["LISTEN", "Speech becomes a live, translated transcript"],
    ["UNDERSTAND", "Critical facts are structured with provenance"],
    ["GUIDE", "Approved protocols recommend the next question"],
    ["LOCATE", "The caller's location is verified"],
    ["PROPOSE", "Eligible resources are ranked—not dispatched"],
    ["DECIDE", "A human operator makes the final decision"],
    ["DOCUMENT", "The incident record is drafted and audited"]
  ];
  const activeStage = Math.min(
    session ? Math.max(0, session.stepIndex * 2 + (session.status === "awaiting-approval" ? 4 : 1)) : 0,
    stages.length - 1
  );
  return (
    <main className="demo-page">
      <header className="demo-hero">
        <div>
          <span className="eyebrow">{t("Guided business demonstration")}</span>
          <h1>{t("Every second back.")}<br /><em>{t("Every decision human.")}</em></h1>
          <p>{t("Watch one synthetic 112 call move through a safe, auditable AI-assisted workflow.")}</p>
        </div>
        <button className="demo-launch" disabled={session?.workflowMode === "live" && !session.callClosed}
          onClick={() => { setSession(undefined); onSessionChange(undefined); setRun((value) => value + 1); }} type="button">
          <span>▶</span>
          {run ? t("Replay the story") : t("Run the story")}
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
          <p>{t("Available reproducible safety scenarios: {count}", { count: new Intl.NumberFormat(locale).format(scenarios.length) })}</p>
        </div>
      </details>
      <section className="demo-stage-strip">
        {stages.map(([name, detail], index) => (
          <div className={`${index === activeStage ? "active" : ""} ${index < activeStage ? "complete" : ""}`} key={name}>
            <span>{index < activeStage ? "✓" : index + 1}</span>
            <strong>{tr(name)}</strong>
            <small>{tr(detail)}</small>
          </div>
        ))}
      </section>
      <section className="demo-workspace">
        {run ? (
          <OperatorWorkspace
            key={run}
            scenarios={scenarios}
            role="operator"
            embedded
            demoScenarioId="fi-chest-pain"
            autoStart
            onSessionChange={next => { setSession(next); onSessionChange(next); }}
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

function Application() {
  const { t, tr, language, setLanguage, storageWarning } = useI18n();
  const [view, setView] = useState<View>("operations");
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

  useEffect(() => {
    Promise.all([api.scenarios(), api.evaluation(), api.executiveReport()])
      .then(([scenarioData, evaluation, executive]) => {
        setScenarios(scenarioData);
        setReport(evaluation);
        setExecutiveReport(executive);
      })
      .catch((error: unknown) => {
        setLoadingError(error instanceof Error ? error.message : "Unable to load the POC.");
      });
  }, []);

  const navigation = useMemo(
    () => [
      ["operations", "◫", "Operations"],
      ["demo", "▶", "Business demo"],
      ["executive", "▥", "Executive"],
      ["evaluation", "◎", "Evaluation"],
      ["assurance", "◇", "Assurance"],
      ["roles", "◉", "Roles"]
    ] as const,
    []
  );

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" disabled={liveCallOpen} onClick={() => setView("operations")} type="button">
          <span className="brand-mark">N</span>
          <span><strong>NORTHSTAR 112</strong><small>{t("AI OPERATIONS POC")}</small></span>
        </button>
        <nav aria-label={t("Primary navigation")}>
          {navigation.map(([id, icon, label]) => (
            <button className={view === id ? "active" : ""} disabled={liveCallOpen} key={id} onClick={() => setView(id)} type="button">
              <span>{icon}</span>{tr(label)}
            </button>
          ))}
        </nav>
        <label className="language-switcher">
          <span>{t("Interface language")}</span>
          <select value={language} onChange={(event) => setLanguage(event.target.value)}>
            <option value="fi" lang="fi">Suomi</option>
            <option value="sv" lang="sv">Svenska</option>
            <option value="en" lang="en">English</option>
          </select>
        </label>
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

      {loadingError ? (
        <div className="fatal-error"><h1>{t("POC service unavailable")}</h1><p>{tr(loadingError)}</p></div>
      ) : !scenarios.length ? (
        <div className="loading-state">{t("Initializing secure simulation environment…")}</div>
      ) : (
        <>
          {view === "operations" && <OperatorWorkspace scenarios={scenarios} role={activeRole} onSessionChange={trackCall} />}
          {view === "demo" && <BusinessDemo scenarios={scenarios} onSessionChange={trackCall} />}
          {view === "executive" && <ExecutiveDashboard report={executiveReport} />}
          {view === "evaluation" && <EvaluationDashboard report={report} />}
          {view === "assurance" && <AssuranceView report={report} />}
          {view === "roles" && <RoleLab activeRole={activeRole} onSimulate={simulateRole} />}
        </>
      )}
    </div>
  );
}

export function App() {
  return <I18nProvider><Application /></I18nProvider>;
}
