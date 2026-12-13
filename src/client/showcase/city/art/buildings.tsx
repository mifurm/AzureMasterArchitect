import { memo } from "react";
import type { AgentPhase } from "../../../../shared/ministry/city/observe";
import { points, project, type Box } from "../iso";
import { barrierAt, plots, yard } from "../layout";
import { Block, Door, Pad, StoreyLines, Vehicle, Windows } from "./primitives";

/** What a building needs to know to look the way its agent is: the recorded phase, and whether something just moved. */
export interface BuildingState {
  phase?: AgentPhase;
  working: boolean;
  selected: boolean;
}

const attributes = (name: string, state: BuildingState) => ({
  className: `cty-bld cty-${name}${state.selected ? " selected" : ""}`,
  "data-phase": state.phase ?? "standing-by",
  "data-working": state.working ? "true" : "false"
});

const box = (plot: { gx: number; gy: number; w: number; d: number }, h: number, z0 = 0): Box => ({ gx: plot.gx, gy: plot.gy, w: plot.w, d: plot.d, h, z0 });

/** The caller's house, with a phone line pole. */
export const CallerHouse = memo(function CallerHouse({ calling }: { calling: boolean }) {
  const p = plots.caller;
  const walls = box(p, 16);
  const ridge = 12;
  const gable = points([project(p.gx + p.w, p.gy, 16), project(p.gx + p.w, p.gy + p.d, 16), project(p.gx + p.w, p.gy + p.d / 2, 16 + ridge)]);
  const slope = points([
    project(p.gx - 0.1, p.gy + p.d + 0.1, 16), project(p.gx + p.w + 0.1, p.gy + p.d + 0.1, 16),
    project(p.gx + p.w + 0.1, p.gy + p.d / 2, 16 + ridge), project(p.gx - 0.1, p.gy + p.d / 2, 16 + ridge)
  ]);
  const standing = project(p.gx + p.w + 0.32, p.gy + 0.78);
  return (
    <g className={`cty-bld cty-caller${calling ? " calling" : ""}`} aria-hidden="true">
      <Pad gx={p.gx + p.w / 2} gy={p.gy + p.d / 2} r={0.85} />
      <Block box={walls} className="wall home" />
      <Windows box={walls} face="left" columns={2} />
      <Door box={walls} face="right" at={0.7} />
      <polygon className="cty-roof-fl" points={gable} />
      <polygon className="cty-roof-slope" points={slope} />
      <g className="cty-person" transform={`translate(${standing.x} ${standing.y})`}>
        <ellipse className="cty-shadow" cx={1} cy={1} rx={6} ry={3} />
        <rect className="cty-body" x={-3.5} y={-13} width={7} height={13} rx={3} />
        <circle className="cty-head" cx={0} cy={-17} r={3.6} />
        <g className="cty-phone-rings"><circle cx={7} cy={-18} r={5} /><circle cx={7} cy={-18} r={9} /></g>
      </g>
    </g>
  );
});

/** Call Assist: a radio tower. One storey: it may only advise. */
export const AssistTower = memo(function AssistTower(state: BuildingState) {
  const p = plots.assist;
  const body = box(p, 26);
  const roof = box({ gx: p.gx - 0.1, gy: p.gy - 0.1, w: p.w + 0.2, d: p.d + 0.2 }, 3, 26);
  const mast = project(p.gx + p.w / 2, p.gy + p.d / 2, 29);
  return (
    <g {...attributes("assist", state)} aria-hidden="true">
      <Pad gx={p.gx + p.w / 2} gy={p.gy + p.d / 2} r={1.2} />
      <Block box={body} className="wall" />
      <StoreyLines box={body} storeys={1} />
      <Windows box={body} face="left" columns={3} lit={state.working} />
      <Windows box={body} face="right" columns={2} lit={state.working} />
      <Door box={body} face="right" at={0.5} width={0.22} height={0.55} />
      <Block box={roof} className="roof acc" />
      <line className="cty-mast" x1={mast.x} y1={mast.y} x2={mast.x} y2={mast.y - 92} />
      <line className="cty-mast thin" x1={mast.x - 14} y1={mast.y - 70} x2={mast.x + 14} y2={mast.y - 62} />
      <line className="cty-mast thin" x1={mast.x - 10} y1={mast.y - 52} x2={mast.x + 10} y2={mast.y - 46} />
      <g className="cty-waves" transform={`translate(${mast.x} ${mast.y - 94})`}>
        <ellipse rx={20} ry={10} /><ellipse rx={34} ry={17} /><ellipse rx={48} ry={24} />
      </g>
      <circle className="cty-beacon" cx={mast.x} cy={mast.y - 94} r={4.2} />
    </g>
  );
});

