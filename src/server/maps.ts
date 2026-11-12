import { DefaultAzureCredential } from "@azure/identity";
import { z } from "zod";
import { syntheticFleet, type FleetConfiguration, type FleetRoute } from "../shared/fleet.js";
import { SimulationError } from "./domain/simulation.js";

const positionSchema = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]);
const routeResponseSchema = z.object({
  features: z.array(z.object({
    geometry: z.object({ type: z.string(), coordinates: z.unknown() })
  }))
});

export const loadFleetConfiguration = (): FleetConfiguration => {
  const raw: unknown = JSON.parse(process.env.FLEET_CREW_CONTACTS ?? "{}");
  const contacts = z.record(z.string(), z.email()).parse(raw);
  for (const id of Object.keys(contacts)) {
    if (!syntheticFleet.some(vehicle => vehicle.id === id)) {
      throw new Error(`Unknown fleet vehicle in FLEET_CREW_CONTACTS: ${id}`);
    }
  }
  const clientId = process.env.AZURE_MAPS_CLIENT_ID || undefined;
  if (clientId) z.uuid().parse(clientId);
  return { clientId, contacts };
};

export const createMapsService = (clientId?: string) => {
  const credential = new DefaultAzureCredential();
  const token = async () => {
    if (!clientId) throw new SimulationError("Azure Maps is not configured. Set AZURE_MAPS_CLIENT_ID.", 503);
    try {
      const access = await credential.getToken("https://atlas.microsoft.com/.default");
      if (!access.token || access.expiresOnTimestamp <= Date.now() + 30_000) {
        throw new Error("Empty or expired Azure Maps token.");
      }
      return access;
    } catch (error) {
      console.error("Azure Maps authentication failed.", error);
      throw new SimulationError("Azure Maps authentication failed. Check the server identity and Azure Maps Data Reader role.", 503);
    }
  };
  return {
    token,
    route: async (origin: [number, number], destination: [number, number]): Promise<FleetRoute> => {
      if (!clientId) throw new SimulationError("Azure Maps is not configured. Set AZURE_MAPS_CLIENT_ID.", 503);
      const access = await token();
      const response = await fetch("https://atlas.microsoft.com/route/directions?api-version=2025-01-01", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${access.token}`,
          "x-ms-client-id": clientId,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          type: "FeatureCollection",
          features: [origin, destination].map((coordinates, pointIndex) => ({
            type: "Feature",
            geometry: { type: "Point", coordinates },
            properties: { pointIndex, pointType: "waypoint" }
          })),
          travelMode: "driving",
          routeOutputOptions: ["routePath"]
        }),
        signal: AbortSignal.timeout(10_000)
      }).catch((error: unknown) => {
        console.error("Azure Maps route request failed.", error);
        throw new SimulationError("Azure Maps route request failed. Try again.", 502);
      });
      if (!response.ok) {
        console.error("Azure Maps route service returned status", response.status);
        throw new SimulationError("Azure Maps could not calculate a road route.", 502);
      }
      const body: unknown = await response.json().catch((error: unknown) => {
        console.error("Azure Maps returned invalid route JSON.", error);
        throw new SimulationError("Azure Maps returned an invalid route response.", 502);
      });
      const parsed = routeResponseSchema.safeParse(body);
      const path = parsed.success ? parsed.data.features.find(feature =>
        feature.geometry.type === "MultiLineString" || feature.geometry.type === "LineString"
      )?.geometry : undefined;
      const lines = path ? z.array(z.array(positionSchema)).safeParse(
        path.type === "LineString" ? [path.coordinates] : path.coordinates
      ) : undefined;
      const coordinates = lines?.success ? lines.data.flat() : [];
      if (coordinates.length < 2) throw new SimulationError("Azure Maps returned no usable road route.", 502);
      return { coordinates, source: "azure-maps" };
    }
  };
};
