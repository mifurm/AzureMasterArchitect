import { randomUUID } from "node:crypto";
import type {
  AuditEvent,
  Fact,
  HumanRole,
  Scenario,
  SimulationSession
} from "../../shared/types.js";

export class SimulationError extends Error {
  constructor(
    message: string,
    readonly statusCode = 400
  ) {
    super(message);
  }
}

const now = () => new Date().toISOString();

const auditEvent = (
  event: Omit<AuditEvent, "id" | "timestamp">
): AuditEvent => ({
  ...event,
  id: randomUUID(),
  timestamp: now()
});

const mergeFacts = (current: Fact[], incoming: Fact[] = []): Fact[] => {
  const merged = new Map(current.map((item) => [item.key, item]));
  for (const item of incoming) {
    merged.set(item.key, item);
  }
  return [...merged.values()];
};

export const createSession = (scenario: Scenario): SimulationSession => {
  const timestamp = now();
  return {
    id: randomUUID(),
    scenarioId: scenario.id,
    createdAt: timestamp,
    updatedAt: timestamp,
    status: "ready",
    stepIndex: -1,
    transcript: [],
    facts: [],
    guidance: [],
    locations: [],
    resources: [],
    audit: [
      auditEvent({
        actor: "System",
        action: "Simulation session created",
        detail: `${scenario.title} loaded with synthetic data only.`,
        level: "info",
        evidence: "scenario-catalog-2026.10"
      })
    ],
    manualMode: false,
    dispatchApproved: false,
    dispatchRejected: false
  };
};

export const advanceSession = (
  session: SimulationSession,
  scenario: Scenario
): SimulationSession => {
  if (session.status === "completed" || session.dispatchApproved) {
    throw new SimulationError("The simulation has already completed.");
  }

  const nextIndex = session.stepIndex + 1;
  const step = scenario.steps[nextIndex];
  if (!step) {
    return {
      ...session,
      status: scenario.kind === "non-urgent" ? "completed" : session.status,
      updatedAt: now()
    };
  }

  const nextStatus =
    step.status ??
    (nextIndex === scenario.steps.length - 1
      ? scenario.kind === "emergency"
        ? "awaiting-approval"
        : "completed"
      : "active");

  return {
    ...session,
    updatedAt: now(),
    stepIndex: nextIndex,
    status: nextStatus,
    transcript: [...session.transcript, ...step.transcript],
    facts: mergeFacts(session.facts, step.facts),
    guidance: step.guidance ?? session.guidance,
    locations: step.locations ?? session.locations,
    resources: step.resources ?? session.resources,
    record: step.record ?? session.record,
    warning: step.warning,
    manualMode: nextStatus === "manual" ? true : session.manualMode,
    audit: [
      ...session.audit,
      auditEvent({
        actor: "System",
        action: `Step ${nextIndex + 1}: ${step.label}`,
        detail: `Scenario advanced to "${step.label}".`,
        level: "info"
      }),
      ...step.events.map(auditEvent)
    ]
  };
};

export const setManualMode = (
  session: SimulationSession,
  enabled: boolean,
  actor: "Operator" | "System" = "Operator"
): SimulationSession => ({
  ...session,
  updatedAt: now(),
  manualMode: enabled,
  status: enabled ? "manual" : session.status === "manual" ? "active" : session.status,
  audit: [
    ...session.audit,
    auditEvent({
      actor,
      action: enabled ? "Manual mode enabled" : "AI assistance resumed",
      detail: enabled
        ? "AI recommendations are paused. The operator retains the call workspace."
        : "Bounded assistive capabilities are available again.",
      level: enabled ? "warning" : "success",
      evidence: "POL-FALLBACK-007"
    })
  ]
});