/** Triage Guidance: a hall of two storeys. The upper one is drawn as a dashed ghost: the scope says "approximately" L1-L2. */
export const TriageHall = memo(function TriageHall(state: BuildingState) {
  const p = plots.triage;
  const lower = box(p, 20);
  const upper = box(p, 20, 20);
  const roof = box({ gx: p.gx - 0.08, gy: p.gy - 0.08, w: p.w + 0.16, d: p.d + 0.16 }, 3, 40);
  const board = project(p.gx + p.w * 0.5, p.gy + p.d * 0.5, 43);
  return (
    <g {...attributes("triage", state)} aria-hidden="true">
      <Pad gx={p.gx + p.w / 2} gy={p.gy + p.d / 2} r={1.3} />
      <Block box={lower} className="wall" />
      <Windows box={lower} face="left" columns={3} lit={state.working} />
      <Windows box={lower} face="right" columns={3} lit={state.working} />
      <Door box={lower} face="right" at={0.5} width={0.2} height={0.7} />
      <Block box={upper} className="ghost" />
      <Block box={roof} className="roof acc ghost-roof" />
      <g className="cty-board" transform={`translate(${board.x} ${board.y})`}>
        <rect x={-13} y={-24} width={26} height={22} rx={2.5} />
        <path d="M-8 -17h16M-8 -12h12M-8 -7h14" />
        <circle className="cty-lamp" cx={0} cy={-31} r={3.4} />
      </g>
    </g>
  );
});

const fencePost = (gx: number, gy: number): Box => ({ gx: gx - 0.04, gy: gy - 0.04, w: 0.08, d: 0.08, h: 9 });

/** The fenced yard and the three-storey kiosk of the Non-Urgent Contact agent: the only agent allowed to act alone, and only inside the fence. */
export const NonUrgentYard = memo(function NonUrgentYard({ tripped, ...state }: BuildingState & { tripped: boolean }) {
  const p = plots.nonurgent;
  const tower = box(p, 60);
  const roof = box({ gx: p.gx - 0.08, gy: p.gy - 0.08, w: p.w + 0.16, d: p.d + 0.16 }, 3, 60);
  const awning = box({ gx: p.gx + p.w, gy: p.gy + 0.2, w: 0.34, d: p.d - 0.4 }, 3, 15);
  const gap: [number, number] = [yard.gx + yard.w / 2 - 0.5, yard.gx + yard.w / 2 + 0.5];
  const along = (from: number, length: number): number[] => {
    const list: number[] = [];
    for (let at = from; at <= from + length + 0.001; at += 0.5) list.push(Number(at.toFixed(2)));
    return list;
  };
  const north = along(yard.gx, yard.w).filter((gx) => gx < gap[0] || gx > gap[1]);
  const west = along(yard.gy, yard.d).slice(1);
  const south = along(yard.gx, yard.w);
  const east = along(yard.gy, yard.d).slice(0, -1);
  const rail = (list: [number, number][]) => points(list.map(([gx, gy]) => project(gx, gy, 6)));
  const gateL = project(gap[0], yard.gy, 11);
  const gateR = project(gap[1], yard.gy, 11);
  return (
    <g {...attributes("nonurgent", state)} aria-hidden="true">
      <polygon className="cty-lawn" points={points([project(yard.gx, yard.gy), project(yard.gx + yard.w, yard.gy), project(yard.gx + yard.w, yard.gy + yard.d), project(yard.gx, yard.gy + yard.d)])} />
      <g className="cty-fence back">
        <polyline points={rail([[yard.gx, yard.gy], [gap[0], yard.gy]])} />
        <polyline points={rail([[gap[1], yard.gy], [yard.gx + yard.w, yard.gy]])} />
        <polyline points={rail([[yard.gx, yard.gy], [yard.gx, yard.gy + yard.d]])} />
        {north.map((gx) => <Block key={`n${gx}`} box={fencePost(gx, yard.gy)} className="post" />)}
        {west.map((gy) => <Block key={`w${gy}`} box={fencePost(yard.gx, gy)} className="post" />)}
      </g>
      <Block box={fencePost(gap[0], yard.gy)} className="post gate" />
      <Block box={fencePost(gap[1], yard.gy)} className="post gate" />
      <line className={`cty-tripwire${tripped ? " tripped" : ""}`} x1={gateL.x} y1={gateL.y} x2={gateR.x} y2={gateR.y} />
      <Pad gx={p.gx + p.w / 2} gy={p.gy + p.d / 2} r={1.1} />
      <Block box={tower} className="wall" />
      <StoreyLines box={tower} storeys={3} />
      <Windows box={tower} face="left" columns={2} rows={3} lit={state.working} />
      <Windows box={tower} face="right" columns={2} rows={3} lit={state.working} />
      <Block box={awning} className="roof acc" />
      <Block box={roof} className="roof acc" />
      <g className="cty-fence front">
        <polyline points={rail([[yard.gx, yard.gy + yard.d], [yard.gx + yard.w, yard.gy + yard.d], [yard.gx + yard.w, yard.gy]])} />
        {south.map((gx) => <Block key={`s${gx}`} box={fencePost(gx, yard.gy + yard.d)} className="post" />)}
        {east.map((gy) => <Block key={`e${gy}`} box={fencePost(yard.gx + yard.w, gy)} className="post" />)}
      </g>
    </g>
  );
});

