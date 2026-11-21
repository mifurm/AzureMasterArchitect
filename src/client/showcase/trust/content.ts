import { sources, targets } from "../../../shared/ministry/core/baseline";
import type { SourceRef } from "../../../shared/ministry/core/provenance";
import { formatIsoDate } from "./format";

/** The date the AI Act's high-risk obligations apply to Annex III systems, read from the published baseline. */
export const aiActDate = formatIsoDate(targets.aiActHighRiskApplies);

export const aiActSource: SourceRef = {
  label: "Regulation (EU) 2024/1689 (AI Act): Article 14 Human oversight; Annex III point 5(d), emergency calls and dispatch",
  url: "https://eur-lex.europa.eu/eli/reg/2024/1689/oj/eng"
};

export const trustSources: readonly SourceRef[] = [aiActSource, sources.digitalOmnibus];

export interface DesignControl {
  id: string;
  title: string;
  what: string;
  answers: string;
  inLab: string;
}

/** Controls proposed for the pilot. They are design choices, not measured effects. */
export const designControls: readonly DesignControl[] = [
  {
    id: "evidence",
    title: "Evidence one click away",
    what: "Every field the AI fills in links to the exact words in the call that it came from. Checking costs one click, not a search through the recording.",
    answers: "Lets the operator correctly interpret the output (Article 14(4)(c)).",
    inLab: "Press Show evidence on any field in the challenge."
  },
  {
    id: "doubt",
    title: "Doubt at digit level",
    what: "The AI marks the exact digit or word it is unsure of and flags the field for read-back with the caller. Doubt is specific, not a blanket disclaimer.",
    answers: "Helps the operator understand the limits of the system and notice anomalies (Article 14(4)(a)).",
    inLab: "On records that carry doubt flags, an amber ? replaces the digit the AI is unsure of."
  },
  {
    id: "ceilings",
    title: "Autonomy ceilings per task",
    what: "Every task has a ceiling set by policy and a supervisor, not by the operator or the model. Dispatch proposals and everything said to a caller never go above: a human approves.",
    answers: "Oversight measures commensurate with the risks, the level of autonomy and the context of use (Article 14(3)).",
    inLab: "Try to raise Dispatch proposal above L2 in the Autonomy dial."
  },
  {
    id: "take-back",
    title: "Instant take-back",
    what: "One button returns a task to recommend-only. Pending actions go back to the human queue. Nothing that already ran is silently undone, and the log says so.",
    answers: "Lets a person decide not to use the system, override or reverse its output, and stop it (Article 14(4)(d) and (e)).",
    inLab: "Press Take back control in the Autonomy dial."
  },
  {
    id: "logged-overrides",
    title: "Logged overrides",
    what: "Every correction, refused change and take-back goes into an append-only audit log: who, what, why. The override rate becomes something a team can measure.",
    answers: "Makes oversight checkable afterwards, for the operator, the supervisor and an auditor.",
    inLab: "Watch the audit list fill as you use the dial."
  },
  {
    id: "canaries",
    title: "Planted-error canaries in training and live shadow",
    what: "Known errors are slipped into training sessions and into a small share of live shadow records, so the catch rate is measured instead of assumed. The challenge in this lab is a small version.",
    answers: "Turns awareness of automation bias (Article 14(4)(b)) into a number a team can track. In live work it needs staff agreement and must never delay a real emergency.",
    inLab: "The challenge you can run in the first section."
  }
];

export interface PilotMeasure {
  id: string;
  title: string;
  what: string;
}

/** What only the pilot can measure: none of these can be learned from synthetic calls. */
export const pilotMeasures: readonly PilotMeasure[] = [
  {
    id: "override-rate",
    title: "Override rate over weeks",
    what: "The share of AI proposals an operator changes, per task, per operator and per team. A rate near zero is not reassuring: it is also what rubber-stamping looks like."
  },
  {
    id: "catch-rate",
    title: "Catch rate on planted errors",
    what: "The share of planted errors an operator corrects, with its interval, per operator and per period. Each operator needs enough canaries for the interval to say anything."
  },
  {
    id: "time-to-evidence",
    title: "Time to open evidence",
    what: "How often operators open the evidence for a field, and how soon after the record appears."
  },
  {
    id: "complacency-drift",
    title: "Complacency drift",
    what: "Catch rate and evidence-opening early against late in a shift, and in the first weeks against later weeks."
  },
  {
    id: "training-effect",
    title: "Training effect",
    what: "Catch rate before and after training, and whether it still holds a few weeks later."
  },
  {
    id: "flag-effect",
    title: "Effect of doubt flags",
    what: "Catch rate with flags against without, randomised over calls and operators, with enough planted errors in each arm."
  },
  {
    id: "take-back",
    title: "Take-back and demotion",
    what: "How often operators take back control, how quickly, and how often the system demotes a task on its own and why."
  },
  {
    id: "vigilance-cost",
    title: "Cost of vigilance",
    what: "False corrections and seconds per record: what careful checking costs, so that oversight stays workable on a busy shift."
  }
];

/** How the POC's real approval gate behaves, read from the server's dispatch approval logic. */
export const approvalGateFacts: readonly string[] = [
  "Only an operator, dispatcher or supervisor can approve a dispatch. Any other role is refused.",
  "Approval is refused in manual mode and when no proposal is waiting for a decision.",
  "The location must be verified first: exactly one verified location.",
  "The chosen unit must be available and eligible.",
  "Choosing a unit other than the recommended one needs a meaningful written reason, and it is logged as an override.",
  "Rejecting a proposal needs a reason, and it switches the call to manual mode.",
  "If new evidence arrives after an approval, the decision is kept and a human must review it: nothing is changed automatically.",
  "There is no live dispatch endpoint: approval is simulated, and every step is written to the audit log."
];
