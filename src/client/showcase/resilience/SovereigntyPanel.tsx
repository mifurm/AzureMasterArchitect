import { useMemo, useState } from "react";
import type { ResilienceState } from "../../../shared/ministry/resilience/contract";
import {
  callContentCrossesWan, capabilityLabels, dataNodeLabels, defaultLatencyAssumptions, defaultLatencySamples, modelLatency, sovereignRouteIds, sovereignRoutes,
  type CapabilityId, type DataNodeId, type LatencyAssumptions, type SovereignRoute, type SovereignRouteId
} from "../../../shared/ministry/resilience/sovereignty";
import { Bar, Callout, Card, ProvenanceBadge, Segmented, Slider, Stat } from "../core";
import { useI18n } from "../../i18n";

type Lane = "centre" | "gateway" | "compute" | "governance";

const laneOf = (node: DataNodeId): Lane =>
  node === "eu-region" || node === "hub" || node === "local-node" ? "compute" : node;

const laneX: Record<Lane, number> = { centre: 10, gateway: 160, compute: 320, governance: 482 };
const nodeWidth = 118;

const mapLabels: Record<DataNodeId, string> = {
  centre: "Centre",
  gateway: "Audio gateway",
  "eu-region": "EU cloud region",
  hub: "Azure Local hub",
  "local-node": "On-prem node",
  governance: "Governance"
};
const insideEstate = (node: DataNodeId): boolean => node !== "eu-region" && node !== "governance";

const capabilityOrder: readonly CapabilityId[] = ["telephony", "erica", "dispatch", "live-asr", "translation", "extraction", "governance"];

function DataFlowMap({ route }: { route: SovereignRoute }) {
  const { tr } = useI18n();
  const nodes = [...new Set(route.dataFlow.flatMap((hop) => [hop.from, hop.to]))];
  const estateRight = Math.max(...nodes.filter(insideEstate).map((node) => laneX[laneOf(node)] + nodeWidth)) + 10;
  const forward = route.dataFlow.filter((hop) => laneX[laneOf(hop.from)] <= laneX[laneOf(hop.to)]);
  const returning = route.dataFlow.filter((hop) => laneX[laneOf(hop.from)] > laneX[laneOf(hop.to)]);

  const arrow = (hop: SovereignRoute["dataFlow"][number], y: number, key: string) => {
    const fromX = laneX[laneOf(hop.from)];
    const toX = laneX[laneOf(hop.to)];
    const forwardHop = fromX <= toX;
    const x1 = forwardHop ? fromX + nodeWidth : fromX;
    const x2 = forwardHop ? toX : toX + nodeWidth;
    return (
      <g key={key} className={hop.crossesWan ? "res-flow res-flow-wan" : "res-flow res-flow-private"}>
        <title>{`${dataNodeLabels[hop.from]} \u2192 ${dataNodeLabels[hop.to]}: ${hop.carries}${hop.crossesWan ? " Crosses the WAN." : ""}`}</title>
        <line x1={x1} y1={y} x2={x2} y2={y} markerEnd="url(#res-arrow)" />
      </g>
    );
  };

  return (
    <svg className="res-flowmap" viewBox="0 0 620 150" role="img" aria-label={tr("Where the bytes go on this route")}>
      <defs>
        <marker id="res-arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L8,4 L0,8 Z" fill="currentColor" />
        </marker>
      </defs>
      <rect className="res-estate" x="4" y="22" width={estateRight} height="116" rx="8" />
      <text className="res-small" x="12" y="38">{tr("Agency estate")}</text>
      {nodes.map((node) => (
        <g key={node} className={insideEstate(node) ? "res-node" : "res-node res-node-outside"}>
          <rect x={laneX[laneOf(node)]} y="56" width={nodeWidth} height="40" rx="5" />
          <text x={laneX[laneOf(node)] + nodeWidth / 2} y="80" textAnchor="middle">{tr(mapLabels[node])}</text>
        </g>
      ))}
      {forward.map((hop, index) => arrow(hop, 66, `f${index}`))}
      {returning.map((hop, index) => arrow(hop, 110 + index * 10, `r${index}`))}
    </svg>
  );
}

export interface SovereigntyPanelProps {
  state: ResilienceState | null;
  onRoute(route: SovereignRouteId): void;
}

