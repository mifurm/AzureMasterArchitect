import type { CityAgentId } from "../../../shared/ministry/city/agents";

/**
 * What each agent is, in the words of scope.md ("In scope"), and how the city holds it in check.
 * English text; every string goes through `tr()` where it is shown.
 */
export interface AgentCopy {
  /** scope.md bullets, kept close to verbatim. */
  scope: readonly string[];
  /** What the person does with this agent's output. */
  person: string;
  control: { name: string; text: string };
  /** A caveat the demo owes the reader, when the demo behaves differently from the scope. */
  note?: string;
}

export const agentCopy: Record<CityAgentId, AgentCopy> = {
  assist: {
    scope: [
      "Transcribe calls in real time.",
      "Translate supported languages.",
      "Extract and structure caller information.",
      "Assist the operator without taking control of the call."
    ],
    person: "Confirms the facts that matter",
    control: { name: "No gate", text: "Its output is advice on the operator's screen. Nothing it produces acts by itself." },
    note: "The location check is part of Call Assist's work here; the product records it under its own name, Location Verification Agent."
  },
  triage: {
    scope: ["Guide the call taker through approved protocols.", "Recommend the next questions."],
    person: "Asks the question and judges the answer",
    control: { name: "No gate", text: "It recommends; the operator asks. The scope says approximately L1–L2, recommendation only, so the second storey is drawn dashed." }
  },
  nonurgent: {
    scope: [
      "Handle non-emergency contacts that fit approved scripts and scope.",
      "Escalate contacts that are urgent, ambiguous, unsupported, or outside policy."
    ],
    person: "Takes over at the first doubt",
    control: { name: "Fence", text: "Inside the approved script it acts on its own. At any sign of danger, doubt or a request for a person it stops, and the call goes to the operator." },
    note: "The scope gives this agent L3. The “Who is in charge?” lab caps caller-facing speech at L2, and no role can raise that cap: see the If asked tab."
  },
  dispatch: {
    scope: [
      "Propose response units based on availability, location, and required capability.",
      "Present the proposal to a human decision-maker."
    ],
    person: "Approves or rejects every dispatch",
    control: { name: "Barrier", text: "The proposal waits at the barrier. Only a person's recorded approval lifts it." }
  },
  record: {
    scope: [
      "Generate a structured incident-record draft after the call.",
      "Leave final review and acceptance to the operator."
    ],
    person: "Reviews and accepts the draft",
    control: { name: "Stamp", text: "The draft waits in the operator's tray. It counts only after a person accepts it." },
    note: "The scope says after the call; this demo drafts as soon as the call has the facts, then waits for review."
  }
};

/** What L1 to L3 mean for these agents, in the product's own vocabulary (ministry/trust/autonomy.ts), with the scope's wording on top. */
export const levelMeaning = {
  L1: "Recommend: the agent shows its output; a person decides and acts.",
  L2: "Prepare: the agent does the work on its own, a person accepts it before it counts. The scope calls this autonomous drafting.",
  L3: "Act and inform: the agent acts on its own and tells the operator, only inside its approved boundaries."
} as const;
