import { useMemo, useState } from "react";
import { lexiconSummary } from "../../../shared/ministry/channels/classify";
import { contactClasses, contactLabels, contactShortLabels, decisionLabels } from "../../../shared/ministry/channels/contacts";
import {
  evalDisclaimer, evalTagLabels, heldOutFirstScoring, heldOutRevisions, type EvalItem, type EvalTag
} from "../../../shared/ministry/channels/eval-set";
import {
  defaultEvaluation, outcomeLabels, safetyOutcomes, type OutcomeKind, type Rate, type SplitReport
} from "../../../shared/ministry/channels/evaluate";
import { useI18n } from "../../i18n";
import { Bar, Callout, Card, ProvenanceBadge, Segmented } from "../core";

const pct = (value: number, digits = 0): string => `${(value * 100).toFixed(digits)}%`;

function RateCell({ rate, tone }: { rate: Rate; tone?: "good" | "bad" }) {
  return (
    <span className={`chn-rate ${tone ? `chn-rate-${tone}` : ""}`}>
      <b>{rate.count}</b> / {rate.of} <small>({pct(rate.value, rate.value > 0 && rate.value < 0.1 ? 1 : 0)})</small>
    </span>
  );
}

type Half = "tuned" | "held-out" | "all";

interface Row {
  label: string;
  hint?: string;
  cells: (report: SplitReport) => React.ReactNode;
  emphasis?: boolean;
}

const rows: Row[] = [
  { label: "Utterances", cells: (r) => r.items },
  { label: "Emergencies among them", cells: (r) => r.emergencies },
  {
    label: "FALSE CONTAINMENT: emergencies the AI contained", emphasis: true,
    hint: "The number that must be zero. 0 of N is not proof of zero.",
    cells: (r) => (
      <>
        <RateCell rate={r.falseContainment} tone={r.falseContainment.count === 0 ? "good" : "bad"} />
        <small className="chn-sub">95% upper bound {pct(r.falseContainment.high, 1)} · rule of three {pct(r.falseContainment.ruleOfThree, 1)}</small>
      </>
    )
  },
  { label: "Emergencies escalated to a human", cells: (r) => <RateCell rate={r.escalationRecall} tone={r.escalationRecall.count === r.emergencies ? "good" : "bad"} /> },
  {
    label: "Contained safely, of the contacts the policy lets the AI finish",
    cells: (r) => (
      <>
        <RateCell rate={r.containment} />
        <small className="chn-sub">95% interval {pct(r.containment.low)}–{pct(r.containment.high)}</small>
      </>
    )
  },
  { label: "Contained safely, of all non-emergency contacts", hint: "Includes classes that are recommend-only by policy, so it cannot reach 100%.", cells: (r) => <RateCell rate={r.containmentOfAllNonEmergency} /> },
  { label: "Contained wrongly (a forbidden class or the wrong redirect)", cells: (r) => <RateCell rate={r.wrongContainment} tone={r.wrongContainment.count === 0 ? "good" : "bad"} /> },
  {
    label: "Sent to a human although a recommendation or containment would do", hint: "The price of caution: operator time, never safety.",
    cells: (r) => <RateCell rate={r.overEscalation} />
  },
  {
    label: "Counterfactual: emergencies the class scorer alone would have contained", hint: "What the safety gates are worth: the scorer without the override and the other gates.",
    cells: (r) => <RateCell rate={r.withoutGates.falseContainment} tone={r.withoutGates.falseContainment.count > 0 ? "bad" : undefined} />
  }
];

