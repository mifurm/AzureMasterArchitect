import { describe, expect, it } from "vitest";
import { emergencyResponseCentres, fleetForResources, syntheticFleet, vehicleService, verifiedDestination } from "./fleet";
import type { LocationCandidate } from "./types";

describe("synthetic national fleet", () => {
  it("defines exactly the six mainland 112 centre cities with distinct valid reference points", () => {
    expect(emergencyResponseCentres.map(centre => centre.city).sort())
      .toEqual(["Kerava", "Kuopio", "Oulu", "Pori", "Turku", "Vaasa"]);
    expect(new Set(emergencyResponseCentres.map(centre => centre.id)).size).toBe(6);
    for (const centre of emergencyResponseCentres) {
      expect(centre.position[0]).toBeGreaterThan(19);
      expect(centre.position[0]).toBeLessThan(32);
      expect(centre.position[1]).toBeGreaterThan(59);
      expect(centre.position[1]).toBeLessThan(71);
    }
  });

  it("identifies each synthetic vehicle's responding service without assigning it to a 112 centre", () => {
    for (const vehicle of fleetForResources([])) {
      expect(vehicleService(vehicle)).toBe(vehicle.type === "Ambulance" ? "Emergency Medical Services" :
        vehicle.type === "Fire" ? "Fire and Rescue" : "Police");
    }
  });

  it("covers Finland from Åland to Utsjoki with unique ambulance, police and fire IDs", () => {
    expect(syntheticFleet).toHaveLength(77);
    expect(new Set(syntheticFleet.map(vehicle => vehicle.id)).size).toBe(77);
    for (const city of ["Mariehamn", "Helsinki", "Turku", "Oulu", "Rovaniemi", "Inari", "Utsjoki"]) {
      expect(syntheticFleet.filter(vehicle => vehicle.city === city).map(vehicle => vehicle.type))
        .toEqual(expect.arrayContaining(["Ambulance", "Police", "Fire"]));
    }
    for (const vehicle of syntheticFleet) {
      expect(vehicle.position[0]).toBeGreaterThan(19);
      expect(vehicle.position[0]).toBeLessThan(32);
      expect(vehicle.position[1]).toBeGreaterThan(59);
      expect(vehicle.position[1]).toBeLessThan(71);
    }
  });

  it("overlays scenario availability without mutating national data or adding dispatch candidates", () => {
    const units = [{
      id: "MED-214", type: "Ambulance" as const, label: "MED-214", etaMinutes: 4, distanceKm: 1.8,
      capabilities: ["BLS"], available: false, recommended: false, reason: "Busy"
    }];
    const fleet = fleetForResources(units);
    expect(fleet.find(vehicle => vehicle.id === "MED-214")).toMatchObject({ status: "unavailable", capabilities: ["BLS"] });
    expect(syntheticFleet.find(vehicle => vehicle.id === "MED-214")?.status).toBe("available");
    expect(units).toHaveLength(1);
  });

  it("requires one verified location and explicitly converts latitude/longitude to GeoJSON order", () => {
    const location: LocationCandidate = {
      id: "loc", label: "Helsinki", coordinates: [60.1719, 24.9325],
      verified: true, confidence: 1, source: "synthetic"
    };
    expect(verifiedDestination([location])).toEqual([24.9325, 60.1719]);
    expect(verifiedDestination([{ ...location, verified: false }])).toBeUndefined();
    expect(verifiedDestination([location, { ...location, id: "other" }])).toBeUndefined();
    expect(verifiedDestination([{ ...location, coordinates: [NaN, 24] }])).toBeUndefined();
  });
});