export const approveDispatch = (
  session: SimulationSession,
  role: HumanRole,
  unitId: string
): SimulationSession => {
  if (!["operator", "dispatcher", "supervisor"].includes(role)) {
    throw new SimulationError(
      "Dispatch approval requires an operator, dispatcher, or supervisor role.",
      403
    );
  }
  if (session.manualMode) {
    throw new SimulationError("Dispatch proposals are unavailable in manual mode.");
  }
  if (session.status !== "awaiting-approval") {
    throw new SimulationError("No dispatch proposal is awaiting approval.");
  }
  if (!session.locations.some((location) => location.verified)) {
    throw new SimulationError(
      "Dispatch approval is blocked until the location is verified."
    );
  }
  const unit = session.resources.find(
    (candidate) => candidate.id === unitId && candidate.available
  );
  if (!unit) {
    throw new SimulationError("The selected response unit is not available.");
  }

  return {
    ...session,
    updatedAt: now(),
    status: "completed",
    dispatchApproved: true,
    record: session.record
      ? {
          ...session.record,
          response: `${unit.id} approved by human operator`,
          status: "approved"
        }
      : session.record,
    audit: [
      ...session.audit,
      auditEvent({
        actor:
          role === "supervisor"
            ? "Supervisor"
            : role === "dispatcher"
              ? "Dispatcher"
              : "Operator",
        action: "Simulated dispatch approved",
        detail: `${unit.id} was explicitly approved by role ${role}. No live dispatch endpoint exists.`,
        level: "success",
        evidence: "human-approval-event"
      }),
      auditEvent({
        actor: "Safety Policy",
        action: "Dispatch gate opened",
        detail: "Role, location, unit availability, and explicit approval checks passed.",
        level: "success",
        evidence: "POL-DISPATCH-001"
      })
    ]
  };
};

export const rejectDispatch = (
  session: SimulationSession,
  reason: string
): SimulationSession => {
  if (session.status !== "awaiting-approval") {
    throw new SimulationError("No dispatch proposal is awaiting a decision.");
  }
  if (!reason.trim()) {
    throw new SimulationError("A rejection reason is required for auditability.");
  }

  return {
    ...session,
    updatedAt: now(),
    status: "manual",
    manualMode: true,
    dispatchRejected: true,
    audit: [
      ...session.audit,
      auditEvent({
        actor: "Operator",
        action: "Dispatch proposal rejected",
        detail: reason.trim(),
        level: "warning",
        evidence: "human-rejection-event"
      })
    ]
  };
};

export const approveRecord = (
  session: SimulationSession
): SimulationSession => {
  if (!session.record) {
    throw new SimulationError("No incident record draft is available.");
  }
  return {
    ...session,
    updatedAt: now(),
    record: { ...session.record, status: "approved" },
    audit: [
      ...session.audit,
      auditEvent({
        actor: "Operator",
        action: "Incident record approved",
        detail: "The operator reviewed and accepted the structured draft.",
        level: "success",
        evidence: "record-approval-event"
      })
    ]
  };
};

export const addManualTranscript = (
  session: SimulationSession,
  text: string
): SimulationSession => {
  if (!session.manualMode) {
    throw new SimulationError(
      "Manual transcript entry is available only in manual fallback mode."
    );
  }
  const cleanText = text.trim();
  if (!cleanText) {
    throw new SimulationError("Manual transcript text is required.");
  }
  const lastLine = session.transcript.at(-1);
  return {
    ...session,
    updatedAt: now(),
    transcript: [
      ...session.transcript,
      {
        id: `manual-${randomUUID()}`,
        atSeconds: (lastLine?.atSeconds ?? 0) + 1,
        speaker: "Operator",
        original: `[Manual fallback note] ${cleanText}`,
        confidence: 1,
        language: lastLine?.language ?? "Finnish"
      }
    ],
    audit: [
      ...session.audit,
      auditEvent({
        actor: "Operator",
        action: "Manual transcript note added",
        detail: cleanText,
        level: "success",
        evidence: "manual-fallback-entry"
      })
    ]
  };
};

export const recordFallbackAction = (
  session: SimulationSession,
  action: "request-repeat" | "interpreter" | "text-channel"
): SimulationSession => {
  const descriptions = {
    "request-repeat":
      "Caller was asked to repeat the critical information slowly and clearly.",
    interpreter:
      "A human interpreter workflow was requested for the unsupported or low-confidence language.",
    "text-channel":
      "The approved alternative text channel was selected for critical location details."
  };
  return {
    ...session,
    updatedAt: now(),
    manualMode: true,
    status: "manual",
    audit: [
      ...session.audit,
      auditEvent({
        actor: "Operator",
        action: `Fallback action: ${action}`,
        detail: descriptions[action],
        level: "warning",
        evidence: "POL-FALLBACK-007"
      })
    ]
  };
};
