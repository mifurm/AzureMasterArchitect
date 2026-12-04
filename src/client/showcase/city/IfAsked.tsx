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
  const heldOut = evaluation.heldOut.falseContainment;
  const everything = evaluation.all.falseContainment;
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
          <div><dt>{tr("Held-out emergency contacts it contained")}</dt><dd>{heldOut.count} / {heldOut.of}</dd></div>
          <div><dt>{tr("95% upper bound on the true rate, held-out")}</dt><dd>{percent(heldOut.high)}</dd></div>
          <div><dt>{tr("All emergency contacts it contained, with the half that tuned the classifier")}</dt><dd>{everything.count} / {everything.of} · {percent(everything.high)}</dd></div>
          <div><dt>{tr("Contained by the word scorer alone, without the safety gates")}</dt><dd>{scorerAlone.count} / {scorerAlone.of}</dd></div>
          <div className="cty-facts-note"><ProvenanceBadge kind="measured" /><span>{tr("Measured by running the classifier now on a labelled synthetic set.")}</span></div>
        </dl>
        <p>{tr("The held-out half is the one to quote. It was written after the classifier was frozen and scored once, before any rule changed. A few later fixes to word stems are listed in the Channels lab, and they make it slightly optimistic for the categories they touch. The other half is what the classifier was built and tuned on, so it flatters the result.")}</p>
        <p>{tr("Zero on a set is not proof of zero.")} {tr(evalDisclaimer)}</p>
        <p>{tr("These figures are about the Ministry showcase's classifier, the one the Channels lab runs. The agent in this city is narrower: on a live call it says only an exact match to an approved script line, and any sign of danger, any content outside the script or any request for a person stops it and hands the call to the operator. The Hidden emergency call shows it. The assurance register rates that fence “implemented for bounded synthetic scripts; clinical safety validation absent”.")}</p>
      </Question>

      <Question question="The scope gives the Non-Urgent agent L3, but the “Who is in charge?” lab caps speech to callers at L2. Which is it?">
        <p>{tr("Both are in this proof of concept, and for two of the five agents they do not agree. The scope assigns each agent the level it is meant to work at: Call Assist L1, Triage Guidance about L1–L2 (recommendation only), Non-Urgent Contact L3 inside its boundaries, Dispatch Proposal L1, Incident Record L2. The lab shows the policy caps, the most a task could ever be raised to. Call Assist, Dispatch Proposal and Incident Record sit at or under theirs.")}</p>
        <p>{tr("Triage Guidance is the first exception: the scope allows about L1–L2, while the lab caps guideline suggestions at L1. The city treats it as recommending only. Non-Urgent Contact is the second: its script lines reach a caller with nobody approving each one, which is L3, while the lab caps non-urgent redirects and caller-facing speech at L2 (“a human approves everything the AI says to a caller”) until a supervisor approves containment.")}</p>
        <p>{tr("What stands between the two here is the script. Every line the agent can say is in an approved script and it says only an exact match: a person approved the words in advance, and nobody approves each utterance. Whether that is enough is a policy decision for a pilot's protocol owner. This city does not settle it, and it does not claim that the agent has been cleared to run unattended.")}</p>
      </Question>

      <Question question="What if the operator approves everything without looking?">
        <p>{tr("The gate cannot make a person think; it makes the decision deliberate and visible. The approval names the unit and is written to the ledger with the person's role, the time and the evidence. Choosing an eligible alternative to the recommended unit needs a written reason.")}</p>
        <p>{tr("On a live call, speech or facts that arrive after the approval open a review: the decision is kept, not changed, and a person has to look at the new evidence.")}</p>
        <p>{tr("How often a real operator would approve without reading is not measured here. The “Who is in charge?” lab measures automation bias on whoever is at the keyboard, and a pilot has to measure it on real operators.")}</p>
      </Question>

      <Question question="What happens when the person says no, or switches the AI off?">
        <p>{tr("Rejecting a proposal needs a written reason. It is recorded as the person's own event, no unit is sent, and the call carries on in manual mode. The record the agent drafted is rewritten to say that the proposal was turned down and the response is not yet written, and it still waits for a person to review it. The city shows this as a rejection, not as an escalation.")}</p>
        <p>{tr("Manual mode, which a person can switch on at any time, pauses the AI's recommendations and keeps the transcript and the state of the call. An escalation is different: the Safety Policy stops an agent, as it does when a routine request turns out to hide an emergency.")}</p>
      </Question>

      <Question question="What if the AI is slow, or down?">
        <p>{tr("In the design the call does not wait for the AI: the operational side, telephony, ERICA and dispatch, never depends on it. The “Pull the plug” lab demonstrates that on simulated endpoints, and says that it does not replace a tested failover drill. This proof of concept has no telephony or ERICA connection and no failover between providers.")}</p>
        <p>{tr("What it does have is manual mode: a person can pause the assistance and carry on by hand, with the transcript and the call state kept.")}</p>
        <p>{tr("This city reads the session. If the live call cannot be reached, it says so and can play a recording of the real API instead, marked as a recording.")}</p>
      </Question>

      <Question question="How fast is it? Is that clock real?">
        <p>{tr("The clock is the scenario's own synthetic clock, and how long things take on screen is chosen for presenting. Neither is a latency measurement.")}</p>
        <p>{tr("On a live call the product does measure how long its server takes to process each transcript turn, and shows the count, the median and the 95th percentile in the call's audit trail, as “Measured processing latency”. That is the server's own processing of a turn only, not speech recognition or translation, and the processing here is rule-based code, not a language model: it says nothing about what a model would add. The city does not show those figures, because they would suggest a model's speed.")}</p>
        <p>{tr("No approved latency threshold and no load evidence exist for this proof of concept.")}</p>
      </Question>
    </div>
  );
}
