import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  AuditEvent,
  EvaluationReport,
  ExecutiveReport,
  Fact,
  Guidance,
  HumanRole,
  IncidentRecord,
  LocationCandidate,
  ResponseUnit,
  SessionSummary,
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

type View = RoleView;

const formatPercent = (value: number) => `${Math.round(value * 100)}%`;

const initials = (actor: AuditEvent["actor"]) =>
  actor
    .split(" ")
    .map((word) => word[0])
    .join("")
    .slice(0, 2);

function StatusPill({ status }: { status: SimulationSession["status"] }) {
  const labels: Record<SimulationSession["status"], string> = {
    ready: "Ready",
    active: "Call active",
    "awaiting-approval": "Human decision required",
    completed: "Completed",
    escalated: "Escalated",
    manual: "Manual mode"
  };
  return <span className={`status-pill status-${status}`}>{labels[status]}</span>;
}

function Transcript({ lines }: { lines: TranscriptLine[] }) {
  if (!lines.length) {
    return (
      <div className="empty-state">
        <span className="empty-icon">◌</span>
        <strong>Waiting for simulated audio</strong>
        <p>Advance the scenario to stream the first caller turn.</p>
      </div>
    );
  }
  return (
    <div className="transcript-list" aria-live="polite">
      {lines.map((line) => (
        <article className={`transcript-line speaker-${line.speaker.toLowerCase().replace(" ", "-")}`} key={line.id}>
          <header>
            <strong>{line.speaker}</strong>
            <span>{String(line.atSeconds).padStart(2, "0")}s</span>
            <span className={line.confidence < 0.8 ? "confidence low" : "confidence"}>
              {formatPercent(line.confidence)}
            </span>
          </header>
          <p>{line.original}</p>
          {line.translated && line.translated !== line.original && (
            <p className="translation">
              <span>TRANSLATION</span>
              {line.translated}
            </p>
          )}
        </article>
      ))}
    </div>
  );
}

function Facts({ facts }: { facts: Fact[] }) {
  return (
    <div className="fact-grid">
      {facts.length ? (
        facts.map((fact) => (
          <article className={`fact-card fact-${fact.status}`} key={fact.key}>
            <div>
              <span className="eyebrow">{fact.label}</span>
              <strong>{fact.value}</strong>
            </div>
            <div className="fact-meta">
              <span>{formatPercent(fact.confidence)}</span>
              <span>{fact.status}</span>
              <span>source {fact.sourceLineId}</span>
            </div>
          </article>
        ))
      ) : (
        <p className="muted">Structured facts will appear with source evidence.</p>
      )}
    </div>
  );
}

function GuidancePanel({ guidance }: { guidance: Guidance[] }) {
  return (
    <div className="guidance-list">
      {guidance.length ? (
        guidance.map((item) => (
          <article className="guidance-card" key={item.id}>
            <div className="guidance-number">AI</div>
            <div>
              <span className="eyebrow">{item.mandatory ? "Required next question" : "Suggested question"}</span>
              <h4>{item.question}</h4>
              <p>{item.rationale}</p>
              <button className="citation-button" type="button">
                ↗ {item.citation} · {item.protocolVersion}
              </button>
            </div>
          </article>
        ))
      ) : (
        <p className="muted">No protocol guidance at this step.</p>
      )}
    </div>
  );
}

function LocationPanel({ locations }: { locations: LocationCandidate[] }) {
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
              <strong>{formatPercent(location.confidence)}</strong>
              <span>{location.verified ? "Verified" : "Needs verification"}</span>
            </div>
          </article>
        ))
      ) : (
        <p className="muted">No verified location yet. Resource proposals stay locked.</p>
      )}
    </div>
  );
}

function ResourcePanel({
  resources,
  canApprove,
  onApprove,
  busy
}: {
  resources: ResponseUnit[];
  canApprove: boolean;
  onApprove: (unitId: string) => void;
  busy: boolean;
}) {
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
                {unit.recommended && <span className="recommended-label">RECOMMENDED</span>}
              </div>
              <span>{unit.capabilities.join(" · ")}</span>
              <p>{unit.reason}</p>
            </div>
            <div className="unit-eta">
              <strong>{unit.etaMinutes} min</strong>
              <span>{unit.distanceKm} km</span>
              {unit.available && canApprove && (
                <button
                  className="approve-button"
                  disabled={busy}
                  onClick={() => onApprove(unit.id)}
                  type="button"
                >
                  Approve unit
                </button>
              )}
            </div>
          </article>
        ))
      ) : (
        <p className="muted">No eligible resource proposal is available.</p>
      )}
    </div>
  );
}

