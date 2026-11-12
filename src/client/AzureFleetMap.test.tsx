import { StrictMode, useState } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AzureFleetMap from "./AzureFleetMap";
import { syntheticFleet } from "../shared/fleet";
import { api } from "./api";

const sdk = vi.hoisted(() => {
  class DataSource {
    clear = vi.fn();
    add = vi.fn();
  }
  class Map {
    static instances: Map[] = [];
    isDisposed = false;
    handlers = new globalThis.Map<string, () => void>();
    events = {
      add: vi.fn((name: string, handler: () => void) => this.handlers.set(name, handler)),
      remove: vi.fn((name: string) => this.handlers.delete(name))
    };
    controls = { add: vi.fn() };
    getCamera = vi.fn(() => ({ zoom: 10 }));
    setCamera = vi.fn();
    resize = vi.fn();
    sources = { add: vi.fn(), remove: vi.fn() };
    layers = { add: vi.fn(), remove: vi.fn(() => {
      if (this.isDisposed) throw new Error("Cannot remove layers from a disposed map");
    }) };
    markers = { add: vi.fn(), remove: vi.fn(() => {
      if (this.isDisposed) throw new Error("Cannot remove markers from a disposed map");
    }) };
    dispose = vi.fn(() => { this.isDisposed = true; });
    constructor(_container: unknown, public options: {
      authOptions: { getToken: (resolve: (token: string) => void, reject: () => void) => void };
    }) { Map.instances.push(this); }
  }
  return { Map, DataSource };
});

vi.mock("azure-maps-control", () => ({
  Map: sdk.Map,
  AuthenticationType: { anonymous: "anonymous" },
  ControlPosition: { TopRight: "top-right" },
  control: { ZoomControl: class {} },
  source: { DataSource: sdk.DataSource },
  layer: { LineLayer: class {} },
  HtmlMarker: class {
    constructor(public options: { position: [number, number]; htmlContent: HTMLElement }) {}
  },
  data: { Feature: class {}, LineString: class {} }
}));

