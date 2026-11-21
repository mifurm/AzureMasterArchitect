import type { FleetVehicle } from "../shared/fleet";

const vehiclePaths: Record<FleetVehicle["type"], string[]> = {
  Ambulance: ["M3 17V6h12v11M15 10h4l3 4v3H3M7 9v5M4.5 11.5h5", "M17 11v3h4"],
  Police: ["M2 17v-5l4-1 3-5h7l4 5 2 1v5H2M7 11h11M10 6v5", "M10 3h5v3M5 14h3M17 14h3"],
  Fire: ["M2 17V8h13v9M15 10h4l3 4v3H2M4 5h14M5 3v4M10 3v4M15 3v4", "M5 11h7M5 14h7M17 11v3h4"]
};
const wheels = "M8 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0M20 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0";
export const centreSymbolPath = "M3 21V8l9-5 9 5v13H3M8 21v-6h8v6M7 10h2M15 10h2M11 7h2M12 6v3";

export function VehicleSymbol({ type }: { type: FleetVehicle["type"] }) {
  return <svg className="vehicle-symbol" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
    {[...vehiclePaths[type], wheels].map((d, index) => <path key={index} d={d} />)}
  </svg>;
}

export function CentreSymbol() {
  return <svg className="vehicle-symbol" width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7"><path d={centreSymbolPath} /></svg>;
}

export const createMapSymbol = (type: FleetVehicle["type"] | "centre"): SVGSVGElement => {
  const namespace = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(namespace, "svg");
  svg.setAttribute("class", "vehicle-symbol");
  svg.setAttribute("width", "24");
  svg.setAttribute("height", "24");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.7");
  svg.setAttribute("stroke-linejoin", "round");
  for (const d of type === "centre" ? [centreSymbolPath] : [...vehiclePaths[type], wheels]) {
    const path = document.createElementNS(namespace, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
};
