import { targets } from "../../../shared/ministry/core/baseline";
import type { LabMeta } from "../core/types";

export { LocationLab } from "./LocationLab";
export { AgentTraceLab } from "./AgentTraceLab";

export const locationMeta: LabMeta = {
  id: "location-truth",
  title: "Where is the caller?",
  tagline: "The spoken address is the weak link of a 112 call: the resolver ranks candidates with reasons, cross-checks the handset position, flags a conflict, and never confirms a location; a human does.",
  kpi: "Alarm delay (hälytysviive): the right unit to the right place",
  chapter: null,
  notes: {
    message: "Pick the ambiguous street: seven equal candidates, no guess. Then switch the handset to another city and watch the conflict banner. Nothing proceeds without the operator pressing Confirm. The numbers shown are measured now on invented, typed utterances and include the cases it gets wrong.",
    transition: "That was where the caller is. Now: how can AI agents be allowed to work at all in a public authority?"
  }
};

export const agentTraceMeta: LabMeta = {
  id: "agent-trace",
  title: "Inside the agents",
  tagline: "Bounded agents with declared tools and autonomy levels, every step traced and nothing able to dispatch: how AI agents can work in public authority.",
  kpi: `Human decision authority and traceability (AI Act high-risk obligations from ${targets.aiActHighRiskApplies})`,
  chapter: null,
  notes: {
    message: "Play the Spoken prompt injection call. The guard removes the attack and says why. Then switch the guard off: still nothing dispatches, because no tool exists for it. The last step is always a human, and the Approve button only records approval of a proposal.",
    transition: "Agents are inspectable and bounded. The pilot is where every number on these screens gets replaced by a measurement."
  }
};
