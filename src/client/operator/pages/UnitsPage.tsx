import { useMemo, useState } from "react";
import { emergencyResponseCentres, syntheticFleet, type FleetVehicle } from "../../../shared/fleet";
import { useI18n } from "../../i18n";
import { Icon } from "../icons";
import { buildCallView } from "../shift/callView";
import { fleetSummary, type Service } from "../shift/fleetSummary";
import { useShiftState } from "../shift/ShiftProvider";
import { finlandPath, finlandView, meridians, parallels, projectMap } from "../situation/finland-map";
import { spreadMarkers } from "../situation/geometry";
import { useFrame } from "../situation/useFrame";
import { ServiceBadge, serviceShort } from "../ui/ServiceBadge";
import { EmptyState, PageHeader, SearchBox, Segmented, Stat, StatusChip, type Tone } from "./parts";

type State = "available" | "alerted" | "unavailable";
type ServiceFilter = "all" | Service;
type StateFilter = "all" | State;

const stateMeta: Record<State, { label: "Available" | "Alerted" | "Unavailable"; tone: Tone }> = {
  available: { label: "Available", tone: "ok" },
  alerted: { label: "Alerted", tone: "info" },
  unavailable: { label: "Unavailable", tone: "mute" }
};

const serviceName = { Ambulance: "Ambulance", Police: "Police", Fire: "Fire engine" } as const;

interface Row {
  unit: FleetVehicle;
  state: State;
}

/**
 * One pin per station, numbered with the units that are free there, so the spread of the fleet over the country reads at a
 * glance. A pin is a button: it narrows the list to its station. The pins keep their size however the panel is sized.
 */
