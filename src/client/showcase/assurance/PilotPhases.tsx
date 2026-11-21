import { useState } from "react";
import { kpis, mittari5Timeline, pilotPhases, type KpiRole, type PhaseId } from "../../../shared/ministry/assurance/pilot";
import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge } from "../core";

const roleText: Record<KpiRole, string> = { move: "Must move", hold: "Must not worsen", measure: "Measured" };
const roleClass: Record<KpiRole, string> = { move: "asu-chip-pass", hold: "asu-chip-info", measure: "asu-chip-na" };

export function PilotTimeline() {
  const { tr } = useI18n();
  return (
    <Card title="Mittari 5: mapped in 2026, piloted in 2027" aside={<ProvenanceBadge kind="target" />}>
      <ol className="asu-strip-timeline">
        {mittari5Timeline.map((entry) => (
          <li key={entry.id} className={`asu-event asu-event-${entry.basis}`}>
            <time>{entry.when}</time>
            <strong>{tr(entry.label)}</strong>
            <span className={`asu-chip ${entry.basis === "agreed" ? "asu-chip-info" : "asu-chip-na"}`}>{entry.basis === "agreed" ? tr("AGREED OR PUBLISHED") : tr("PROPOSED BY THIS DESIGN")}</span>
            <p>{tr(entry.detail)}</p>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export function PhaseLadder() {
  const { tr } = useI18n();
  const [phaseId, setPhaseId] = useState<PhaseId>("discover");
  const phase = pilotPhases.find((candidate) => candidate.id === phaseId) ?? pilotPhases[0];

  return (
    <Card title="The phase ladder: gates, stop conditions and the KPIs each phase must move" aside={<ProvenanceBadge kind="target" />}>
      <ol className="asu-ladder" aria-label={tr("Pilot phases")}>
        {pilotPhases.map((entry) => (
          <li key={entry.id}>
            <button type="button" className="asu-step" aria-current={entry.id === phaseId ? "step" : undefined} onClick={() => setPhaseId(entry.id)}>
              <span className="asu-step-num">{entry.order}</span>
              <span className="asu-step-name">{tr(entry.name)}</span>
              <small>{tr(entry.scope)}</small>
            </button>
          </li>
        ))}
      </ol>

      <section className="asu-phase" aria-label={`${tr("Phase")} ${phase.order}: ${tr(phase.name)}`}>
        <header>
          <h4>{phase.order}. {tr(phase.name)}</h4>
          <span className="asu-chip asu-chip-info">{tr(phase.gate)}</span>
          <span className="asu-chip asu-chip-na">{tr(phase.scope)}</span>
        </header>
        <p>{tr(phase.summary)}</p>
        <dl className="asu-where">
          <div><dt>{tr("Where humans are measured")}</dt><dd>{tr(phase.environment)}</dd></div>
          <div><dt>{tr("What operators experience")}</dt><dd>{tr(phase.humans)}</dd></div>
        </dl>
        <div className="asu-gates">
          <div className="asu-gate asu-gate-entry"><h5>{tr("Entry criteria")}</h5><ul>{phase.entry.map((item) => <li key={item}>{item}</li>)}</ul></div>
          <div className="asu-gate asu-gate-exit"><h5>{tr("Exit criteria")}</h5><ul>{phase.exit.map((item) => <li key={item}>{item}</li>)}</ul></div>
          <div className="asu-gate asu-gate-stop"><h5>{tr("Stop conditions")}</h5><ul>{phase.stop.map((item) => <li key={item}>{item}</li>)}</ul></div>
        </div>
        <div className="asu-scroll">
          <table className="k-table asu-table asu-kpis">
            <caption className="asu-sr">{tr("KPIs for this phase")}</caption>
            <thead><tr><th scope="col">{tr("KPI")}</th><th scope="col">{tr("In this phase")}</th><th scope="col">{tr("Threshold")}</th><th scope="col">{tr("Status of the number")}</th></tr></thead>
            <tbody>
              {phase.kpis.map(({ kpi, role }) => {
                const entry = kpis[kpi];
                return (
                  <tr key={kpi}>
                    <td><b>{tr(entry.label)}</b><br /><small className="asu-muted">{tr(entry.definition)}</small></td>
                    <td><span className={`asu-chip ${roleClass[role]}`}>{tr(roleText[role]).toUpperCase()}</span></td>
                    <td className="asu-wrap">{entry.threshold}{entry.baseline && <><br /><small className="asu-muted">{tr("Baseline")}: {entry.baseline}</small></>}</td>
                    <td><ProvenanceBadge kind={entry.provenance} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </Card>
  );
}
