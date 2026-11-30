import { syntheticFleet, type FleetVehicle } from "../../../shared/fleet";

export type Service = FleetVehicle["type"];

export interface ServiceCount {
  service: Service;
  total: number;
  /** Free to be proposed. */
  available: number;
  /** Alerted from this workstation during the shift. */
  alerted: number;
  /** Off duty, or already assigned to another incident. */
  unavailable: number;
}

/**
 * Availability per service over the synthetic national fleet. A unit this shift alerted counts as alerted, not as
 * available, even though the fixture still lists it free.
 */
export const fleetSummary = (alerted: ReadonlySet<string>, fleet: readonly FleetVehicle[] = syntheticFleet): ServiceCount[] =>
  (["Ambulance", "Police", "Fire"] as const).map(service => {
    const units = fleet.filter(unit => unit.type === service);
    const gone = units.filter(unit => alerted.has(unit.id));
    const free = units.filter(unit => unit.status === "available" && !alerted.has(unit.id));
    return {
      service,
      total: units.length,
      available: free.length,
      alerted: gone.length,
      unavailable: units.length - free.length - gone.length
    };
  });
