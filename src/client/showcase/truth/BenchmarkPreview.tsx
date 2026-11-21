import { useMemo } from "react";
import { languages } from "../../../shared/ministry/core/languages";
import { generateCorpus, corpusDisclaimer } from "../../../shared/ministry/truth/corpus";
import { corpusLanguages } from "../../../shared/ministry/truth/types";
import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge } from "../core";
import { conditionsFor, type LabAssumptions } from "./assumptions";
import { percent } from "./format";

const steps: readonly { title: string; body: string }[] = [
  {
    title: "Synthetic calls",
    body: "Seeded, templated emergency calls in six languages: incident and symptom, address, callback number and patient age."
  },
  {
    title: "Assumed ASR error channel",
    body: "Injects substitutions, deletions, insertions, digit merges, cut-offs and cross-talk at an assumed word error rate and scores every word. This is the swap point for real Azure Speech output."
  },
  {
    title: "Entity extraction",
    body: "Rules pull the incident class, address, callback number and patient age out of the transcript."
  },
  {
    title: "Uncertainty flagging",
    body: "Low-confidence words, doubtful digits and failed format checks flag an entity for read-back."
  },
  {
    title: "Human read-back",
    body: "The operator confirms flagged entities with the caller. A wrong entity that was NOT flagged is a silent error."
  }
];

/** What the test is made of, shown before the first run and kept reachable afterwards. */
export function BenchmarkPreview({ assumptions }: { assumptions: LabAssumptions }) {
  const { tr } = useI18n();
  const conditions = conditionsFor(assumptions);
  const sample = useMemo(() => generateCorpus({ seed: assumptions.seed, callsPerLanguage: 1 }), [assumptions.seed]);

  return (
    <div className="truth-preview">
      <Card title="How the test works">
        <ol className="truth-steps">
          {steps.map((step) => (
            <li key={step.title}><strong>{tr(step.title)}</strong><span>{tr(step.body)}</span></li>
          ))}
        </ol>
      </Card>
      <Card title="Assumed word error rate per language and condition" aside={<ProvenanceBadge kind="modelled" />}>
        <div className="truth-scroll">
          <table className="k-table">
            <thead>
              <tr>
                <th scope="col">{tr("Language")}</th>
                {conditions.map((condition) => <th scope="col" key={condition.id}>{tr(condition.label)}</th>)}
              </tr>
            </thead>
            <tbody>
              {corpusLanguages.map((lang) => (
                <tr key={lang}>
                  <th scope="row">{languages[lang].englishName}</th>
                  {conditions.map((condition) => <td key={condition.id}>{percent(condition.targetWer[lang], 1)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="truth-hint">
          {tr("Assumptions, not measurements: Arabic and Ukrainian are assumed harder than Finnish and English, and the telephone, street and overlap conditions multiply the studio value.")}
        </p>
      </Card>
      <Card title="The synthetic corpus" aside={<ProvenanceBadge kind="measured" />}>
        <p className="truth-hint">{corpusDisclaimer}</p>
        <div className="truth-scroll">
          <table className="k-table truth-sample">
            <thead>
              <tr>
                <th scope="col">{tr("Language")}</th>
                <th scope="col">{tr("Address utterance (reference)")}</th>
                <th scope="col">{tr("Ground truth")}</th>
              </tr>
            </thead>
            <tbody>
              {sample.map((call) => (
                <tr key={call.id}>
                  <th scope="row">{languages[call.lang].englishName}</th>
                  <td lang={call.lang} dir={languages[call.lang].rtl ? "rtl" : "ltr"}>{call.utterances[1].reference}</td>
                  <td className="k-mono">{call.utterances[1].entities[0].value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
