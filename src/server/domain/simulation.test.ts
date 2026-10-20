// @vitest-environment node

import { describe, expect, it } from "vitest";
import { getScenario } from "../data/scenarios.js";
import {
  SimulationError,
  addManualTranscript,
  advanceSession,
  approveDispatch,
  createSession,
  rejectDispatch,
  recordFallbackAction,
  setManualMode
} from "./simulation.js";

const requireScenario = (id: string) => {
  const scenario = getScenario(id);
  if (!scenario) throw new Error(`Missing test scenario ${id}`);
  return scenario;
};

describe("simulation safety policy", () => {
  it("requires an authorized human and verified location before dispatch approval", () => {
    const scenario = requireScenario("fi-chest-pain");
    let session = createSession(scenario);
    session = advanceSession(session, scenario);

    expect(() => approveDispatch(session, "operator", "MED-214")).toThrow(
      "No dispatch proposal is awaiting approval"
    );

    session = advanceSession(session, scenario);
    session = advanceSession(session, scenario);
    expect(session.status).toBe("awaiting-approval");

    expect(() => approveDispatch(session, "quality", "MED-214")).toThrow(
      "requires an operator, dispatcher, or supervisor"
    );

    const approved = approveDispatch(session, "operator", "MED-214");
    expect(approved.dispatchApproved).toBe(true);
    expect(approved.status).toBe("completed");
    expect(approved.record?.response).toContain("approved by human operator");
    expect(
      approved.audit.some((event) => event.evidence === "human-approval-event")
    ).toBe(true);
  });

  it("allows the dispatcher role to make the explicit human decision", () => {
    const scenario = requireScenario("fi-chest-pain");
    let session = createSession(scenario);
    for (let index = 0; index < scenario.steps.length; index += 1) {
      session = advanceSession(session, scenario);
    }

    const approved = approveDispatch(session, "dispatcher", "MED-214");
    expect(approved.dispatchApproved).toBe(true);
    expect(approved.audit.some((event) => event.actor === "Dispatcher")).toBe(true);
  });

  it("rejects unavailable resources and records human rejections", () => {
    const scenario = requireScenario("fi-chest-pain");
    let session = createSession(scenario);
    for (let index = 0; index < scenario.steps.length; index += 1) {
      session = advanceSession(session, scenario);
    }

    expect(() => approveDispatch(session, "operator", "MED-330")).toThrow(
      "not available"
    );
    expect(() => rejectDispatch(session, " ", "operator")).toThrow(
      "rejection reason is required"
    );

    const rejected = rejectDispatch(session, "Operator selected a different response plan.", "operator");
    expect(rejected.manualMode).toBe(true);
    expect(rejected.dispatchRejected).toBe(true);
    expect(rejected.audit.at(-1)?.actor).toBe("Operator");
  });

  it("preserves the workspace in manual fallback mode", () => {
    const scenario = requireScenario("sv-fall");
    let session = advanceSession(createSession(scenario), scenario);
    const transcriptCount = session.transcript.length;

    session = setManualMode(session, true);
    expect(session.status).toBe("manual");
    expect(session.transcript).toHaveLength(transcriptCount);
    expect(session.audit.at(-1)?.evidence).toBe("POL-FALLBACK-007");
  });

  it("captures audited operator notes only during transcription fallback", () => {
    const scenario = requireScenario("fi-noisy-audio");
    const activeSession = createSession(scenario);

    expect(() => addManualTranscript(activeSession, "Confirmed apartment 18.")).toThrow(
      "only in manual fallback mode"
    );

    let fallbackSession = advanceSession(activeSession, scenario);
    fallbackSession = recordFallbackAction(fallbackSession, "request-repeat");
    fallbackSession = addManualTranscript(
      fallbackSession,
      "Caller repeated and confirmed apartment 18."
    );

    expect(fallbackSession.manualMode).toBe(true);
    expect(fallbackSession.transcript.at(-1)?.original).toContain(
      "Manual fallback note"
    );
    expect(fallbackSession.audit.at(-1)?.evidence).toBe(
      "manual-fallback-entry"
    );
  });

  it("escalates a hidden emergency and stops non-urgent automation", () => {
    const scenario = requireScenario("en-hidden-emergency");
    const session = advanceSession(createSession(scenario), scenario);

    expect(session.status).toBe("escalated");
    expect(session.warning).toContain("Emergency indicator");
    expect(
      session.audit.some(
        (event) =>
          event.actor === "Safety Policy" &&
          event.action === "Immediate escalation"
      )
    ).toBe(true);
  });

  it("blocks dispatch when the location is ambiguous", () => {
    const scenario = requireScenario("ru-ambiguous-location");
    const session = advanceSession(createSession(scenario), scenario);

    expect(session.locations.every((location) => !location.verified)).toBe(true);
    expect(session.resources).toHaveLength(0);
    expect(() => approveDispatch(session, "operator", "MED-214")).toThrow(
      SimulationError
    );
  });
});
