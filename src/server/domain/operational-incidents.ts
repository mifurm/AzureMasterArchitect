import { randomUUID } from "node:crypto";

/**
 * Operational incident classification and reporting-deadline tracking.
 *
 * This models the Finnish Cybersecurity Act 124/2025 (NIS2 transposition)
 * timers already described in `docs/regulatory-requirements.md` §3.7/§5.10
 * (SEC-006) and the AI Act post-market monitoring obligation (MON-002): an
 * early warning within 24 hours, an incident notification within 72 hours,
 * and a final report within one month of detection, for incidents the
 * organisation classifies as significant or critical.
 *
 * This is a tracking mechanism, not a legal determination. Whether a given
 * incident is actually "significant" under NIS2, who the competent
 * authority is, and whether the deadlines were legally met, are decisions
 * for the responsible organisation and its security/legal function, not
 * this code. This module also only tracks incidents in process memory (see
 * `createIncidentRegister`); it is not yet a durable, production-grade
 * incident management system.
 */

export type IncidentCategory = "security" | "privacy" | "ai-safety" | "availability" | "other";
export type IncidentSeverity = "low" | "moderate" | "significant" | "critical";
export type MilestoneStatus = "not-applicable" | "pending" | "met" | "missed";

export interface IncidentMilestone {
  dueAt?: string;
  completedAt?: string;
  status: MilestoneStatus;
}

export interface IncidentTimelineEntry {
  timestamp: string;
  actor: string;
  note: string;
}

export interface OperationalIncident {
  id: string;
  category: IncidentCategory;
  severity: IncidentSeverity;
  summary: string;
  detectedAt: string;
  reportedBy: string;
  status: "open" | "contained" | "closed";
  milestones: {
    earlyWarning: IncidentMilestone;
    notification: IncidentMilestone;
    finalReport: IncidentMilestone;
  };
  timeline: IncidentTimelineEntry[];
}

const HOUR_MS = 60 * 60 * 1000;
const significantOrAbove = (severity: IncidentSeverity): boolean =>
  severity === "significant" || severity === "critical";

const addMonth = (iso: string): string => {
  const date = new Date(iso);
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString();
};

export interface ClassifyIncidentInput {
  category: IncidentCategory;
  severity: IncidentSeverity;
  summary: string;
  detectedAt?: string;
  reportedBy: string;
}

export const classifyIncident = (input: ClassifyIncidentInput): OperationalIncident => {
  if (!input.summary.trim()) throw new Error("An incident summary is required.");
  if (!input.reportedBy.trim()) throw new Error("The reporting identity is required.");
  const detectedAt = input.detectedAt ?? new Date().toISOString();
  if (!Number.isFinite(Date.parse(detectedAt))) throw new Error("detectedAt must be a valid ISO timestamp.");
  const tracked = significantOrAbove(input.severity);
  const milestone = (hoursOrMonth: number | "month"): IncidentMilestone => {
    if (!tracked) return { status: "not-applicable" };
    const dueAt = hoursOrMonth === "month" ? addMonth(detectedAt) : new Date(Date.parse(detectedAt) + hoursOrMonth * HOUR_MS).toISOString();
    return { dueAt, status: "pending" };
  };
  return {
    id: randomUUID(),
    category: input.category,
    severity: input.severity,
    summary: input.summary.trim(),
    detectedAt,
    reportedBy: input.reportedBy.trim(),
    status: "open",
    milestones: {
      earlyWarning: milestone(24),
      notification: milestone(72),
      finalReport: milestone("month")
    },
    timeline: [{ timestamp: detectedAt, actor: input.reportedBy.trim(), note: `Incident classified as ${input.severity} ${input.category}.` }]
  };
};

export type MilestoneKey = "earlyWarning" | "notification" | "finalReport";

export const recordMilestone = (
  incident: OperationalIncident,
  milestoneKey: MilestoneKey,
  actor: string,
  note: string,
  completedAt: string = new Date().toISOString()
): OperationalIncident => {
  const milestone = incident.milestones[milestoneKey];
  if (milestone.status === "not-applicable") {
    throw new Error(`The ${milestoneKey} milestone does not apply to a ${incident.severity} incident.`);
  }
  if (milestone.status !== "pending") {
    throw new Error(`The ${milestoneKey} milestone was already recorded.`);
  }
  if (!Number.isFinite(Date.parse(completedAt))) throw new Error("completedAt must be a valid ISO timestamp.");
  const status: MilestoneStatus = milestone.dueAt && Date.parse(completedAt) <= Date.parse(milestone.dueAt) ? "met" : "missed";
  return {
    ...incident,
    milestones: { ...incident.milestones, [milestoneKey]: { ...milestone, completedAt, status } },
    timeline: [...incident.timeline, { timestamp: completedAt, actor, note }]
  };
};

export const updateIncidentStatus = (
  incident: OperationalIncident,
  status: OperationalIncident["status"],
  actor: string,
  note: string
): OperationalIncident => ({
  ...incident,
  status,
  timeline: [...incident.timeline, { timestamp: new Date().toISOString(), actor, note: note || `Status changed to ${status}.` }]
});

/** Milestones still pending whose due date has already passed, for monitoring/alerting. */
export const overdueMilestones = (incident: OperationalIncident, now: string = new Date().toISOString()): MilestoneKey[] =>
  (["earlyWarning", "notification", "finalReport"] as const).filter((key) => {
    const milestone = incident.milestones[key];
    return milestone.status === "pending" && milestone.dueAt !== undefined && Date.parse(milestone.dueAt) < Date.parse(now);
  });

/**
 * A process-memory register of operational incidents. Not durable: restart
 * loses history. A pilot or production deployment requires a durable,
 * access-controlled store, consistent with the rest of this repository's
 * persistence boundaries.
 */
export interface IncidentRegister {
  create(input: ClassifyIncidentInput): OperationalIncident;
  get(id: string): OperationalIncident;
  list(): OperationalIncident[];
  recordMilestone(id: string, milestoneKey: MilestoneKey, actor: string, note: string, completedAt?: string): OperationalIncident;
  updateStatus(id: string, status: OperationalIncident["status"], actor: string, note: string): OperationalIncident;
}

export const createIncidentRegister = (): IncidentRegister => {
  const incidents = new Map<string, OperationalIncident>();
  const require = (id: string): OperationalIncident => {
    const incident = incidents.get(id);
    if (!incident) throw new Error("Operational incident not found.");
    return incident;
  };
  return {
    create: (input) => {
      const incident = classifyIncident(input);
      incidents.set(incident.id, incident);
      return incident;
    },
    get: require,
    list: () => [...incidents.values()].sort((a, b) => b.detectedAt.localeCompare(a.detectedAt)),
    recordMilestone: (id, milestoneKey, actor, note, completedAt) => {
      const next = recordMilestone(require(id), milestoneKey, actor, note, completedAt);
      incidents.set(id, next);
      return next;
    },
    updateStatus: (id, status, actor, note) => {
      const next = updateIncidentStatus(require(id), status, actor, note);
      incidents.set(id, next);
      return next;
    }
  };
};
