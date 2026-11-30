import type { SessionSummary, SimulationSession } from "./types.js";

/** A record field nobody has established says so in words; the list leaves such a field out rather than print it. */
const established = (text: string | undefined): string | undefined => text && text !== "Not confirmed" ? text : undefined;

/**
 * What a list of incidents needs from a session without loading it: enough to say what the call was, where, what the
 * operator decided and whether its record is closed. The Postgres list builds the same shape in SQL.
 */
export const summariseSimulation = (session: SimulationSession): SessionSummary => {
  const classification = established(session.record?.classification);
  const location = established(session.record?.location);
  return {
    id: session.id,
    scenarioId: session.scenarioId,
    createdAt: session.createdAt,
    updatedAt: session.updatedAt,
    status: session.status,
    transcriptLines: session.transcript.length,
    ...(session.record ? { recordStatus: session.record.status } : {}),
    ...(classification ? { classification } : {}),
    ...(location ? { location } : {}),
    ...(session.dispatchApproved ? { dispatch: "approved" as const } : session.dispatchRejected ? { dispatch: "rejected" as const } : {})
  };
};
