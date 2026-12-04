import type { CityAgentId } from "../../../shared/ministry/city/agents";
import type { AgentView, CityObservation, Handover, OperatorPhase } from "../../../shared/ministry/city/observe";

type Tr = (text: string) => string;

/** English UI text for the state of an agent or of the operator. Passed through `tr()` by the caller. */
export const agentStatus = (view: AgentView | undefined, observation?: CityObservation): string => {
  if (!view) return "Standing by";
  switch (view.phase) {
    case "working":
      return ({ assist: "Listening and structuring", triage: "Guiding the call", nonurgent: "Acting inside its script", dispatch: "Ranking units", record: "Drafting" } satisfies Record<CityAgentId, string>)[view.id];
    case "waiting-for-human":
      return view.awaits === "approval" ? "Waiting for approval" : view.awaits === "review" ? "Draft waiting for review" : "Waiting for a person";
    case "handed-over": return "Stopped: a person has the call";
    case "paused": return "Paused: manual mode";
    case "finished":
      return view.id === "dispatch" ? (view.last?.kind === "rejected" ? "Rejected by a person" : "Decided by a person")
        : view.id === "record" ? "Accepted by a person" : view.id === "nonurgent" ? "Contact closed" : "Done";
    case "not-needed": return "Not needed on this call";
    default: return observation?.operator === "took-over" ? "Ready for the operator" : "Standing by";
  }
};

export const operatorStatus = (phase: OperatorPhase, observation?: CityObservation): string => {
  switch (phase) {
    case "deciding": return observation?.gate === "waiting" ? "Your decision" : "Your review";
    case "took-over": return observation?.handover?.kind === "manual" ? "Working by hand" : "Took over the call";
    case "decided": return observation?.gate === "rejected" ? "Rejected the proposal" : "Decided";
    case "listening": return "In the call";
    default: return observation?.flow === "non-urgent" ? "Free for emergencies" : "Ready";
  }
};

export const flowLabel = (flow: CityObservation["flow"], handover?: Handover): string =>
  handover?.kind === "escalated" ? "Escalated: a person has the call"
    : handover?.kind === "rejected" ? "Proposal rejected: manual mode"
      : handover?.kind === "manual" ? "Manual mode: a person has the call"
        : flow === "emergency" ? "Emergency call" : flow === "non-urgent" ? "Non-urgent contact" : "Waiting for a call";

/** What the banner quotes is cut short: the whole text is in the ledger, and a person's reason may be as long as they like. */
const quoted = (text: string, length = 100): string => (text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text);

/**
 * What the banner says while a person has the call: why, in the words the product recorded, and what it means for the
 * agents. The three causes read differently because they are different: a policy stop, a person's "no", and a switch.
 */
export const handoverText = (handover: Handover, record: CityObservation["record"], tr: Tr): { title: string; why?: string; next: string } => {
  const { event, warning } = handover;
  switch (handover.kind) {
    case "rejected":
      return {
        title: tr("The proposal was rejected"),
        why: event ? quoted(`${tr("The person's reason")}: ${event.detail}`) : undefined,
        next: tr(record === "draft"
          ? "No unit was sent. The call continues in manual mode and the drafted record waits for a person to review it."
          : "No unit was sent. The call continues in manual mode.")
      };
    case "manual":
      return {
        title: tr("Manual mode: AI assistance is paused"),
        why: warning ? quoted(tr(warning)) : event ? quoted(tr(event.detail)) : undefined,
        next: tr("The transcript and the state of the call are kept. A person works by hand.")
      };
    case "escalated":
      return {
        title: tr("A person has the call"),
        why: event ? quoted(`${tr(event.action)}${event.evidence ? ` · ${event.evidence}` : ""}: ${event.detail}`, 120) : warning ? quoted(tr(warning)) : undefined,
        next: tr("The agent that was handling the call has stopped.")
      };
  }
};

/** A label before its number, never a number before a noun: "Lines 6" reads right in every language, where "1 lines" and Polish plurals do not. */
export const counted = (label: string, count: number | string, tr: Tr): string => `${tr(label)} ${count}`;

/** The second line of an agent's plate: what it has put into the call so far, counted from the session. Undefined while there is nothing to count. */
export const agentTally = (view: AgentView | undefined, tr: Tr): string | undefined => {
  if (!view || view.phase === "not-needed") return undefined;
  switch (view.id) {
    case "assist": return view.counts.lines || view.counts.facts ? `${counted("Lines", view.counts.lines, tr)} · ${counted("Facts", view.counts.facts, tr)}` : undefined;
    case "triage": return view.counts.questions ? counted("Questions", view.counts.questions, tr) : undefined;
    case "nonurgent": return view.acts ? counted("Script lines said", view.acts, tr) : undefined;
    case "dispatch": return view.counts.units ? `${counted("Units ranked", view.counts.units, tr)}${view.last?.kind === "decided" ? ` · ${tr("Approved by a person")}` : ""}` : undefined;
    case "record": return view.counts.drafts ? `${tr("Draft")} ${view.counts.completeness}% ${tr("complete")}` : undefined;
  }
};
