import type { SimulationSession } from "../../types.js";

/**
 * A run of the real API, recorded in-process with `npm run city:record` and kept in the repository, so that the city can be
 * shown when the live API or its database is not there. Nothing in it is written by hand: every session, audit event and
 * refusal is what the real routes answered when the recording was made.
 */
export type StoryId = "emergency" | "non-urgent" | "hidden";

export interface RecordedStep {
  label: string;
  /** What moved the call here: the scenario's own next step, or a person's decision. */
  by: "advance" | "approve-unit" | "accept-record";
  session: SimulationSession;
}

export type ProbeId = "agent-role" | "wrong-role" | "no-proposal" | "identity";

export interface RecordedProbe {
  id: ProbeId;
  status: number;
  message: string;
  details: string[];
  /** The session was read before and after and nothing had changed. */
  unchanged: boolean;
  auditEvents: number;
  /** How the server was set up for this question, when it differs from the demo's default of no authentication. */
  setup?: string;
}

export interface RecordedAudit {
  verified: boolean;
  eventCount: number;
  storedHead: string;
}

export interface CityRecording {
  recordedAt: string;
  commit?: string;
  /** Each story carries the server's verdict on the audit chain of its own call, taken when the call had ended. */
  stories: Record<StoryId, { scenarioId: string; steps: RecordedStep[]; audit: RecordedAudit }>;
  probes: RecordedProbe[];
}
