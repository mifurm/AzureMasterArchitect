import { randomUUID } from "node:crypto";
import type {
  AuditEvent,
  Fact,
  FactReview,
  HumanRole,
  IncidentRecordField,
  RecordReview,
  Scenario,
  SimulationSession
} from "../../shared/types.js";
import { canDecideSimulatedResponse, liveRequiredCapabilities, rankResponseUnits } from "../../shared/resources.js";
import { getScenario } from "../data/scenarios.js";

export { rankResponseUnits } from "../../shared/resources.js";

export class SimulationError extends Error {
  constructor(
    message: string,
    readonly statusCode = 400
  ) {
    super(message);
  }
}

const now = () => new Date().toISOString();

const recordFields: IncidentRecordField[] = [
  "classification", "summary", "location", "caller", "people", "hazards", "response"
];

const operationalActor = (role: HumanRole): "Operator" | "Dispatcher" | "Supervisor" => {
  if (role === "operator") return "Operator";
  if (role === "dispatcher") return "Dispatcher";
  if (role === "supervisor") return "Supervisor";
  throw new SimulationError("This action requires an operator, dispatcher, or supervisor role.", 403);
};

const requireDemonstrationMode = (session: SimulationSession) => {
  if (session.assistanceMode === "shadow") {
    throw new SimulationError("Synthetic shadow evaluation does not allow operational decisions or edits.", 403);
  }
};

const requireCurrentLiveDecisionEvidence = (session: SimulationSession, expectedAuditId?: string) => {
  if (session.workflowMode === "live" && !session.callClosed &&
      (!expectedAuditId || session.audit.at(-1)?.id !== expectedAuditId)) {
    throw new SimulationError("The live call changed. Refresh and review the latest evidence before deciding.", 409);
  }
};

const requirementsFor = (session: SimulationSession): string[] => {
  if (session.requiredCapabilities) return session.requiredCapabilities;
  const scenario = session.workflowMode !== "live" ? getScenario(session.scenarioId) : undefined;
  if (!scenario) throw new SimulationError("Required response capabilities must be specified before dispatch.");
  return scenario.requiredCapabilities ?? [];
};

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
    const previous = merged.get(item.key);
    if (previous?.status === "confirmed" && previous.sourceLineId.startsWith("operator-")) continue;
    merged.set(item.key, previous ? {
      ...item,
      history: [
        ...(previous.history ?? []),
        { value: previous.value, confidence: previous.confidence, status: previous.status, sourceLineId: previous.sourceLineId },
        ...(item.history ?? [])
      ]
    } : item);
  }
  return [...merged.values()];
};

