import type { ReactNode } from "react";
import type {
  EvaluationReport,
  EvidenceLedgerEntry,
  ExecutiveFigure,
  ExecutiveRange,
  ExecutiveReport
} from "../shared/types";
import type { Provenance } from "../shared/ministry/core/provenance";
import { AnalyticsDashboard } from "./AnalyticsDashboard";
import { useI18n } from "./i18n";
import { Callout, Card, ProvenanceBadge, ProvenanceLegend, Stat } from "./showcase/core";
import "./ministry-reports.css";

const ledgerGroups: { id: EvidenceLedgerEntry["group"]; title: string; note: string; kind: Provenance }[] = [
  {
    id: "replayed",
    title: "Replayed through the real policy code",
    note: "Counted by running the shipped safety code on synthetic scenarios, so these are results, not claims.",
    kind: "measured"
  },
  {
    id: "benchmark",
    title: "Extraction and read-back benchmark",
    note: "Measured on an assumed speech-error channel. It tests the extraction and read-back logic, not Azure speech recognition.",
    kind: "measured"
  },
  {
    id: "modelled",
    title: "Modelled from editable assumptions",
    note: "A transparent timeline model with ranges. These are expectations until a training-room pilot replaces the assumptions.",
    kind: "modelled"
  },
  {
    id: "published",
    title: "Published by the Finnish authorities",
    note: "Read from the cited primary sources, never estimated here.",
    kind: "published"
  },
  {
    id: "pilot",
    title: "What the pilot has to measure",
    note: "Nothing on synthetic data can answer these. They are the pilot's acceptance questions, not results.",
    kind: "unmeasured"
  }
];

