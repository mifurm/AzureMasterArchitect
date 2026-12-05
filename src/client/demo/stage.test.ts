// @vitest-environment node
import { describe, expect, it } from "vitest";
import { scenarios } from "../../server/data/scenarios";
import { advanceSession, approveDispatch, approveRecord, createSession, rejectDispatch } from "../../server/domain/simulation";
import type { SimulationSession } from "../../shared/types";
import { activeStageOf, stageStatesOf } from "./stage";

const play = (id: string): SimulationSession[] => {
  const definition = scenarios.find((scenario) => scenario.id === id)!;
  const snapshots = [createSession(definition)];
  while (snapshots.length <= definition.steps.length && !["awaiting-approval", "completed", "escalated", "manual"].includes(snapshots.at(-1)!.status)) {
    snapshots.push(advanceSession(snapshots.at(-1)!, definition));
  }
  return snapshots;
};

const accept = (session: SimulationSession): SimulationSession =>
  approveRecord(session, { role: "operator", acknowledgedFields: session.record!.unconfirmedFields, note: "Reviewed against the call.", expectedRevision: session.record!.revision });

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
    expect(activeStageOf(accept(approved))).toBe(7);
  });

  it("does not wait for a decision on a contact that the non-urgent agent finished, but for its record", () => {
    const finished = play("en-non-urgent").at(-1)!;
    expect(finished.status).toBe("completed");
    expect(activeStageOf(finished)).toBe(6);
  });
});

describe("the state of each stage", () => {
  it("ticks an emergency's stages as they are done, with none skipped", () => {
    const proposed = play("fi-chest-pain").at(-1)!;
    expect(stageStatesOf(undefined)).toEqual(["active", "pending", "pending", "pending", "pending", "pending", "pending"]);
    expect(stageStatesOf(proposed)).toEqual(["complete", "complete", "complete", "complete", "complete", "active", "pending"]);
    expect(stageStatesOf(accept(approveDispatch(proposed, "operator", "MED-214")))).toEqual(Array(7).fill("complete"));
  });

  it("does not tick the stages that a contained contact never goes through: nobody guided, located, proposed or decided anything", () => {
    const [created, arrival, finished] = play("en-non-urgent");
    // Before anything is said nobody knows what kind of contact it is, so nothing is skipped yet.
    expect(stageStatesOf(created)).toEqual(["active", "pending", "pending", "pending", "pending", "pending", "pending"]);
    expect(stageStatesOf(arrival)).toEqual(["complete", "active", "skipped", "skipped", "skipped", "skipped", "pending"]);
    // Done: the call was heard and understood, and what is left is the record that its agent drafted.
    expect(stageStatesOf(finished)).toEqual(["complete", "complete", "skipped", "skipped", "skipped", "skipped", "active"]);
    expect(stageStatesOf(accept(finished))).toEqual(["complete", "complete", "skipped", "skipped", "skipped", "skipped", "complete"]);
  });

  it("does not call a contact that hides an emergency contained: its strip is the emergency's, and stops where the automation did", () => {
    const stopped = play("en-hidden-emergency").at(-1)!;
    expect(stopped.status).toBe("escalated");
    const states = stageStatesOf(stopped);
    expect(states).not.toContain("skipped");
    // Nothing is under way and nothing is "complete" that nobody did: the stage it had reached and the ones before the record say a person has the call.
    expect(states).not.toContain("active");
    expect(states[0]).toBe("complete");
    expect(states.slice(activeStageOf(stopped), 6).every((state) => state === "stopped")).toBe(true);
    expect(states.at(-1)).toBe("pending");
  });

  it("goes on as before when a person has already decided, even if the call is escalated afterwards", () => {
    const approved = approveDispatch(play("fi-chest-pain").at(-1)!, "operator", "MED-214");
    expect(stageStatesOf({ ...approved, status: "escalated" })).toEqual(stageStatesOf(approved));
    expect(stageStatesOf({ ...approved, status: "escalated" })).not.toContain("stopped");
  });
});