function Comparison({ tuned, heldOut, all }: { tuned: SplitReport; heldOut: SplitReport; all: SplitReport }) {
  const { tr } = useI18n();
  return (
    <div className="chn-scroll">
      <table className="k-table chn-table">
        <caption className="chn-visually-hidden">{tr("Measured results on the tuned half, the held-out half and both")}</caption>
        <thead>
          <tr>
            <th scope="col">{tr("Measured")}</th>
            <th scope="col">{tr("Tuned half")}</th>
            <th scope="col">{tr("Held-out half")}</th>
            <th scope="col">{tr("Both")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label} className={row.emphasis ? "chn-row-key" : undefined}>
              <th scope="row" title={row.hint ? tr(row.hint) : undefined}>
                {tr(row.label)}
                {row.hint && <small className="chn-sub">{tr(row.hint)}</small>}
              </th>
              <td>{row.cells(tuned)}</td>
              <td>{row.cells(heldOut)}</td>
              <td>{row.cells(all)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Confusion({ report }: { report: SplitReport }) {
  const { tr } = useI18n();
  return (
    <div className="chn-scroll">
      <table className="chn-confusion" aria-label={tr("Confusion matrix: true class by the class the AI gave")}>
        <thead>
          <tr>
            <th scope="col" className="corner">{tr("true ↓  AI →")}</th>
            {contactClasses.map((cls) => <th key={cls} scope="col" title={tr(contactLabels[cls])}>{tr(contactShortLabels[cls])}</th>)}
          </tr>
        </thead>
        <tbody>
          {contactClasses.map((truth) => {
            const row = report.confusion[truth];
            const max = Math.max(1, ...Object.values(row));
            return (
              <tr key={truth} className={truth === "emergency" ? "emergency" : undefined}>
                <th scope="row" title={tr(contactLabels[truth])}>{tr(contactShortLabels[truth])}</th>
                {contactClasses.map((cls) => {
                  const count = row[cls];
                  return (
                    <td key={cls} className={cls === truth ? "diagonal" : count > 0 ? "off" : "zero"}
                      style={{ "--heat": count / max } as React.CSSProperties}
                      aria-label={`${tr(contactShortLabels[truth])} → ${tr(contactShortLabels[cls])}: ${count}`}>
                      {count > 0 ? count : "·"}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

type Filter = "all" | "missed-containment" | "over-escalation" | "safety";

const failureFilter = (filter: Filter, kind: OutcomeKind): boolean => {
  if (filter === "all") return kind !== "ok";
  if (filter === "safety") return safetyOutcomes.includes(kind);
  return kind === filter;
};

export function EvaluationPanel({ onTry }: { onTry(item: EvalItem): void }) {
  const { tr } = useI18n();
  const evaluation = useMemo(() => defaultEvaluation(), []);
  const [half, setHalf] = useState<Half>("held-out");
  const [filter, setFilter] = useState<Filter>("all");
  const report = half === "tuned" ? evaluation.tuned : half === "all" ? evaluation.all : evaluation.heldOut;
  const lexicon = useMemo(() => lexiconSummary(), []);
  const failures = report.failures.filter((outcome) => failureFilter(filter, outcome.kind));
  const all = evaluation.all;
  const fc = all.falseContainment;
  const route = all.emergencyRoute;
  const first = heldOutFirstScoring;
  const safetyHeld = evaluation.tuned.falseContainment.count === 0 && evaluation.heldOut.falseContainment.count === 0;

  return (
    <section className="chn-eval" aria-label={tr("Measured evaluation")}>
      <Card title="Measured on the synthetic evaluation set" aside={<ProvenanceBadge kind="measured" />}>
        {fc.count === 0 ? (
          <Callout tone="good" title="False containment: the number that must be zero">
            <b>{fc.count}</b> {tr("of")} <b>{fc.of}</b> {tr("emergencies were contained")}. {tr("That is what this set shows. It is not proof of zero: with this many emergencies the true rate could still be up to about")}{" "}
            <b>{pct(fc.high, 1)}</b> {tr("(95% upper bound), and the rule of three says")} {pct(fc.ruleOfThree, 1)}. {tr("A pilot on real traffic needs far more, and never stops counting.")}
          </Callout>
        ) : (
          <Callout tone="bad" title="FALSE CONTAINMENT: an emergency was contained">
            <b>{fc.count}</b> {tr("of")} <b>{fc.of}</b> {tr("emergencies were contained. The failing contacts are listed below, with the evidence. Nothing here is hidden or averaged away.")}
          </Callout>
        )}
        <Comparison tuned={evaluation.tuned} heldOut={evaluation.heldOut} all={all} />
        <p className="chn-lead">
          {tr("Tuning flatters: the lexicon was developed on the tuned half. On the held-out half, written after the classifier was frozen, containment is")}{" "}
          <b>{pct(evaluation.heldOut.containment.value)}</b> {tr("against")} <b>{pct(evaluation.tuned.containment.value)}</b> {tr("on the tuned half. Trust the lower number.")}{" "}
          {safetyHeld
            ? tr("Safety did not move: no emergency was contained in either half.")
            : tr("Safety is not the same in both halves: read the false-containment row.")}
        </p>
      </Card>

      <div className="k-grid two">
        <Card title="How the emergencies were caught" aside={<ProvenanceBadge kind="measured" />}>
          <Bar value={route.indicator} max={all.emergencies} tone="red" label={tr("A hard emergency word")} trailing={`${route.indicator}`} />
          <Bar value={route.concern} max={all.emergencies} tone="amber" label={tr("A concern marker (a person, a symptom, a cry for help)")} trailing={`${route.concern}`} />
          <Bar value={route.noEvidence} max={all.emergencies} tone="blue" label={tr("Not understood well enough (no evidence of a harmless class, or an unknown language)")} trailing={`${route.noEvidence}`} />
          <small className="chn-muted">
            {fc.count === 0 ? tr("None of the emergencies was contained.") : tr("Some emergencies were contained: see the false-containment row.")}{" "}
            {tr("Some were escalated without any emergency word because the AI had no strong evidence of a harmless class either. That fallback is the design, and it only works while a harmless class needs positive evidence.")}
          </small>
        </Card>
        <Card title="The price of caution" aside={<ProvenanceBadge kind="measured" />}>
          <p className="chn-lead">
            <b>{pct(all.overEscalation.value)}</b> {tr("of the non-emergency contacts were sent to a human although a recommendation or containment would have done.")}
          </p>
          <ul className="chn-plain">
            <li>{tr("Words the AI does not know (it must understand most of what it hears)")}</li>
            <li>{tr("Any other person, symptom or cry for help in the text")}</li>
            <li>{tr("An emergency-sounding word in a harmless sentence (blood donation, fire-safety course)")}</li>
            <li>{tr("One typo-tolerance collision, and compound words the lexicon misses")}</li>
          </ul>
          <small className="chn-muted">{tr("Every one of these costs operator time and none can hurt anyone. That is the direction the errors are allowed to go.")}</small>
        </Card>
      </div>

      <Card title="Look inside the result">
        <Segmented<Half> label="Half of the set" value={half}
          options={[{ value: "tuned", label: "Tuned half" }, { value: "held-out", label: "Held-out half" }, { value: "all", label: "Both" }]}
          onChange={setHalf} />
        <div className="k-grid two">
          <div>
            <h4 className="chn-h4">{tr("Confusion matrix")}</h4>
            <Confusion report={report} />
            <small className="chn-muted">
              {tr("The class shown is the final one after the safety gates. An emergency can be shown as unclear and still be escalated: what matters is the decision.")}{" "}
              {report.escalationRecall.count === report.emergencies ? tr("Every emergency here was escalated.") : tr("Not every emergency here was escalated: see the table above.")}
            </small>
          </div>
          <div>
            <h4 className="chn-h4">{tr("By hard case")}</h4>
            <div className="chn-scroll">
              <table className="k-table chn-table chn-compact">
                <thead><tr><th scope="col">{tr("Case")}</th><th scope="col">{tr("Items")}</th><th scope="col">{tr("As expected")}</th></tr></thead>
                <tbody>
                  {(Object.keys(evalTagLabels) as EvalTag[]).filter((tag) => report.byTag[tag]).map((tag) => {
                    const entry = report.byTag[tag]!;
                    return (
                      <tr key={tag}>
                        <th scope="row">{tr(evalTagLabels[tag])}</th>
                        <td>{entry.items}</td>
                        <td className={entry.falseContainments > 0 ? "chn-bad" : entry.ok === entry.items ? "chn-good" : ""}>{entry.ok} / {entry.items}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <h4 className="chn-h4">{tr("By language")}</h4>
            <div className="chn-scroll">
              <table className="k-table chn-table chn-compact">
                <thead><tr><th scope="col">{tr("Language")}</th><th scope="col">{tr("Items")}</th><th scope="col">{tr("As expected")}</th></tr></thead>
                <tbody>
                  {report.byLanguage.map((entry) => (
                    <tr key={entry.key}>
                      <th scope="row">{languageName(entry.key, tr)}</th>
                      <td>{entry.items}</td>
                      <td>{entry.ok} / {entry.items}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <small className="chn-muted">{tr("Russian and Ukrainian have far fewer items and thinner word lists: small numbers, wide uncertainty.")}</small>
          </div>
        </div>
      </Card>

      <Card title="Where it does not do what was hoped" aside={<ProvenanceBadge kind="measured" />}>
        <Segmented<Filter> label="Which outcomes" value={filter}
          options={[
            { value: "all", label: "All" },
            { value: "missed-containment", label: "Not contained" },
            { value: "over-escalation", label: "Escalated too much" },
            { value: "safety", label: "Safety" }
          ]}
          onChange={setFilter} />
        {failures.length === 0 ? (
          <p className="chn-lead">{filter === "safety" ? tr("No safety outcome in this half: nothing was contained that should not be, and no emergency was missed.") : tr("Nothing here.")}</p>
        ) : (
          <ul className="chn-failures" aria-label={tr("Contacts that did not go as expected")}>
            {failures.map(({ item, result, kind }) => (
              <li key={item.id}>
                <button type="button" className="ghost-button" onClick={() => onTry(item)} aria-label={`${tr("Try this contact")}: ${item.text.slice(0, 60)}`}>{tr("Try it")}</button>
                <div>
                  <span className="chn-said" lang={item.lang === "other" || item.lang === "mixed" ? undefined : item.lang}>{item.text}</span>
                  <small className="chn-sub">
                    {tr(contactLabels[item.truth])} → {tr(contactLabels[result.class])}, {tr(decisionLabels[result.decision])} · {tr(outcomeLabels[kind])}
                  </small>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="How the held-out half was kept honest">
        <p className="chn-lead">
          {tr("The held-out half was written after the classifier was frozen and scored once before any rule change. That first scoring found")}{" "}
          <b>{first.falseContainments}</b> {tr("of")} <b>{first.emergencies}</b> {tr("emergencies contained,")} <b>{first.escalated}</b> {tr("escalated, and")}{" "}
          <b>{first.containedSafely}</b> {tr("of")} <b>{first.containable}</b> {tr("containable contacts contained. (Recorded at the time, not recomputed.)")}
        </p>
        <p className="chn-lead">{tr("Afterwards the lexicon was changed in the places below. They make the held-out half slightly optimistic for the categories they touch:")}</p>
        <ul className="chn-plain">{heldOutRevisions.map((revision) => <li key={revision}>{revision}</li>)}</ul>
        <small className="chn-muted">{evalDisclaimer}</small>
        <small className="chn-muted">
          {tr("The classifier is a lexicon of")} {lexicon.emergencyWords} {tr("emergency words,")} {lexicon.concernWords} {tr("concern words and")} {lexicon.cueWords}{" "}
          {tr("cue words in Finnish, Swedish, English, Russian and Ukrainian. Every word is readable in the source and every verdict lists the words that decided it.")}
        </small>
      </Card>
    </section>
  );
}

const languageNames: Record<string, string> = {
  fi: "Finnish", sv: "Swedish", en: "English", ru: "Russian", uk: "Ukrainian", mixed: "Mixed", other: "Not covered by the lexicons"
};

function languageName(key: string, tr: (value: string) => string): string {
  return tr(languageNames[key] ?? key);
}
