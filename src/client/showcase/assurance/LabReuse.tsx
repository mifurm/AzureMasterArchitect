import { useMemo, useState } from "react";
import { DEFAULT_LAB_ASSUMPTIONS, LAB_AGENCIES, labEconomics, type LabAssumptions } from "../../../shared/ministry/assurance/pilot";
import { actual2025 } from "../../../shared/ministry/core/baseline";
import { useI18n } from "../../i18n";
import { Bar, Callout, Card, ProvenanceBadge, Slider, Stat } from "../core";
import { kEur, pct } from "./format";

const agencyName = (index: number): string => LAB_AGENCIES[index] ?? `Agency ${index + 1}`;

interface Control {
  key: keyof LabAssumptions;
  label: string;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  percent?: boolean;
  hint?: string;
}

const mainControls: readonly Control[] = [
  { key: "agencies", label: "Authorities served", min: 1, max: 6, hint: "Police, rescue, EMS and social-crisis lines, then others." },
  { key: "languages", label: "Languages validated", min: 1, max: 8 },
  { key: "platformBuildKEur", label: "Speech and translation core: build (k€)", min: 200, max: 2000, step: 50 },
  { key: "sharedBuildPremium", label: "Extra build cost of making it shared", min: 0, max: 100, unit: "%", percent: true, hint: "Isolation, shared governance and coordination." }
];

const moreControls: readonly Control[] = [
  { key: "years", label: "Horizon (years)", min: 1, max: 10 },
  { key: "integrationKEurPerAgency", label: "Integration per authority (k€)", min: 50, max: 600, step: 25 },
  { key: "languageValidationKEurPerLanguage", label: "Validation per language (k€)", min: 40, max: 300, step: 10 },
  { key: "governancePackKEur", label: "Governance pack per system (k€)", min: 60, max: 400, step: 10 },
  { key: "annualRunKEur", label: "Annual run of one platform (k€)", min: 100, max: 800, step: 25 },
  { key: "languageDomainShare", label: "Validation each authority repeats", min: 0, max: 100, unit: "%", percent: true, hint: "Its own vocabulary: medical, police, rescue." },
  { key: "governanceAgencyShare", label: "Governance that is authority-specific", min: 0, max: 100, unit: "%", percent: true, hint: "FRIA, DPIA, oversight design, training." },
  { key: "runScalingPerAgency", label: "Extra run cost per added authority", min: 0, max: 50, unit: "%", percent: true }
];