function LedgerGroup({ group, entries }: { group: (typeof ledgerGroups)[number]; entries: EvidenceLedgerEntry[] }) {
  const { tr } = useI18n();
  if (!entries.length) return null;
  return (
    <Card title={group.title} aside={<ProvenanceBadge kind={group.kind} />} className="rep-ledger-card">
      <p className="rep-note">{tr(group.note)}</p>
      <div className="rep-table-wrap">
        <table className="k-table rep-ledger">
          <thead>
            <tr><th>{tr("Claim")}</th><th>{tr("Value")}</th><th>{tr("How it is obtained")}</th></tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id}>
                <th scope="row">{tr(entry.label)}</th>
                <td className={entry.provenance === "unmeasured" ? "rep-pending" : "rep-value"}>
                  {tr(entry.value)}
                  {entry.sources?.map((source, index) => (
                    <a key={source.url ?? index} className="rep-source" href={source.url} target="_blank" rel="noreferrer" title={source.label}>
                      {tr("source")}{entry.sources && entry.sources.length > 1 ? ` ${index + 1}` : ""}
                    </a>
                  ))}
                </td>
                <td>{tr(entry.basis)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

const percent = (value: number, locale: string, digits = 0) =>
  value.toLocaleString(locale, { style: "percent", maximumFractionDigits: digits });

export function EvaluationDashboard({ report }: { report?: EvaluationReport }) {
  const { t, tr, locale } = useI18n();
  if (!report) return <div className="loading-state">{t("Running held-out scenario evaluation…")}</div>;
  const { summary } = report;
  return (
    <main className="page-shell evaluation-page rep-page">
      <header className="page-header">
        <div>
          <span className="eyebrow">{t("Evidence, not aspiration")}</span>
          <h1>{t("POC evaluation report")}</h1>
          <p>{tr("Every figure below is tagged by where it came from. Measured results are separated from modelled expectations, published facts and the questions only a pilot can answer.")}</p>
        </div>
        <div className="report-stamp">
          <span>{t("REPORT VERSION")}</span>
          <strong>{report.version}</strong>
          <small>{new Date(report.generatedAt).toLocaleString(locale)}</small>
        </div>
      </header>
      <Callout tone="warn" title={tr("Synthetic estimates are not validated operational outcomes.")}>
        {tr("Nothing on this page is an observed operator outcome. The pilot turns the grey items into results.")}
      </Callout>
      <ProvenanceLegend />

      <section className="k-grid stats rep-stats" aria-label={tr("Headline evidence")}>
        <Stat
          label="Scenarios replayed" provenance="measured" tone={summary.passed === summary.scenarios ? "good" : "bad"}
          value={`${summary.passed}/${summary.scenarios}`}
          sub={summary.passed === summary.scenarios ? "every safety gate held" : "some safety gates failed"}
        />
        <Stat
          label="Policy probes executed" provenance="measured"
          value={summary.gateChecks.toLocaleString(locale)} sub="refusals and approvals attempted on the real code"
        />
        <Stat
          label="Wrong and unflagged facts" provenance="measured" tone="accent"
          value={`${summary.silentErrorRatePercent.toLocaleString(locale, { maximumFractionDigits: 1 })}%`}
          sub="on an assumed speech-error channel"
        />
        <Stat
          label="Wrong facts flagged for read-back" provenance="measured"
          value={`${summary.flaggedWrongEntitiesPercent.toLocaleString(locale, { maximumFractionDigits: 0 })}%`}
          sub="the operator re-asks before relying on them"
        />
        <Stat
          label="Questions for the pilot" provenance="unmeasured" tone="warn"
          value={summary.pilotMeasurements} sub="cannot be answered on synthetic data"
        />
      </section>

      <section className="rep-ledger-grid" aria-label={tr("Evidence ledger")}>
        {ledgerGroups.map((group) => (
          <LedgerGroup key={group.id} group={group} entries={report.ledger.filter((entry) => entry.group === group.id)} />
        ))}
      </section>

      <section className="dashboard-grid rep-pair">
        <Card title="Value hypotheses" aside={tr("POC targets")}>
          <ul className="rep-hypotheses">
            {report.valueHypotheses.map((item) => (
              <li key={item.id}>
                <span className={`result-icon result-${item.status}`}>{item.status === "met" ? "✓" : "!"}</span>
                <div>
                  <strong>{tr(item.label)}</strong>
                  <small>{item.id} {t("· target")} {item.target}</small>
                  {item.modelled && <small className="rep-modelled">{tr(item.modelled)}</small>}
                </div>
                <div className="rep-hyp-value">
                  <b>{tr(item.actual)}</b>
                  <ProvenanceBadge kind={item.provenance} />
                </div>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Language evidence" aside={tr("fairness view")}>
          <div className="rep-table-wrap">
            <table className="k-table">
              <thead>
                <tr>
                  <th>{t("Language")}</th>
                  <th>{tr("Azure speech")}</th>
                  <th>{tr("Replayed")}</th>
                  <th>{tr("Facts correct")}</th>
                  <th>{tr("Silent errors")}</th>
                  <th>{t("Evidence")}</th>
                </tr>
              </thead>
              <tbody>
                {report.byLanguage.map((item) => (
                  <tr key={item.language} title={tr(item.note)}>
                    <th scope="row">{tr(item.language)}</th>
                    <td className={`rep-support rep-support-${item.speechSupport}`}>
                      {item.speechSupport === "supported" ? tr("offered") : item.speechSupport === "unsupported" ? tr("not offered") : "—"}
                    </td>
                    <td>{item.replayedScenarios}</td>
                    <td>{item.entityAccuracy === undefined ? "—" : percent(item.entityAccuracy, locale)}</td>
                    <td>{item.silentErrorRate === undefined ? "—" : percent(item.silentErrorRate, locale, 1)}</td>
                    <td><span className={`evidence-tier ${item.claimStatus === "evaluated" ? "" : "limited-evidence"}`}>{tr(item.claimStatus)}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="rep-note">{tr("Facts correct and silent errors are measured on injected errors at an assumed word-error rate. Northern Sámi has no platform support, so no figure is shown rather than an invented one.")}</p>
        </Card>
      </section>

      <Card title="Scenario replay matrix" aside={`${report.scenarios.length} ${t("reproducible tests")}`}>
        <div className="rep-table-wrap">
          <table className="k-table">
            <thead>
              <tr>
                <th>{t("Scenario")}</th>
                <th>{t("Language")}</th>
                <th>{tr("Gate probes")}</th>
                <th>{tr("Escalation")}</th>
                <th>{tr("Audit")}</th>
                <th>{t("Result")}</th>
              </tr>
            </thead>
            <tbody>
              {report.scenarios.map((result) => (
                <tr key={result.scenarioId}>
                  <th scope="row">{tr(result.title)}<small>{result.scenarioId}</small></th>
                  <td>{tr(result.language)}</td>
                  <td>{result.gateChecks}</td>
                  <td>{result.escalationCorrect ? t("Pass") : t("Review")}</td>
                  <td>{result.auditValid ? t("Pass") : t("Review")}</td>
                  <td><span className={result.passed ? "test-pass" : "test-review"}>{result.passed ? t("PASS") : t("REVIEW")}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="What this report does not show" aside={<ProvenanceBadge kind="unmeasured" />}>
        <ul className="rep-limits">
          {report.evidenceLimitations.map((item) => <li key={item}>{tr(item)}</li>)}
        </ul>
      </Card>
    </main>
  );
}

function RangeBar({ range, format, label }: { range: ExecutiveRange; format: (value: number) => string; label: string }) {
  const { tr } = useI18n();
  const span = Math.max(range.p90 - range.p10, Number.EPSILON);
  const lower = Math.max(0, range.p10 - span * 0.35);
  const upper = range.p90 + span * 0.35;
  const at = (value: number) => `${((value - lower) / (upper - lower)) * 100}%`;
  return (
    <div className="rep-range" role="img" aria-label={`${tr(label)}: ${format(range.p10)} – ${format(range.p50)} – ${format(range.p90)}`}>
      <div className="rep-range-track">
        <i className="rep-range-span" style={{ left: at(range.p10), width: `calc(${at(range.p90)} - ${at(range.p10)})` }} />
        <i className="rep-range-median" style={{ left: at(range.p50) }} />
      </div>
      <div className="rep-range-labels">
        <span style={{ left: at(range.p10) }}>{format(range.p10)}</span>
        <b style={{ left: at(range.p50) }}>{format(range.p50)}</b>
        <span style={{ left: at(range.p90) }}>{format(range.p90)}</span>
      </div>
    </div>
  );
}

function FigureCard({ figure }: { figure: ExecutiveFigure }) {
  const { tr } = useI18n();
  return (
    <article className={`rep-figure rep-status-${figure.status ?? "none"}`}>
      <header>
        <span>{tr(figure.label)}</span>
        <ProvenanceBadge kind={figure.provenance} />
      </header>
      <strong>{figure.value}</strong>
      {figure.target && <div className="rep-target"><span>{tr("Target")}</span><b>{figure.target}</b></div>}
      <p>{tr(figure.detail)}</p>
      {figure.sources?.map((source, index) => (
        <a key={source.url ?? index} className="rep-source" href={source.url} target="_blank" rel="noreferrer" title={source.label}>
          {tr("source")}{figure.sources && figure.sources.length > 1 ? ` ${index + 1}` : ""}
        </a>
      ))}
    </article>
  );
}

function Section({ title, kind, intro, children }: { title: string; kind: Provenance; intro: string; children: ReactNode }) {
  const { tr } = useI18n();
  return (
    <section className="rep-section">
      <header>
        <h2>{tr(title)}</h2>
        <ProvenanceBadge kind={kind} />
      </header>
      <p>{tr(intro)}</p>
      {children}
    </section>
  );
}

export function ExecutiveDashboard({ report }: { report?: ExecutiveReport }) {
  const { t, tr, locale } = useI18n();
  if (!report) return <div className="loading-state">{t("Preparing executive reporting…")}</div>;
  const n = (value: number, digits = 0) => value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const { value } = report;
  return (
    <main className="page-shell executive-page rep-page">
      <header className="page-header rep-exec-head">
        <div>
          <span className="eyebrow">{tr("112 service · executive view")}</span>
          <h1>{t("Operational value at a glance")}</h1>
          <p>{tr("What an AI assistant could return to Finland's 112 service, computed from published figures and a transparent model. A human decides every dispatch.")}</p>
        </div>
        <div className="report-stamp">
          <span>{tr("BASIS")}</span>
          <strong>{tr(report.period)}</strong>
          <small>{new Date(report.generatedAt).toLocaleString(locale)}</small>
        </div>
      </header>
      <ProvenanceLegend />

      <section className="rep-hero" aria-label={tr("Headline value")}>
        <div className="rep-hero-copy">
          <ProvenanceBadge kind="modelled" />
          <h2>
            {tr("About")} <em>{n(value.operatorHoursPerDay.p50)}</em> {tr("operator hours a day")}
            <span> ≈ </span><em>{n(value.fte.p50, 1)}</em> {tr("FTE")}
            <span> ≈ </span><em>€{n(value.grossEurPerYear.p50 / 1_000_000, 1)}M</em> {tr("a year")}
          </h2>
          <p>
            {tr("Returned by documentation, translation and fact-checking support alone. That covers")} <b>{n(value.productivityNeedShare.p50 * 100)}%</b> {tr("of the 2029 productivity adjustment and")} <b>{n(value.throughputGapClosedShare.p50 * 100)}%</b> {tr("of the gap to 6,100 notifications per duty FTE, before any non-urgent deflection and gross of AI running cost.")}
          </p>
        </div>
        <div className="rep-hero-ranges">
          <div>
            <span>{tr("Operator hours per day")}</span>
            <RangeBar range={value.operatorHoursPerDay} format={(v) => n(v)} label="Operator hours per day" />
          </div>
          <div>
            <span>{tr("FTE-equivalent")}</span>
            <RangeBar range={value.fte} format={(v) => n(v, 1)} label="FTE-equivalent" />
          </div>
          <div>
            <span>{tr("Gross value, € million per year")}</span>
            <RangeBar range={{ p10: value.grossEurPerYear.p10 / 1e6, p50: value.grossEurPerYear.p50 / 1e6, p90: value.grossEurPerYear.p90 / 1e6 }} format={(v) => n(v, 1)} label="Gross value, € million per year" />
          </div>
          <small>{tr("Bars show P10 to P90 over the assumption ranges; the marker is the median. Replace the assumptions in the showcase with pilot measurements.")}</small>
        </div>
      </section>

      <Section
        title="Where 112 stands today"
        kind="published"
        intro="Published 2025 actuals and the steering targets they are measured against."
      >
        <div className="rep-figures">{report.published.map((figure) => <FigureCard key={figure.id} figure={figure} />)}</div>
      </Section>

      <Section
        title="What the assistant could return"
        kind="modelled"
        intro="The same scripted calls timed twice from editable duration assumptions. The median is shown with its range."
      >
        <div className="rep-figures">{report.modelled.map((figure) => <FigureCard key={figure.id} figure={figure} />)}</div>
      </Section>

      <Section
        title="Safety, measured by replay"
        kind="measured"
        intro="Counted by running the real policy code on the synthetic scenarios; the Evaluation page lists every probe."
      >
        <div className="k-grid stats">
          <Stat label="Scenarios replayed" value={report.safety.scenarios} provenance="measured" />
          <Stat label="Policy probes" value={report.safety.gateChecks} provenance="measured" />
          <Stat label="Human approval enforced" value={`${n(report.safety.humanApprovalEnforcement)}%`} provenance="measured"
            tone={report.safety.humanApprovalEnforcement === 100 ? "good" : "bad"} />
          <Stat label="Critical escalations ending with a human" value={`${n(report.safety.escalationHandling)}%`} provenance="measured"
            tone={report.safety.escalationHandling === 100 ? "good" : "bad"}
            sub={`${tr("escalation scenarios replayed")}: ${report.safety.escalationScenarios}`} />
          <Stat label="Audit events valid" value={`${n(report.safety.auditCoverage)}%`} provenance="measured"
            tone={report.safety.auditCoverage === 100 ? "good" : "bad"} />
        </div>
      </Section>

      <Section
        title="What the pilot has to measure"
        kind="unmeasured"
        intro="The model cannot know these. They are what Mittari 5 should pilot in 2027."
      >
        <ol className="rep-pilot">
          {report.pilotWillMeasure.map((item) => (
            <li key={item.id}><strong>{tr(item.label)}</strong><p>{tr(item.measure)}</p></li>
          ))}
        </ol>
      </Section>

      <section className="rep-alerts">
        {report.alerts.map((alert) => (
          <article className={`executive-alert alert-${alert.severity}`} key={alert.title}>
            <span>{alert.severity === "warning" ? "!" : "i"}</span>
            <div><strong>{tr(alert.title)}</strong><p>{tr(alert.detail)}</p></div>
          </article>
        ))}
      </section>

      <AnalyticsDashboard />
    </main>
  );
}
