import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FleetMap } from "./FleetMap";
import { I18nProvider, languageStorageKey, translate } from "./i18n";
import { api } from "./api";
import { createSession } from "../server/domain/simulation";
import { scenarios } from "../server/data/scenarios";

vi.mock("./AzureFleetMap", () => ({ default: ({ selectedId, clientId, route }: {
  selectedId: string; clientId: string; route?: [number, number][];
}) => {
  if (clientId === "broken-client") throw new Error("WebGL unavailable");
  return <div data-testid="azure-map">{selectedId}<span data-testid="route">{JSON.stringify(route)}</span></div>;
} }));

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(api, "fleetConfiguration").mockResolvedValue({ contacts: {} });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const sessionWithLocation = () => ({
  ...createSession(scenarios[0]),
  locations: [{ id: "loc-1", label: "Helsinki", coordinates: [60.1719, 24.9325] as [number, number],
    confidence: 1, verified: true, source: "synthetic" }]
});
const mount = (session = sessionWithLocation()) =>
  render(<I18nProvider><FleetMap session={session} /></I18nProvider>);

describe("national fleet map", () => {
  it.each(["en", "fi", "sv"] as const)("shows six persistent centre markers and vehicle services in %s", async language => {
    localStorage.setItem(languageStorageKey, language);
    mount();
    const centreLabel = translate(language, "112 emergency response centre");
    for (const city of ["Kerava", "Kuopio", "Oulu", "Pori", "Turku", "Vaasa"]) {
      expect(screen.getByRole("img", { name: `${centreLabel} · ${city}` })).toBeInTheDocument();
    }
    const service = translate(language, "Responding service");
    const ems = translate(language, "Emergency Medical Services");
    const police = translate(language, "Police");
    const crew = () => within(screen.getByRole("article", { name: translate(language, "Selected vehicle") }));
    expect(crew().getByText(`${service}:`, { exact: false })).toHaveTextContent(ems);
    expect(screen.getByRole("button", { name: "MED-214 · Helsinki" })).toHaveAttribute("aria-description", ems);
    fireEvent.keyDown(screen.getByRole("button", { name: "POL-518 · Oulu" }), { key: "Enter" });
    expect(crew().getByText(`${service}:`, { exact: false })).toHaveTextContent(police);
    fireEvent.change(screen.getByLabelText(translate(language, "Find vehicle or city")), { target: { value: "no-vehicles" } });
    expect(screen.getAllByRole("img", { name: new RegExp(centreLabel) })).toHaveLength(6);
    expect(screen.queryByRole("article", { name: translate(language, "Selected vehicle") })).not.toBeInTheDocument();
    await screen.findByText(translate(language, "Offline schematic. Configure Azure Maps for street maps and road routes."));
  });

  it.each(["en", "fi", "sv"] as const)("shows offline nationwide fleet and synthetic boundaries in %s", async language => {
    localStorage.setItem(languageStorageKey, language);
    mount();
    await screen.findByText(translate(language, "Offline schematic. Configure Azure Maps for street maps and road routes."));
    expect(screen.getByText(translate(language, "{count} vehicles shown", { count: 77 }))).toBeInTheDocument();
    expect(screen.getByText(translate(language, "Route preview · not a dispatch"))).toBeInTheDocument();
    expect(screen.getByText(translate(language, "Crew contact is not configured for this vehicle."))).toBeInTheDocument();
  });

  it("filters and selects by list, search and keyboard-accessible map markers", async () => {
    mount();
    fireEvent.change(screen.getByLabelText("Vehicle type"), { target: { value: "Police" } });
    expect(screen.getByText("25 vehicles shown")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Find vehicle or city"), { target: { value: "Utsjoki" } });
    expect(screen.getByText("1 vehicles shown")).toBeInTheDocument();
    expect(within(screen.getByRole("article", { name: "Selected vehicle" })).getByText("POL-524 · Utsjoki")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Find vehicle or city"), { target: { value: "" } });
    fireEvent.keyDown(screen.getByRole("button", { name: "POL-518 · Oulu" }), { key: "Enter" });
    expect(within(screen.getByRole("article", { name: "Selected vehicle" })).getByText("POL-518 · Oulu")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Find vehicle or city"), { target: { value: "no-such-unit" } });
    expect(screen.getByText("No vehicles match these filters.")).toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "Selected vehicle" })).not.toBeInTheDocument();
  });

  it("filters fire engines, identifies rescue service and offers centre focus and overview controls", async () => {
    mount();
    fireEvent.change(screen.getByLabelText("Vehicle type"), { target: { value: "Fire" } });
    expect(screen.getByText("25 vehicles shown")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "FIRE-600 · Helsinki" })).toHaveAttribute("aria-description", "Fire and Rescue");
    const centres = screen.getByRole("group", { name: "Focus a response centre" });
    fireEvent.click(within(centres).getByRole("button", { name: "Kuopio 112" }));
    expect(within(centres).getByRole("button", { name: "Kuopio 112" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "National overview" }));
    expect(within(centres).getByRole("button", { name: "Kuopio 112" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getAllByRole("img", { name: /112 emergency response centre/ })).toHaveLength(6);
    await screen.findByText("Offline schematic. Configure Azure Maps for street maps and road routes.");
  });

  it("does not route without one verified destination or with an unavailable vehicle", async () => {
    vi.mocked(api.fleetConfiguration).mockResolvedValue({ clientId: "test-client", contacts: {} });
    const route = vi.spyOn(api, "fleetRoute");
    const session = sessionWithLocation();
    session.locations[0].verified = false;
    const view = mount(session);
    await screen.findByTestId("azure-map");
    expect(screen.getByText("Verify exactly one incident location to preview a route.")).toBeInTheDocument();
    expect(route).not.toHaveBeenCalled();
    view.unmount();
    mount();
    fireEvent.change(screen.getByLabelText("Find vehicle or city"), { target: { value: "MED-330" } });
    await screen.findByTestId("azure-map");
    expect(screen.getByText("This vehicle is unavailable for a route preview.")).toBeInTheDocument();
    expect(route).not.toHaveBeenCalled();
  });

  it("loads a road preview and opens only the selected vehicle's configured Teams contact", async () => {
    vi.mocked(api.fleetConfiguration).mockResolvedValue({
      clientId: "test-client", contacts: { "MED-214": "demo+crew@example.com" }
    });
    const route = vi.spyOn(api, "fleetRoute").mockResolvedValue({
      coordinates: [[24.9384, 60.1699], [24.9325, 60.1719]], source: "azure-maps"
    });
    const session = sessionWithLocation();
    mount(session);
    await screen.findByText("Azure Maps road route to the verified incident.");
    expect(route).toHaveBeenCalledWith(session.id, "MED-214", expect.any(AbortSignal));
    const call = screen.getByRole("link", { name: "Call crew in Teams" });
    expect(call).toHaveAttribute("href", "https://teams.microsoft.com/l/call/0/0?users=demo%2Bcrew%40example.com");
    expect(screen.getByRole("link", { name: "Message crew in Teams" })).toHaveAttribute(
      "href", "https://teams.microsoft.com/l/chat/0/0?users=demo%2Bcrew%40example.com"
    );
    fireEvent.click(call);
    expect(screen.getByRole("status")).toHaveTextContent("Crew connection and delivery are not confirmed");
    fireEvent.change(screen.getByLabelText("Vehicle type"), { target: { value: "Police" } });
    expect(screen.queryByRole("link", { name: "Call crew in Teams" })).not.toBeInTheDocument();
    expect(screen.getByText("Crew contact is not configured for this vehicle.")).toBeInTheDocument();
    expect(session.dispatchApproved).toBe(false);
  });

  it("shows configuration errors and retries without claiming Azure is connected", async () => {
    vi.mocked(api.fleetConfiguration).mockRejectedValueOnce(new Error("Service unavailable"));
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("Service unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Retry map services" }));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(screen.getByText("Offline schematic. Configure Azure Maps for street maps and road routes.")).toBeInTheDocument();
  });

  it("shows road-service failures instead of presenting a successful road route", async () => {
    vi.mocked(api.fleetConfiguration).mockResolvedValue({ clientId: "test-client", contacts: {} });
    vi.spyOn(api, "fleetRoute").mockRejectedValue(new Error("Route service unavailable"));
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("Route service unavailable");
    expect(screen.queryByText("Azure Maps road route to the verified incident.")).not.toBeInTheDocument();
  });

  it("falls back to the schematic when the map cannot initialize", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(api.fleetConfiguration).mockResolvedValue({ clientId: "broken-client", contacts: {} });
    const session = sessionWithLocation();
    session.locations = [];
    mount(session);
    await screen.findByText("Azure Maps could not load. Check configuration and network access.");
    expect(screen.getByText("Offline schematic. Configure Azure Maps for street maps and road routes.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Retry map services" })).toBeInTheDocument();
    expect(screen.getByRole("article", { name: "Selected vehicle" })).toBeInTheDocument();
  });

  it("discards a late route result after selecting a different vehicle", async () => {
    vi.mocked(api.fleetConfiguration).mockResolvedValue({ clientId: "test-client", contacts: {} });
    let resolveFirst: (value: Awaited<ReturnType<typeof api.fleetRoute>>) => void = () => {
      throw new Error("First route was not requested.");
    };
    const route = vi.spyOn(api, "fleetRoute")
      .mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }))
      .mockResolvedValue({ coordinates: [[25, 60], [26, 61]], source: "azure-maps" });
    mount();
    await waitFor(() => expect(route).toHaveBeenCalledTimes(1));
    fireEvent.change(screen.getByLabelText("Find vehicle or city"), { target: { value: "MED-107" } });
    await screen.findByText("Azure Maps road route to the verified incident.");
    resolveFirst({ coordinates: [[20, 60], [21, 61]], source: "azure-maps" });
    await waitFor(() => expect(screen.getByTestId("route")).toHaveTextContent("[[25,60],[26,61]]"));
    expect(screen.getByTestId("azure-map")).toHaveTextContent("MED-107");
  });
});