export const createSession = (scenario: Scenario): SimulationSession => {
  const timestamp = now();
  return {
    id: randomUUID(),
    scenarioId: scenario.id,
    workflowMode: "scenario",
    requiredCapabilities: [...(scenario.requiredCapabilities ?? [])],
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
  if (session.workflowMode === "live" || session.manualMode || session.status === "manual" || session.status === "escalated") {
    throw new SimulationError("Scenario advancement is paused in live, manual, or escalated workflows.");
  }
  if (scenario.id !== session.scenarioId) throw new SimulationError("Scenario does not match the session.");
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
    locations: session.audit.some((event) => event.action === "Location explicitly verified")
      ? session.locations : step.locations ?? session.locations,
    resources: rankResponseUnits(step.resources ?? session.resources, requirementsFor(session)),
    record: session.record ?? (step.record ? structuredClone(step.record) : undefined),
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
): SimulationSession => {
  requireDemonstrationMode(session);
  return {
    ...session,
    updatedAt: now(),
    manualMode: enabled,
    status: ["escalated", "awaiting-approval", "completed"].includes(session.status)
      ? session.status
      : enabled ? "manual" : session.status === "manual" ? "active" : session.status,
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
  };
};

export const approveDispatch = (
  session: SimulationSession,
  role: HumanRole,
  unitId: string,
  overrideReason?: string,
  expectedAuditId?: string
): SimulationSession => {
  requireDemonstrationMode(session);
  const actor = operationalActor(role);
  if (session.manualMode) {
    throw new SimulationError("Dispatch proposals are unavailable in manual mode.");
  }
  if (!canDecideSimulatedResponse(session)) {
    throw new SimulationError("No dispatch proposal is awaiting approval.");
  }
  requireCurrentLiveDecisionEvidence(session, expectedAuditId);
  const resolvedLocations = session.locations.filter((location) => location.verified);
  if (resolvedLocations.length !== 1) {
    throw new SimulationError(
      "Dispatch approval is blocked until the location is verified."
    );
  }
  const resources = rankResponseUnits(session.resources, requirementsFor(session));
  const unit = resources.find((candidate) => candidate.id === unitId);
  if (!unit || !unit.available) {
    throw new SimulationError("The selected response unit is not available.");
  }
  if (!unit.eligible) throw new SimulationError(`The selected response unit is unsuitable: ${unit.exclusionReason}.`);
  const reason = typeof overrideReason === "string" ? overrideReason.trim() : "";
  if (!unit.recommended && (reason.length < 10 || reason.split(/\s+/).length < 2)) {
    throw new SimulationError("Selecting an eligible alternative requires a meaningful override reason.");
  }
  const updated = session.record
    ? updateRecord(session, {
        response: `${unit.id} approved by human ${role}`,
        location: resolvedLocations[0].label
      }, role)
    : session;

  return {
    ...updated,
    resources,
    updatedAt: now(),
    status: session.workflowMode === "live" && !session.callClosed ? "active" : "completed",
    dispatchApproved: true,
    audit: [
      ...updated.audit,
      ...(!unit.recommended ? [auditEvent({
        actor,
        action: "Response recommendation overridden",
        detail: `Role ${role} explicitly selected eligible alternative ${unit.id} (rank ${unit.rank}) instead of recommended ${resources.find((candidate) => candidate.recommended)?.id}. Reason: ${reason}`,
        level: "warning",
        evidence: "human-dispatch-override-event"
      })] : []),
      auditEvent({
        actor,
        action: "Simulated dispatch approved",
        detail: `${unit.id} was explicitly approved by role ${role} for ${resolvedLocations[0].label}. No live dispatch endpoint exists.`,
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
  reason: string,
  role: HumanRole,
  expectedAuditId?: string
): SimulationSession => {
  requireDemonstrationMode(session);
  const actor = operationalActor(role);
  if (!canDecideSimulatedResponse(session)) {
    throw new SimulationError("No dispatch proposal is awaiting a decision.");
  }
  requireCurrentLiveDecisionEvidence(session, expectedAuditId);
  if (typeof reason !== "string" || !reason.trim()) {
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
        actor,
        action: "Dispatch proposal rejected",
        detail: reason.trim(),
        level: "warning",
        evidence: "human-rejection-event"
      })
    ]
  };
};

export const flagDispatchReview = (session: SimulationSession, sourceLineId: string): SimulationSession => {
  if (session.workflowMode !== "live" || !session.dispatchApproved) return session;
  const previous = session.gaps?.find(gap => gap.id === "dispatch:review");
  if (previous?.status === "open" && previous.sourceLineIds.includes(sourceLineId)) return session;
  const sourceLineIds = previous?.status === "open" ? [...previous.sourceLineIds, sourceLineId] : [sourceLineId];
  return {
    ...session,
    gaps: [...(session.gaps ?? []).filter(gap => gap.id !== "dispatch:review"), {
      id: "dispatch:review",
      kind: "resource",
      status: "open",
      assessment: "New evidence arrived after the simulated response decision. A human must review the response.",
      sourceLineIds
    }],
    audit: [...session.audit, auditEvent({
      actor: "Safety Policy",
      action: "Simulated response requires review",
      detail: "New evidence followed the simulated response decision. The existing decision is retained, not automatically changed.",
      level: "warning",
      evidence: sourceLineId
    })]
  };
};

export const reviewDispatchUpdates = (
  session: SimulationSession,
  role: HumanRole,
  note: string,
  expectedSourceLineId: string
): SimulationSession => {
  requireDemonstrationMode(session);
  const actor = operationalActor(role);
  const gap = session.gaps?.find(item => item.id === "dispatch:review");
  if (session.workflowMode !== "live" || !session.dispatchApproved || !gap) {
    throw new SimulationError("No simulated response update is awaiting review.");
  }
  const reviewNote = note.trim();
  if (!reviewNote) throw new SimulationError("A response review note is required.");
  if (gap.status === "resolved") {
    if (gap.sourceLineIds.at(-1) === expectedSourceLineId && gap.check === reviewNote &&
        gap.action === `Human ${role} reviewed the updated evidence.`) return session;
    throw new SimulationError("This response update was already reviewed. Refresh the latest evidence.", 409);
  }
  if (gap.status !== "open") throw new SimulationError("No simulated response update is awaiting review.");
  if (gap.sourceLineIds.at(-1) !== expectedSourceLineId) {
    throw new SimulationError("New response evidence arrived. Review the latest evidence before acknowledging it.", 409);
  }
  return {
    ...session,
    updatedAt: now(),
    gaps: session.gaps?.map(item => item.id === gap.id ? {
      ...item,
      status: "resolved",
      action: `Human ${role} reviewed the updated evidence.`,
      check: reviewNote,
      adjustment: "No additional dispatch was executed; the original simulated decision is retained."
    } : item),
    audit: [...session.audit, auditEvent({
      actor,
      action: "Simulated response update reviewed",
      detail: reviewNote,
      level: "info",
      evidence: expectedSourceLineId
    })]
  };
};

export const updateRecord = (
  session: SimulationSession,
  patch: Partial<Record<IncidentRecordField, string>>,
  role: HumanRole
): SimulationSession => {
  requireDemonstrationMode(session);
  const actor = operationalActor(role);
  if (!session.record) throw new SimulationError("No incident record draft is available.");
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    throw new SimulationError("A record field patch is required.");
  }
  const changes = Object.entries(patch).map(([key, value]) => {
    if (!recordFields.includes(key as IncidentRecordField) ||
      typeof value !== "string" || !value.trim() || value.trim().length > 10000) {
      throw new SimulationError("Only editable record fields with nonempty text up to 10000 characters are accepted.");
    }
    return [key as IncidentRecordField, value.trim()] as const;
  }).filter(([key, value]) => session.record![key] !== value);
  if (!changes.length) return session;
  const record = {
    ...session.record,
    status: "draft" as const,
    revision: (session.record.revision ?? 0) + 1,
    reviewedBy: undefined,
    reviewedAt: undefined,
    reviewNote: undefined,
    operatorEditedFields: [...new Set([...(session.record.operatorEditedFields ?? []), ...changes.map(([field]) => field)])],
    fieldSources: { ...session.record.fieldSources }
  };
  const events = changes.map(([field, value]) => {
    const event = auditEvent({
      actor,
      action: "Incident record field updated",
      detail: `${field}: "${record[field]}" → "${value}". Previous source references retained; human review required.`,
      level: "info",
      evidence: "record-edit-event"
    });
    record[field] = value;
    record.fieldSources[field] = [...(record.fieldSources[field] ?? []), event.id];
    return event;
  });
  return flagDispatchReview(
    { ...session, updatedAt: now(), record, audit: [...session.audit, ...events] },
    events[events.length - 1].id
  );
};

export const confirmFact = (
  session: SimulationSession,
  key: string,
  value: string,
  role: HumanRole,
  review: FactReview = {}
): SimulationSession => {
  requireDemonstrationMode(session);
  const actor = operationalActor(role);
  const existing = session.facts.find((item) => item.key === key);
  if (!existing) throw new SimulationError("The selected fact does not exist.");
  if (typeof value !== "string" || !value.trim() || value.trim().length > 10000) {
    throw new SimulationError("A nonempty fact value up to 10000 characters is required.");
  }
  const cleanValue = value.trim();
  if (review.expectedSourceLineId && existing.sourceLineId !== review.expectedSourceLineId) {
    throw new SimulationError("The fact source changed. Review the latest source before confirming it.", 409);
  }
  const reviewedAssertion = review.assertion ?? existing.assertion;
  if (reviewedAssertion === "uncertain") throw new SimulationError("Resolve whether the finding is present or absent before confirming it.");
  if (existing.assertion === "uncertain" && cleanValue === existing.value) {
    throw new SimulationError("Replace the uncertain fact text with the reviewed finding before confirming it.");
  }
  const sourceLineId = `operator-${randomUUID()}`;
  const event = auditEvent({
    actor,
    action: "Fact explicitly confirmed",
    detail: `${key}: "${existing.value}" → "${cleanValue}" confirmed by ${role}${reviewedAssertion ? ` as ${reviewedAssertion}` : ""}.`,
    level: "info",
    evidence: sourceLineId
  });
  let updated: SimulationSession = {
    ...session,
    updatedAt: now(),
    facts: session.facts.map((item) => item.key === key ? {
      ...item,
      value: cleanValue,
      confidence: 1,
      status: "confirmed",
      sourceLineId,
      ...(reviewedAssertion ? { assertion: reviewedAssertion } : {}),
      history: [
        ...(item.history ?? []),
        { value: item.value, confidence: item.confidence, status: item.status, sourceLineId: item.sourceLineId, assertion: item.assertion }
      ]
    } : item),
    transcript: [...session.transcript, {
      id: sourceLineId,
      atSeconds: (session.transcript.at(-1)?.atSeconds ?? 0) + 1,
      speaker: "Operator",
      original: `[Human confirmation by ${role}] ${existing.label}: ${cleanValue}`,
      confidence: 1,
      language: session.transcript.at(-1)?.language ?? "Finnish",
      source: "manual"
    }],
    audit: [...session.audit, event]
  };
  if (updated.workflowMode === "live") {
    updated.requiredCapabilities = liveRequiredCapabilities(updated.facts);
    updated.resources = rankResponseUnits(updated.resources, updated.requiredCapabilities);
  }
  updated = resolveGaps(updated, (gap) => gap.kind === "fact" &&
    (gap.id === key || gap.id.startsWith(`fact-${key}-`) ||
      gap.id.endsWith(`-${key}`) || gap.id.endsWith(`:${key}`) ||
      (gap.sourceLineIds.includes(existing.sourceLineId) &&
        gap.assessment.toLowerCase().includes(existing.label.toLowerCase()))),
  `Human ${role} confirmed ${key} as "${cleanValue}".`, sourceLineId, actor);
  const field = key === "patient" ? "people" : recordFields.includes(key as IncidentRecordField)
    ? key as IncidentRecordField : undefined;
  if (updated.record && field) updated = updateRecord(updated, { [field]: cleanValue }, role);
  // A fact review changes the evidence even when no single record field maps to it.
  if (updated.record?.status === "approved") {
    updated = {
      ...updated,
      record: {
        ...updated.record,
        status: "draft",
        revision: (updated.record.revision ?? 0) + 1,
        reviewedBy: undefined,
        reviewedAt: undefined,
        reviewNote: undefined
      }
    };
  }
  return flagDispatchReview(updated, sourceLineId);
};

export const verifyLocation = (
  session: SimulationSession,
  candidateId: string,
  role: HumanRole
): SimulationSession => {
  requireDemonstrationMode(session);
  const actor = operationalActor(role);
  const candidate = session.locations.find((location) => location.id === candidateId);
  if (!candidate) throw new SimulationError("The selected location candidate does not exist.");
  let updated: SimulationSession = {
    ...session,
    updatedAt: now(),
    locations: session.locations.map((location) => ({
      ...location,
      verified: location.id === candidateId
    })),
    audit: [...session.audit, auditEvent({
      actor,
      action: "Location explicitly verified",
      detail: `${candidate.id}: ${candidate.label} selected by ${role}; other candidates are unverified.`,
      level: "info",
      evidence: candidate.id
    })]
  };
  if (updated.facts.some((item) => item.key === "location")) {
    updated = confirmFact(updated, "location", candidate.label, role);
  } else {
    updated = {
      ...updated,
      transcript: [...updated.transcript, {
        id: `operator-${randomUUID()}`,
        atSeconds: (updated.transcript.at(-1)?.atSeconds ?? 0) + 1,
        speaker: "Operator",
        original: `[Human location verification by ${role}] ${candidate.id}: ${candidate.label}`,
        confidence: 1,
        language: updated.transcript.at(-1)?.language ?? "Finnish",
        source: "manual"
      }]
    };
  }
  if (updated.record) {
    updated = updateRecord(updated, { location: candidate.label }, role);
    if (updated.record?.status === "approved") {
      updated = { ...updated, record: {
        ...updated.record, status: "draft", revision: (updated.record.revision ?? 0) + 1,
        reviewedBy: undefined, reviewedAt: undefined, reviewNote: undefined
      } };
    }
  }
  updated = resolveGaps(updated, (gap) => gap.kind === "location",
    `Human ${role} selected ${candidate.id}: ${candidate.label}.`,
    updated.facts.find((item) => item.key === "location")?.sourceLineId ?? updated.transcript.at(-1)!.id, actor);
  return flagDispatchReview(updated, updated.facts.find((item) => item.key === "location")?.sourceLineId ?? updated.transcript.at(-1)!.id);
};

const resolveGaps = (
  session: SimulationSession,
  matches: (gap: NonNullable<SimulationSession["gaps"]>[number]) => boolean,
  action: string,
  sourceLineId: string,
  actor: "Operator" | "Dispatcher" | "Supervisor"
): SimulationSession => {
  const events: AuditEvent[] = [];
  const gaps = session.gaps?.map((gap) => {
    if (gap.status === "resolved" || !matches(gap)) return gap;
    const check = "Explicit operational human action recorded and source references retained.";
    const adjustment = "Resolved this evidence gap only; no dispatch or clinical approval implied.";
    events.push(auditEvent({
      actor,
      action: "Human gap resolution: assess / act / check / adjust",
      detail: `Assess: ${gap.assessment} Act: ${action} Check: ${check} Adjust: ${adjustment}`,
      level: "info",
      evidence: gap.id
    }));
    return {
      ...gap, status: "resolved" as const, action, check, adjustment,
      sourceLineIds: [...new Set([...gap.sourceLineIds, sourceLineId])]
    };
  });
  return events.length ? { ...session, gaps, audit: [...session.audit, ...events] } : session;
};

export const approveRecord = (
  session: SimulationSession,
  review: RecordReview
): SimulationSession => {
  requireDemonstrationMode(session);
  if (!review) throw new SimulationError("Explicit human record review is required.");
  const actor = operationalActor(review.role);
  if (session.workflowMode === "live" && session.callClosed !== true) {
    throw new SimulationError("Live record approval requires the call to be closed.");
  }
  if (!session.record) {
    throw new SimulationError("No incident record draft is available.");
  }
  if (recordFields.some((field) => !session.record![field]?.trim())) {
    throw new SimulationError("Every required incident record field must be nonempty; retain explicit unknowns.");
  }
  if (!Array.isArray(review.acknowledgedFields) ||
    session.record.unconfirmedFields.some((field) => !review.acknowledgedFields.includes(field))) {
    throw new SimulationError("Explicit acknowledgement of every unconfirmed field is required.");
  }
  const note = typeof review.note === "string" ? review.note.trim() : "";
  if (session.record.unconfirmedFields.length &&
    (note.length < 10 || note.split(/\s+/).length < 2)) {
    throw new SimulationError("A meaningful review note is required while uncertainties remain.");
  }
  return {
    ...session,
    updatedAt: now(),
    record: { ...session.record, status: "approved", reviewedBy: review.role, reviewedAt: now(), reviewNote: note },
    audit: [
      ...session.audit,
      auditEvent({
        actor,
        action: "Incident record approved",
        detail: `Role ${review.role} reviewed revision ${session.record.revision ?? 0}; acknowledged uncertainties: ${session.record.unconfirmedFields.join(", ") || "none"}. ${note}`,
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
  requireDemonstrationMode(session);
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
  const updated: SimulationSession = {
    ...session,
    updatedAt: now(),
    record: session.record?.status === "approved"
      ? {
          ...session.record,
          status: "draft",
          revision: (session.record.revision ?? 0) + 1,
          reviewedBy: undefined,
          reviewedAt: undefined,
          reviewNote: undefined
        }
      : session.record,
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
  return flagDispatchReview(updated, updated.transcript.at(-1)!.id);
};

export const recordFallbackAction = (
  session: SimulationSession,
  action: "request-repeat" | "interpreter" | "text-channel"
): SimulationSession => {
  requireDemonstrationMode(session);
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
    status: session.status === "escalated" || session.status === "awaiting-approval" ? session.status : "manual",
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
