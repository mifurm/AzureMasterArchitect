// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  classifyIncident,
  createIncidentRegister,
  overdueMilestones,
  recordMilestone,
  updateIncidentStatus
} from "./operational-incidents.js";

describe("classifyIncident", () => {
  it("sets 24h/72h/1-month milestone deadlines for a significant incident", () => {
    const incident = classifyIncident({
      category: "security", severity: "significant",
      summary: "Suspicious access pattern detected.", reportedBy: "soc-analyst",
      detectedAt: "2026-01-01T00:00:00.000Z"
    });
    expect(incident.milestones.earlyWarning).toMatchObject({ dueAt: "2026-01-02T00:00:00.000Z", status: "pending" });
    expect(incident.milestones.notification).toMatchObject({ dueAt: "2026-01-04T00:00:00.000Z", status: "pending" });
    expect(incident.milestones.finalReport).toMatchObject({ dueAt: "2026-02-01T00:00:00.000Z", status: "pending" });
    expect(incident.status).toBe("open");
    expect(incident.timeline).toHaveLength(1);
  });

  it("marks milestones not-applicable for a low/moderate-severity incident", () => {
    const incident = classifyIncident({
      category: "other", severity: "low", summary: "Minor glitch.", reportedBy: "operator-1"
    });
    expect(incident.milestones.earlyWarning.status).toBe("not-applicable");
    expect(incident.milestones.notification.status).toBe("not-applicable");
    expect(incident.milestones.finalReport.status).toBe("not-applicable");
  });

  it("rejects an empty summary or reporter", () => {
    expect(() => classifyIncident({ category: "security", severity: "low", summary: "  ", reportedBy: "x" })).toThrow("summary");
    expect(() => classifyIncident({ category: "security", severity: "low", summary: "ok", reportedBy: " " })).toThrow("reporting identity");
  });

  it("rejects an invalid detectedAt", () => {
    expect(() => classifyIncident({ category: "security", severity: "low", summary: "ok", reportedBy: "x", detectedAt: "not-a-date" }))
      .toThrow("valid ISO timestamp");
  });
});

describe("recordMilestone", () => {
  const base = () => classifyIncident({
    category: "privacy", severity: "critical", summary: "Data exposure.",
    reportedBy: "dpo", detectedAt: "2026-01-01T00:00:00.000Z"
  });

  it("marks a milestone met when completed before its deadline", () => {
    const updated = recordMilestone(base(), "earlyWarning", "dpo", "Notified leadership.", "2026-01-01T12:00:00.000Z");
    expect(updated.milestones.earlyWarning).toMatchObject({ status: "met" });
    expect(updated.timeline).toHaveLength(2);
  });

  it("marks a milestone missed when completed after its deadline", () => {
    const updated = recordMilestone(base(), "earlyWarning", "dpo", "Late notification.", "2026-01-03T00:00:00.000Z");
    expect(updated.milestones.earlyWarning.status).toBe("missed");
  });

  it("rejects recording a milestone twice", () => {
    const once = recordMilestone(base(), "notification", "dpo", "Notified authority.");
    expect(() => recordMilestone(once, "notification", "dpo", "again")).toThrow("already recorded");
  });

  it("rejects recording a not-applicable milestone for a low-severity incident", () => {
    const low = classifyIncident({ category: "other", severity: "low", summary: "ok", reportedBy: "x" });
    expect(() => recordMilestone(low, "earlyWarning", "x", "note")).toThrow("does not apply");
  });
});

describe("updateIncidentStatus", () => {
  it("appends a timeline entry and changes status", () => {
    const incident = classifyIncident({ category: "availability", severity: "moderate", summary: "Outage.", reportedBy: "sre" });
    const closed = updateIncidentStatus(incident, "closed", "sre", "Service restored.");
    expect(closed.status).toBe("closed");
    expect(closed.timeline.at(-1)).toMatchObject({ actor: "sre", note: "Service restored." });
  });
});

describe("overdueMilestones", () => {
  it("flags pending milestones whose deadline has passed", () => {
    const incident = classifyIncident({
      category: "security", severity: "significant", summary: "Breach.",
      reportedBy: "soc", detectedAt: "2026-01-01T00:00:00.000Z"
    });
    const overdue = overdueMilestones(incident, "2026-01-02T01:00:00.000Z");
    expect(overdue).toEqual(["earlyWarning"]);
  });

  it("does not flag a milestone already recorded as met", () => {
    const incident = classifyIncident({
      category: "security", severity: "significant", summary: "Breach.",
      reportedBy: "soc", detectedAt: "2026-01-01T00:00:00.000Z"
    });
    const recorded = recordMilestone(incident, "earlyWarning", "soc", "done", "2026-01-01T12:00:00.000Z");
    expect(overdueMilestones(recorded, "2026-01-03T00:00:00.000Z")).not.toContain("earlyWarning");
  });
});

describe("createIncidentRegister", () => {
  it("creates, lists, and updates incidents in memory", () => {
    const register = createIncidentRegister();
    const incident = register.create({ category: "ai-safety", severity: "significant", summary: "Model drift.", reportedBy: "ml-ops" });
    expect(register.get(incident.id)).toEqual(incident);
    expect(register.list()).toHaveLength(1);
    const withMilestone = register.recordMilestone(incident.id, "earlyWarning", "ml-ops", "Reported.");
    expect(withMilestone.milestones.earlyWarning.status).toBe("met");
    const closed = register.updateStatus(incident.id, "closed", "ml-ops", "Resolved.");
    expect(closed.status).toBe("closed");
  });

  it("orders the list by most recently detected first", () => {
    const register = createIncidentRegister();
    register.create({ category: "other", severity: "low", summary: "a", reportedBy: "x", detectedAt: "2026-01-01T00:00:00.000Z" });
    register.create({ category: "other", severity: "low", summary: "b", reportedBy: "x", detectedAt: "2026-01-02T00:00:00.000Z" });
    expect(register.list().map(i => i.summary)).toEqual(["b", "a"]);
  });

  it("throws for an unknown incident id", () => {
    const register = createIncidentRegister();
    expect(() => register.get("missing")).toThrow("not found");
  });
});
