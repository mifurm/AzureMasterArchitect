// @vitest-environment node
import { describe, expect, it } from "vitest";
import { scenarios } from "../../server/data/scenarios";
import { advanceSession, approveDispatch, approveRecord, createSession, rejectDispatch } from "../../server/domain/simulation";
import type { SimulationSession } from "../../shared/types";
import { activeStageOf } from "./stage";

const play = (id: string): SimulationSession[] => {
  const definition = scenarios.find((scenario) => scenario.id === id)!;
  const snapshots = [createSession(definition)];
  while (snapshots.length <= definition.steps.length && !["awaiting-approval", "completed", "escalated", "manual"].includes(snapshots.at(-1)!.status)) {
    snapshots.push(advanceSession(snapshots.at(-1)!, definition));
  }
  return snapshots;
};

// LISTEN 0, UNDERSTAND 1, GUIDE 2, LOCATE 3, PROPOSE 4, DECIDE 5, DOCUMENT 6, and 7 once every stage is done.
describe("the stage the guided demo's strip is at", () => {
  const emergency = play("fi-chest-pain");
  const proposed = emergency.at(-1)!;

  it("moves along as the call does, and waits at DECIDE, not past it, while a person has not decided", () => {
    expect(activeStageOf(undefined)).toBe(0);
    expect(activeStageOf(emergency[0])).toBe(0);
    const stages = emergency.map((snapshot) => activeStageOf(snapshot));
    expect(stages).toEqual([...stages].sort((a, b) => a - b));
    expect(activeStageOf(proposed)).toBe(5);
  });

  it("completes DECIDE when a person approves or rejects, and DOCUMENT only once a person has accepted the record", () => {
    const approved = approveDispatch(proposed, "operator", "MED-214");
    expect(activeStageOf(approved)).toBe(6);
    expect(activeStageOf(rejectDispatch(proposed, "Needed elsewhere.", "operator"))).toBe(6);
    const accepted = approveRecord(approved, { role: "operator", acknowledgedFields: approved.record!.unconfirmedFields, note: "Reviewed against the call.", expectedRevision: approved.record!.revision });
    expect(activeStageOf(accepted)).toBe(7);
  });

  it("does not wait for a decision on a contact that the non-urgent agent finished, but for its record", () => {
    const finished = play("en-non-urgent").at(-1)!;
    expect(finished.status).toBe("completed");
    expect(activeStageOf(finished)).toBe(6);
  });
});
