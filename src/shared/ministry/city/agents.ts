import type { Actor } from "../../types.js";
import type { AutonomyLevel } from "../trust/autonomy.js";

/**
 * The five agents of the case study (scope.md, "In scope"), each with the autonomy ceiling the scope gives it.
 * The ceiling is policy, not something the animation decides: nothing in the city may exercise a level above it.
 * Levels use the product's own vocabulary (ministry/trust/autonomy.ts): L1 recommend, L2 act with operator approval,
 * L3 act and inform. L0 here means "has done nothing yet".
 */
export type CityAgentId = "assist" | "triage" | "nonurgent" | "dispatch" | "record";

/** What the agent did in one beat. The level it needs is fixed by the kind of act, never chosen per event. */
export type Authority = "assist" | "recommend" | "draft" | "act";

export const authorityLevel: Readonly<Record<Authority, AutonomyLevel>> = { assist: "L1", recommend: "L1", draft: "L2", act: "L3" };

/** The physical control in the city that holds each agent in check. */
export type Control = "advice" | "barrier" | "stamp" | "fence";

export interface CityAgent {
  id: CityAgentId;
  /** The actor name the running product writes in its audit trail. */
  actor: Actor;
  short: string;
  /** Highest level scope.md allows. */
  ceiling: Exclude<AutonomyLevel, "L0">;
  /** scope.md says "approximately L1-L2" for triage: the second level is drawn dashed and never claimed as exercised. */
  approximate?: boolean;
  /** The scope.md wording for how the agent operates. */
  mode: string;
  control: Control;
  /** Audit actors of the running product that belong to this agent (location checks are a duty of Call Assist). */
  audit: readonly Actor[];
}

export const cityAgents: readonly CityAgent[] = [
  { id: "assist", actor: "Call Assist Agent", short: "Call Assist", ceiling: "L1", mode: "Assistive", control: "advice", audit: ["Call Assist Agent", "Location Verification Agent"] },
  { id: "triage", actor: "Triage Guidance Agent", short: "Triage Guidance", ceiling: "L2", approximate: true, mode: "Recommendation only", control: "advice", audit: ["Triage Guidance Agent"] },
  { id: "nonurgent", actor: "Non-Urgent Contact Agent", short: "Non-Urgent Contact", ceiling: "L3", mode: "Autonomous inside its boundaries", control: "fence", audit: ["Non-Urgent Contact Agent"] },
  { id: "dispatch", actor: "Dispatch Proposal Agent", short: "Dispatch Proposal", ceiling: "L1", mode: "Recommendation only", control: "barrier", audit: ["Dispatch Proposal Agent"] },
  { id: "record", actor: "Incident Record Agent", short: "Incident Record", ceiling: "L2", mode: "Autonomous drafting", control: "stamp", audit: ["Incident Record Agent"] }
];

export const agentById = (id: CityAgentId): CityAgent => {
  const agent = cityAgents.find((candidate) => candidate.id === id);
  if (!agent) throw new Error(`Unknown city agent: ${id}`);
  return agent;
};

/** The city agent an audit actor belongs to, or undefined for people, the policy engine and the system. */
export const agentForActor = (actor: Actor): CityAgent | undefined => cityAgents.find((agent) => agent.audit.includes(actor));
