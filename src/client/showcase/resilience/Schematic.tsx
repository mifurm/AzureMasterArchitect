import { Fragment } from "react";
import type { ResilienceState } from "../../../shared/ministry/resilience/contract";
import type { OperationalVerdict } from "../../../shared/ministry/resilience/evidence";
import { sovereignRoutes } from "../../../shared/ministry/resilience/sovereignty";
import { dependencyLabels, dependencyNames, hubIds, type CentreId, type DependencyMode, type DependencyName, type HubId } from "../../../shared/ministry/resilience/topology";
import { useI18n } from "../../i18n";
import { breakerTone, remainingCooldownMs } from "./breaker";
import { canvas, centrePlacements, finlandOutlinePath, governanceBox, hubAnchor, hubBoxes, operationalBoxes, pipLabels, pipRect, separatorY } from "./layout";

const faultGlyph: Record<DependencyMode, string> = { ok: "", fail: "\u00d7", slow: "S", flaky: "F", contradict: "!" };

const hubSubtitle = (routing: ResilienceState["routing"] | undefined): string => {
  if (routing === "eu-cloud") return "EU cloud region, reached over the WAN";
  if (routing === "disconnected") return "On-prem node, no external link";
  return "Azure Local hub, on-prem GPU (illustrative)";
};

const governanceText: Record<ResilienceState["governance"], string> = {
  connected: "link up",
  cut: "link cut: models and policy frozen",
  manual: "offline by design: manual updates"
};

export interface SchematicProps {
  state: ResilienceState | null;
  verdict: OperationalVerdict;
  callCentre: CentreId | null;
  homeHub: HubId | null;
  servingHub: HubId | null;
  now: number;
  receivedAt: number;
}

