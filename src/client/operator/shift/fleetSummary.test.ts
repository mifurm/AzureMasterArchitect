import { describe, expect, it } from "vitest";
import { syntheticFleet } from "../../../shared/fleet";
import { fleetSummary } from "./fleetSummary";

describe("fleet summary", () => {
  it("splits every service into available, alerted and unavailable units that add up to the total", () => {
    for (const row of fleetSummary(new Set())) {
      expect(row.available + row.alerted + row.unavailable).toBe(row.total);
      expect(row.alerted).toBe(0);
    }
    const ambulances = fleetSummary(new Set()).find(row => row.service === "Ambulance")!;
    expect(ambulances.total).toBe(syntheticFleet.filter(unit => unit.type === "Ambulance").length);
  });

  it("moves a unit the operator alerted out of the available count, without double counting it", () => {
    const before = fleetSummary(new Set()).find(row => row.service === "Ambulance")!;
    const after = fleetSummary(new Set(["MED-214"])).find(row => row.service === "Ambulance")!;
    expect(after.alerted).toBe(1);
    expect(after.available).toBe(before.available - 1);
    expect(after.unavailable).toBe(before.unavailable);
  });

  it("does not move an already unavailable unit into the alerted count twice", () => {
    const unavailable = syntheticFleet.find(unit => unit.type === "Police" && unit.status === "unavailable")!;
    const row = fleetSummary(new Set([unavailable.id])).find(item => item.service === "Police")!;
    expect(row.available + row.alerted + row.unavailable).toBe(row.total);
    expect(row.alerted).toBe(1);
  });
});
