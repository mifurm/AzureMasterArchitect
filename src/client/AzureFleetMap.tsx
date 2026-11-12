import { useEffect, useRef, useState } from "react";
import * as atlas from "azure-maps-control";
import "azure-maps-control/dist/atlas.min.css";
import { api } from "./api";
import { emergencyResponseCentres, vehicleMarkerOffset, vehicleService, type FleetFocus, type FleetVehicle } from "../shared/fleet";
import { translate, type UiLanguage } from "./i18n";
import { createMapSymbol } from "./FleetSymbols";

export default function AzureFleetMap({ clientId, language, vehicles, selectedId, destination, route, focus, onFocus, onSelect, onError }: {
  clientId: string;
  language: UiLanguage;
  vehicles: FleetVehicle[];
  selectedId: string;
  destination?: [number, number];
  route?: [number, number][];
  focus?: FleetFocus;
  onFocus: (focus: FleetFocus) => void;
  onSelect: (id: string) => void;
  onError: (message: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [readyMap, setReadyMap] = useState<{ map: atlas.Map; source: atlas.source.DataSource }>();
  const [detail, setDetail] = useState(false);
  useEffect(() => {
    if (!container.current) return;
    let active = true;
    const instance = new atlas.Map(container.current, {
      center: [25.5, 65], zoom: 4.5, language,
      style: "road", view: "Auto",
      authOptions: {
        authType: atlas.AuthenticationType.anonymous,
        clientId,
        getToken: (resolve, reject) => {
          void api.mapsToken().then(({ token }) => {
            if (active) resolve(token);
          }).catch((error: unknown) => {
            if (!active) return;
            onError(error instanceof Error ? error.message : "Azure Maps authentication failed.");
            reject();
          });
        }
      }
    });
    const handleReady = () => {
      if (!active) return;
      instance.controls.add(new atlas.control.ZoomControl(), { position: atlas.ControlPosition.TopRight });
      const source = new atlas.source.DataSource();
      instance.sources.add(source);
      instance.layers.add(new atlas.layer.LineLayer(source, undefined, { strokeColor: "#008b78", strokeWidth: 5 }));
      setReadyMap({ map: instance, source });
      setDetail((instance.getCamera().zoom ?? 0) >= 7);
    };
    const handleError = () => {
      if (active) onError("Azure Maps could not load. Check configuration and network access.");
    };
    const handleZoom = () => {
      if (active) setDetail((instance.getCamera().zoom ?? 0) >= 7);
    };
    instance.events.add("ready", handleReady);
    instance.events.add("error", handleError);
    instance.events.add("zoomend", handleZoom);
    const resizeObserver = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(() => {
      if (active && !instance.isDisposed) instance.resize();
    });
    resizeObserver?.observe(container.current);
    return () => {
      active = false;
      resizeObserver?.disconnect();
      instance.events.remove("ready", handleReady);
      instance.events.remove("error", handleError);
      instance.events.remove("zoomend", handleZoom);
      instance.dispose();
    };
  }, [clientId, language, onError]);

  useEffect(() => {
    if (!readyMap || readyMap.map.isDisposed) return;
    const centre = focus?.kind === "centre" ? emergencyResponseCentres.find(item => item.id === focus.id) : undefined;
    const vehicle = focus?.kind === "vehicle" ? vehicles.find(item => item.id === focus.id) : undefined;
    const city = focus?.kind === "city" ? vehicles.find(item => item.city === focus.id) : undefined;
    const position = centre?.position ?? vehicle?.position ?? city?.position;
    readyMap.map.setCamera(position ? { center: position, zoom: 10 } :
      { bounds: [19, 59.7, 31.8, 70.3], padding: 45 });
  }, [readyMap, focus]);

  useEffect(() => {
    if (!readyMap || readyMap.map.isDisposed) return;
    const { map, source } = readyMap;
    const markers: atlas.HtmlMarker[] = [];
    if (!detail) {
      const cities = new Map<string, FleetVehicle[]>();
      for (const vehicle of vehicles) cities.set(vehicle.city, [...(cities.get(vehicle.city) ?? []), vehicle]);
      for (const [city, units] of cities) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = `fleet-city-marker ${units.some(unit => unit.id === selectedId) ? "selected" : ""}`;
        button.textContent = String(units.length);
        button.title = `${city} · ${translate(language, "{count} vehicles shown", { count: units.length })}`;
        button.setAttribute("aria-label", button.title);
        button.addEventListener("click", () => onFocus({ kind: "city", id: city }));
        markers.push(new atlas.HtmlMarker({ position: units[0].position, htmlContent: button }));
      }
    } else for (const vehicle of vehicles) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `fleet-marker ${vehicle.type.toLowerCase()} ${vehicle.status} ${vehicle.id === selectedId ? "selected" : ""}`;
      button.append(createMapSymbol(vehicle.type));
      const status = document.createElement("span");
      status.className = "fleet-marker-status";
      status.textContent = vehicle.status === "available" ? "" : "×";
      button.append(status);
      button.title = `${vehicle.id} · ${vehicle.city} · ${translate(language, vehicleService(vehicle))}`;
      button.setAttribute("aria-label", `${vehicle.id} · ${vehicle.city}`);
      button.setAttribute("aria-description", translate(language, vehicleService(vehicle)));
      button.addEventListener("click", () => onSelect(vehicle.id));
      markers.push(new atlas.HtmlMarker({ position: vehicle.position, htmlContent: button, pixelOffset: vehicleMarkerOffset(vehicle) }));
    }
    for (const centre of emergencyResponseCentres) {
      const label = document.createElement("button");
      label.type = "button";
      label.className = `fleet-centre-marker ${focus?.kind === "centre" && focus.id === centre.id ? "selected" : ""}`;
      label.append(createMapSymbol("centre"), document.createTextNode(`112 ${centre.city}`));
      label.title = `${translate(language, "112 emergency response centre")} · ${centre.city}`;
      label.setAttribute("aria-label", label.title);
      label.addEventListener("click", () => onFocus({ kind: "centre", id: centre.id }));
      markers.push(new atlas.HtmlMarker({ position: centre.position, htmlContent: label,
        pixelOffset: [centre.position[0] < 24 ? -24 : 40, -42] }));
    }
    if (destination) {
      const pin = document.createElement("span");
      pin.className = "fleet-incident-pin";
      pin.textContent = "!";
      markers.push(new atlas.HtmlMarker({ position: destination, htmlContent: pin }));
    }
    map.markers.add(markers);
    source.clear();
    if (route) source.add(new atlas.data.Feature(new atlas.data.LineString(route)));
    return () => {
      if (!map.isDisposed) map.markers.remove(markers);
    };
  }, [readyMap, detail, focus, language, vehicles, selectedId, destination, route, onFocus, onSelect]);

  return <div className="azure-fleet-map" ref={container} />;
}
