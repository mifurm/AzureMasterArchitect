import { useCallback, useEffect, useMemo, useState } from "react";
import { api, type AuditIntegrity, type ScenarioSummary } from "../../api";
import { useI18n } from "../../i18n";
import type { SessionSummary, SimulationSession } from "../../../shared/types";
import { summariseSimulation } from "../../../shared/session-summary";
import { Icon } from "../icons";
import { alertedUnit, type Priority } from "../shift/callView";
import { incidentNumber, languageCode, formatDuration, type CallState } from "../shift/model";
import { useShiftState } from "../shift/ShiftProvider";
import { formatDateTime, formatTimeOfDay } from "../ui/time";
import { Actor } from "../workstation/AuditPanel";
import { auditActionText, classificationText, priorityIcon, priorityLabel, recordValueText, roleText } from "../workstation/callPresentation";
import { recordFields } from "../workstation/RecordPanel";
import { EmptyState, PageHeader, SearchBox, Segmented, StatusChip, type Tone } from "./parts";

const pageSize = 50;

type Filter = "all" | "open" | "closed" | "escalated";

type StatusLabel = "On call" | "Wrap-up" | "Left open" | "Escalated" | "Closed";
interface RegisterStatus { label: StatusLabel; tone: Tone; filter: Exclude<Filter, "all"> }

/**
 * Where an incident stands, as a register says it. A closed incident is one whose record was approved. One still on this
 * shift's desk is on call or in wrap-up. Anything else was left behind: the call ended or was dropped before its record
 * was closed, which is what someone reading the list has to see.
 */
const registerStatus = (summary: SessionSummary, desk: CallState | undefined): RegisterStatus => {
  if (summary.recordStatus === "approved" || desk === "closed") return { label: "Closed", tone: "ok", filter: "closed" };
  if (desk === "active" || desk === "held") return { label: "On call", tone: "info", filter: "open" };
  if (desk === "ended") return { label: "Wrap-up", tone: "warn", filter: "open" };
  if (summary.status === "escalated") return { label: "Escalated", tone: "bad", filter: "escalated" };
  return { label: "Left open", tone: "warn", filter: "open" };
};

interface Row {
  summary: SessionSummary;
  number: string;
  language?: string;
  priority: Priority;
  status: RegisterStatus;
}

/** The workstation reads a scenario's risk as a priority; the list uses the same reading. */
const priorityOfRisk: Record<ScenarioSummary["risk"], Priority> = { critical: "critical", elevated: "urgent", standard: "standard" };
const priorityTone: Record<Priority, Tone> = { critical: "bad", urgent: "warn", standard: "mute", unassessed: "mute" };

