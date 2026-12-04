import { useMemo, type ReactNode } from "react";
import { evalDisclaimer } from "../../../shared/ministry/channels/eval-set";
import { defaultEvaluation } from "../../../shared/ministry/channels/evaluate";
import { useI18n } from "../../i18n";
import { ProvenanceBadge } from "../core";

const percent = (value: number): string => `${(value * 100).toFixed(1)}%`;

function Question({ question, children }: { question: string; children: ReactNode }) {
  const { tr } = useI18n();
  return (
    <details className="cty-qa">
      <summary>{tr(question)}</summary>
      <div className="cty-qa-body">{children}</div>
    </details>
  );
}

/**
 * The awkward questions a careful customer asks about autonomy, each answered with what this proof of concept does and
 * does not show. Loaded on demand: the measured answer pulls in the non-urgent evaluation set.
 */
export default function IfAsked() {
  const { tr } = useI18n();
  const evaluation = useMemo(() => defaultEvaluation(), []);
  const contained = evaluation.all.falseContainment;
  const scorerAlone = evaluation.all.withoutGates.falseContainment;
  return (
    <div className="cty-asked">
      <p className="cty-muted">{tr("The questions a careful customer asks about autonomy, with the honest answer for this proof of concept.")}</p>

      <Question question="Anyone can type “operator”. How do you know a person approved?">
        <p>{tr("In this proof of concept, you do not. Nobody signs in: the role is a field in the request, as the assurance register says. The server still refuses what it can check: an agent's name is not a role, an executive may not approve, and nothing can be approved while no proposal is waiting. Those are the first three questions in Test the gate.")}</p>
        <p>{tr("With sign-in switched on, the server also compares the role in the request with the roles of the signed-in identity. An agent's identity asking to act as the operator is refused: that is the recorded fourth question.")}</p>
        <p>{tr("A deployment needs the Ministry's own identity provider and access rules. That is pilot work; this city does not show it.")}</p>
      </Question>

      <Question question="Could the Non-Urgent Contact agent ever send someone in danger away?">
        <dl className="cty-facts">
          <div><dt>{tr("Emergency contacts it contained")}</dt><dd>{contained.count} / {contained.of}</dd></div>
          <div><dt>{tr("95% upper bound on the true rate")}</dt><dd>{percent(contained.high)}</dd></div>
          <div><dt>{tr("Contained by the word scorer alone, without the safety gates")}</dt><dd>{scorerAlone.count} / {scorerAlone.of}</dd></div>
          <div className="cty-facts-note"><ProvenanceBadge kind="measured" /><span>{tr("Measured by running the classifier now on a labelled synthetic set.")}</span></div>
        </dl>
        <p>{tr("Zero on a set is not proof of zero.")} {tr(evalDisclaimer)}</p>
        <p>{tr("On a live call the fence is narrower still: the agent says only an exact match to an approved script line. Any sign of danger, any content outside the script or any request for a person stops it and hands the call to the operator. The Hidden emergency call shows it.")}</p>
      </Question>

      <Question question="What if the operator approves everything without looking?">
        <p>{tr("The gate cannot make a person think; it makes the decision deliberate and visible. The approval names the unit and is written to the ledger with the person's role, the time and the evidence. Choosing an eligible alternative to the recommended unit needs a written reason, and speech or facts that arrive after the approval reopen it for review.")}</p>
        <p>{tr("How often a real operator would approve without reading is not measured here. The “Who is in charge?” lab measures automation bias on whoever is at the keyboard, and a pilot has to measure it on real operators.")}</p>
      </Question>

      <Question question="What if the AI is slow, or down?">
        <p>{tr("The call does not wait for it. The operator can pause assistance and carry on by hand, with the transcript and the call state kept. The “Pull the plug” lab breaks the simulated AI during a call to show the operator's side.")}</p>
        <p>{tr("This city reads the session. If the live call cannot be reached, it says so and can play a recording of the real API instead, marked as a recording.")}</p>
      </Question>

      <Question question="How fast is it? Is that clock real?">
        <p>{tr("The clock is the scenario's own synthetic clock, and how long things take on screen is chosen for presenting. Neither is a latency measurement. No latency or cost budget has been approved or measured in this proof of concept, and the city does not claim one.")}</p>
      </Question>
    </div>
  );
}
