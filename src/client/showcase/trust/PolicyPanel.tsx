import { useEffect, useId, useState } from "react";
import { levelInfo, redirectLevelFor, type AutonomyState, type DemotionThresholds } from "../../../shared/ministry/trust/autonomy";
import { useI18n } from "../../i18n";
import { Slider, Toggle } from "../core";

export interface PolicyPanelProps {
  state: AutonomyState;
  onPolicy(approved: boolean): void;
  onThresholds(next: DemotionThresholds): void;
  onScenario(): void;
  onWork(): void;
  onReset(): void;
}

/** What a supervisor decides: the classifier policy, the alarm thresholds, and the controls that stage the demonstration. */
export function PolicyPanel({ state, onPolicy, onThresholds, onScenario, onWork, onReset }: PolicyPanelProps) {
  const { tr } = useI18n();
  const id = useId();
  const [draft, setDraft] = useState<DemotionThresholds>(state.thresholds);
  const [containedClass, setContainedClass] = useState(true);
  const [emergencyIndicator, setEmergencyIndicator] = useState(false);
  useEffect(() => setDraft(state.thresholds), [state.thresholds]);
  const level = redirectLevelFor(state, { containedClass, emergencyIndicator });

  return (
    <div className="trs-policy">
      <Toggle label="Classifier policy allows containment" checked={state.classifierPolicy.containmentApproved} onChange={onPolicy}
        hint="Only a contained class (wrong authority, a spoken misdial), and never with an emergency indicator. Only a supervisor can change it." />

      <fieldset className="trs-tester">
        <legend>{tr("Try a contact on the non-urgent redirect")}</legend>
        <Toggle label="The classifier puts the contact in a contained class" checked={containedClass} onChange={setContainedClass} />
        <Toggle label="An emergency indicator is present" checked={emergencyIndicator} onChange={setEmergencyIndicator} />
        <p className="trs-preview" role="status">
          {tr("This contact runs at")} <b>{level} · {tr(levelInfo[level].label)}</b>. {tr("The configured level is only a ceiling for each contact: an emergency indicator means a person takes over, an uncontained class stays at recommend, and L3 needs the classifier policy.")}
        </p>
      </fieldset>

      <details className="trs-details">
        <summary>{tr("Alarm thresholds (supervisor)")}</summary>
        <div className="trs-thresholds">
          <Slider id={`${id}-override-rate`} label="Override rate above" value={Math.round(draft.overrideRate * 100)} min={0} max={100} step={5} unit="%" provenance="modelled"
            onChange={(percent) => setDraft({ ...draft, overrideRate: percent / 100 })} />
          <Slider id={`${id}-override-min`} label="Minimum proposals behind it" value={draft.overrideMinProposals} min={1} max={100} provenance="modelled"
            onChange={(overrideMinProposals) => setDraft({ ...draft, overrideMinProposals })} />
          <Slider id={`${id}-canary-rate`} label="Planted-error miss rate above" value={Math.round(draft.canaryMissRate * 100)} min={0} max={100} step={5} unit="%" provenance="modelled"
            onChange={(percent) => setDraft({ ...draft, canaryMissRate: percent / 100 })} />
          <Slider id={`${id}-canary-min`} label="Minimum planted errors behind it" value={draft.canaryMinPlanted} min={1} max={30} provenance="modelled"
            onChange={(canaryMinPlanted) => setDraft({ ...draft, canaryMinPlanted })} />
          <button type="button" className="trs-btn trs-btn-small" onClick={() => onThresholds(draft)}>{tr("Apply thresholds")}</button>
        </div>
      </details>

      <div className="trs-actions">
        <button type="button" className="trs-btn" onClick={onScenario}>{tr("Load the L3 redirect scenario")}</button>
        <button type="button" className="trs-btn" onClick={onWork}>{tr("Let more calls arrive")}</button>
        <button type="button" className="trs-btn trs-btn-ghost" onClick={onReset}>{tr("Reset the demonstration")}</button>
      </div>
      <p className="trs-hint">{tr("The audit log is append-only. Reset only restarts this synthetic demonstration.")}</p>
    </div>
  );
}