export function Schematic({ state, verdict, callCentre, homeHub, servingHub, now, receivedAt }: SchematicProps) {
  const { tr } = useI18n();
  const find = (hub: HubId, dependency: DependencyName) => state?.dependencies.find((entry) => entry.hub === hub && entry.dependency === dependency);

  const wanCutOnCloud = state?.routing === "eu-cloud" && state.wan === "down";
  const wanCut = state?.wan === "down";
  const callPlacement = callCentre ? centrePlacements.find((placement) => placement.id === callCentre) : undefined;
  const failedOver = homeHub !== null && servingHub !== null && homeHub !== servingHub;

  const openCircuits = (hub: HubId) => state?.dependencies.filter((entry) => entry.hub === hub && entry.breaker.state !== "closed").length ?? 0;
  const operationalTone = verdict.status === "up" ? "up" : verdict.status === "down" ? "down" : "unknown";
  const operationalWord = verdict.status === "up" ? "UP" : verdict.status === "down" ? "DOWN" : "NOT VERIFIED";

  const description = [
    ...hubIds.map((hub) => `Hub ${hub}: ${openCircuits(hub)} of ${dependencyNames.length} circuits not closed.`),
    state ? `WAN ${state.wan}. Route: ${sovereignRoutes[state.routing].label}.` : "Waiting for the resilience API.",
    `Operational plane (telephony, ERICA, dispatch): ${operationalWord.toLowerCase()}.`
  ].join(" ");

  return (
    <svg className="res-svg" viewBox={`0 0 ${canvas.width} ${canvas.height}`} role="img" aria-labelledby="res-svg-title" aria-describedby="res-svg-desc">
      <title id="res-svg-title">{tr("Schematic of the AI plane above the operational plane")}</title>
      <desc id="res-svg-desc">{description}</desc>

      <rect className="res-band res-band-ai" x="0" y="0" width={canvas.width} height={separatorY} />
      <rect className="res-band res-band-ops" x="0" y={separatorY + 4} width={canvas.width} height={canvas.height - separatorY - 4} />

      <text className="res-plane-label res-plane-label-ai" x="10" y="24">{tr("AI PLANE: advisory, may fail")}</text>
      <rect className="res-separator" x="0" y={separatorY} width={canvas.width} height="4" />
      <text className="res-plane-label res-plane-label-ops" x="10" y={separatorY + 20}>{tr("OPERATIONAL PLANE: telephony, ERICA, dispatch. Never depends on the AI.")}</text>

      {hubIds.map((hub) => {
        const box = hubBoxes[hub];
        const x = box.x + box.width / 2;
        const toX = hub === "A" ? governanceBox.x + governanceBox.width : governanceBox.x;
        const y = governanceBox.y + governanceBox.height / 2;
        return (
          <Fragment key={`wan-${hub}`}>
            <path className={`res-wan ${wanCut ? "res-wan-cut" : ""}`} d={`M${x},${box.y} V${y} H${toX}`} fill="none" />
            {wanCut && <text className="res-cut-mark" x={x} y={box.y - 14} textAnchor="middle">{"\u00d7"}</text>}
          </Fragment>
        );
      })}
      <line className="res-hub-link" x1={hubBoxes.B.x + hubBoxes.B.width} y1={hubBoxes.B.y + 62} x2={hubBoxes.A.x} y2={hubBoxes.A.y + 62} />
      <text className="res-small" x={canvas.width / 2} y={hubBoxes.A.y + 54} textAnchor="middle">{tr("hub to hub")}</text>
      <text className="res-small" x={canvas.width / 2} y={hubBoxes.A.y + 78} textAnchor="middle">{tr("session state")}</text>

      <g>
        <rect className="res-box res-box-governance" x={governanceBox.x} y={governanceBox.y} width={governanceBox.width} height={governanceBox.height} rx="6" />
        <text className="res-box-title" x={governanceBox.x + governanceBox.width / 2} y={governanceBox.y + 20} textAnchor="middle">{tr("Central governance")}</text>
        <text className="res-small" x={governanceBox.x + governanceBox.width / 2} y={governanceBox.y + 36} textAnchor="middle">
          {tr(state ? governanceText[state.governance] : "evaluation, model lifecycle, policy")}
        </text>
      </g>

      {hubIds.map((hub) => {
        const box = hubBoxes[hub];
        const servesCall = servingHub === hub;
        return (
          <g key={`hub-${hub}`} className={servesCall ? "res-hub res-hub-serving" : "res-hub"}>
            <rect className="res-box res-box-hub" x={box.x} y={box.y} width={box.width} height={box.height} rx="6" />
            <text className="res-box-title" x={box.x + 12} y={box.y + 22}>{tr("AI hub")} {hub}</text>
            <text className="res-small" x={box.x + 12} y={box.y + 38}>{tr(hubSubtitle(state?.routing))}</text>
            {dependencyNames.map((dependency) => {
              const entry = find(hub, dependency);
              const left = remainingCooldownMs(entry, now, receivedAt);
              const tone = breakerTone(entry, left);
              const rect = pipRect(hub, dependency);
              const glyph = entry ? faultGlyph[entry.mode] : "";
              return (
                <g key={dependency} className={`res-pip res-pip-${tone}`}>
                  <title>
                    {`${dependencyLabels[dependency]} on hub ${hub}: circuit ${tone === "probe" ? "half-open (probe due)" : tone}${left ? `, probe in ${(left / 1000).toFixed(1)} s` : ""}${entry && entry.mode !== "ok" ? `, injected fault: ${entry.mode}` : ""}`}
                  </title>
                  <rect x={rect.x} y={rect.y} width={rect.width} height={rect.height} rx="4" />
                  <text x={rect.x + rect.width / 2} y={rect.y + 19} textAnchor="middle">{pipLabels[dependency]}</text>
                  {glyph && (
                    <g className="res-fault">
                      <circle cx={rect.x + rect.width - 3} cy={rect.y + 1} r="7" />
                      <text x={rect.x + rect.width - 3} y={rect.y + 5} textAnchor="middle">{glyph}</text>
                    </g>
                  )}
                  <text className="res-pip-state" x={rect.x + rect.width / 2} y={rect.y + rect.height + 13} textAnchor="middle">
                    {tone === "open" && left !== null ? `${(left / 1000).toFixed(1)}s` : tone === "closed" ? "" : tone === "probe" ? "probe" : tone === "half-open" ? "half" : ""}
                  </text>
                </g>
              );
            })}
            <text className="res-small" x={box.x + 12} y={box.y + box.height - 8}>
              {state ? (openCircuits(hub) === 0 ? tr("all circuits closed") : `${openCircuits(hub)} ${tr("circuit(s) not closed")}`) : tr("waiting for the API")}
            </text>
          </g>
        );
      })}

      {centrePlacements.map((placement) => {
        const anchor = hubAnchor(placement.hub);
        return (
          <line key={`link-${placement.id}`} className={`res-link ${wanCutOnCloud ? "res-link-cut" : ""}`}
            x1={placement.point.x} y1={placement.point.y} x2={anchor.x} y2={anchor.y} />
        );
      })}
      {callPlacement && homeHub && servingHub && (
        <Fragment>
          {failedOver && (
            <line className="res-link-broken" x1={callPlacement.point.x} y1={callPlacement.point.y} x2={hubAnchor(homeHub).x} y2={hubAnchor(homeHub).y} />
          )}
          <line className={failedOver ? "res-link-call res-link-failover" : "res-link-call"}
            x1={callPlacement.point.x} y1={callPlacement.point.y} x2={hubAnchor(servingHub).x} y2={hubAnchor(servingHub).y} />
        </Fragment>
      )}

      <path className="res-outline" d={finlandOutlinePath} />
      <text className="res-small res-map-note" x={canvas.width - 10} y={separatorY + 36} textAnchor="end">{tr("schematic, not for navigation")}</text>

      {centrePlacements.map((placement) => {
        const active = placement.id === callCentre;
        const side = placement.labelSide === "right" ? 1 : -1;
        return (
          <g key={placement.id} className={active ? "res-centre res-centre-active" : "res-centre"}>
            <title>{`${placement.name}: home hub ${placement.hub}${active ? " (live call)" : ""}`}</title>
            {active && <circle className="res-centre-pulse" cx={placement.point.x} cy={placement.point.y} r="11" />}
            <circle className="res-centre-dot" cx={placement.point.x} cy={placement.point.y} r="5" />
            <text className="res-centre-label" x={placement.point.x + side * 10} y={placement.point.y + 4} textAnchor={side === 1 ? "start" : "end"}>
              {placement.name}
            </text>
          </g>
        );
      })}

      {operationalBoxes.map((box) => (
        <g key={box.id} className={`res-ops res-ops-${operationalTone}`}>
          <rect x={box.rect.x} y={box.rect.y} width={box.rect.width} height={box.rect.height} rx="6" />
          <text className="res-ops-title" x={box.rect.x + 12} y={box.rect.y + 21}>{tr(box.label)}</text>
          <text className="res-ops-state" x={box.rect.x + box.rect.width - 12} y={box.rect.y + 21} textAnchor="end">{operationalWord}</text>
          <text className="res-small" x={box.rect.x + 12} y={box.rect.y + 38}>{tr(box.caption)}</text>
        </g>
      ))}
    </svg>
  );
}
