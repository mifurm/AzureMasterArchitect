import { useCallback, useState } from "react";
import { targets } from "../../../shared/ministry/core/baseline";
import type { SessionScore } from "../../../shared/ministry/trust/scoring";
import { useI18n } from "../../i18n";
import { LabFrame, ProvenanceBadge, ProvenanceLegend, Segmented, SourceList } from "../core";
import { AutonomyDial } from "./AutonomyDial";
import { Challenge } from "./Challenge";
import { Controls, DesignBadge } from "./Controls";
import { aiActDate, trustSources } from "./content";
import type { LabView } from "./types";
import "./trust.css";

/**
 * "Who is in charge?": the question for AI in 112 is not only whether the AI is accurate but whether the human really oversees it.
 * The three sections stay mounted so that a challenge in progress and the state of the dial survive switching between them.
 */
export function TrustCockpitLab() {
  const { tr } = useI18n();
  const [view, setView] = useState<LabView>("challenge");
  const [score, setScore] = useState<SessionScore | null>(null);
  const onScore = useCallback((next: SessionScore) => setScore(next), []);

  return (
    <LabFrame
      className="trs"
      eyebrow="Trust"
      title="Who is in charge?"
      subtitle="The legal question for AI in 112 is not only whether the AI is accurate, but whether the human really oversees it. Try it on yourself, measure it honestly, then see the controls that keep a person in charge."
    >
      <div className="trs-root" data-lab="trust-cockpit">
        <section className="trs-context" aria-label={tr("Why this matters now")}>
          <dl>
            <div>
              <dt>{tr("AI Act: high-risk obligations apply from")}</dt>
              <dd><b>{aiActDate}</b> <ProvenanceBadge kind="target" /></dd>
            </div>
            <div>
              <dt>{tr("AI pilot year in the performance agreement")}</dt>
              <dd><b>{targets.aiPilotYear}</b> <ProvenanceBadge kind="target" /></dd>
            </div>
          </dl>
          <p className="trs-hint">
            {tr("Annex III covers systems that evaluate and classify emergency calls or dispatch emergency services. The pilot year is the evidence year: effective human oversight has to be shown, not promised.")}
          </p>
        </section>

        <Segmented<LabView> label="Lab section" value={view} onChange={setView} options={[
          { value: "challenge", label: "1 · Catch the AI's mistakes" },
          { value: "dial", label: "2 · Autonomy dial" },
          { value: "controls", label: "3 · Controls and pilot" }
        ]} />

        <div hidden={view !== "challenge"}>
          <Challenge active={view === "challenge"} onScore={onScore} onNavigate={setView} />
        </div>
        <div hidden={view !== "dial"}>
          <AutonomyDial session={score} />
        </div>
        <div hidden={view !== "controls"}>
          <Controls />
        </div>

        <footer className="trs-footer">
          <ProvenanceLegend />
          <p className="trs-hint"><DesignBadge /> {tr("A design control proposed for the pilot. Its effect on oversight has not been measured.")}</p>
          <SourceList sources={trustSources} />
        </footer>
      </div>
    </LabFrame>
  );
}
