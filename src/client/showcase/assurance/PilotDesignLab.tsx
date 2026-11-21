import { sources } from "../../../shared/ministry/core/baseline";
import { Callout, LabFrame, ProvenanceLegend, SourceList } from "../core";
import { useI18n } from "../../i18n";
import { LabReuse } from "./LabReuse";
import { PhaseLadder, PilotTimeline } from "./PilotPhases";
import { PilotStudy } from "./PilotStudy";
import "./assurance.css";

export function PilotDesignLab() {
  const { tr } = useI18n();
  return (
    <div className="asu-lab" data-lab="pilot-design">
      <LabFrame
        eyebrow="Mittari 5 · pilot design"
        title="The 2027 pilot design"
        subtitle="Mittari 5 as a measurable plan: the training room first, shadow next, a human in command throughout. Every threshold is a target and every level is something the pilot will measure."
      >
        <Callout tone="info" title="Training room first">
          {tr("The training-room environment is the first place real humans can be measured without real calls. It turns the case-study hypothesis (15% shorter handling) into a number with an interval before any caller, any real data or any ERICA connection is involved.")}
        </Callout>
        <PilotTimeline />
        <PhaseLadder />
        <PilotStudy />
        <LabReuse />
        <ProvenanceLegend />
        <SourceList sources={[sources.performanceAgreement, sources.ministryAiColumn, sources.digitalOmnibus, sources.rtt]} />
      </LabFrame>
    </div>
  );
}