export function SovereigntyPanel({ state, onRoute }: SovereigntyPanelProps) {
  const { tr, locale } = useI18n();
  const [localRoute, setLocalRoute] = useState<SovereignRouteId>("azure-local-hub");
  const [assumptions, setAssumptions] = useState<Record<SovereignRouteId, LatencyAssumptions>>(() => ({
    "eu-cloud": defaultLatencyAssumptions("eu-cloud"),
    "azure-local-hub": defaultLatencyAssumptions("azure-local-hub"),
    disconnected: defaultLatencyAssumptions("disconnected")
  }));
  const selected = state?.routing ?? localRoute;
  const route = sovereignRoutes[selected];
  const editing = assumptions[selected];
  const wanCut = state?.wan === "down";

  const summaries = useMemo(
    () => Object.fromEntries(sovereignRouteIds.map((id) => [id, modelLatency(assumptions[id])])) as Record<SovereignRouteId, ReturnType<typeof modelLatency>>,
    [assumptions]
  );
  const slowest = Math.max(...sovereignRouteIds.map((id) => summaries[id].p99));
  const defaults = defaultLatencyAssumptions(selected);
  const changed = JSON.stringify(editing) !== JSON.stringify(defaults);

  const choose = (id: SovereignRouteId) => {
    setLocalRoute(id);
    onRoute(id);
  };
  const edit = (change: (current: LatencyAssumptions) => LatencyAssumptions) =>
    setAssumptions((current) => ({ ...current, [selected]: change(current[selected]) }));

  return (
    <Card title="Sovereign routing of the AI plane" aside="modelled latency">
      <div className="res-two-col">
        <div className="res-col">
          <Segmented label="Where the AI plane runs" value={selected} onChange={choose}
            options={sovereignRouteIds.map((id) => ({ value: id, label: sovereignRoutes[id].label }))} />
          <p className="res-hint">{tr(route.tagline)}</p>

          <div className="res-stages-head">
            <h4>{tr("End-to-end latency per speech segment")}</h4>
            <ProvenanceBadge kind="modelled" />
          </div>
          <div className="res-latency">
            {sovereignRouteIds.map((id) => (
              <Bar key={id} value={summaries[id].p95} max={slowest} tone={id === selected ? "mint" : "grey"}
                label={tr(sovereignRoutes[id].label)}
                trailing={`p50 ${Math.round(summaries[id].p50)} · p95 ${Math.round(summaries[id].p95)} · p99 ${Math.round(summaries[id].p99)} ms`} />
            ))}
          </div>
          <p className="res-hint">
            {`${tr("Monte-Carlo over the editable assumptions below")} (${tr("seeded")}, ${defaultLatencySamples.toLocaleString(locale)} ${tr("samples")}). ${tr("These are assumptions, not measurements: replace them with results from an Azure Local pilot.")}`}
          </p>
          <Slider label="Network round trip, most likely" value={editing.networkRttMs.mode} min={editing.networkRttMs.min} max={editing.networkRttMs.max} step={1} unit=" ms"
            provenance="modelled" onChange={(value) => edit((current) => ({ ...current, networkRttMs: { ...current.networkRttMs, mode: value } }))} />
          <Slider label="Inference time, mean" value={editing.inferenceMs.mean} min={100} max={900} step={10} unit=" ms"
            provenance="modelled" onChange={(value) => edit((current) => ({ ...current, inferenceMs: { ...current.inferenceMs, mean: value } }))} />
          {changed && (
            <button type="button" className="res-btn res-btn-plain" onClick={() => edit(() => defaults)}>{tr("Reset assumptions to defaults")}</button>
          )}
        </div>
        <div className="res-col">
          <div className="res-stages-head">
            <h4>{tr("Where the bytes go")}</h4>
            <ProvenanceBadge kind="modelled" />
          </div>
          <p className="res-hint">{tr(route.inferenceLocation)}</p>
          <DataFlowMap route={route} />
          <ul className="res-hops" aria-label={tr("Data flow hops")}>
            {route.dataFlow.map((hop) => (
              <li key={`${hop.from}-${hop.to}`}>
                <strong>{tr(dataNodeLabels[hop.from])} {"\u2192"} {tr(dataNodeLabels[hop.to])}</strong>
                {hop.crossesWan && <span className="res-tag res-tag-wan">{tr("crosses WAN")}</span>}
                {hop.carriesCallContent && <span className="res-tag">{tr("call content")}</span>}
                <span>{hop.carries}</span>
              </li>
            ))}
          </ul>
          <Stat label="Call audio and transcripts cross the WAN" value={tr(callContentCrossesWan(route) ? "Yes" : "No")} tone={callContentCrossesWan(route) ? "warn" : "good"}
            sub="Derived from the hops above." provenance="modelled" />

          <div className="res-stages-head">
            <h4>{tr("What still works when the WAN is cut")}</h4>
            {wanCut && <span className="res-tag res-tag-wan">{tr("WAN is cut right now")}</span>}
          </div>
          <table className="k-table res-wan-table">
            <thead>
              <tr><th scope="col">{tr("Capability")}</th><th scope="col">{tr("State")}</th><th scope="col">{tr("Why")}</th></tr>
            </thead>
            <tbody>
              {capabilityOrder.map((id) => (
                <tr key={id}>
                  <th scope="row">{tr(capabilityLabels[id])}</th>
                  <td><span className={`res-cap res-cap-${route.whenWanCut[id].state}`}>{tr(route.whenWanCut[id].state)}</span></td>
                  <td>{route.whenWanCut[id].note}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {route.caveats.map((caveat) => <Callout key={caveat} tone="warn">{caveat}</Callout>)}
        </div>
      </div>
    </Card>
  );
}