/** Dispatch Proposal: the depot. Its vehicles wait behind a boom barrier that only a person's approval lifts. */
export const DispatchDepot = memo(function DispatchDepot({ barrierOpen, emsParked, ...state }: BuildingState & { barrierOpen: boolean; emsParked: boolean }) {
  const p = plots.dispatch;
  const body = box(p, 28);
  const roof = box({ gx: p.gx - 0.08, gy: p.gy - 0.08, w: p.w + 0.16, d: p.d + 0.16 }, 3, 28);
  const pivot = project(barrierAt.gx, barrierAt.gy - 0.46, 15);
  const tip = project(barrierAt.gx, barrierAt.gy + 0.46, 15);
  const post = (gx: number, gy: number): Box => ({ gx: gx - 0.07, gy: gy - 0.07, w: 0.14, d: 0.14, h: 17 });
  const apron = points([project(10.05, 5.05), project(11.95, 5.05), project(11.95, 5.85), project(10.05, 5.85)]);
  return (
    <g {...attributes("dispatch", state)} aria-hidden="true">
      <Pad gx={p.gx + p.w / 2} gy={p.gy + p.d / 2} r={1.35} />
      <polygon className="cty-road" points={apron} />
      <Block box={body} className="wall" />
      <StoreyLines box={body} storeys={1} />
      {[0.1, 0.4, 0.7].map((at) => (
        <polygon key={at} className="cty-garage" points={points([
          project(p.gx + p.w * at, p.gy + p.d, 0), project(p.gx + p.w * (at + 0.2), p.gy + p.d, 0),
          project(p.gx + p.w * (at + 0.2), p.gy + p.d, 17), project(p.gx + p.w * at, p.gy + p.d, 17)
        ])} />
      ))}
      <Windows box={body} face="right" columns={2} lit={state.working} band={[0.45, 0.8]} />
      <Block box={roof} className="roof acc" />
      {emsParked && <Vehicle gx={10.55} gy={5.45} axis="gx" kind="ems" />}
      <Vehicle gx={11.1} gy={5.45} axis="gx" kind="police" />
      <Vehicle gx={11.65} gy={5.45} axis="gx" kind="fire" />
      <g className={`cty-barrier${barrierOpen ? " open" : ""}`}>
        <Block box={post(barrierAt.gx, barrierAt.gy - 0.52)} className="post gate" />
        <g className="cty-arm" style={{ transformOrigin: `${pivot.x}px ${pivot.y}px` }}>
          <line className="cty-arm-base" x1={pivot.x} y1={pivot.y} x2={tip.x} y2={tip.y} />
          <line className="cty-arm-stripe" x1={pivot.x} y1={pivot.y} x2={tip.x} y2={tip.y} />
        </g>
        <circle className="cty-barrier-light" cx={pivot.x} cy={pivot.y - 7} r={3.4} />
      </g>
    </g>
  );
});

/** Incident Record: the records office. Two storeys: it drafts on its own, and a person signs off. */
export const RecordOffice = memo(function RecordOffice(state: BuildingState) {
  const p = plots.record;
  const body = box(p, 40);
  const roof = box({ gx: p.gx - 0.08, gy: p.gy - 0.08, w: p.w + 0.16, d: p.d + 0.16 }, 3, 40);
  const slot = project(p.gx + p.w, p.gy + p.d * 0.5, 12);
  return (
    <g {...attributes("record", state)} aria-hidden="true">
      <Pad gx={p.gx + p.w / 2} gy={p.gy + p.d / 2} r={1.3} />
      <Block box={body} className="wall" />
      <StoreyLines box={body} storeys={2} />
      <Windows box={body} face="left" columns={3} rows={2} lit={state.working} />
      <Windows box={body} face="right" columns={2} rows={2} lit={state.working} band={[0.22, 0.78]} />
      <Door box={body} face="right" at={0.5} width={0.18} height={0.3} />
      <Block box={roof} className="roof acc" />
      <g className="cty-printer" transform={`translate(${slot.x} ${slot.y})`}>
        <polygon className="cty-sheet" points="0,0 18,-9 18,-24 0,-15" />
        <polygon className="cty-sheet b" points="0,0 18,-9 18,-24 0,-15" />
      </g>
    </g>
  );
});

