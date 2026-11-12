// @vitest-environment node
import { DefaultAzureCredential } from "@azure/identity";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createMapsService, loadFleetConfiguration } from "./maps";

const clientId = "11111111-1111-4111-8111-111111111111";
const coordinates = [[24.9384, 60.1699], [24.935, 60.171], [24.9325, 60.1719]];
const authorize = () => vi.spyOn(DefaultAzureCredential.prototype, "getToken").mockResolvedValue({
  token: "short-lived-maps-token", expiresOnTimestamp: Date.now() + 3_600_000
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });

describe("Azure Maps service", () => {
  it("validates the Maps account ID and only allows known vehicle Teams contacts", () => {
    vi.stubEnv("AZURE_MAPS_CLIENT_ID", clientId);
    vi.stubEnv("FLEET_CREW_CONTACTS", '{"MED-214":"test@example.com"}');
    expect(loadFleetConfiguration()).toEqual({ clientId, contacts: { "MED-214": "test@example.com" } });
    vi.stubEnv("FLEET_CREW_CONTACTS", '{"UNKNOWN":"test@example.com"}');
    expect(loadFleetConfiguration).toThrow("Unknown fleet vehicle");
    vi.stubEnv("FLEET_CREW_CONTACTS", '{"MED-214":"javascript:alert(1)"}');
    expect(loadFleetConfiguration).toThrow();
    vi.stubEnv("FLEET_CREW_CONTACTS", "not-json");
    expect(loadFleetConfiguration).toThrow();
  });

  it("does not request a credential when Maps is unconfigured", async () => {
    const getToken = authorize();
    await expect(createMapsService().token()).rejects.toMatchObject({ statusCode: 503 });
    expect(getToken).not.toHaveBeenCalled();
  });

  it("requests the Maps token scope and sends the current POST routing API with longitude first", async () => {
    const getToken = authorize();
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({
      type: "FeatureCollection",
      features: [
        { geometry: { type: "Point", coordinates: coordinates[0] } },
        { geometry: { type: "MultiLineString", coordinates: [coordinates] }, properties: { type: "RoutePath" } }
      ]
    })));
    const result = await createMapsService(clientId).route([24.9384, 60.1699], [24.9325, 60.1719]);
    expect(result).toEqual({ coordinates, source: "azure-maps" });
    expect(getToken).toHaveBeenCalledWith("https://atlas.microsoft.com/.default");
    expect(fetchMock).toHaveBeenCalledWith(
      "https://atlas.microsoft.com/route/directions?api-version=2025-01-01",
      expect.objectContaining({ method: "POST", headers: expect.objectContaining({
        Authorization: "Bearer short-lived-maps-token", "x-ms-client-id": clientId
      }) })
    );
    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body));
    expect(body).toMatchObject({ travelMode: "driving", routeOutputOptions: ["routePath"] });
    expect(body.features.map((feature: { geometry: { coordinates: number[] } }) => feature.geometry.coordinates))
      .toEqual([[24.9384, 60.1699], [24.9325, 60.1719]]);
  });

  it.each([
    { features: [] },
    { features: [{ geometry: { type: "MultiLineString", coordinates: [[[200, 60], [24, 60]]] } }] },
    { features: [{ geometry: { type: "LineString", coordinates: [[24, 60]] } }] }
  ])("rejects unusable geometry instead of inventing a route: %j", async body => {
    authorize();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify(body)));
    await expect(createMapsService(clientId).route([24, 60], [25, 61])).rejects.toMatchObject({ statusCode: 502 });
  });

  it("surfaces authentication and upstream failures", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const getToken = authorize().mockRejectedValueOnce(new Error("No identity"));
    await expect(createMapsService(clientId).token()).rejects.toMatchObject({ statusCode: 503 });
    getToken.mockResolvedValue({ token: "token", expiresOnTimestamp: Date.now() + 3_600_000 });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("Rate limited", { status: 429 }));
    await expect(createMapsService(clientId).route([24, 60], [25, 61])).rejects.toMatchObject({ statusCode: 502 });
    expect(log).toHaveBeenCalledTimes(2);
  });

  it("reports invalid upstream JSON as a Maps failure", async () => {
    authorize();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("not-json"));
    await expect(createMapsService(clientId).route([24, 60], [25, 61])).rejects.toMatchObject({
      statusCode: 502, message: "Azure Maps returned an invalid route response."
    });
  });
});
