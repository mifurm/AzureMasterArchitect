import { municipalityById } from "./gazetteer.js";
import { haversineMeters, offsetPoint, type LatLon } from "./geo.js";

/**
 * SYNTHETIC response units for the resource agent. They do not exist: positions, capabilities and availability are
 * invented so that ranking has something to rank. The ranking mirrors the rule of the existing demo
 * (`rankResponseUnits` in src/shared/resources.ts): eligible units first, then shortest estimated time of arrival,
 * then shortest distance, then id. The output is a PROPOSAL; nothing in this module can dispatch.
 */

export type UnitType = "Ambulance" | "Fire" | "Police";

export interface SyntheticUnit {
  id: string;
  label: string;
  type: UnitType;
  capabilities: readonly string[];
  available: boolean;
  position: LatLon;
  synthetic: true;
}

/** Modelled assumptions behind the estimated time of arrival. Straight-line distance understates road distance. */
export const etaAssumptions = { averageSpeedKmh: 60, turnoutMinutes: 1.5 } as const;

const alsCardiac = ["ALS", "BLS", "cardiac monitoring"] as const;
const rescueFire = ["firefighting", "rescue"] as const;

const make = (
  id: string, type: UnitType, municipalityId: string, eastM: number, northM: number,
  capabilities: readonly string[], available = true
): SyntheticUnit => {
  const municipality = municipalityById(municipalityId);
  const kind = type === "Ambulance" ? "Ambulance" : type === "Fire" ? "Rescue unit" : "Patrol";
  return {
    id, type, capabilities, available, synthetic: true,
    label: `${kind} ${id} (synthetic), ${municipality.fi}`,
    position: offsetPoint(municipality.position, eastM, northM)
  };
};

export const syntheticUnits: readonly SyntheticUnit[] = [
  make("SYN-E01", "Ambulance", "helsinki", -900, 400, alsCardiac),
  make("SYN-E02", "Ambulance", "helsinki", 700, -300, ["BLS"]),
  make("SYN-E03", "Ambulance", "helsinki", 200, 900, alsCardiac, false),
  make("SYN-E04", "Ambulance", "espoo", 100, 100, alsCardiac),
  make("SYN-E05", "Ambulance", "vantaa", 300, -200, alsCardiac),
  make("SYN-E06", "Ambulance", "kerava", 150, 80, ["ALS", "BLS"]),
  make("SYN-E07", "Ambulance", "porvoo", -100, 50, alsCardiac),
  make("SYN-E08", "Ambulance", "turku", 400, -250, alsCardiac),
  make("SYN-E09", "Ambulance", "kemionsaari", 50, 20, ["BLS"]),
  make("SYN-E10", "Ambulance", "raasepori", 120, 60, ["ALS", "BLS"]),
  make("SYN-E11", "Ambulance", "tampere", -300, 200, alsCardiac),
  make("SYN-E12", "Ambulance", "pori", 200, -100, alsCardiac),
  make("SYN-E13", "Ambulance", "vaasa", -200, 150, alsCardiac),
  make("SYN-E14", "Ambulance", "kuopio", 250, 100, alsCardiac),
  make("SYN-E15", "Ambulance", "oulu", -150, 200, alsCardiac),
  make("SYN-E16", "Ambulance", "rovaniemi", 100, -100, alsCardiac),
  make("SYN-E17", "Ambulance", "inari", 80, 40, ["BLS"]),
  make("SYN-F01", "Fire", "helsinki", 500, 600, [...rescueFire, "water rescue"]),
  make("SYN-F02", "Fire", "espoo", -400, 300, [...rescueFire, "hazmat"]),
  make("SYN-F03", "Fire", "turku", -300, 300, [...rescueFire, "water rescue", "hazmat"]),
  make("SYN-F04", "Fire", "tampere", 400, -300, [...rescueFire, "water rescue"]),
  make("SYN-F05", "Fire", "oulu", 300, 300, [...rescueFire, "water rescue"]),
  make("SYN-F06", "Fire", "kuopio", -200, -200, rescueFire),
  make("SYN-F07", "Fire", "vaasa", 300, 100, [...rescueFire, "water rescue"]),
  make("SYN-F08", "Fire", "rovaniemi", -200, 150, rescueFire),
  make("SYN-F09", "Fire", "pori", -350, -150, rescueFire),
  make("SYN-F10", "Fire", "kerava", 400, 200, rescueFire),
  make("SYN-P01", "Police", "helsinki", 100, -500, ["police patrol"]),
  make("SYN-P02", "Police", "espoo", 200, -200, ["police patrol"]),
  make("SYN-P03", "Police", "turku", -100, 100, ["police patrol"]),
  make("SYN-P04", "Police", "tampere", 100, 100, ["police patrol"]),
  make("SYN-P05", "Police", "oulu", 100, -300, ["police patrol"]),
  make("SYN-P06", "Police", "kuopio", -100, 200, ["police patrol"]),
  make("SYN-P07", "Police", "vaasa", 50, -50, ["police patrol"]),
  make("SYN-P08", "Police", "rovaniemi", 300, 100, ["police patrol"]),
  make("SYN-P09", "Police", "pori", 100, 100, ["police patrol"]),
  make("SYN-P10", "Police", "kerava", -150, 100, ["police patrol"])
];

export interface RankedUnit extends SyntheticUnit {
  distanceKm: number;
  etaMinutes: number;
  eligible: boolean;
  exclusionReason?: string;
  rank?: number;
  recommended: boolean;
}

const normalise = (value: string): string => value.trim().toLowerCase();

/** Rank the synthetic units for a location and the capabilities the guideline asks for. */
export const rankSyntheticUnits = (
  point: LatLon, requiredCapabilities: readonly string[], units: readonly SyntheticUnit[] = syntheticUnits
): RankedUnit[] => {
  const scored = units.map((unit) => {
    const have = new Set(unit.capabilities.map(normalise));
    const missing = requiredCapabilities.filter((capability) => !have.has(normalise(capability)));
    const exclusions = [
      ...(unit.available ? [] : ["Unit is not available"]),
      ...(missing.length ? [`Missing required capabilities: ${missing.join(", ")}`] : [])
    ];
    const distanceKm = haversineMeters(point, unit.position) / 1000;
    const etaMinutes = etaAssumptions.turnoutMinutes + (distanceKm / etaAssumptions.averageSpeedKmh) * 60;
    return {
      ...unit,
      distanceKm: Math.round(distanceKm * 10) / 10,
      etaMinutes: Math.round(etaMinutes * 10) / 10,
      eligible: exclusions.length === 0,
      ...(exclusions.length ? { exclusionReason: exclusions.join("; ") } : {}),
      recommended: false
    } satisfies RankedUnit;
  });
  scored.sort((a, b) =>
    Number(b.eligible) - Number(a.eligible) || a.etaMinutes - b.etaMinutes || a.distanceKm - b.distanceKm || (a.id < b.id ? -1 : 1));
  let rank = 0;
  return scored.map((unit) => {
    if (!unit.eligible) return unit;
    rank += 1;
    return { ...unit, rank, recommended: rank === 1 };
  });
};