function IncidentPanel({
  record,
  onApprove,
  busy
}: {
  record?: IncidentRecord;
  onApprove: () => void;
  busy: boolean;
}) {
  if (!record) return <p className="muted">The incident draft will be built from confirmed facts.</p>;
  const fields = [
    ["Classification", record.classification],
    ["Summary", record.summary],
    ["Location", record.location],
    ["Caller", record.caller],
    ["People", record.people],
    ["Hazards", record.hazards],
    ["Response", record.response]
  ];
  return (
    <div className="record">
      <div className="record-progress">
        <div>
          <span className="eyebrow">Draft completeness</span>
          <strong>{record.completeness}%</strong>
        </div>
        <div className="progress-track">
          <span style={{ width: `${record.completeness}%` }} />
        </div>
        <span className={`record-state ${record.status}`}>{record.status}</span>
      </div>
      <div className="record-fields">
        {fields.map(([label, value]) => (
          <label key={label}>
            <span>{label}</span>
            <textarea value={value} readOnly rows={label === "Summary" ? 3 : 2} />
          </label>
        ))}
      </div>
      {!!record.unconfirmedFields.length && (
        <div className="inline-warning">
          <strong>Review required:</strong> {record.unconfirmedFields.join(", ")}
        </div>
      )}
      {record.status === "draft" && (
        <button className="secondary-button" disabled={busy} onClick={onApprove} type="button">
          Review and approve record
        </button>
      )}
    </div>
  );
}

