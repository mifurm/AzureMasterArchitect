import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge } from "../core";
import { designControls, pilotMeasures } from "./content";

/** Tags a design control: proposed for the pilot, effect not measured. */
export function DesignBadge() {
  const { tr } = useI18n();
  return (
    <span className="k-badge trs-badge-design" title={tr("A design control proposed for the pilot. Its effect on oversight has not been measured.")}>
      {tr("DESIGN")}
    </span>
  );
}

/** Part three of the lab: the design controls and what only the pilot can measure. Static. */
export function Controls() {
  const { tr } = useI18n();
  return (
    <div className="trs-controls-view">
      <Card title="Controls that make oversight real" aside={<DesignBadge />}>
        <p>{tr("Oversight is real when checking is cheap, doubt is specific, autonomy is bounded, control can be taken back at once and every override is on the record. These are the controls the design proposes.")}</p>
        <ul className="trs-control-list">
          {designControls.map((control) => (
            <li key={control.id}>
              <h4>{tr(control.title)} <DesignBadge /></h4>
              <p>{tr(control.what)}</p>
              <p className="trs-answers"><b>{tr("Oversight need it answers")}:</b> {tr(control.answers)}</p>
              <p className="trs-inlab"><b>{tr("In this lab")}:</b> {tr(control.inLab)}</p>
            </li>
          ))}
        </ul>
        <p className="trs-hint">{tr("These are design controls proposed for the pilot. Their effect on oversight has not been measured, so they are tagged DESIGN and not MEASURED.")}</p>
      </Card>

      <Card title="Pilot will measure" aside={<ProvenanceBadge kind="unmeasured" />}>
        <p>{tr("None of this can be learned from synthetic calls. The training-room and shadow pilot has to measure it, per operator and per team, over weeks.")}</p>
        <ul className="trs-measures">
          {pilotMeasures.map((measure) => (
            <li key={measure.id}>
              <div className="trs-measure-head"><strong>{tr(measure.title)}</strong> <ProvenanceBadge kind="unmeasured" /></div>
              <span>{tr(measure.what)}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
