import type { LocationCandidate, ResponseUnit } from "./types.js";

export interface FleetVehicle {
  id: string;
  type: "Ambulance" | "Police" | "Fire";
  city: string;
  // GeoJSON / Azure Maps order: longitude, latitude (unlike LocationCandidate).
  position: [number, number];
  status: "available" | "unavailable";
  crew: string;
  capabilities: string[];
}

export interface FleetConfiguration {
  clientId?: string;
  contacts: Record<string, string>;
}

export interface FleetRoute {
  coordinates: [number, number][];
  source: "azure-maps";
}

export interface EmergencyResponseCentre {
  id: string;
  city: string;
  position: [number, number];
}

// City-level reference points, not operational facility coordinates.
export const emergencyResponseCentres: EmergencyResponseCentre[] = [
  { id: "erc-kerava", city: "Kerava", position: [25.1064, 60.4034] },
  { id: "erc-kuopio", city: "Kuopio", position: [27.6782, 62.8924] },
  { id: "erc-oulu", city: "Oulu", position: [25.4651, 65.0121] },
  { id: "erc-pori", city: "Pori", position: [21.7974, 61.4851] },
  { id: "erc-turku", city: "Turku", position: [22.2666, 60.4518] },
  { id: "erc-vaasa", city: "Vaasa", position: [21.6158, 63.0951] }
];

export const vehicleService = (vehicle: Pick<FleetVehicle, "type">) =>
  vehicle.type === "Ambulance" ? "Emergency Medical Services" as const :
    vehicle.type === "Fire" ? "Fire and Rescue" as const : "Police" as const;

export type FleetFocus = { kind: "centre" | "vehicle" | "city"; id: string };

export const vehicleMarkerOffset = (vehicle: FleetVehicle): [number, number] =>
  vehicle.id === "MED-107" ? [-30, 25] : vehicle.id === "MED-330" ? [-30, -25] :
    vehicle.type === "Ambulance" ? [-30, 0] : vehicle.type === "Fire" ? [30, 0] : [0, 0];

const stations: [string, number, number][] = [
  ["Helsinki", 24.9384, 60.1699], ["Espoo", 24.6559, 60.2055],
  ["Vantaa", 25.0378, 60.2934], ["Turku", 22.2666, 60.4518],
  ["Mariehamn", 19.9348, 60.0973], ["Pori", 21.7974, 61.4851],
  ["Tampere", 23.761, 61.4978], ["Lahti", 25.6615, 60.9827],
  ["Kotka", 26.9458, 60.4664], ["Lappeenranta", 28.1887, 61.0587],
  ["Mikkeli", 27.2723, 61.6871], ["Joensuu", 29.7636, 62.601],
  ["Jyväskylä", 25.7473, 62.2426], ["Kuopio", 27.6782, 62.8924],
  ["Vaasa", 21.6158, 63.0951], ["Seinäjoki", 22.8403, 62.7903],
  ["Kokkola", 23.1307, 63.8385], ["Kajaani", 27.7285, 64.2273],
  ["Oulu", 25.4651, 65.0121], ["Kemi", 24.5637, 65.7364],
  ["Rovaniemi", 25.7294, 66.5039], ["Kuusamo", 29.183, 65.9646],
  ["Kittilä", 24.8934, 67.6536], ["Inari", 27.0288, 68.906],
  ["Utsjoki", 27.0284, 69.909]
];

export const syntheticFleet: FleetVehicle[] = stations.flatMap(([city, longitude, latitude], index) =>
  (["Ambulance", "Police", "Fire"] as const).map(type => ({
    id: type === "Ambulance" ? (index === 0 ? "MED-214" : `MED-${400 + index}`) :
      type === "Fire" ? `FIRE-${600 + index}` : `POL-${500 + index}`,
    type,
    city,
    position: [longitude + (type === "Police" ? 0.025 : 0), latitude] as [number, number],
    status: index % 8 === 5 ? "unavailable" as const : "available" as const,
    crew: type === "Ambulance" ? "Paramedic crew" : type === "Fire" ? "Fire and rescue crew" : "Patrol crew",
    capabilities: type === "Ambulance" ? ["ALS", "cardiac monitoring"] :
      type === "Fire" ? ["fire suppression", "rescue"] : ["scene safety"]
  }))
);
syntheticFleet.push(
  { id: "MED-107", type: "Ambulance", city: "Helsinki", position: [24.96, 60.195], status: "available", crew: "Paramedic crew", capabilities: ["BLS"] },
  { id: "MED-330", type: "Ambulance", city: "Helsinki", position: [24.91, 60.18], status: "unavailable", crew: "Paramedic crew", capabilities: ["ALS", "cardiac monitoring"] }
);

export const fleetForResources = (resources: ResponseUnit[]): FleetVehicle[] =>
  syntheticFleet.map(vehicle => {
    const resource = resources.find(unit => unit.id === vehicle.id);
    return resource ? {
      ...vehicle,
      status: resource.available ? "available" : "unavailable",
      capabilities: resource.capabilities
    } : vehicle;
  });

export const verifiedDestination = (locations: LocationCandidate[]): [number, number] | undefined => {
  const verified = locations.filter(location => location.verified);
  if (verified.length !== 1) return undefined;
  const [latitude, longitude] = verified[0].coordinates;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) ||
      latitude < -90 || latitude > 90 || longitude < -180 || longitude > 180) return undefined;
  return [longitude, latitude];
};