/** The operator's pavilion on its plaza: the one building a person stands in. */
export const OperatorPavilion = memo(function OperatorPavilion({ phase, recordState, selected, cause }: {
  phase: "standing-by" | "listening" | "deciding" | "took-over" | "decided";
  recordState: "none" | "draft" | "accepted";
  selected: boolean;
  /** Why the person has the call, when they do: a policy stop is red, manual mode is not an alarm. */
  cause?: "escalated" | "rejected" | "manual";
}) {
  const p = plots.operator;
  const body = box(p, 24);
  const roof = box({ gx: p.gx - 0.15, gy: p.gy - 0.15, w: p.w + 0.3, d: p.d + 0.3 }, 4, 24);
  const centre = project(p.gx + p.w / 2, p.gy + p.d / 2, 28);
  const tray = { gx: 6.95, gy: 5.55, w: 0.5, d: 0.45 };
  const trayTop = project(tray.gx + tray.w / 2, tray.gy + tray.d / 2, 8);
  return (
    <g className={`cty-bld cty-operator${selected ? " selected" : ""}`} data-phase={phase} data-cause={cause} aria-hidden="true">
      <Pad gx={p.gx + p.w / 2} gy={p.gy + p.d / 2} r={1.55} className="halo" />
      <Block box={body} className="wall hall" />
      <Windows box={body} face="left" columns={4} lit={phase !== "standing-by"} inset={0.1} band={[0.28, 0.72]} />
      <Windows box={body} face="right" columns={4} lit={phase !== "standing-by"} inset={0.1} band={[0.28, 0.72]} />
      <Block box={roof} className="roof gold" />
      <line className="cty-mast gold" x1={centre.x} y1={centre.y} x2={centre.x} y2={centre.y - 24} />
      <circle className="cty-beacon gold" cx={centre.x} cy={centre.y - 26} r={4.6} />
      <g transform={`translate(${centre.x} ${centre.y - 54})`}>
        <g className="cty-pin">
          <path className="cty-pin-body" d="M0 18 C-15 2 -15 -14 0 -14 C15 -14 15 2 0 18Z" />
          <circle className="cty-pin-head" cx={0} cy={-6} r={4.2} />
          <path className="cty-pin-shoulders" d="M-7.4 6 C-7.4 -0.4 7.4 -0.4 7.4 6Z" />
        </g>
      </g>
      <g className={`cty-tray ${recordState}`}>
        <Block box={{ ...tray, h: 8 }} className="wall tray" />
        <polygon className="cty-paper" points={points([project(tray.gx + 0.06, tray.gy + 0.06, 9), project(tray.gx + tray.w - 0.06, tray.gy + 0.06, 9), project(tray.gx + tray.w - 0.06, tray.gy + tray.d - 0.06, 9), project(tray.gx + 0.06, tray.gy + tray.d - 0.06, 9)])} />
        <g className="cty-stamp" transform={`translate(${trayTop.x} ${trayTop.y - 7})`}>
          <circle r={7} />
          <path d="M-3.4 0.4 L-1 3 L3.6 -2.6" />
        </g>
      </g>
    </g>
  );
});

/** Where the approved unit goes. */
export const IncidentSite = memo(function IncidentSite({ onScene }: { onScene: boolean }) {
  const p = plots.incident;
  const walls = box(p, 14);
  const pin = project(p.gx + p.w / 2, p.gy + p.d / 2, 34);
  return (
    <g className={`cty-bld cty-incident${onScene ? " on-scene" : ""}`} aria-hidden="true">
      <Pad gx={p.gx + p.w / 2} gy={p.gy + p.d / 2} r={0.95} />
      <Block box={walls} className="wall home" />
      <Windows box={walls} face="left" columns={2} />
      <Door box={walls} face="right" at={0.5} />
      <g transform={`translate(${pin.x} ${pin.y})`}>
        <g className="cty-incident-pin">
          <path d="M0 12 C-10 0 -10 -10 0 -10 C10 -10 10 0 0 12Z" />
          <circle cx={0} cy={-3} r={3} />
        </g>
      </g>
      {onScene && <Vehicle gx={10.5} gy={9.45} axis="gy" kind="ems" beacon />}
    </g>
  );
});
