import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge, Slider, Toggle } from "../core";
import { policySummary } from "../../../shared/ministry/truth/uncertainty";
import { corpusLanguages } from "../../../shared/ministry/truth/types";
import {
  conditionsFor, defaultAssumptions, maxCallsPerLanguage, policyFor, type LabAssumptions
} from "./assumptions";
import { percent, times } from "./format";

interface Props {
  value: LabAssumptions;
  onChange(next: LabAssumptions): void;
  disabled?: boolean;
}

/** Every number in this card is an assumption, not a measurement. Editing re-runs only when the audience asks. */
export function AssumptionsCard({ value, onChange, disabled = false }: Props) {
  const { tr } = useI18n();
  const set = <Key extends keyof LabAssumptions>(key: Key, next: LabAssumptions[Key]) => onChange({ ...value, [key]: next });
  const conditions = conditionsFor(value);
  const policy = policyFor(value);

  return (
    <Card title="Assumptions" aside={<ProvenanceBadge kind="modelled" />} className="truth-assume">
      <p className="truth-hint">
        {tr("No word error rate for real 112 audio is published. These values are editable assumptions; the pilot replaces them with measurements.")}
      </p>
      <fieldset className="truth-fields" disabled={disabled}>
        <legend className="truth-sr">{tr("Assumptions")}</legend>
        <Slider label="Studio WER scale" value={value.studioScale} min={0.5} max={2} step={0.05} format={times}
          hint="Scales the assumed studio WER of every language (4 to 9% at 1.00×)." onChange={(next) => set("studioScale", next)} />
        <Slider label="Telephone line multiplier" value={value.telephonyMultiplier} min={1} max={3} step={0.1} format={times}
          onChange={(next) => set("telephonyMultiplier", next)} />
        <Slider label="Noisy street multiplier" value={value.noisyMultiplier} min={1.5} max={5} step={0.1} format={times}
          onChange={(next) => set("noisyMultiplier", next)} />
        <Slider label="Overlap and crying multiplier" value={value.overlapMultiplier} min={2} max={6} step={0.1} format={times}
          onChange={(next) => set("overlapMultiplier", next)} />
        <Slider label="Entity error multiplier" value={value.entityErrorMultiplier} min={1} max={4} step={0.1} format={times}
          hint="Digits and names are corrupted this many times more often than other words."
          onChange={(next) => set("entityErrorMultiplier", next)} />
        <Slider label="Error recall" value={value.errorRecall} min={0.1} max={0.95} step={0.05} format={(next) => percent(next)}
          hint="Chance that a corrupted word is given low confidence, so the pipeline can see it."
          onChange={(next) => set("errorRecall", next)} />
        <Slider label="False alarm" value={value.falseAlarm} min={0} max={0.3} step={0.01} format={(next) => percent(next)}
          hint="Chance that a correct word is given low confidence anyway: the main driver of the flag burden."
          onChange={(next) => set("falseAlarm", next)} />
        <Slider label="Flag threshold" value={value.flagThreshold} min={0.3} max={0.95} step={0.05} format={(next) => next.toFixed(2)}
          hint={`Words below this confidence flag an entity; digits use ${policy.digitConfidence.toFixed(2)}.`}
          onChange={(next) => set("flagThreshold", next)} />
        <Toggle label="Format checks" checked={value.formatChecks} onChange={(next) => set("formatChecks", next)}
          hint="Phone numbers that are not Finnish mobile numbers, addresses without municipality and impossible ages are flagged." />
        <Slider label="Calls per language" value={value.callsPerLanguage} min={5} max={maxCallsPerLanguage} step={5}
          hint="More calls narrow the confidence intervals and take longer." onChange={(next) => set("callsPerLanguage", next)} />
        <label className="truth-field" htmlFor="truth-seed">
          <span>{tr("Seed")}</span>
          <input id="truth-seed" type="number" inputMode="numeric" min={0} max={999999} step={1} value={value.seed}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (Number.isInteger(next) && next >= 0) set("seed", next);
            }} />
          <small>{tr("The same seed gives the same numbers.")}</small>
        </label>
      </fieldset>
      <div className="truth-assumed" aria-label={tr("Assumed word error rate per condition, simple mean over languages")}>
        <h4>{tr("Assumed WER, simple mean over languages")}</h4>
        <ul>
          {conditions.map((condition) => {
            const mean = corpusLanguages.reduce((sum, lang) => sum + condition.targetWer[lang], 0) / corpusLanguages.length;
            return <li key={condition.id}><span>{tr(condition.label)}</span><b>{percent(mean, 1)}</b></li>;
          })}
        </ul>
      </div>
      <ul className="truth-policy" aria-label={tr("Read-back policy")}>
        {policySummary(policy).map((line) => <li key={line}>{line}</li>)}
      </ul>
      <button type="button" className="truth-btn truth-btn-ghost" disabled={disabled}
        onClick={() => onChange(defaultAssumptions(value.callsPerLanguage, value.seed))}>
        {tr("Reset assumptions")}
      </button>
    </Card>
  );
}