beforeEach(() => { sdk.Map.instances = []; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const props = {
  clientId: "test-client",
  language: "en" as const,
  vehicles: syntheticFleet.slice(0, 2),
  selectedId: "MED-214",
  onSelect: vi.fn(),
  onFocus: vi.fn(),
  onError: vi.fn()
};
const latestMap = () => sdk.Map.instances.at(-1)!;
const makeReady = () => act(() => latestMap().handlers.get("ready")!());

describe("Azure fleet map lifecycle", () => {
  it("resizes the SDK canvas with its container and disconnects before disposal", () => {
    let resized!: () => void;
    const observe = vi.fn();
    const disconnect = vi.fn();
    vi.stubGlobal("ResizeObserver", class {
      constructor(callback: () => void) { resized = callback; }
      observe = observe;
      disconnect = disconnect;
    });
    const view = render(<AzureFleetMap {...props} />);
    const map = latestMap();
    resized();
    expect(observe).toHaveBeenCalledOnce();
    expect(map.resize).toHaveBeenCalledOnce();
    view.unmount();
    expect(disconnect).toHaveBeenCalledOnce();
    resized();
    expect(map.resize).toHaveBeenCalledOnce();
  });

  it("groups vehicles by city at national zoom and expands into distinct service icons", () => {
    render(<AzureFleetMap {...props} vehicles={syntheticFleet.slice(0, 3)} />);
    latestMap().getCamera.mockReturnValue({ zoom: 4.5 });
    makeReady();
    const cityMarkers = latestMap().markers.add.mock.lastCall?.[0] as {
      options: { htmlContent: HTMLElement };
    }[];
    expect(cityMarkers).toHaveLength(7);
    expect(cityMarkers[0].options.htmlContent.className).toContain("fleet-city-marker");
    expect(cityMarkers[0].options.htmlContent.textContent).toBe("3");
    cityMarkers[0].options.htmlContent.click();
    expect(props.onFocus).toHaveBeenLastCalledWith({ kind: "city", id: "Helsinki" });
    cityMarkers[1].options.htmlContent.click();
    expect(props.onFocus).toHaveBeenLastCalledWith({ kind: "centre", id: "erc-kerava" });
    latestMap().getCamera.mockReturnValue({ zoom: 10 });
    act(() => latestMap().handlers.get("zoomend")!());
    const detailed = latestMap().markers.add.mock.lastCall?.[0] as { options: { htmlContent: HTMLElement } }[];
    expect(detailed).toHaveLength(9);
    expect(detailed.slice(0, 3).every(marker => marker.options.htmlContent.querySelector("svg"))).toBe(true);
    expect(detailed[2].options.htmlContent.title).toContain("Fire and Rescue");
  });

  it("focuses a selected centre and restores nationwide bounds without reinitializing the SDK", () => {
    const view = render(<AzureFleetMap {...props} />);
    makeReady();
    const map = latestMap();
    view.rerender(<AzureFleetMap {...props} focus={{ kind: "centre", id: "erc-kuopio" }} />);
    expect(map.setCamera).toHaveBeenLastCalledWith({ center: [27.6782, 62.8924], zoom: 10 });
    view.rerender(<AzureFleetMap {...props} />);
    expect(map.setCamera).toHaveBeenLastCalledWith({ bounds: [19, 59.7, 31.8, 70.3], padding: 45 });
    expect(map.dispose).not.toHaveBeenCalled();
  });

  it("renders all centre labels separately from vehicle services and retains them with no vehicles", () => {
    const view = render(<AzureFleetMap {...props} />);
    makeReady();
    const added = latestMap().markers.add.mock.calls[0][0] as {
      options: { position: [number, number]; htmlContent: HTMLElement };
    }[];
    expect(added).toHaveLength(8);
    expect(added.slice(2).map(marker => marker.options.htmlContent.textContent))
      .toEqual(["112 Kerava", "112 Kuopio", "112 Oulu", "112 Pori", "112 Turku", "112 Vaasa"]);
    expect(added[0].options.htmlContent.title).toContain("Emergency Medical Services");
    expect(added[1].options.htmlContent.title).toContain("Police");
    view.rerender(<AzureFleetMap {...props} vehicles={[]} />);
    expect(latestMap().markers.add.mock.lastCall?.[0]).toHaveLength(6);
  });

  it("disposes the map without removing layers or markers after disposal", () => {
    const view = render(<AzureFleetMap {...props} />);
    makeReady();
    const map = latestMap();
    expect(map.markers.add).toHaveBeenCalled();
    expect(() => view.unmount()).not.toThrow();
    expect(map.dispose).toHaveBeenCalledOnce();
    expect(map.layers.remove).not.toHaveBeenCalled();
    expect(map.sources.remove).not.toHaveBeenCalled();
    expect(map.markers.remove).not.toHaveBeenCalled();
  });

  it("keeps a single route source and layer while selection and routes change", () => {
    const view = render(<AzureFleetMap {...props} route={[[24, 60], [25, 61]]} />);
    makeReady();
    const map = latestMap();
    const source = map.sources.add.mock.calls[0][0] as InstanceType<typeof sdk.DataSource>;
    expect(source.add).toHaveBeenCalledOnce();
    view.rerender(<AzureFleetMap {...props} selectedId="POL-500" />);
    expect(map.layers.add).toHaveBeenCalledOnce();
    expect(map.sources.add).toHaveBeenCalledOnce();
    expect(source.clear).toHaveBeenCalledTimes(2);
    expect(map.markers.remove).toHaveBeenCalledOnce();
  });

  it("preserves the rest of the UI when an SDK error unmounts the map", () => {
    function Harness() {
      const [error, setError] = useState("");
      return <><h1>Operations</h1>{error ? <p role="alert">{error}</p> :
        <AzureFleetMap {...props} onError={setError} />}</>;
    }
    render(<Harness />);
    makeReady();
    act(() => latestMap().handlers.get("error")!());
    expect(screen.getByRole("heading", { name: "Operations" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Azure Maps could not load.");
    expect(latestMap().isDisposed).toBe(true);
  });

  it("ignores late SDK callbacks after unmount", () => {
    const onError = vi.fn();
    const view = render(<AzureFleetMap {...props} onError={onError} />);
    const map = latestMap();
    const ready = map.handlers.get("ready")!;
    const error = map.handlers.get("error")!;
    view.unmount();
    act(() => { ready(); error(); });
    expect(onError).not.toHaveBeenCalled();
    expect(map.layers.add).not.toHaveBeenCalled();
    expect(map.handlers.size).toBe(0);
  });

  it("does not deliver a late token to a disposed SDK instance", async () => {
    let resolveToken!: (value: { token: string }) => void;
    vi.spyOn(api, "mapsToken").mockImplementation(() => new Promise(resolve => { resolveToken = resolve; }));
    const view = render(<AzureFleetMap {...props} />);
    const resolve = vi.fn();
    const reject = vi.fn();
    latestMap().options.authOptions.getToken(resolve, reject);
    view.unmount();
    await act(async () => { resolveToken({ token: "test-token" }); });
    expect(resolve).not.toHaveBeenCalled();
    expect(reject).not.toHaveBeenCalled();
  });

  it("ignores a token failure after the map has been disposed", async () => {
    let rejectToken!: (error: Error) => void;
    vi.spyOn(api, "mapsToken").mockImplementation(() => new Promise((_resolve, reject) => { rejectToken = reject; }));
    const onError = vi.fn();
    const view = render(<AzureFleetMap {...props} onError={onError} />);
    const reject = vi.fn();
    latestMap().options.authOptions.getToken(vi.fn(), reject);
    view.unmount();
    await act(async () => { rejectToken(new Error("Token service unavailable")); });
    expect(onError).not.toHaveBeenCalled();
    expect(reject).not.toHaveBeenCalled();
  });

  it("recreates maps safely for language changes and StrictMode effect replay", () => {
    const view = render(<StrictMode><AzureFleetMap {...props} /></StrictMode>);
    makeReady();
    const previous = latestMap();
    view.rerender(<StrictMode><AzureFleetMap {...props} language="fi" /></StrictMode>);
    expect(previous.isDisposed).toBe(true);
    makeReady();
    expect(latestMap().markers.add).toHaveBeenCalledOnce();
    expect(() => view.unmount()).not.toThrow();
    expect(sdk.Map.instances.every(map => map.dispose.mock.calls.length === 1)).toBe(true);
  });
});
