import { Component, lazy, Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { emergencyResponseCentres, fleetForResources, vehicleMarkerOffset, vehicleService, verifiedDestination, type FleetConfiguration, type FleetFocus, type FleetVehicle } from "../shared/fleet";
import type { SimulationSession } from "../shared/types";
import { api } from "./api";
import { useI18n } from "./i18n";
import { CentreSymbol, VehicleSymbol } from "./FleetSymbols";

const AzureFleetMap = lazy(() => import("./AzureFleetMap"));
class MapBoundary extends Component<{ children: ReactNode; onError: (message: string) => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) {
    console.error("Azure Maps could not initialize.", error);
    this.props.onError("Azure Maps could not load. Check configuration and network access.");
  }
  render() { return this.state.failed ? null : this.props.children; }
}

const project = ([longitude, latitude]: [number, number]) => [(longitude - 18.5) * 32, (70.5 - latitude) * 58];
const outline: [number, number][] = [
  [20.55, 69.05], [21, 69.2], [21.65, 69.05], [22.4, 68.7], [23.8, 68.85],
  [24.9, 68.58], [25.7, 69.2], [26.45, 69.95], [27.95, 70.08], [28.85, 69.75],
  [28.4, 68.9], [28.8, 68.2], [30, 67.65], [29.1, 66.9], [29.9, 66.15],
  [29.65, 65.65], [29.85, 65.2], [30.2, 64.9], [30.05, 64.2], [30.55, 63.75],
  [31.55, 63.3], [31.1, 62.75], [29.7, 61.65], [27.8, 60.55], [26.5, 60.4],
  [25.1, 60.15], [23, 59.8], [22.5, 60.2], [21.4, 60.6], [21.3, 61.5],
  [21.1, 62.4], [21.6, 63.2], [22.6, 63.65], [24.6, 64.8], [25.35, 65.05],
  [24.65, 65.7], [24.15, 65.85], [23.7, 66.3], [23.6, 67.2], [23.1, 67.9],
  [22.4, 68.45], [20.55, 69.05]
];

function OfflineMap({ vehicles, selectedId, destination, route, onSelect, focus }: {
  vehicles: FleetVehicle[]; selectedId: string; destination?: [number, number]; route?: [number, number][]; onSelect: (id: string) => void; focus?: FleetFocus;
}) {
  const { t } = useI18n();
  const selected = vehicles.find(vehicle => vehicle.id === selectedId);
  const end = destination && project(destination);
  const start = selected && project(selected.position);
  return <svg className="offline-fleet-map" viewBox="0 0 460 660" role="group" aria-label={t("Finland fleet overview")}>
    <path d={`M${outline.map(point => project(point).join(",")).join(" L")} Z`} className="finland-outline" />
    <ellipse cx="46" cy="603" rx="8" ry="5" className="finland-outline" />
    <text x="35" y="630" className="map-geography">{t("Schematic · not for navigation")}</text>
    {route ? <polyline points={route.map(point => project(point).join(",")).join(" ")} fill="none" stroke="#67e3be" strokeWidth="3" /> :
      start && end && selected?.status === "available" && <line x1={start[0]} y1={start[1]} x2={end[0]} y2={end[1]} className="fleet-preview-line" />}
    {end && <g transform={`translate(${end.join(",")})`}><circle r="10" className="fleet-incident" /><text textAnchor="middle" dy="4">!</text></g>}
    {vehicles.map(vehicle => {
      const [x, y] = project(vehicle.position);
      const [dx, dy] = vehicleMarkerOffset(vehicle);
      return <g key={vehicle.id} transform={`translate(${x + dx * 0.6},${y + dy * 0.6})`}
        role="button" tabIndex={0} aria-label={`${vehicle.id} · ${vehicle.city}`}
        aria-description={t(vehicleService(vehicle))}
        aria-pressed={vehicle.id === selectedId}
        onClick={() => onSelect(vehicle.id)}
        onKeyDown={event => {
          if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelect(vehicle.id); }
        }}
        className={`fleet-map-point ${vehicle.type.toLowerCase()} ${vehicle.id === selectedId ? "selected" : ""} ${vehicle.status}`}>
        <title>{vehicle.id} · {vehicle.city} · {t(vehicleService(vehicle))}</title>
        <rect x="-9" y="-9" width="18" height="18" rx="4" />
        <g transform="translate(-8,-8) scale(0.67)"><VehicleSymbol type={vehicle.type} /></g>
      </g>;
    })}
    {emergencyResponseCentres.map(centre => {
      const [x, y] = project(centre.position);
      return <g key={centre.id} transform={`translate(${x},${y})`}
        className={`fleet-centre-point ${focus?.kind === "centre" && focus.id === centre.id ? "selected" : ""}`} role="img" aria-label={`${t("112 emergency response centre")} · ${centre.city}`}>
        <title>{t("112 emergency response centre")} · {centre.city}</title>
        <path d="M0,-36 V-4" className="fleet-centre-leader" />
        <rect x={centre.position[0] < 24 ? -95 : -8} y="-48" width="103" height="22" rx="3" />
        <g transform={`translate(${centre.position[0] < 24 ? -92 : -5},-46) scale(0.75)`}><CentreSymbol /></g>
        <text x={centre.position[0] < 24 ? -70 : 17} y="-33">112 {centre.city}</text>
      </g>;
    })}
    {selected && <text x="235" y="32" textAnchor="middle" className="map-geography">{selected.city} · {selected.id}</text>}
  </svg>;
}

