import { useCallback, useMemo, useState } from "react";
import {
  buildEvidencePack, liveFactsFrom, renderJson, renderMarkdown,
  type ArticleEntry, type CapabilityClassification, type ControlStatus, type EvidencePack, type LiveCheckResult
} from "../../../shared/ministry/assurance/evidence-pack";
import { useI18n } from "../../i18n";
import { Callout, Card, LabFrame, ProvenanceBadge, ProvenanceLegend, SourceList, Stat } from "../core";
import "./assurance.css";

const FETCH_TIMEOUT_MS = 4000;

/** A missing, slow or failing server is an expected state: the pack then reports its live facts as unavailable. */
const fetchJson = async (url: string): Promise<unknown> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
    return response.ok ? ((await response.json()) as unknown) : undefined;
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
};

const download = (filename: string, text: string, type: string): void => {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
};

const statusText: Record<ControlStatus, string> = { implemented: "IMPLEMENTED", partially: "PARTIALLY", "not-started": "NOT STARTED" };
const tierText: Record<CapabilityClassification["tier"], string> = {
  "high-risk": "HIGH-RISK",
  "likely-high-risk": "LIKELY HIGH-RISK",
  "likely-outside": "LIKELY OUTSIDE 5(d)",
  conditional: "OUTSIDE 5(d), 4(b) IF USED ON WORKERS"
};
const tierClass: Record<CapabilityClassification["tier"], string> = {
  "high-risk": "asu-chip-fail", "likely-high-risk": "asu-chip-warn", "likely-outside": "asu-chip-pass", conditional: "asu-chip-info"
};
const checkClass: Record<LiveCheckResult["result"], string> = { pass: "asu-chip-pass", fail: "asu-chip-fail", unavailable: "asu-chip-na" };

function StatusChip({ status, effective = false }: { status: ControlStatus; effective?: boolean }) {
  const { tr } = useI18n();
  return (
    <span className={`asu-status asu-status-${status}`} title={effective ? tr("Effective status after a failed live check") : undefined}>
      {effective ? `${tr("EFFECTIVE")} ` : ""}{tr(statusText[status])}
    </span>
  );
}

