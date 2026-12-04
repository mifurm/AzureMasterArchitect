import type { CityAgentId } from "../../../shared/ministry/city/agents";
import type { AgentView, CityObservation, OperatorPhase } from "../../../shared/ministry/city/observe";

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
    case "finished": return view.id === "dispatch" ? "Decided by a person" : view.id === "record" ? "Accepted by a person" : view.id === "nonurgent" ? "Contact closed" : "Done";
    case "not-needed": return "Not needed on this call";
    default: return observation?.operator === "took-over" ? "Ready for the operator" : "Standing by";
  }
};

export const operatorStatus = (phase: OperatorPhase, observation?: CityObservation): string => {
  switch (phase) {
    case "deciding": return observation?.gate === "waiting" ? "Your decision" : "Your review";
    case "took-over": return "Took over the call";
    case "decided": return "Decided";
    case "listening": return "In the call";
    default: return observation?.flow === "non-urgent" ? "Free for emergencies" : "Ready";
  }
};

export const flowLabel = (flow: CityObservation["flow"], operator?: OperatorPhase): string =>
  operator === "took-over" ? "Escalated: a person has the call"
    : flow === "emergency" ? "Emergency call" : flow === "non-urgent" ? "Non-urgent contact" : "Waiting for a call";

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
