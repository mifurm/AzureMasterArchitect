import { canDecideSimulatedResponse } from "../../shared/resources";
import { flowOf } from "../../shared/ministry/city/observe";
import type { SimulationSession } from "../../shared/types";

/**
 * How far a call has got along the seven stages of the guided demo: the stages before the returned index are done and the
 * one at it is under way. A person's decision completes DECIDE and starts DOCUMENT; the acceptance of the record completes
 * the strip, which is why the index can be the number of stages.
 */
export const activeStageOf = (session: SimulationSession | undefined, stageCount = 7): number => {
  if (!session) return 0;
  if (session.record?.status === "approved") return stageCount;
  if (session.dispatchApproved || session.dispatchRejected) return stageCount - 1;
  // A contact the non-urgent agent finished has no decision to wait for: what is left is the record it drafted.
  if (flowOf(session) === "non-urgent" && session.status === "completed") return stageCount - 1;
  if (canDecideSimulatedResponse(session)) return stageCount - 2;
  return Math.min(Math.max(0, session.stepIndex * 2 + 1), stageCount - 3);
};