export function FleetMap({ session }: { session?: SimulationSession }) {
  const { t, tr, language } = useI18n();
  const [configuration, setConfiguration] = useState<FleetConfiguration>();
  const [configurationError, setConfigurationError] = useState("");
  const [mapError, setMapError] = useState("");
  const [filter, setFilter] = useState<"all" | FleetVehicle["type"]>("all");
  const [focus, setFocus] = useState<FleetFocus>();
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState("MED-214");
  const [route, setRoute] = useState<[number, number][]>();
  const [routeError, setRouteError] = useState("");
  const [routing, setRouting] = useState(false);
  const [retry, setRetry] = useState(0);
  const [contactOpened, setContactOpened] = useState(false);
  useEffect(() => {
    let active = true;
    setConfigurationError("");
    void api.fleetConfiguration().then(value => {
      if (active) setConfiguration(value);
    }).catch((error: unknown) => {
      if (active) setConfigurationError(error instanceof Error ? error.message : "Fleet configuration could not load.");
    });
    return () => { active = false; };
  }, [retry]);
  const fleet = useMemo(() => fleetForResources(session?.resources ?? []), [session?.resources]);
  const vehicles = useMemo(() => fleet.filter(vehicle =>
    (filter === "all" || vehicle.type === filter) &&
    `${vehicle.id} ${vehicle.city}`.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase())
  ), [fleet, filter, search]);
  const selected = vehicles.find(vehicle => vehicle.id === selectedId) ?? vehicles[0];
  const selectVehicle = useCallback((id: string) => {
    setSelectedId(id);
    setFocus({ kind: "vehicle", id });
  }, []);
  const destination = useMemo(() => verifiedDestination(session?.locations ?? []), [session?.locations]);
  const sessionId = session?.id;
  const unitId = selected?.id;
  const available = selected?.status === "available";
  useEffect(() => { setContactOpened(false); }, [unitId]);
  useEffect(() => {
    setRoute(undefined);
    setRouteError("");
    setRouting(false);
    if (!configuration?.clientId || !sessionId || !unitId || !destination || !available) return;
    const controller = new AbortController();
    setRouting(true);
    void api.fleetRoute(sessionId, unitId, controller.signal).then(result => {
      if (!controller.signal.aborted) setRoute(result.coordinates);
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setRouteError(error instanceof Error ? error.message : "Road route could not load.");
    }).finally(() => { if (!controller.signal.aborted) setRouting(false); });
    return () => controller.abort();
  }, [configuration?.clientId, sessionId, unitId, destination, available, retry]);
  const contact = selected && configuration?.contacts[selected.id];
  return <section className="panel fleet-panel" aria-label={t("National response fleet")}>
    <div className="panel-heading"><h3>{t("National response fleet")}</h3><span>{t("SYNTHETIC GPS · FINLAND")}</span></div>
    <p className="muted">{t("Illustrative vehicles across Finland, including Åland and Lapland. Not a live fleet feed or operational dispatch system.")}</p>
    <div className="fleet-toolbar">
      <label>{t("Vehicle type")}<select value={filter} onChange={event => {
        const value = event.target.value;
        if (value === "all" || value === "Ambulance" || value === "Police" || value === "Fire") setFilter(value);
      }}>
        <option value="all">{t("All vehicles")}</option>
        <option value="Ambulance">{t("Ambulance")}</option>
        <option value="Police">{t("Police")}</option>
        <option value="Fire">{t("Fire engine")}</option>
      </select></label>
      <label>{t("Find vehicle or city")}<input type="search" value={search} onChange={event => setSearch(event.target.value)} /></label>
      <span>{t("{count} vehicles shown", { count: vehicles.length })}</span>
      <button className="secondary-button" type="button" onClick={() => setFocus(undefined)}>{t("National overview")}</button>
    </div>
    {configuration?.clientId && !mapError && <p className="fleet-map-help">{t("City badges group vehicles. Select a city to see individual vehicles. Select a centre or vehicle below to focus the map.")}</p>}
    {configurationError && <p role="alert">{t("Fleet configuration could not load.")} {configurationError}</p>}
    {mapError && <p role="alert">{tr(mapError)}</p>}
    {(configurationError || mapError || routeError) && <button className="secondary-button" type="button" onClick={() => {
      setMapError(""); setRetry(value => value + 1);
    }}>{t("Retry map services")}</button>}
    <div className="fleet-layout">
      <div className="fleet-map-surface">
        {configuration?.clientId && !mapError ? <MapBoundary key={retry} onError={setMapError}>
          <Suspense fallback={<p role="status">{t("Loading Azure Maps…")}</p>}>
          <AzureFleetMap key={retry} clientId={configuration.clientId} language={language}
            vehicles={vehicles} selectedId={selected?.id ?? ""} destination={destination} route={route}
            focus={focus} onFocus={setFocus} onSelect={selectVehicle} onError={setMapError} />
          </Suspense>
        </MapBoundary> : <>
          <OfflineMap vehicles={vehicles} selectedId={selected?.id ?? ""} destination={destination} route={route} onSelect={selectVehicle} focus={focus} />
          <p className="fleet-map-caption">{t("Offline schematic. Configure Azure Maps for street maps and road routes.")}</p>
        </>}
      </div>
      <div className="fleet-sidebar">
        <div className="fleet-legend">
          <span className="fleet-legend-ems"><VehicleSymbol type="Ambulance" /> {t("Emergency Medical Services")}</span>
          <span className="fleet-legend-police"><VehicleSymbol type="Police" /> {t("Police")}</span>
          <span className="fleet-legend-fire"><VehicleSymbol type="Fire" /> {t("Fire and Rescue")}</span>
          <span className="fleet-legend-centre"><CentreSymbol /> {t("112 emergency response centre")}</span>
          <span>! {t("Verified incident")}</span>
        </div>
        <div className="fleet-centre-selector" role="group" aria-label={t("Focus a response centre")}>
          {emergencyResponseCentres.map(centre => <button key={centre.id} type="button"
            className="fleet-centre-card" aria-pressed={focus?.kind === "centre" && focus.id === centre.id}
            onClick={() => setFocus({ kind: "centre", id: centre.id })}>
            <CentreSymbol /><span><strong>{centre.city}</strong><small>112</small></span>
          </button>)}
        </div>
        <details className="fleet-centres">
          <summary>{t("112 emergency response centres")} · {emergencyResponseCentres.length}</summary>
          <ul>{emergencyResponseCentres.map(centre => <li key={centre.id}>{centre.city}</li>)}</ul>
          <p>{t("Six mainland Finland centres. Markers show approximate city locations, not facility addresses.")}</p>
          <p>{t("112 centres coordinate responses; they do not own these synthetic EMS, Police or Fire and Rescue vehicles.")}</p>
          <a href="https://112.fi/en/organization" target="_blank" rel="noopener noreferrer">{t("Official centre information")}</a>
        </details>
        <div className="fleet-vehicle-list" aria-label={t("Vehicles")}>
          {vehicles.map(vehicle => <button key={vehicle.id} type="button"
            className={`fleet-vehicle ${vehicle.id === selected?.id ? "active" : ""}`}
            aria-pressed={vehicle.id === selected?.id} onClick={() => selectVehicle(vehicle.id)}>
            <VehicleSymbol type={vehicle.type} /><strong>{vehicle.id}</strong><span>{vehicle.city} · {vehicle.type === "Fire" ? t("Fire engine") : tr(vehicle.type)}</span>
            <small>{t("Responding service")}: {t(vehicleService(vehicle))}</small>
            <small>{vehicle.status === "available" ? t("Available") : t("Unavailable")}</small>
          </button>)}
          {!vehicles.length && <p role="status">{t("No vehicles match these filters.")}</p>}
        </div>
        {selected && <article className="fleet-crew" aria-label={t("Selected vehicle")}>
          <h4>{selected.id} · {selected.city}</h4>
          <p>{t("Responding service")}: <strong>{t(vehicleService(selected))}</strong></p>
          <p>{tr(selected.crew)} · {selected.capabilities.join(" · ")}</p>
          <strong>{t("Route preview · not a dispatch")}</strong>
          {!destination ? <p>{t("Verify exactly one incident location to preview a route.")}</p> :
            !available ? <p>{t("This vehicle is unavailable for a route preview.")}</p> :
              routing ? <p role="status">{t("Calculating road route…")}</p> :
                routeError ? <p role="alert">{t("Road route could not load.")} {routeError}</p> :
                  <p>{route ? t("Azure Maps road route to the verified incident.") : t("Dashed line is illustrative only, not a road route or ETA.")}</p>}
          <p className="muted">{t("Map selection never approves dispatch. Use the human approval workflow below. Police are not automatically dispatched to medical calls.")}</p>
          {contact ? <div className="fleet-contact-actions">
            <a className="primary-button" href={`https://teams.microsoft.com/l/call/0/0?users=${encodeURIComponent(contact)}`}
              target="_blank" rel="noopener noreferrer" onClick={() => setContactOpened(true)}>{t("Call crew in Teams")}</a>
            <a className="secondary-button" href={`https://teams.microsoft.com/l/chat/0/0?users=${encodeURIComponent(contact)}`}
              target="_blank" rel="noopener noreferrer" onClick={() => setContactOpened(true)}>{t("Message crew in Teams")}</a>
          </div> : <p>{t("Crew contact is not configured for this vehicle.")}</p>}
          {contactOpened && <p role="status">{t("Teams handoff opened. Crew connection and delivery are not confirmed by this app.")}</p>}
          <small>{t("Crew contact requires a configured Teams account and sign-in. No emergency radio integration is connected.")}</small>
        </article>}
      </div>
    </div>
  </section>;
}
