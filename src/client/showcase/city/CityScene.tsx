import { memo, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { cityAgents, type CityAgentId } from "../../../shared/ministry/city/agents";
import type { Beat, NodeId } from "../../../shared/ministry/city/beats";
import { useI18n } from "../../i18n";
import type { MessageKey } from "../../messages";
import { AssistTower, CallerHouse, DispatchDepot, IncidentSite, NonUrgentYard, OperatorPavilion, RecordOffice, TriageHall } from "./art/buildings";
import { Ground } from "./art/ground";
import { Vehicle } from "./art/primitives";
import { groundEllipse, project, VIEW } from "./iso";
import { plots, roofCentre } from "./layout";
import { agentStatus, agentTally, flowLabel, handoverText, operatorStatus } from "./text";
import type { CityFeed, Traveller } from "./useCityFeed";

export type Selection = CityAgentId | "operator";

const Token = memo(function Token({ traveller }: { traveller: Traveller }) {
  const { beat, place } = traveller;
  if (beat.kind === "unit") return <Vehicle gx={place.gx} gy={place.gy} axis={place.axis} kind="ems" beacon />;
  const lift = beat.kind === "voice" || beat.kind === "script" ? 20 : 16;
  const at = project(place.gx, place.gy, lift);
  const ground = project(place.gx, place.gy);
  const style: CSSProperties = { transform: `translate(${at.x}px, ${at.y}px) scale(1.35)` };
  return (
    <g>
      <ellipse className="cty-shadow" cx={ground.x} cy={ground.y} rx={10} ry={5} />
      <g className={`cty-token tone-${beat.tone} kind-${beat.kind}`} style={style}>
        {beat.kind === "voice" || beat.kind === "script" ? (
          <>
            <circle className="cty-glow" r={13} />
            <circle className="cty-core" r={6.5} />
            <path className="cty-arcs" d="M9 -5 Q14 0 9 5 M13 -9 Q21 0 13 9" />
          </>
        ) : beat.kind === "stamp" ? (
          <>
            <circle className="cty-glow" r={15} />
            <circle className="cty-core" r={9} />
            <path className="cty-check" d="M-4.5 0.5 L-1.2 4 L4.8 -3.4" />
          </>
        ) : beat.kind === "alert" ? (
          <>
            <circle className="cty-glow" r={17} />
            <path className="cty-core" d="M0 -11 L10 7 L-10 7Z" />
            <path className="cty-bang" d="M0 -5 V1.5 M0 4.2 V4.3" />
          </>
        ) : beat.kind === "draft" ? (
          <>
            <circle className="cty-glow" r={14} />
            <path className="cty-core" d="M-9 3 L0 -2 L9 3 L0 8Z" />
            <path className="cty-fold" d="M-9 3 L0 8 L9 3 M-9 -2 L0 3 L9 -2" />
          </>
        ) : (
          <>
            <circle className="cty-glow" r={14} />
            <path className="cty-cube-top" d="M0 -9 L9 -4.5 L0 0 L-9 -4.5Z" />
            <path className="cty-cube-left" d="M-9 -4.5 L0 0 L0 10 L-9 5.5Z" />
            <path className="cty-cube-right" d="M9 -4.5 L0 0 L0 10 L9 5.5Z" />
          </>
        )}
      </g>
    </g>
  );
});

/** Rough painter's order: things nearer the viewer (larger gx + gy at their front edge) are drawn later. */
const depth = (node: NodeId): number => {
  const p = plots[node];
  return p.gx + p.w + p.gy + p.d;
};

type Side = "above" | "above-right" | "left" | "right" | "below";

/** Where each plate hangs, in viewBox units, and on which side its captions open so that neighbours do not collide. */
const labelFor = (node: NodeId): { x: number; y: number; side: Side } => {
  const roof = roofCentre(node);
  switch (node) {
    case "assist": return { x: roof.x - 26, y: roof.y - 112, side: "left" };
    case "triage": return { x: roof.x + 16, y: roof.y - 52, side: "right" };
    case "nonurgent": return { x: roof.x - 4, y: roof.y - 22, side: "right" };
    case "dispatch": return { x: roof.x + 4, y: roof.y - 34, side: "below" };
    case "record": return { x: roof.x, y: roof.y - 24, side: "right" };
    case "operator": return { x: roof.x + 46, y: roof.y - 82, side: "above" };
    // The caller's house is at the left edge: its words open to the right, clear of what opens to the left of Call Assist above it.
    case "caller": return { x: roof.x, y: roof.y - 36, side: "above-right" };
    // The depot's captions open below its plate on the right: the incident's open to the left, so the stamp and the unit never share a place.
    case "incident": return { x: roof.x + 6, y: roof.y - 40, side: "left" };
    default: return { x: roof.x + 6, y: roof.y - 40, side: "right" };
  }
};

export type Decision = "dispatch" | "record";

export const CityScene = memo(function CityScene({ feed, selected, onSelect, reducedMotion, onDecide, onStart, starting = false, recorded = false }: {
  feed: CityFeed;
  selected?: Selection;
  onSelect(selection: Selection | undefined): void;
  reducedMotion: boolean;
  /** Offered while a person has to decide: takes the presenter to where the decision is made, or, in a recording, makes it. */
  onDecide?: (decision: Decision) => void;
  /** Offered while no call is running: starts one. */
  onStart?: () => void;
  /** A call has been asked for and nothing has come back yet. */
  starting?: boolean;
  /** The city plays a recording of the real API, so its buttons say so. */
  recorded?: boolean;
}) {
  const { t, tr } = useI18n();
  const { observation, travellers, captions, busy } = feed;
  const agents = observation?.agents;
  const operator = observation?.operator ?? "standing-by";
  const recordState = observation?.record ?? "none";
  const gate = observation?.gate ?? "idle";
  const barrierOpen = gate === "open" && !feed.approvalInFlight;
  const onScene = gate === "open" && feed.unitLeft && !feed.unitDriving;
  const emsParked = !(gate === "open" && feed.unitLeft);
  // A ruling that asks for the dispatch decision is answered by it. An approval brings a ruling of its own ("gate opened"); a rejection and
  // the switch to manual mode do not, so the request must not stay on the stage beside the person's verdict. Other warnings stay: they say why.
  const latestRuling = captions.filter((caption) => caption.beat.kind === "ruling").at(-1);
  const asksForDecision = latestRuling?.beat.tone === "human" && latestRuling.beat.evidence === "POL-DISPATCH-001";
  const ruling = asksForDecision && (gate === "rejected" || gate === "manual") ? undefined : latestRuling;
  const stateOf = (id: CityAgentId) => ({ phase: agents?.[id].phase, working: busy.has(id), selected: selected === id });
  const alerting = captions.some((caption) => caption.beat.kind === "alert");
  const ring = groundEllipse(6, 6, 2.1);
  const deciding = operator === "deciding";
  const decision: Decision = gate === "waiting" ? "dispatch" : "record";

  const layers: { depth: number; key: string; node: ReactElement }[] = [
    { depth: depth("triage"), key: "triage", node: <TriageHall {...stateOf("triage")} /> },
    { depth: depth("record"), key: "record", node: <RecordOffice {...stateOf("record")} /> },
    { depth: depth("assist"), key: "assist", node: <AssistTower {...stateOf("assist")} /> },
    { depth: depth("caller"), key: "caller", node: <CallerHouse calling={busy.has("caller")} /> },
    { depth: depth("operator"), key: "operator", node: <OperatorPavilion phase={operator} cause={observation?.handover?.kind} recordState={recordState} selected={selected === "operator"} /> },
    { depth: depth("dispatch"), key: "dispatch", node: <DispatchDepot {...stateOf("dispatch")} barrierOpen={barrierOpen} emsParked={emsParked} /> },
    { depth: depth("nonurgent"), key: "nonurgent", node: <NonUrgentYard {...stateOf("nonurgent")} tripped={alerting || agents?.nonurgent.phase === "handed-over"} /> },
    { depth: depth("incident"), key: "incident", node: <IncidentSite onScene={onScene} /> }
  ].sort((a, b) => a.depth - b.depth);

  // Two captions at once would run into a neighbour at the edges of the stage: the two plates there show the latest only.
  const captionsFor = (node: NodeId) => captions.filter((caption) => caption.node === node && caption.beat.kind !== "ruling").slice(node === "assist" || node === "caller" ? -1 : -2);
  const inbox = captions.filter((caption) => caption.node === "operator" && caption.beat.kind !== "ruling" && caption.beat.kind !== "note").slice(-4);
  const shorten = (text: string, length = 64): string => (text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text);
  const label = (beat: Beat): string => {
    if (beat.values) return t(beat.label as MessageKey, beat.values);
    if (beat.fact) return shorten(`${tr(beat.fact.label)}: ${tr(beat.fact.value)}`);
    return beat.kind === "voice" || beat.kind === "words" || beat.kind === "script" || beat.kind === "question" ? shorten(tr(beat.label)) : tr(beat.label);
  };
  // Raw evidence ids (an audit event's name, a geocoder's key, a script's file) belong in the ledger. On the stage a caption
  // carries only what a customer can read: the protocol section a question comes from and the policy rule that ruled.
  const text = (beat: Beat) => (beat.evidence && (beat.kind === "question" || beat.evidence.startsWith("POL-")) ? `${label(beat)} · ${beat.evidence}` : label(beat));

  const plates: { node: NodeId; selection?: Selection; name: string; level?: string; status?: string; tally?: string; className: string }[] = [
    ...cityAgents.map((agent) => ({
      node: agent.id as NodeId, selection: agent.id as Selection, name: agent.short,
      level: agent.approximate ? `≈L1–${agent.ceiling}` : agent.ceiling, status: agentStatus(agents?.[agent.id], observation), tally: agentTally(agents?.[agent.id], tr),
      className: `agent ${agents?.[agent.id].phase ?? "standing-by"}`
    })),
    { node: "operator", selection: "operator", name: "Operator", level: "Human", status: operatorStatus(operator, observation), className: `human ${operator}` },
    { node: "caller", name: "Caller", className: "plain" },
    { node: "incident", name: "Incident (simulated)", className: "plain" }
  ];

  const clock = observation ? `${Math.floor(observation.callSeconds / 60)}:${String(Math.floor(observation.callSeconds % 60)).padStart(2, "0")}` : "0:00";
  const handover = observation?.handover ? { kind: observation.handover.kind, ...handoverText(observation.handover, observation.record, tr) } : undefined;
  // The button that asks for a decision appears and disappears silently; this says the same thing to a screen reader.
  const announcement = deciding
    ? tr(decision === "dispatch" ? "A person has to decide: the dispatch proposal is waiting." : "A person has to review the record the agent drafted.")
    : "";

  return (
    <div className="cty-frame" tabIndex={-1} role="group" aria-label={tr("The call in the city")} data-reduced={reducedMotion ? "true" : "false"} data-gate={gate}>
      <div className="cty-stage">
        <svg className="cty-svg" viewBox={`0 0 ${VIEW.width} ${VIEW.height}`} role="img" preserveAspectRatio="xMidYMid meet"
          aria-label={tr("An isometric city: the caller's house, five agent buildings and the operator's pavilion at the centre. Each agent's building shows its autonomy ceiling in storeys.")}>
          <Ground />
          <ellipse className={`cty-shield${ruling ? ` on tone-${ruling.beat.tone}` : ""}`} cx={ring.cx} cy={ring.cy} rx={ring.rx} ry={ring.ry} />
          {layers.map((layer) => <g key={layer.key}>{layer.node}</g>)}
          <g className="cty-travellers">{travellers.map((traveller) => <Token key={traveller.uid} traveller={traveller} />)}</g>
        </svg>

        <div className="cty-overlay">
          {plates.map(({ node, selection, name, level, status, tally, className }) => {
            const at = labelFor(node);
            const bubbles = node === "operator" ? [] : captionsFor(node);
            const content: ReactNode = (
              <>
                <span className="cty-name">{tr(name)}{level && <b>{tr(level)}</b>}</span>
                {status && <span className="cty-status">{tr(status)}</span>}
                {tally && <span className="cty-tally-line">{tally}</span>}
              </>
            );
            return (
              <div key={node} className="cty-slot" data-slot={node} data-side={at.side} style={{ left: `${(at.x / VIEW.width) * 100}%`, top: `${(at.y / VIEW.height) * 100}%`, "--slot-x": at.x / VIEW.width } as CSSProperties}>
                <div className="cty-bubbles" aria-hidden="true">
                  {bubbles.map((caption) => <span key={caption.key} className={`cty-bubble tone-${caption.beat.tone}`}>{text(caption.beat)}</span>)}
                </div>
                {selection ? (
                  <button type="button" className={`cty-plate ${className}${selected === selection ? " selected" : ""}`} data-node={node}
                    aria-pressed={selected === selection} onClick={() => onSelect(selected === selection ? undefined : selection)}>
                    {content}
                  </button>
                ) : (
                  <div className={`cty-plate static ${className}`} data-node={node}>{content}</div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      <div className="cty-extras">
        <div className="sr-only" role="status" aria-atomic="true">{announcement}</div>
        <div className="cty-hud" aria-hidden={!observation}>
          <strong>{tr(flowLabel(observation?.flow ?? "unknown", observation?.handover))}</strong>
          <span className="cty-clock" title={tr("Seconds into the call on the scenario's own synthetic clock")}>{clock}</span>
        </div>

        {inbox.length > 0 && (
          <div className="cty-inbox" role="group" aria-label={tr("Just delivered to the operator")}>
            <span className="cty-inbox-title">{tr("To the operator")}</span>
            {inbox.map((caption) => <span key={caption.key} className={`cty-bubble tone-${caption.beat.tone}`}>{text(caption.beat)}</span>)}
          </div>
        )}

        {ruling && <div className={`cty-ruling tone-${ruling.beat.tone}`} role="status">{tr(ruling.beat.label)}{ruling.beat.evidence ? ` · ${ruling.beat.evidence}` : ""}</div>}
        {handover && (
          <div className={`cty-handover kind-${handover.kind}`} role="status">
            <strong>{handover.title}</strong>
            {handover.why && <span>{handover.why}</span>}
            <span>{handover.next}</span>
          </div>
        )}
        {deciding && onDecide && (
          <button type="button" className="cty-cta" onClick={() => onDecide(decision)}>
            {recorded
              ? tr(decision === "dispatch" ? "Approve the unit (recorded)" : "Accept the record (recorded)")
              : <>{tr(decision === "dispatch" ? "A person has to decide" : "A person has to review the record")} <span aria-hidden="true">↓</span></>}
          </button>
        )}
        {!observation && onStart && (
          <button type="button" className="cty-start" onClick={onStart}>
            <span aria-hidden="true">▶</span> {tr(recorded ? "Play the recorded call" : "Run the call")}
            <small>{tr("Five agents wait for a 112 call. A person stays in charge.")}</small>
          </button>
        )}
        {!observation && !onStart && starting && (
          <div className="cty-start busy" role="status">
            {tr(recorded ? "Loading the recording…" : "Starting the call…")}
            <small>{tr("Five agents wait for a 112 call. A person stays in charge.")}</small>
          </div>
        )}
      </div>
    </div>
  );
});
