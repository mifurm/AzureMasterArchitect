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

export type StageState = "complete" | "active" | "pending" | "skipped" | "stopped";

/** GUIDE, LOCATE, PROPOSE and DECIDE: what a contact that the non-urgent agent handles on its own never goes through. */
const skippedByContainedContact: ReadonlySet<number> = new Set([2, 3, 4, 5]);

/**
 * The state of each stage. A contained contact does not guide, locate, propose or decide anything, so those stages are
 * "skipped" rather than ticked: a tick would claim a decision that nobody made. A contact that turns out to hide an
 * emergency is not contained, and its strip is the emergency's. Where the Safety Policy stops the automation before any
 * decision, the stage it had reached and the ones before the record are "stopped": a person has the call, and the agents do no
 * more of them. The record is the one stage still ahead, because the agent keeps its draft for a person to review.
 */
export const stageStatesOf = (session: SimulationSession | undefined, stageCount = 7): StageState[] => {
  const active = activeStageOf(session, stageCount);
  const contained = session !== undefined && flowOf(session) === "non-urgent" && session.status !== "escalated";
  const handedOver = session?.status === "escalated" && !session.dispatchApproved && !session.dispatchRejected;
  return Array.from({ length: stageCount }, (_, index): StageState =>
    contained && stageCount === 7 && skippedByContainedContact.has(index) ? "skipped"
      : handedOver && index >= active && index < stageCount - 1 ? "stopped"
        : index < active ? "complete" : index === active ? "active" : "pending");
};