/** The saved sessions and the catalogue that names them, loaded together. */
function useIncidents() {
  const [loaded, setLoaded] = useState<Omit<Row, "status">[]>();
  const [more, setMore] = useState(false);
  const [error, setError] = useState(false);
  const [loading, setLoading] = useState(false);
  const [catalogue, setCatalogue] = useState<Map<string, ScenarioSummary>>();
  const { calls, runtime } = useShiftState();

  const load = useCallback(async (offset: number) => {
    setLoading(true);
    setError(false);
    try {
      const [page, scenarios] = await Promise.all([api.sessions(pageSize, offset), catalogue ? Promise.resolve(undefined) : api.scenarios()]);
      const lookup = catalogue ?? new Map((scenarios ?? []).map(scenario => [scenario.id, scenario]));
      if (!catalogue) setCatalogue(lookup);
      const fresh = page.map((summary): Omit<Row, "status"> => {
        const scenario = lookup.get(summary.scenarioId);
        return {
          summary, number: incidentNumber(summary.createdAt, summary.id), language: scenario?.language,
          priority: scenario ? priorityOfRisk[scenario.risk] : "unassessed"
        };
      });
      setLoaded(current => offset === 0 ? fresh : [...(current ?? []), ...fresh]);
      setMore(page.length === pageSize);
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [catalogue]);

  useEffect(() => { void load(0); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // The calls on this shift's desk are known to the workstation, which is how a call that is still open is told from one left
  // behind. Their sessions are fresher than the saved list, which was read when the page opened.
  const rows = useMemo<Row[] | undefined>(() => {
    const desk = new Map<string, { state: CallState; session: SimulationSession }>();
    for (const call of calls) {
      const session = runtime[call.id]?.session;
      if (session) desk.set(session.id, { state: call.state, session });
    }
    return loaded?.map(row => {
      const onDesk = desk.get(row.summary.id);
      const summary = onDesk ? summariseSimulation(onDesk.session) : row.summary;
      return { ...row, summary, status: registerStatus(summary, onDesk?.state) };
    });
  }, [loaded, calls, runtime]);

  return { rows, more, error, loading, reload: () => load(0), loadMore: () => load(loaded?.length ?? 0) };
}

/** What the call was about: the classification the record carries. A call nobody has classified says so. */
const typeOf = (row: Row, tr: (text: string) => string, unclassified: string): string =>
  row.summary.classification ? classificationText(row.summary.classification, tr) : unclassified;

function Detail({ row, onBack }: { row: Row; onBack(): void }) {
  const { t, tr, locale } = useI18n();
  const [session, setSession] = useState<SimulationSession>();
  const [failed, setFailed] = useState(false);
  const [integrity, setIntegrity] = useState<AuditIntegrity | { error: true }>();
  const id = row.summary.id;

  useEffect(() => {
    let active = true;
    setSession(undefined);
    setFailed(false);
    setIntegrity(undefined);
    api.session(id).then(value => { if (active) setSession(value); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [id]);

  const verify = () => { api.verifyAudit(id).then(setIntegrity).catch(() => setIntegrity({ error: true })); };
  const meta = row.status;
  // A call still on the desk is not finished: what is not there yet is not there yet, not missing.
  const stillOpen = meta.label === "On call" || meta.label === "Wrap-up";
  const unit = alertedUnit(session);
  const record = session?.record;
  const events = [...(session?.audit ?? [])].reverse().filter(event => event.actor !== "System").slice(0, 8);

  return (
    <section className="op-panel op-inc-detail" aria-label={t("Incident {number}", { number: row.number })} tabIndex={-1} data-focus="incident-detail">
      <header className="op-inc-dh">
        <button type="button" className="op-btn ghost sm op-back" data-focus-next={`[data-incident="${id}"]`} onClick={onBack}><Icon name="chevron-up" size={14} />{t("Back to the list")}</button>
        <div className="op-inc-dt">
          <h2 className="op-num">{row.number}</h2>
          <StatusChip tone={meta.tone}>{t(meta.label)}</StatusChip>
        </div>
        <p>{typeOf(row, tr, t("Not classified yet"))}</p>
        {row.summary.location && <p className="op-sub"><Icon name="map-pin" size={13} /> {tr(row.summary.location)}</p>}
        <p className="op-sub">
          {t("Opened {time}", { time: formatDateTime(row.summary.createdAt, locale) })} · {row.summary.transcriptLines === 1 ? t("1 transcript line") : t("{count} transcript lines", { count: row.summary.transcriptLines })}
          {row.language && ` · ${tr(row.language)}`}
        </p>
        <div className="op-inc-actions">
          <a className="op-btn sm" href={`/api/sessions/${encodeURIComponent(id)}/export`} download title={t("Downloads the record, every revision and the audit trail as one file (JSON).")}><Icon name="download" size={14} />{t("Download incident file")}</a>
          <button type="button" className="op-btn sm" onClick={verify}><Icon name="shield-check" size={14} />{t("Verify integrity")}</button>
        </div>
        <div role="status">
          {integrity && (
            <p className={`op-aud-integrity ${"error" in integrity || !integrity.verified ? "bad" : "ok"}`}>
              {"error" in integrity
                ? t("The integrity check could not run.")
                : integrity.verified
                  ? t("Audit chain verified: {count} events, head {head}…", { count: integrity.eventCount, head: integrity.expectedHead.slice(0, 10) })
                  : t("The audit chain does not match its stored head. Do not rely on this history.")}
            </p>
          )}
        </div>
      </header>

      {failed && <p className="op-empty-line">{t("This incident could not be loaded.")}</p>}
      {!session && !failed && <p className="op-empty-line">{t("Loading…")}</p>}
      {session && (
        <div className="op-inc-body">
          <section aria-labelledby="op-inc-rec">
            <h3 id="op-inc-rec">{t("Incident record")}{record && <StatusChip tone={record.status === "approved" ? "ok" : "mute"}>{record.status === "approved" ? t("Approved") : t("Awaiting review")}</StatusChip>}</h3>
            {record ? (
              <dl className="op-inc-fields">
                {recordFields.map(field => <div key={field.key}><dt>{t(field.label)}</dt><dd dir="auto">{recordValueText(field.key, record[field.key], tr)}</dd></div>)}
              </dl>
            ) : <p className="op-empty-line">{stillOpen ? t("The incident record is drafted from the confirmed facts as the call goes on.") : t("No record was drafted for this call.")}</p>}
            {record?.reviewedBy && record.reviewedAt && (
              <p className="op-sub">{t("Reviewed by {role} at {time}.", { role: roleText(record.reviewedBy, tr), time: formatTimeOfDay(record.reviewedAt, locale) })}</p>
            )}
          </section>

          <section aria-labelledby="op-inc-resp">
            <h3 id="op-inc-resp">{t("Response")}</h3>
            <p>
              {unit ? <><Icon name="check-circle" size={14} className="ok" /> {t("Alerted {unit}", { unit })}</>
                : session.dispatchRejected ? t("The proposal was rejected; the call was handled by hand.")
                  : stillOpen ? t("No unit has been alerted yet.") : t("No unit was alerted.")}
            </p>
          </section>

          <section aria-labelledby="op-inc-facts">
            <h3 id="op-inc-facts">{t("Facts")}</h3>
            {session.facts.length ? (
              <dl className="op-inc-fields">
                {session.facts.map(fact => <div key={fact.key}><dt>{tr(fact.label)}</dt><dd dir="auto">{tr(fact.value)}</dd></div>)}
              </dl>
            ) : <p className="op-empty-line">{t("No facts were recorded.")}</p>}
          </section>

          <section aria-labelledby="op-inc-trail">
            <h3 id="op-inc-trail">{t("Audit trail")}</h3>
            <ul className="op-inc-trail">
              {events.map(event => (
                <li key={event.id}>
                  <time>{formatTimeOfDay(event.timestamp, locale)}</time>
                  <Actor actor={event.actor} />
                  <span>{auditActionText(event.action, t, tr)}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </section>
  );
}

/** Calls saved from this and earlier shifts: find one, read its record, check that its history is intact. */
export function IncidentsPage() {
  const { t, tr, locale } = useI18n();
  const { rows, more, error, loading, reload, loadMore } = useIncidents();
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string>();

  const unclassified = t("Not classified yet");
  const count = (value: Filter) => (rows ?? []).filter(row => value === "all" || row.status.filter === value).length;
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (rows ?? []).filter(row =>
      (filter === "all" || row.status.filter === filter) &&
      (!needle || [row.number, row.summary.classification ?? "", typeOf(row, tr, unclassified), row.summary.location ?? "", tr(row.summary.location ?? ""), row.language ?? ""]
        .some(text => text.toLowerCase().includes(needle))));
  }, [rows, filter, query, tr, unclassified]);

  // On a wide screen the list is never beside an empty pane: the first incident is open. A filter that hides the open incident
  // moves the pane on to one that is still listed, rather than leaving an incident on show that the list no longer has.
  useEffect(() => {
    const wide = typeof window.matchMedia === "function" && window.matchMedia("(min-width: 1000px)").matches;
    if (selected && rows && !visible.some(row => row.summary.id === selected)) setSelected(wide ? visible[0]?.summary.id : undefined);
    else if (!selected && visible.length && wide) setSelected(visible[0].summary.id);
  }, [visible, selected, rows]);

  const current = visible.find(row => row.summary.id === selected);

  return (
    <div className={`op-pg ${selected ? "has-selection" : ""}`}>
      <PageHeader icon="clipboard" title={t("Incidents")} subtitle={t("Calls saved from this and earlier shifts. All data is synthetic.")}>
        <button type="button" className="op-btn sm" onClick={() => void reload()} disabled={loading}><Icon name="refresh" size={14} />{t("Refresh")}</button>
      </PageHeader>
      <p className="op-sr-only" role="status">{current ? t("Showing incident {number}", { number: current.number }) : ""}</p>

      <div className="op-inc-layout">
        <section className="op-panel op-inc-list" aria-label={t("Saved incidents")}>
          <div className="op-toolbar">
            <SearchBox value={query} onChange={setQuery} label={t("Search incidents")} placeholder={t("Number, type or language")} />
            <Segmented<Filter>
              label={t("Filter by status")}
              value={filter}
              onChange={setFilter}
              options={[
                { id: "all", label: t("All"), count: count("all") },
                { id: "open", label: t("Open"), count: count("open") },
                { id: "closed", label: t("Closed"), count: count("closed") },
                { id: "escalated", label: t("Escalated"), count: count("escalated") }
              ]}
            />
          </div>

          {error && (
            <EmptyState icon="alert-circle" title={t("The saved incidents could not be loaded.")}>
              <button type="button" className="op-btn sm" onClick={() => void reload()}>{t("Try again")}</button>
            </EmptyState>
          )}
          {!error && !rows && <p className="op-empty-line">{t("Loading…")}</p>}
          {!error && rows && rows.length === 0 && <EmptyState icon="inbox" title={t("No saved incidents yet")}>{t("Calls you take on the workstation are saved here.")}</EmptyState>}
          {!error && rows && rows.length > 0 && visible.length === 0 && <EmptyState icon="filter" title={t("No incident matches the filter.")} />}

          {visible.length > 0 && (
            <div className="op-table-wrap" tabIndex={0} role="region" aria-label={t("Incidents")}>
              <table className="op-table">
                <thead>
                  <tr>
                    <th scope="col">{t("Incident")}</th>
                    <th scope="col">{t("Opened")}</th>
                    <th scope="col">{t("Type")}</th>
                    <th scope="col">{t("Priority")}</th>
                    <th scope="col">{t("Status")}</th>
                    <th scope="col">{t("Response")}</th>
                    <th scope="col">{t("Duration")}</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map(row => {
                    const meta = row.status;
                    const dispatch = row.summary.dispatch;
                    return (
                      <tr key={row.summary.id} className={row.summary.id === selected ? "is-selected" : ""}>
                        <td>
                          <button type="button" className="op-row-link op-num" data-incident={row.summary.id} data-focus-next='[data-focus="incident-detail"]' aria-current={row.summary.id === selected ? "true" : undefined} onClick={() => setSelected(row.summary.id)}>{row.number}</button>
                        </td>
                        <td className="op-nowrap">{formatDateTime(row.summary.createdAt, locale)}</td>
                        <td>
                          <span className="op-cell-main">{typeOf(row, tr, unclassified)}</span>
                          {row.language && <span className="op-lang" title={tr(row.language)}>{languageCode(row.language as Parameters<typeof languageCode>[0])}</span>}
                          {row.summary.location && <span className="op-cell-sub" dir="auto">{tr(row.summary.location)}</span>}
                        </td>
                        <td><StatusChip tone={priorityTone[row.priority]} icon={priorityIcon[row.priority]}>{t(priorityLabel[row.priority])}</StatusChip></td>
                        <td><StatusChip tone={meta.tone}>{t(meta.label)}</StatusChip></td>
                        <td>
                          {dispatch === "approved" ? <StatusChip tone="ok">{t("Alerted")}</StatusChip>
                            : dispatch === "rejected" ? <StatusChip tone="warn">{t("By hand")}</StatusChip>
                              : meta.filter === "closed" ? <span className="op-muted">{t("Not alerted")}</span>
                                : <span className="op-muted">—</span>}
                        </td>
                        <td className="op-nowrap op-num">{row.summary.status === "ready" || Date.parse(row.summary.updatedAt) - Date.parse(row.summary.createdAt) < 2000 ? "—" : formatDuration(Date.parse(row.summary.updatedAt) - Date.parse(row.summary.createdAt))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {more && !error && <button type="button" className="op-btn sm op-more" disabled={loading} onClick={() => void loadMore()}>{t("Show more")}</button>}
        </section>

        {current
          ? <Detail key={current.summary.id} row={current} onBack={() => setSelected(undefined)} />
          : <section className="op-panel op-inc-detail"><EmptyState icon="file-text" title={t("Select an incident")}>{t("Its record, facts and audit trail appear here.")}</EmptyState></section>}
      </div>
    </div>
  );
}