function FleetMap({ rows, activeCity, onSelectCity }: { rows: readonly Row[]; activeCity?: string; onSelectCity(city: string): void }) {
  const { t, tr } = useI18n();
  const { ref, frame } = useFrame();
  const { x, y, width, height } = finlandView;
  const unit = 1 / Math.min(frame.w / width, frame.h / height);
  const stations = useMemo(() => {
    const byCity = new Map<string, { city: string; position: FleetVehicle["position"]; units: Row[] }>();
    for (const row of rows) {
      const station = byCity.get(row.unit.city) ?? { city: row.unit.city, position: row.unit.position, units: [] };
      station.units.push(row);
      byCity.set(row.unit.city, station);
    }
    return [...byCity.values()];
  }, [rows]);
  // Pins that would sit on one another (the stations of one city region) are eased apart, in screen pixels, so that each can be
  // chosen: the map is a schematic of where the fleet stands, not a survey.
  const pins = useMemo(() => {
    const spread = spreadMarkers(stations.map(station => {
      const [px, py] = projectMap(station.position);
      return [px / unit, py / unit] as const;
    }), 27);
    return new Map(stations.map((station, index) => [station.city, [spread[index][0] * unit, spread[index][1] * unit] as [number, number]]));
  }, [stations, unit]);
  // Names go on the pin in use and on the stations of the six 112 centres, unless one would sit on another's name.
  const named = useMemo(() => {
    const centres = new Set(emergencyResponseCentres.map(centre => centre.city.toLowerCase()));
    const inUse = activeCity?.toLowerCase();
    const ordered = [...stations].sort((a, b) => Number(b.city.toLowerCase() === inUse) - Number(a.city.toLowerCase() === inUse));
    const taken: [number, number][] = [];
    const names = new Set<string>();
    for (const station of ordered) {
      if (station.city.toLowerCase() !== inUse && !centres.has(station.city.toLowerCase())) continue;
      const at = pins.get(station.city) ?? projectMap(station.position);
      if (taken.some(other => Math.hypot(other[0] - at[0], other[1] - at[1]) / unit < 48)) continue;
      taken.push(at);
      names.add(station.city);
    }
    return names;
  }, [stations, pins, activeCity, unit]);

  return (
    <svg ref={ref} className="op-map finland op-fleet-map" viewBox={`${x} ${y} ${width} ${height}`} role="group" aria-label={t("Fleet map")} preserveAspectRatio="xMidYMid meet">
      <g className="op-m-grat" aria-hidden="true">
        {parallels.map(position => <line key={`p${position}`} x1={x} x2={x + width} y1={position} y2={position} />)}
        {meridians.map(position => <line key={`m${position}`} y1={y} y2={y + height} x1={position} x2={position} />)}
      </g>
      <path className="op-m-land" d={finlandPath} />
      {emergencyResponseCentres.map(centre => {
        const [cx, cy] = projectMap(centre.position);
        return (
          <g key={centre.id} className="op-m-centre" transform={`translate(${cx.toFixed(1)} ${cy.toFixed(1)}) scale(${unit.toFixed(3)})`}>
            <title>{t("112 centre")}: {tr(centre.city)}</title>
            <rect x="-14" y="-14" width="28" height="28" rx="7" />
          </g>
        );
      })}
      {stations.map(station => {
        const [sx, sy] = pins.get(station.city) ?? projectMap(station.position);
        const free = station.units.filter(row => row.state === "available").length;
        const level = free === station.units.length ? "all" : free === 0 ? "none" : "some";
        const active = activeCity?.toLowerCase() === station.city.toLowerCase();
        const name = `${tr(station.city)}: ${t("{free} of {total} available", { free, total: station.units.length })}`;
        // A station's name is on the pin in use and on a centre's; every pin has it in its tooltip.
        const labelled = named.has(station.city);
        const east = station.position[0] > 24;
        return (
          <g
            key={station.city}
            className={`op-st ${level} ${active ? "sel" : ""}`}
            transform={`translate(${sx.toFixed(1)} ${sy.toFixed(1)}) scale(${unit.toFixed(3)})`}
            role="button"
            tabIndex={0}
            aria-pressed={active}
            aria-label={name}
            onClick={() => onSelectCity(station.city)}
            onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelectCity(station.city); } }}
          >
            <title>{name}</title>
            <circle r="12" />
            {/* The pin's name begins with the city, so the city is drawn (and read) first, then the number. */}
            {labelled && <text className="op-st-name" x={east ? 17 : -17} y="4.5" textAnchor={east ? "start" : "end"}>{tr(station.city)}</text>}
            {labelled && " "}
            <text y="4.5" textAnchor="middle">{free}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** The synthetic national fleet: who is free, who this shift has already alerted, and where each unit stands. */
export function UnitsPage() {
  const { t, tr } = useI18n();
  const { calls, runtime } = useShiftState();
  const [service, setService] = useState<ServiceFilter>("all");
  const [state, setState] = useState<StateFilter>("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string>();

  const alerted = useMemo(() => {
    const ids = new Set<string>();
    for (const call of calls) {
      const unit = buildCallView(call, runtime[call.id]).alertedUnitId;
      if (unit) ids.add(unit);
    }
    return ids;
  }, [calls, runtime]);

  const all = useMemo<Row[]>(() => syntheticFleet.map(unit => ({
    unit,
    state: alerted.has(unit.id) ? "alerted" : unit.status === "available" ? "available" : "unavailable"
  })), [alerted]);
  const summary = fleetSummary(alerted);
  const total = (value: State) => all.filter(row => row.state === value).length;

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return all.filter(row =>
      (service === "all" || row.unit.type === service) &&
      (state === "all" || row.state === state) &&
      (!needle || [row.unit.id, row.unit.city, tr(row.unit.city), row.unit.crew, ...row.unit.capabilities].some(text => text.toLowerCase().includes(needle))));
  }, [all, service, state, query, tr]);

  const chosen = all.find(row => row.unit.id === selected);
  // A station is found by its name in the language of the screen or as recorded; the map marks the one the search names.
  const cityNamed = useMemo(() => new Map(all.flatMap(row => [[row.unit.city.toLowerCase(), row.unit.city], [tr(row.unit.city).toLowerCase(), row.unit.city]] as const)), [all, tr]);

  return (
    <div className="op-pg">
      <PageHeader icon="truck" title={t("Units")} subtitle={t("The synthetic national fleet. A unit you alert this shift counts as alerted, not as available.")} />

      <div className="op-stats">
        <Stat label={t("Available")} value={String(total("available"))} sub={t("of {total} units", { total: all.length })} tone="ok" />
        <Stat label={t("Alerted")} value={String(total("alerted"))} sub={t("from this workstation")} />
        <Stat label={t("Unavailable")} value={String(total("unavailable"))} sub={t("off duty or assigned")} />
        {summary.map(item => (
          <div key={item.service} className="op-stat op-stat-service">
            <span><ServiceBadge service={item.service} size={18} />{t(serviceShort[item.service])}</span>
            <strong>{item.available}<small>/{item.total}</small></strong>
          </div>
        ))}
      </div>

      <div className="op-units-layout">
        <section className="op-panel op-units-list">
          <div className="op-toolbar">
            <SearchBox value={query} onChange={setQuery} label={t("Search units")} placeholder={t("Unit, station or capability")} />
            <Segmented<ServiceFilter>
              label={t("Filter by service")}
              value={service}
              onChange={setService}
              options={[
                { id: "all", label: t("All") },
                { id: "Ambulance", label: t("EMS") },
                { id: "Police", label: t("Police") },
                { id: "Fire", label: t("Fire") }
              ]}
            />
            <Segmented<StateFilter>
              label={t("Filter by availability")}
              value={state}
              onChange={setState}
              options={[
                { id: "all", label: t("All") },
                { id: "available", label: t("Available") },
                { id: "alerted", label: t("Alerted") },
                { id: "unavailable", label: t("Unavailable") }
              ]}
            />
          </div>

          {rows.length === 0 ? <EmptyState icon="filter" title={t("No unit matches the filter.")} /> : (
            <div className="op-table-wrap" tabIndex={0} role="region" aria-label={t("Units")}>
              <table className="op-table">
                <thead>
                  <tr>
                    <th scope="col">{t("Unit")}</th>
                    <th scope="col">{t("Station")}</th>
                    <th scope="col">{t("Status")}</th>
                    <th scope="col" className="op-hide-narrow">{t("Crew")}</th>
                    <th scope="col" className="op-hide-narrow">{t("Capabilities")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ unit, state: unitState }) => (
                    <tr key={unit.id} className={unit.id === selected ? "is-selected" : ""}>
                      <td>
                        <button type="button" className="op-row-link" aria-current={unit.id === selected ? "true" : undefined} onClick={() => setSelected(unit.id)}>
                          <ServiceBadge service={unit.type} size={22} off={unitState === "unavailable"} />
                          <span className="op-num">{unit.id}</span>
                          <span className="op-sub">{t(serviceName[unit.type])}</span>
                        </button>
                      </td>
                      <td>{tr(unit.city)}</td>
                      <td><StatusChip tone={stateMeta[unitState].tone}>{t(stateMeta[unitState].label)}</StatusChip></td>
                      <td className="op-hide-narrow">{tr(unit.crew)}</td>
                      <td className="op-hide-narrow">{unit.capabilities.map(capability => <span key={capability} className="op-cap">{tr(capability)}</span>)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="op-panel op-units-map" aria-label={t("Fleet map")}>
          <header className="op-panel-h">
            <h2><Icon name="map" size={16} />{t("Fleet map")}</h2>
            <span className="op-chip sm op-t-mute">{t("Schematic")}</span>
          </header>
          <div className="op-map-wrap"><FleetMap rows={rows} activeCity={chosen?.unit.city ?? cityNamed.get(query.trim().toLowerCase())} onSelectCity={city => setQuery(tr(city))} /></div>
          <p className="op-map-legend">
            <span><i className="st all" />{t("All available")}</span><span><i className="st some" />{t("Some unavailable")}</span><span><i className="st none" />{t("None available")}</span>
            <span><i className="centre" />{t("112 centre")}</span>
            <span className="op-map-note">{t("Each pin is a station; its number is the units free there. Select one to list its units.")}</span>
          </p>
          {chosen && (
            <div className="op-units-card">
              <ServiceBadge service={chosen.unit.type} size={28} off={chosen.state === "unavailable"} />
              <div>
                <strong className="op-num">{chosen.unit.id}</strong>
                <span>{tr(chosen.unit.city)} · {tr(chosen.unit.crew)}</span>
              </div>
              <StatusChip tone={stateMeta[chosen.state].tone}>{t(stateMeta[chosen.state].label)}</StatusChip>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