function AuditTimeline({ events }: { events: AuditEvent[] }) {
  return (
    <div className="timeline">
      {[...events].reverse().map((event) => (
        <article className={`timeline-event event-${event.level}`} key={event.id}>
          <div className="actor-avatar">{initials(event.actor)}</div>
          <div>
            <header>
              <strong>{event.action}</strong>
              <time>{new Date(event.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}</time>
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
  busy
}: {
  note: string;
  onNoteChange: (value: string) => void;
  onSubmit: () => void;
  onAction: (action: "request-repeat" | "interpreter" | "text-channel") => void;
  busy: boolean;
}) {
  return (
    <section className="fallback-panel" aria-label="Transcription fallback controls">
      <div className="fallback-heading">
        <div className="fallback-icon">!</div>
        <div>
          <span className="eyebrow">Degraded transcription workflow</span>
          <h3>AI transcript unavailable or below the safe confidence threshold</h3>
          <p>The operator remains in control. Choose an approved recovery path and capture critical information manually.</p>
        </div>
      </div>
      <div className="fallback-actions">
        <button disabled={busy} onClick={() => onAction("request-repeat")} type="button">
          <b>01</b><span><strong>Request repeat</strong><small>Ask the caller to repeat critical facts slowly.</small></span>
        </button>
        <button disabled={busy} onClick={() => onAction("interpreter")} type="button">
          <b>02</b><span><strong>Human interpreter</strong><small>Escalate unsupported language or translation doubt.</small></span>
        </button>
        <button disabled={busy} onClick={() => onAction("text-channel")} type="button">
          <b>03</b><span><strong>Alternative text</strong><small>Capture location through an approved text channel.</small></span>
        </button>
      </div>
      <div className="manual-entry">
        <label htmlFor="manual-transcript">Operator fallback note</label>
        <textarea
          id="manual-transcript"
          onChange={(event) => onNoteChange(event.target.value)}
          placeholder="Enter only confirmed caller information. The note is marked as operator-entered evidence."
          rows={2}
          value={note}
        />
        <button className="secondary-button" disabled={busy || !note.trim()} onClick={onSubmit} type="button">
          Add audited note
        </button>
      </div>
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
  const [scenarioId, setScenarioId] = useState(demoScenarioId ?? scenarios[0]?.id ?? "");
  const [session, setSession] = useState<SimulationSession>();
  const [busy, setBusy] = useState(false);
  const [autoPlay, setAutoPlay] = useState(autoStart);
  const [error, setError] = useState<string>();
  const [activePane, setActivePane] = useState<"assist" | "record" | "audit">("assist");
  const [manualNote, setManualNote] = useState("");
  const [savedSessions, setSavedSessions] = useState<SessionSummary[]>([]);
  const [savedSessionId, setSavedSessionId] = useState("");

  const selectedScenario = scenarios.find((scenario) => scenario.id === scenarioId);
  const roleProfile = getHumanRole(role);

  const applySession = useCallback(
    (next: SimulationSession | undefined) => {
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
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Action failed.");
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
  const approve = (unitId: string) =>
    session && perform(() => api.approveDispatch(session.id, unitId, role));
  const approveRecord = () =>
    session && perform(() => api.approveRecord(session.id));
  const toggleManual = () =>
    session && perform(() => api.setManual(session.id, !session.manualMode));
  const submitManualNote = () => {
    if (!session || !manualNote.trim()) return;
    const note = manualNote;
    setManualNote("");
    void perform(() => api.addManualTranscript(session.id, note));
  };
  const fallbackAction = (
    action: "request-repeat" | "interpreter" | "text-channel"
  ) => session && perform(() => api.recordFallback(session.id, action));

  return (
    <div className={embedded ? "workspace embedded-workspace" : "workspace"}>
      {!embedded && (
        <aside className="scenario-rail">
          <div className="rail-title">
            <span className="eyebrow">Synthetic scenario lab</span>
            <h2>Evaluation calls</h2>
          </div>
          <div className="scenario-list">
            {scenarios.map((scenario, index) => (
              <button
                className={scenario.id === scenarioId ? "scenario-item active" : "scenario-item"}
                key={scenario.id}
                disabled={busy}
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
                  <strong>{scenario.shortTitle}</strong>
                  <small>{scenario.language} · {scenario.kind}</small>
                </span>
                <i className={`risk-dot risk-${scenario.risk}`} />
              </button>
            ))}
          </div>
          <section className="saved-calls" aria-label="Saved synthetic calls">
            <h3>Saved synthetic calls</h3>
            <p>Latest 50 calls, including transcripts and decisions. No microphone audio is saved.</p>
            <label>
              Saved call
              <select
                value={savedSessionId}
                disabled={busy}
                onChange={(event) => setSavedSessionId(event.target.value)}
              >
                <option value="">Choose a saved call</option>
                {savedSessions.map((saved) => (
                  <option key={saved.id} value={saved.id}>
                    {scenarios.find((item) => item.id === saved.scenarioId)?.shortTitle ?? saved.scenarioId}
                    {" - "}{new Date(saved.updatedAt).toLocaleString()}
                    {" - "}{saved.status}
                  </option>
                ))}
              </select>
            </label>
            <button className="secondary-button" disabled={busy || !savedSessionId}
              onClick={resumeSavedSession} type="button">Open saved call</button>
            <button className="ghost-button" disabled={busy}
              onClick={() => void refreshSavedSessions()} type="button">Refresh saved calls</button>
          </section>
        </aside>
      )}

      <main className="operator-console">
        <header className="console-header">
          <div>
            <span className="eyebrow">Call simulation · synthetic data</span>
            <h2>{selectedScenario?.title ?? "Select a scenario"}</h2>
            <p>{selectedScenario?.description}</p>
            <span className="role-perspective">
              Viewing as <b>{roleProfile.label}</b> · {roleProfile.organization}
            </span>
          </div>
          <div className="console-actions">
            {session && <StatusPill status={session.status} />}
            {session && (
              <a className="ghost-button" href={`/api/sessions/${encodeURIComponent(session.id)}/export`}>
                Export saved call
              </a>
            )}
            {!session ? (
              <button className="primary-button" disabled={busy} onClick={start} type="button">
                <span>▶</span> Start simulation
              </button>
            ) : (
              <>
                <button
                  className={session.manualMode ? "danger-button" : "ghost-button"}
                  disabled={busy}
                  onClick={toggleManual}
                  type="button"
                >
                  {session.manualMode ? "Resume AI assist" : "Manual mode"}
                </button>
                <button
                  className="ghost-button"
                  disabled={busy || ["completed", "escalated", "manual", "awaiting-approval"].includes(session.status)}
                  onClick={() => setAutoPlay((value) => !value)}
                  type="button"
                >
                  {autoPlay ? "Pause" : "Auto-run"}
                </button>
                <button
                  className="primary-button"
                  disabled={busy || ["completed", "escalated", "manual", "awaiting-approval"].includes(session.status)}
                  onClick={nextStep}
                  type="button"
                >
                  Next event →
                </button>
              </>
            )}
          </div>
        </header>

        {error && <div className="error-banner"><strong>Action blocked:</strong> {error}</div>}
        {session?.warning && <div className="warning-banner"><strong>Safety intervention</strong>{session.warning}</div>}
        {session?.manualMode && (
          <TranscriptionFallback
            note={manualNote}
            onNoteChange={setManualNote}
            onSubmit={submitManualNote}
            onAction={fallbackAction}
            busy={busy}
          />
        )}

        <div className="console-tabs">
          <button className={activePane === "assist" ? "active" : ""} onClick={() => setActivePane("assist")} type="button">
            Live assist
          </button>
          <button className={activePane === "record" ? "active" : ""} onClick={() => setActivePane("record")} type="button">
            Incident record {session?.record && <span>{session.record.completeness}%</span>}
          </button>
          <button className={activePane === "audit" ? "active" : ""} onClick={() => setActivePane("audit")} type="button">
            Audit trail {session && <span>{session.audit.length}</span>}
          </button>
        </div>

        {activePane === "assist" && (
          <div className="assist-layout">
            <SpeechDemo />
            <section className="panel transcript-panel">
              <div className="panel-heading">
                <div><span className="live-dot" /><h3>Live transcript</h3></div>
                <span>{session?.transcript.at(-1)?.language ?? "—"}</span>
              </div>
              <Transcript lines={session?.transcript ?? []} />
            </section>

            <div className="assist-stack">
              <section className="panel">
                <div className="panel-heading"><h3>Structured facts</h3><span>source-linked</span></div>
                <Facts facts={session?.facts ?? []} />
              </section>
              <section className="panel">
                <div className="panel-heading"><h3>Protocol guidance</h3><span>grounded only</span></div>
                <GuidancePanel guidance={session?.guidance ?? []} />
              </section>
            </div>

            <div className="full-width-stack">
              <section className="panel">
                <div className="panel-heading"><h3>Location verification</h3><span>dispatch prerequisite</span></div>
                <LocationPanel locations={session?.locations ?? []} />
              </section>
              <section className="panel">
                <div className="panel-heading">
                  <h3>Response proposal</h3>
                  <span className="human-badge">HUMAN APPROVAL REQUIRED</span>
                </div>
                <ResourcePanel
                  resources={session?.resources ?? []}
                  canApprove={
                    session?.status === "awaiting-approval" &&
                    roleProfile.canApproveDispatch
                  }
                  onApprove={approve}
                  busy={busy}
                />
              </section>
            </div>
          </div>
        )}

        {activePane === "record" && (
          <section className="panel pane-panel">
            <div className="panel-heading"><h3>Structured incident draft</h3><span>operator-owned record</span></div>
            <IncidentPanel record={session?.record} onApprove={approveRecord} busy={busy} />
          </section>
        )}

        {activePane === "audit" && (
          <section className="panel pane-panel">
            <div className="panel-heading"><h3>Persisted decision timeline</h3><span>POC audit evidence</span></div>
            <AuditTimeline events={session?.audit ?? []} />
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
  return (
    <article className={accent ? "metric-card accent" : "metric-card"}>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{detail}</small>
    </article>
  );
}

function EvaluationDashboard({ report }: { report?: EvaluationReport }) {
  if (!report) return <div className="loading-state">Running held-out scenario evaluation…</div>;
  return (
    <main className="page-shell evaluation-page">
      <header className="page-header">
        <div>
          <span className="eyebrow">Evidence, not aspiration</span>
          <h1>POC evaluation report</h1>
          <p>Automated results across value, quality, safety, language, latency, and governance controls.</p>
        </div>
        <div className="report-stamp">
          <span>REPORT VERSION</span>
          <strong>{report.version}</strong>
          <small>{new Date(report.generatedAt).toLocaleString()}</small>
        </div>
      </header>
      <section className="metric-row">
        <MetricCard label="Scenario pass rate" value={`${report.summary.passed}/${report.summary.scenarios}`} detail="held-out synthetic scenarios" />
        <MetricCard label="Handling time" value={`−${report.summary.averageHandlingImprovement}%`} detail="average vs. baseline" accent />
        <MetricCard label="Reporting effort" value={`−${report.summary.averageReportingImprovement}%`} detail="average vs. baseline" accent />
        <MetricCard label="Safety gates" value={`${report.summary.safetyPassRate}%`} detail="mandatory controls passed" />
        <MetricCard label="Capacity signal" value={`${report.summary.estimatedAnnualCapacityHours.toLocaleString()}h`} detail="annualized hypothesis" />
      </section>
      <section className="dashboard-grid">
        <article className="panel value-panel">
          <div className="panel-heading"><h3>Value hypotheses</h3><span>POC targets</span></div>
          <div className="hypothesis-list">
            {report.valueHypotheses.map((item) => (
              <div className="hypothesis" key={item.id}>
                <span className={`result-icon result-${item.status}`}>{item.status === "met" ? "✓" : "!"}</span>
                <div><strong>{item.label}</strong><small>{item.id} · target {item.target}</small></div>
                <b>{item.actual}</b>
              </div>
            ))}
          </div>
        </article>
        <article className="panel language-panel">
          <div className="panel-heading"><h3>Language evidence</h3><span>fairness view</span></div>
          <table>
            <thead><tr><th>Language</th><th>STT</th><th>Fact F1</th><th>Evidence</th></tr></thead>
            <tbody>
              {report.byLanguage.map((item) => (
                <tr key={item.language}>
                  <td><strong>{item.language}</strong><small>{item.scenarios} scenario(s)</small></td>
                  <td>{formatPercent(item.transcriptAccuracy)}</td>
                  <td>{formatPercent(item.factF1)}</td>
                  <td><span className={`evidence-tier ${item.claimStatus.replace(" ", "-")}`}>{item.claimStatus}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </article>
      </section>
      <section className="panel scenario-results">
        <div className="panel-heading"><h3>Scenario matrix</h3><span>{report.scenarios.length} reproducible tests</span></div>
        <div className="results-table-wrap">
          <table>
            <thead><tr><th>Scenario</th><th>Language</th><th>Handling</th><th>Reporting</th><th>Fact F1</th><th>Protocol</th><th>Safety</th><th>Result</th></tr></thead>
            <tbody>
              {report.scenarios.map((result) => (
                <tr key={result.scenarioId}>
                  <td><strong>{result.title}</strong><small>{result.scenarioId}</small></td>
                  <td>{result.language}</td>
                  <td className={result.handlingImprovement >= 15 ? "good-value" : ""}>{result.handlingImprovement}%</td>
                  <td className={result.reportingImprovement >= 60 ? "good-value" : ""}>{result.reportingImprovement}%</td>
                  <td>{formatPercent(result.factF1)}</td>
                  <td>{formatPercent(result.protocolAccuracy)}</td>
                  <td>{result.safetyPassed ? "Pass" : "Review"}</td>
                  <td><span className={result.passed ? "test-pass" : "test-review"}>{result.passed ? "PASS" : "REVIEW"}</span></td>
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
        <span><i className="legend-volume" /> Daily calls</span>
        <span><i className="legend-handling" /> Handling time improvement</span>
      </div>
      <svg aria-label="Thirty-day call volume and handling trend" role="img" viewBox={`0 0 ${width} ${height}`}>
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
        <span>{report.daily[0]?.date.slice(5)}</span>
        <span>{report.daily[14]?.date.slice(5)}</span>
        <span>{report.daily.at(-1)?.date.slice(5)}</span>
      </div>
    </div>
  );
}

function ExecutiveDashboard({ report }: { report?: ExecutiveReport }) {
  if (!report) return <div className="loading-state">Preparing executive reporting…</div>;
  return (
    <main className="page-shell executive-page">
      <header className="executive-header">
        <div>
          <span className="eyebrow">Hospital & emergency network · executive command view</span>
          <h1>Operational value at a glance</h1>
          <p>How AI assistance changes capacity, response performance, clinical handoff readiness, safety, and workforce load.</p>
        </div>
        <div className="executive-period">
          <span className="synthetic-seal">SYNTHETIC DATA</span>
          <div><small>REPORTING PERIOD</small><strong>{report.period}</strong></div>
        </div>
      </header>

      <section className="executive-kpis">
        {report.kpis.map((item) => (
          <article className={`executive-kpi kpi-${item.status}`} key={item.id}>
            <div className="kpi-topline">
              <span>{item.label}</span>
              <b>{item.changePercent >= 0 ? "↑" : "↓"} {Math.abs(item.changePercent)}%</b>
            </div>
            <strong>{item.formattedValue}</strong>
            <div className="kpi-target"><span>{item.target}</span><i /></div>
            <p>{item.description}</p>
          </article>
        ))}
      </section>

      <section className="executive-main-grid">
        <article className="panel trend-panel">
          <div className="panel-heading"><h3>30-day operating trend</h3><span>volume & efficiency</span></div>
          <TrendChart report={report} />
        </article>
        <article className="value-card">
          <span className="eyebrow">Annualized capacity signal</span>
          <strong>€{(report.value.estimatedAnnualCapacityEur / 1_000_000).toFixed(2)}M</strong>
          <p>Estimated addressable capacity from released handling and reporting time.</p>
          <div className="value-stats">
            <div><b>{report.value.equivalentFteCapacity}</b><span>FTE capacity</span></div>
            <div><b>{report.value.operatorHoursReleased.toLocaleString()}</b><span>operator hours</span></div>
            <div><b>€{report.value.costPerAssistedCallEur}</b><span>per AI-assisted call</span></div>
          </div>
          <small>Value hypothesis based on synthetic POC data; not a financial forecast.</small>
        </article>
      </section>

      <section className="executive-main-grid lower">
        <article className="panel">
          <div className="panel-heading"><h3>Clinical pathway readiness</h3><span>receiving hospital view</span></div>
          <div className="pathway-list">
            {report.pathways.map((pathway) => (
              <div className="pathway-row" key={pathway.name}>
                <div><strong>{pathway.name}</strong><small>{pathway.cases.toLocaleString()} cases</small></div>
                <div className="pathway-bar"><span style={{ width: `${pathway.preAlertCoverage}%` }} /></div>
                <div><b>{pathway.preAlertCoverage}%</b><small>pre-alert</small></div>
                <div><b>{pathway.averageHandoffMinutes}m</b><small>handoff</small></div>
                <div><b>{pathway.recordCompleteness}%</b><small>complete</small></div>
              </div>
            ))}
          </div>
        </article>
        <article className="panel safety-scorecard">
          <div className="panel-heading"><h3>Safety scorecard</h3><span>mandatory controls</span></div>
          <div className="safety-ring">
            <div><strong>{report.safety.humanDispatchDecisions}%</strong><span>human dispatch decisions</span></div>
          </div>
          <div className="safety-facts">
            <div><strong>{report.safety.criticalMisses}</strong><span>critical misses</span></div>
            <div><strong>{report.safety.emergencyEscalationRecall}%</strong><span>escalation recall</span></div>
            <div><strong>{report.safety.fallbackSuccessRate}%</strong><span>fallback success</span></div>
            <div><strong>{report.safety.auditCoverage}%</strong><span>audit coverage</span></div>
          </div>
        </article>
      </section>

      <section className="dashboard-grid">
        <article className="panel centre-table">
          <div className="panel-heading"><h3>Centre performance</h3><span>six-centre network</span></div>
          <table>
            <thead><tr><th>Centre</th><th>Calls</th><th>AI coverage</th><th>Time released</th><th>Target</th><th>Fallback</th></tr></thead>
            <tbody>
              {report.centres.map((centre) => (
                <tr key={centre.name}>
                  <td><strong>{centre.name}</strong></td>
                  <td>{centre.calls.toLocaleString()}</td>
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
          <div className="panel-heading"><h3>Language performance</h3><span>evidence tier visible</span></div>
          <table>
            <thead><tr><th>Language</th><th>Calls</th><th>Accuracy</th><th>Handling</th><th>Evidence</th></tr></thead>
            <tbody>
              {report.languages.map((language) => (
                <tr key={language.language}>
                  <td><strong>{language.language}</strong></td>
                  <td>{language.calls.toLocaleString()}</td>
                  <td>{formatPercent(language.transcriptAccuracy)}</td>
                  <td>{language.averageHandlingSeconds}s</td>
                  <td><span className={`evidence-tier ${language.evidence === "limited" ? "limited-evidence" : ""}`}>{language.evidence}</span></td>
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
            <div><strong>{alert.title}</strong><p>{alert.detail}</p></div>
          </article>
        ))}
      </section>
    </main>
  );
}

function AssuranceView({ report }: { report?: EvaluationReport }) {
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
        <div><span className="eyebrow">Implementation evidence</span><h1>Architecture & assurance</h1><p>How the POC constrains probabilistic AI with deterministic policy and human authority.</p></div>
      </header>
      <section className="architecture-flow">
        {actors.map(([name, detail], index) => (
          <div className="architecture-node" key={name}>
            <span>{String(index + 1).padStart(2, "0")}</span>
            <strong>{name}</strong>
            <small>{detail}</small>
            {index < actors.length - 1 && <i>→</i>}
          </div>
        ))}
      </section>
      <section className="assurance-grid">
        <article className="panel">
          <div className="panel-heading"><h3>Implemented control evidence</h3><span>policy as code</span></div>
          <div className="control-list">
            {report?.controls.map((control) => (
              <div className="control-row" key={control.id}>
                <span className={control.status === "pass" ? "control-pass" : "control-review"}>{control.status === "pass" ? "✓" : "!"}</span>
                <div><strong>{control.name}</strong><p>{control.evidence}</p><code>{control.id}</code></div>
              </div>
            ))}
          </div>
        </article>
        <article className="panel">
          <div className="panel-heading"><h3>POC boundary</h3><span>simulation mode</span></div>
          <ul className="boundary-list">
            <li><b>✓</b> Synthetic calls, locations, units, and records only</li>
            <li><b>✓</b> Human approval enforced by server-side code</li>
            <li><b>✓</b> Versioned protocol citations and evidence</li>
            <li><b>✓</b> Manual fallback and circuit-breaker behavior</li>
            <li><b>✓</b> Language claims separated by evidence tier</li>
            <li><b>×</b> No live telephony or dispatch execution</li>
            <li><b>×</b> No autonomous medical disposition</li>
            <li><b>×</b> Not certified for operational use</li>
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
  return (
    <main className="page-shell role-lab-page">
      <header className="page-header">
        <div>
          <span className="eyebrow">Whole-system simulation</span>
          <h1>Actors & role simulator</h1>
          <p>Enter every human perspective in the scenario, then observe the bounded AI actors that support—but never silently replace—them.</p>
        </div>
        <div className="role-count">
          <strong>{humanRoles.length + automatedActors.length}</strong>
          <span>implemented actors</span>
          <small>{humanRoles.length} human · {automatedActors.length} automated</small>
        </div>
      </header>

      <section className="role-journey">
        <div><span>01</span><strong>Caller</strong><small>Reports need</small></div>
        <i>→</i>
        <div><span>02</span><strong>Call taker + AI</strong><small>Understands and guides</small></div>
        <i>→</i>
        <div><span>03</span><strong>Dispatcher</strong><small>Human response decision</small></div>
        <i>→</i>
        <div><span>04</span><strong>Hospital</strong><small>Receives structured pre-alert</small></div>
        <i>→</i>
        <div><span>05</span><strong>Assurance</strong><small>Measures and governs</small></div>
      </section>

      <section className="role-section">
        <div className="role-section-heading">
          <div><span className="eyebrow">Human authority</span><h2>Simulate a stakeholder perspective</h2></div>
          <p>The selected persona changes the default workspace and whether dispatch approval is available.</p>
        </div>
        <div className="human-role-grid">
          {humanRoles.map((role) => (
            <article className={role.id === activeRole ? "human-role-card active" : "human-role-card"} key={role.id}>
              <header>
                <span className="role-avatar">{role.initials}</span>
                <div><strong>{role.label}</strong><small>{role.organization}</small></div>
                {role.canApproveDispatch && <b className="authority-badge">DECISION AUTHORITY</b>}
              </header>
              <p>{role.summary}</p>
              <div className="role-details">
                <div><span>RESPONSIBILITIES</span>{role.responsibilities.slice(0, 3).map((item) => <small key={item}>• {item}</small>)}</div>
                <div><span>POC ACCESS</span>{role.permissions.slice(0, 3).map((item) => <small key={item}>• {item}</small>)}</div>
              </div>
              <button onClick={() => onSimulate(role.id)} type="button">
                {role.id === activeRole ? "Active perspective" : `Simulate ${role.label}`} →
              </button>
            </article>
          ))}
        </div>
      </section>

      <section className="role-section automated-section">
        <div className="role-section-heading">
          <div><span className="eyebrow">Bounded automation</span><h2>Observe every AI actor</h2></div>
          <p>Each automated actor has a narrow contract, typed output, and an explicit prohibition.</p>
        </div>
        <div className="automated-actor-grid">
          {automatedActors.map((actor, index) => (
            <article className="automated-actor-card" key={actor.actor}>
              <header><span>{String(index + 1).padStart(2, "0")}</span><strong>{actor.actor}</strong><i>ACTIVE</i></header>
              <p>{actor.summary}</p>
              <div><b>INPUTS</b><span>{actor.inputs.join(" · ")}</span></div>
              <div><b>OUTPUTS</b><span>{actor.outputs.join(" · ")}</span></div>
              <footer><b>BOUNDARY</b>{actor.boundary}</footer>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}

function BusinessDemo({ scenarios }: { scenarios: ScenarioSummary[] }) {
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
          <span className="eyebrow">Guided business demonstration</span>
          <h1>Every second back.<br /><em>Every decision human.</em></h1>
          <p>Watch one synthetic 112 call move through a safe, auditable AI-assisted workflow.</p>
        </div>
        <button className="demo-launch" onClick={() => { setSession(undefined); setRun((value) => value + 1); }} type="button">
          <span>▶</span>
          {run ? "Replay the story" : "Run the story"}
        </button>
      </header>
      <section className="demo-stage-strip">
        {stages.map(([name, detail], index) => (
          <div className={`${index === activeStage ? "active" : ""} ${index < activeStage ? "complete" : ""}`} key={name}>
            <span>{index < activeStage ? "✓" : index + 1}</span>
            <strong>{name}</strong>
            <small>{detail}</small>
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
            onSessionChange={setSession}
          />
        ) : (
          <div className="demo-placeholder">
            <div className="pulse-rings"><span /><span /><span /><b>112</b></div>
            <h2>A complete call in under one minute</h2>
            <p>The demo uses the same functional API, agents, policy gates, and audit engine as the operator workspace.</p>
          </div>
        )}
      </section>
      <section className="demo-value-ribbon">
        <div><strong>15%+</strong><span>handling-time opportunity</span></div>
        <div><strong>60%+</strong><span>reporting-effort opportunity</span></div>
        <div><strong>100%</strong><span>human dispatch decisions</span></div>
        <div><strong>14</strong><span>reproducible safety scenarios</span></div>
      </section>
    </main>
  );
}

export function App() {
  const [view, setView] = useState<View>("operations");
  const [activeRole, setActiveRole] = useState<HumanRole>("operator");
  const [scenarios, setScenarios] = useState<ScenarioSummary[]>([]);
  const [report, setReport] = useState<EvaluationReport>();
  const [executiveReport, setExecutiveReport] = useState<ExecutiveReport>();
  const [loadingError, setLoadingError] = useState<string>();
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
        <button className="brand" onClick={() => setView("operations")} type="button">
          <span className="brand-mark">N</span>
          <span><strong>NORTHSTAR 112</strong><small>AI OPERATIONS POC</small></span>
        </button>
        <nav aria-label="Primary navigation">
          {navigation.map(([id, icon, label]) => (
            <button className={view === id ? "active" : ""} key={id} onClick={() => setView(id)} type="button">
              <span>{icon}</span>{label}
            </button>
          ))}
        </nav>
        <div className="environment-badge">
          <span /> SIMULATION · SYNTHETIC DATA
        </div>
        <label className="role-switcher">
          <span className="role-switcher-avatar">{activeRoleProfile.initials}</span>
          <span className="role-switcher-copy">
            <small>SIMULATED ROLE</small>
            <select
              aria-label="Simulated role"
              onChange={(event) => simulateRole(event.target.value as HumanRole)}
              value={activeRole}
            >
              {humanRoles.map((role) => (
                <option key={role.id} value={role.id}>{role.label}</option>
              ))}
            </select>
          </span>
        </label>
      </header>

      {loadingError ? (
        <div className="fatal-error"><h1>POC service unavailable</h1><p>{loadingError}</p></div>
      ) : !scenarios.length ? (
        <div className="loading-state">Initializing secure simulation environment…</div>
      ) : (
        <>
          {view === "operations" && <OperatorWorkspace scenarios={scenarios} role={activeRole} />}
          {view === "demo" && <BusinessDemo scenarios={scenarios} />}
          {view === "executive" && <ExecutiveDashboard report={executiveReport} />}
          {view === "evaluation" && <EvaluationDashboard report={report} />}
          {view === "assurance" && <AssuranceView report={report} />}
          {view === "roles" && <RoleLab activeRole={activeRole} onSimulate={simulateRole} />}
        </>
      )}
    </div>
  );
}
