import { describe, expect, it } from "vitest";
import { automatedActors, humanRoles } from "./roles";

describe("scenario role catalog", () => {
  it("represents every human stakeholder perspective", () => {
    expect(humanRoles.map((role) => role.id)).toEqual(
      expect.arrayContaining([
        "caller",
        "operator",
        "dispatcher",
        "supervisor",
        "quality",
        "hospital-clinician",
        "executive",
        "protocol-owner",
        "governance",
        "administrator",
        "language-specialist",
        "employee-representative"
      ])
    );
    expect(new Set(humanRoles.map((role) => role.id)).size).toBe(humanRoles.length);
  });

  it("limits emergency decision authority to operational human roles", () => {
    expect(
      humanRoles.filter((role) => role.canApproveDispatch).map((role) => role.id)
    ).toEqual(["operator", "dispatcher", "supervisor"]);
  });

  it("represents every bounded automated actor", () => {
    expect(automatedActors.map((actor) => actor.actor)).toEqual(
      expect.arrayContaining([
        "Call Assist Agent",
        "Triage Guidance Agent",
        "Location Verification Agent",
        "Dispatch Proposal Agent",
        "Incident Record Agent",
        "Non-Urgent Contact Agent",
        "Safety Policy"
      ])
    );
    expect(automatedActors.every((actor) => actor.boundary.length > 20)).toBe(true);
  });
});
