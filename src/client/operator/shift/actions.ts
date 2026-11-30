import { useMemo } from "react";
import type { FactReview, HumanRole, IncidentRecordField, RecordReview, SimulationSession } from "../../../shared/types";
import { api } from "../../api";
import { useOperator } from "./identity";
import { useShift } from "./ShiftProvider";
import type { ShiftStore } from "./store";

/** A decision on an open live call must name the latest evidence it was made on; a scripted call has none. */
const expectedAuditId = (session: SimulationSession): string | undefined =>
  session.workflowMode === "live" && !session.callClosed ? session.audit.at(-1)?.id : undefined;

/**
 * What an operator can do to one call, each as a request the server judges. Every action resolves true when the
 * server accepted it; a refusal is kept on the call and shown to the operator, never swallowed.
 */
export const callActions = (store: ShiftStore, callId: string, role: HumanRole) => {
  const act = (operation: (session: SimulationSession) => Promise<SimulationSession>) => store.act(callId, operation);
  return {
    confirmFact: (key: string, value: string, review?: FactReview) =>
      act(session => api.confirmFact(session.id, key, value, role, review)),
    verifyLocation: (candidateId: string) =>
      act(session => api.verifyLocation(session.id, candidateId, role)),
    /** Alert a unit. Choosing one other than the recommendation needs a written reason. */
    alertUnit: (unitId: string, overrideReason?: string) =>
      act(session => api.approveDispatch(session.id, unitId, role, overrideReason, expectedAuditId(session))),
    rejectProposal: (reason: string) =>
      act(session => api.rejectDispatch(session.id, reason, role, expectedAuditId(session))),
    saveRecord: (changes: Partial<Record<IncidentRecordField, string>>, revision: number) =>
      act(session => api.updateRecord(session.id, changes, role, revision)),
    /** Switches assistance off or on. While it is off the operator carries the call by hand. */
    setAssist: (on: boolean) =>
      act(session => session.manualMode === !on ? Promise.resolve(session) : api.setManual(session.id, !on)),
    /** A note in the call log, in the operator's own words. Writing takes nothing over from the assistant, so no mode is involved. */
    addNote: (text: string) =>
      act(session => api.addOperatorNote(session.id, text)),
    /**
     * Asking for a repeat, an interpreter or a text channel is a fallback, and the server counts a fallback as the assistant being
     * off for the call. The operator is told, because the proposal they may be looking at is paused by it.
     */
    fallback: async (action: "request-repeat" | "interpreter" | "text-channel") => {
      const session = store.getState().runtime[callId]?.session;
      const wasOn = !!session && !session.manualMode && session.status !== "escalated";
      const done = await act(current => api.recordFallback(current.id, action));
      if (done && wasOn) store.notify("info", "assist-off");
      return done;
    },
    refresh: () =>
      act(session => api.session(session.id)),
    closeIncident: (review: Omit<RecordReview, "role">) =>
      store.closeIncident(callId, { ...review, role })
  };
};

export type CallActions = ReturnType<typeof callActions>;

export function useCallActions(callId: string): CallActions {
  const store = useShift();
  const { role } = useOperator();
  return useMemo(() => callActions(store, callId, role), [store, callId, role]);
}