function ArticleItem({ article, open, onToggle }: { article: ArticleEntry; open: boolean; onToggle(): void }) {
  const { tr } = useI18n();
  const bodyId = `asu-article-${article.article}`;
  return (
    <li className="asu-acc-item">
      <h4 className="asu-acc-title">
        <button type="button" className="asu-acc-head" aria-expanded={open} aria-controls={bodyId} onClick={onToggle}>
          <span className="asu-acc-num">{tr("Article")} {article.article}</span>
          <span className="asu-acc-name">{tr(article.title)}</span>
          <StatusChip status={article.status} />
          {article.effectiveStatus !== article.status && <StatusChip status={article.effectiveStatus} effective />}
          <span className="asu-acc-meta">{article.evidence.length} {tr("files")} · {article.gaps.length} {tr("gaps")}</span>
        </button>
      </h4>
      {open && (
        <div id={bodyId} className="asu-acc-body" role="region" aria-label={`${tr("Article")} ${article.article} ${tr(article.title)}`}>
          <p><b>{tr("Requirement")}.</b> {article.requirement}</p>
          <p><b>{tr("Implemented control")}.</b> {article.control}</p>
          <h5>{tr("Evidence")}</h5>
          <ul className="asu-evidence">
            {article.evidence.map((entry) => (
              <li key={entry.path}><code>{entry.path}</code> <span className="asu-kind">{entry.kind}</span> {entry.note}</li>
            ))}
          </ul>
          <h5>{tr("Live checks")}</h5>
          {article.liveChecks.length === 0
            ? <p className="asu-muted">{tr("None can be defined for this article.")}</p>
            : (
              <div className="asu-scroll">
                <table className="k-table asu-table asu-checks">
                  <caption className="asu-sr">{tr("Live checks for")} {tr("Article")} {article.article}</caption>
                  <thead><tr><th scope="col">{tr("Check")}</th><th scope="col">{tr("Source")}</th><th scope="col">{tr("Result")}</th><th scope="col">{tr("Observed")}</th></tr></thead>
                  <tbody>
                    {article.liveChecks.map((check) => (
                      <tr key={check.id}>
                        <td>{check.label}<br /><small className="asu-muted">{tr("expects")}: {check.expectation}</small></td>
                        <td className="k-mono">{check.source}</td>
                        <td><span className={`asu-chip ${checkClass[check.result]}`}>{check.result.toUpperCase()}</span></td>
                        <td>{check.observed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          {article.statusNote && <p className="asu-muted"><i>{article.statusNote}</i></p>}
          <h5>{tr("Gaps")}</h5>
          <ul className="asu-gaps">
            {article.gaps.map((gap) => <li key={gap}>{gap}</li>)}
          </ul>
        </div>
      )}
    </li>
  );
}

export function EvidencePackLab() {
  const { tr } = useI18n();
  const outline = useMemo(() => buildEvidencePack({ generatedAt: new Date().toISOString() }), []);
  const [generated, setGenerated] = useState<EvidencePack | undefined>();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useState("");
  const pack = generated ?? outline;

  const generate = useCallback(async () => {
    setBusy(true);
    setNotice("");
    const capturedAt = new Date().toISOString();
    const [health, evaluation] = await Promise.all([fetchJson("/api/health"), fetchJson("/api/evaluation")]);
    setGenerated(buildEvidencePack({ generatedAt: capturedAt, live: liveFactsFrom({ health, evaluation }, capturedAt) }));
    setBusy(false);
  }, []);

  const toggle = (article: string) => setOpen((current) => {
    const next = new Set(current);
    if (next.has(article)) next.delete(article);
    else next.add(article);
    return next;
  });
  const day = pack.generatedAt.slice(0, 10);
  const saveMarkdown = () => {
    if (!generated) return;
    const text = renderMarkdown(generated);
    download(`northstar-112-ai-act-evidence-pack-${day}.md`, text, "text/markdown;charset=utf-8");
    setNotice(`${tr("Markdown downloaded")}: ${text.length.toLocaleString("en-GB")} ${tr("characters")}.`);
  };
  const saveJson = () => {
    if (!generated) return;
    const text = renderJson(generated);
    download(`northstar-112-ai-act-evidence-pack-${day}.json`, text, "application/json;charset=utf-8");
    setNotice(`${tr("JSON downloaded")}: ${text.length.toLocaleString("en-GB")} ${tr("characters")}.`);
  };

  const { summary, live } = pack;
  const totalChecks = summary.liveChecks.pass + summary.liveChecks.fail + summary.liveChecks.unavailable;
  const liveKnown = generated !== undefined && live.available;

  return (
    <div className="asu-lab" data-lab="evidence-pack">
      <LabFrame
        eyebrow="AI Act · Annex III 5(d)"
        title="AI Act evidence pack"
        subtitle="A dossier assembled from the repository's control inventory and, when the server answers, the running synthetic system. Articles 9 to 15, 26 and 27, with the gaps left in."
      >
        <Callout tone="warn" title="An evidence inventory, not a conformity claim">
          {tr("Statuses describe controls on synthetic data. No conformity assessment, fundamental rights impact assessment, quality-management system or post-market plan exists, and the classification of each capability is to be confirmed with counsel.")}
        </Callout>

        <div className="asu-pack-actions">
          <button type="button" className="primary-button" onClick={() => { void generate(); }} disabled={busy}>
            {busy ? tr("Generating…") : tr("Generate evidence pack")}
          </button>
          <button type="button" className="secondary-button" onClick={saveMarkdown} disabled={!generated}
            title={generated ? undefined : tr("Generate the pack first")}>{tr("Download Markdown")}</button>
          <button type="button" className="secondary-button" onClick={saveJson} disabled={!generated}
            title={generated ? undefined : tr("Generate the pack first")}>{tr("Download JSON")}</button>
          <span className="asu-muted" role="status" aria-live="polite">
            {busy ? tr("Reading /api/health and /api/evaluation…") : notice || (generated ? `${tr("Generated")} ${generated.generatedAt}` : tr("Not generated yet: the preview below shows the control inventory only."))}
          </span>
        </div>

        <div className="k-grid stats">
          <Stat label="Articles covered" value={summary.articles.total} sub="Articles 9 to 15, 26 and 27" provenance="measured" />
          <Stat label="Implemented" value={summary.articles.implemented} tone="good" provenance="measured" sub="A control exists and is tested on synthetic data" />
          <Stat label="Partially implemented" value={summary.articles.partially} tone="warn" provenance="measured" sub="Material elements missing" />
          <Stat label="Not started" value={summary.articles["not-started"]} tone="bad" provenance="measured" sub="Deployer duties and the impact assessment" />
          <Stat label="Gaps listed" value={summary.gaps} provenance="measured" sub={`${summary.evidenceFiles} ${tr("files cited, each checked to exist;")} ${summary.testFiles} ${tr("are tests")}`} />
          <Stat label="Live checks passed" value={liveKnown ? `${summary.liveChecks.pass}/${totalChecks}` : "n/a"} provenance={liveKnown ? "measured" : "unmeasured"}
            tone={summary.liveChecks.fail > 0 ? "bad" : "plain"}
            sub={generated ? `${summary.liveChecks.fail} ${tr("failed")} · ${summary.liveChecks.unavailable} ${tr("unavailable")}` : "Generate the pack to run them"} />
          <Stat label={`Days to ${new Date(`${pack.timeline.deadline}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}`}
            value={pack.timeline.daysRemaining} provenance="target" sub="When the Annex III high-risk obligations apply" />
        </div>

        <Card title="Live facts" aside={<ProvenanceBadge kind={liveKnown ? "measured" : "unmeasured"} />}>
          {!generated && <p className="asu-muted">{tr("Live facts are read from /api/health and /api/evaluation when you generate the pack.")}</p>}
          {generated && !live.available && (
            <Callout tone="warn" title="Live facts unavailable">
              {tr("The server did not answer. Every live check is reported as unavailable and the declared statuses stand. The dossier is still complete as a control inventory.")}
            </Callout>
          )}
          {liveKnown && (
            <>
              <dl className="asu-facts">
                {live.facts.map((fact) => (<div key={fact.label}><dt>{tr(fact.label)}</dt><dd>{fact.value}</dd></div>))}
              </dl>
              <p className="asu-muted">{live.note}</p>
            </>
          )}
        </Card>

        <Card title="Risk classification per capability (Annex III 5(d))" aside={<ProvenanceBadge kind="published" />}>
          <Callout tone="info" title="To be confirmed with counsel">{pack.counselNotice}</Callout>
          <ul className="asu-capabilities">
            {pack.capabilities.map((capability) => (
              <li key={capability.id} className="asu-capability">
                <header>
                  <strong>{tr(capability.name)}</strong>
                  <span className={`asu-chip ${tierClass[capability.tier]}`}>{tr(tierText[capability.tier])}</span>
                </header>
                <small className="asu-muted">{capability.agent} · {capability.description}</small>
                <p>{capability.reasoning}</p>
                <small className="asu-muted">{tr("Also check")}: {capability.alsoCheck.join("; ")}</small>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Article by article" aside={
          <button type="button" className="ghost-button" onClick={() => setOpen(open.size === pack.articles.length ? new Set() : new Set(pack.articles.map((article) => article.article)))}>
            {open.size === pack.articles.length ? tr("Collapse all") : tr("Expand all")}
          </button>
        }>
          <ul className="asu-acc">
            {pack.articles.map((article) => (
              <ArticleItem key={article.article} article={article} open={open.has(article.article)} onToggle={() => toggle(article.article)} />
            ))}
          </ul>
          <p className="asu-muted">{tr("implemented")}: {pack.statusLegend.implemented} {tr("partially")}: {pack.statusLegend.partially} {tr("not started")}: {pack.statusLegend["not-started"]}</p>
        </Card>

        <Card title="NIS2 / Finnish Cybersecurity Act (124/2025) controls" aside={<ProvenanceBadge kind="measured" />}>
          <div className="asu-scroll">
            <table className="k-table asu-table">
              <caption className="asu-sr">{tr("NIS2 and Cybersecurity Act 124/2025 controls")}</caption>
              <thead><tr><th scope="col">ID</th><th scope="col">{tr("Domain")}</th><th scope="col">{tr("Status")}</th><th scope="col">{tr("Control")}</th><th scope="col">{tr("Gap")}</th></tr></thead>
              <tbody>
                {pack.nis2Controls.map((item) => (
                  <tr key={item.id}>
                    <td className="k-mono">{item.id}</td>
                    <td>{tr(item.domain)}</td>
                    <td><StatusChip status={item.status} /></td>
                    <td className="asu-wrap">{item.control} (<code>{item.evidencePath}</code>)</td>
                    <td className="asu-wrap">{item.gap}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card title="Automated CI, AI red-team and chaos evidence" aside={<ProvenanceBadge kind="measured" />}>
          <div className="asu-scroll">
            <table className="k-table asu-table">
              <caption className="asu-sr">{tr("Automated assurance and security gates")}</caption>
              <thead><tr><th scope="col">{tr("Gate")}</th><th scope="col">{tr("Scope")}</th><th scope="col">{tr("Result")}</th></tr></thead>
              <tbody>
                {pack.automatedGates.map((gate) => (
                  <tr key={gate.gate}>
                    <td>{tr(gate.gate)}</td>
                    <td className="asu-wrap">{gate.scope}</td>
                    <td>{gate.result}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <div className="asu-two">
          <Card title="Autonomy matrix and the human-in-command rule" aside={<ProvenanceBadge kind="published" />}>
            <Callout tone="good" title="Human in command">{pack.autonomy.rule}</Callout>
            <div className="asu-scroll">
              <table className="k-table asu-table asu-autonomy">
                <caption className="asu-sr">{tr("Autonomy level per agent")}</caption>
                <thead><tr><th scope="col">{tr("Agent")}</th><th scope="col">{tr("Level")}</th><th scope="col">{tr("Ceiling")}</th><th scope="col">{tr("Emergency path")}</th><th scope="col">{tr("Must not")}</th></tr></thead>
                <tbody>
                  {pack.autonomy.agents.map((agent) => (
                    <tr key={agent.agent}>
                      <td>{agent.agent}</td>
                      <td><span className={`asu-chip ${agent.level === 3 ? "asu-chip-warn" : "asu-chip-info"}`}>L{agent.level}</span></td>
                      <td>L{agent.ceiling}</td>
                      <td>{agent.emergencyPath ? tr("yes") : tr("no")}</td>
                      <td className="asu-wrap">{agent.mustNotDo}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="asu-levels">
              {Object.values(pack.autonomy.levels).map((level) => <li key={level}>{level}</li>)}
            </ul>
          </Card>

          <Card title={`Timeline to ${pack.timeline.deadline}`} aside={<ProvenanceBadge kind="target" />}>
            <ol className="asu-timeline">
              {pack.timeline.milestones.map((milestone) => (
                <li key={milestone.id} className={`asu-milestone asu-milestone-${milestone.state}`}>
                  <time dateTime={milestone.due}>{milestone.due}</time>
                  <span className={`asu-chip ${milestone.basis === "legal-deadline" ? "asu-chip-fail" : "asu-chip-info"}`}>
                    {milestone.basis === "legal-deadline" ? tr("DEADLINE") : tr("PROPOSED")}
                  </span>
                  <p>{milestone.label}<small className="asu-muted"> {tr("Articles")}: {milestone.articles} · {milestone.daysFromGeneration >= 0 ? `${milestone.daysFromGeneration} ${tr("days away")}` : tr("date passed")}</small></p>
                </li>
              ))}
            </ol>
          </Card>
        </div>

        <div className="asu-two">
          <Card title="Open decisions" aside={<ProvenanceBadge kind="unmeasured" />}>
            <p className="asu-muted">{tr("No signed decision record exists in the repository for any of these.")}</p>
            <ul className="asu-decisions">
              {[...pack.openDecisions.regulatory, ...pack.openDecisions.architecture].map((decision) => (
                <li key={decision.id}><b className="k-mono">{decision.id}</b> {decision.decision} <small className="asu-muted">({decision.approvers})</small></li>
              ))}
            </ul>
          </Card>
          <Card title="Further provider obligations" aside={<ProvenanceBadge kind="unmeasured" />}>
            <ul className="asu-decisions">
              {pack.furtherObligations.map((obligation) => (
                <li key={obligation.ref}><b>{obligation.ref}</b> {obligation.title}: {obligation.note}</li>
              ))}
            </ul>
          </Card>
        </div>

        <ProvenanceLegend />
        <SourceList sources={pack.sources} />
      </LabFrame>
    </div>
  );
}