export function LabReuse() {
  const { tr } = useI18n();
  const [assumptions, setAssumptions] = useState<LabAssumptions>(DEFAULT_LAB_ASSUMPTIONS);
  const [more, setMore] = useState(false);
  const economics = useMemo(() => labEconomics(assumptions), [assumptions]);
  const { duplicated, shared } = economics;
  const names = Array.from({ length: assumptions.agencies }, (_, index) => agencyName(index));
  const set = (control: Control) => (value: number) => setAssumptions((current) => ({ ...current, [control.key]: control.percent ? value / 100 : value }));
  const slider = (control: Control) => (
    <Slider key={control.key} label={control.label} min={control.min} max={control.max} step={control.step} unit={control.unit} provenance="modelled" hint={control.hint}
      value={control.percent ? Math.round(assumptions[control.key] * 100) : assumptions[control.key]} onChange={set(control)} />
  );
  const rows: { label: string; duplicated: number; shared: number }[] = [
    { label: "Speech and translation core", duplicated: duplicated.platform, shared: shared.platform },
    { label: "Integration into each authority", duplicated: duplicated.integration, shared: shared.integration },
    { label: "Language validation", duplicated: duplicated.languages, shared: shared.languages },
    { label: "Governance and conformity evidence", duplicated: duplicated.governance, shared: shared.governance },
    { label: "One-off total", duplicated: duplicated.oneOff, shared: shared.oneOff },
    { label: "Run cost per year", duplicated: duplicated.annualRun, shared: shared.annualRun },
    { label: `Total over ${assumptions.years} years`, duplicated: duplicated.total, shared: shared.total }
  ];

  return (
    <Card title="The shared 112 Lab: reuse economics" aside={<ProvenanceBadge kind="modelled" />} className="asu-labreuse">
      <p>
        {tr("One speech and translation core, evaluated and governed once, serving the police, rescue, EMS and social-crisis lines, against each authority building its own. Every amount is a MODELLED placeholder to replace with procurement quotes.")}
      </p>

      <figure className="asu-diagram" aria-label={tr("Duplicated stacks versus one shared core with an adapter per authority")}>
        <div className="asu-dup">
          <h5>{tr("Duplicated: each authority builds and validates its own")}</h5>
          <div className="asu-stacks">
            {names.map((name) => (
              <div key={name} className="asu-stack">
                <b>{name}</b>
                <span>{tr("speech and translation core")}</span>
                <span>{assumptions.languages} {tr("language validations")}</span>
                <span>{tr("full governance pack")}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="asu-shared">
          <h5>{tr("Shared 112 Lab: one core, one evaluation, one governance base")}</h5>
          <div className="asu-core">
            <b>{tr("112 Lab core")}</b>
            <span>{tr("speech · translation · extraction")}</span>
            <span>{tr("shared evaluation and language validation")}</span>
            <span>{tr("ERICA stays the authoritative system; a human decides")}</span>
          </div>
          <div className="asu-adapters">
            {names.map((name) => (
              <div key={name} className="asu-adapter"><b>{name}</b><small>{tr("own integration, own FRIA and DPIA")}</small></div>
            ))}
          </div>
        </div>
      </figure>

      <div className="k-grid stats">
        <Stat label={`Duplicated, ${assumptions.years}-year total`} value={kEur(duplicated.total)} provenance="modelled" sub={`${kEur(duplicated.oneOff)} ${tr("one-off")} + ${kEur(duplicated.annualRun)} ${tr("a year")}`} />
        <Stat label={`Shared 112 Lab, ${assumptions.years}-year total`} value={kEur(shared.total)} provenance="modelled" tone="accent" sub={`${kEur(shared.oneOff)} ${tr("one-off")} + ${kEur(shared.annualRun)} ${tr("a year")}`} />
        <Stat label="Modelled saving" value={kEur(economics.saving)} tone={economics.saving >= 0 ? "good" : "bad"} provenance="modelled"
          sub={`${economics.savingPercent.toFixed(1)}% ${tr("of the duplicated cost")}`} />
        <Stat label="Break-even" value={economics.breakEvenAgencies === null ? "never" : `${economics.breakEvenAgencies} ${tr("authorities")}`} provenance="modelled"
          sub={economics.breakEvenAgencies === null ? "within 20 authorities" : "smallest number where sharing is no dearer"} />
        <Stat label="Agency gross expenditure, 2025" value={`${(actual2025.grossExpenditureKEur / 1000).toFixed(1)} M€`} provenance="published" sub="Scale only: it is not an input to the model" />
      </div>

      <Bar value={duplicated.total} max={Math.max(duplicated.total, shared.total)} tone="red" label={tr("Duplicated")} trailing={kEur(duplicated.total)} />
      <Bar value={shared.total} max={Math.max(duplicated.total, shared.total)} tone="mint" label={tr("Shared lab")} trailing={kEur(shared.total)} />

      {economics.saving < 0 && (
        <Callout tone="warn" title="Sharing costs more at this size">
          {tr("The shared core carries a build premium, so with few authorities duplication is cheaper. The saving appears once enough authorities reuse it.")}
        </Callout>
      )}

      <div className="asu-scroll">
        <table className="k-table asu-table asu-costs">
          <caption className="asu-sr">{tr("Cost of duplication versus the shared lab, in thousand euro")}</caption>
          <thead><tr><th scope="col">{tr("Cost")}</th><th scope="col">{tr("Duplicated")}</th><th scope="col">{tr("Shared 112 Lab")}</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}><th scope="row">{tr(row.label)}</th><td>{kEur(row.duplicated)}</td><td>{kEur(row.shared)}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="asu-muted">
        {tr("Avoided by sharing")}: {economics.avoided.platformBuilds} {tr("duplicate platform builds")}, {economics.avoided.languageValidations.toFixed(1)} {tr("language-validation sets")}, {economics.avoided.governancePacks.toFixed(1)} {tr("governance packs")}.
        {" "}{tr("Authority-specific share of validation")} {pct(assumptions.languageDomainShare)}, {tr("of governance")} {pct(assumptions.governanceAgencyShare)}.
      </p>

      <div className="asu-lab-controls">
        {mainControls.map(slider)}
      </div>
      <button type="button" className="ghost-button" aria-expanded={more} onClick={() => setMore((value) => !value)}>
        {more ? tr("Hide the other assumptions") : tr("Show the other assumptions")}
      </button>
      {more && <div className="asu-lab-controls">{moreControls.map(slider)}</div>}
    </Card>
  );
}
