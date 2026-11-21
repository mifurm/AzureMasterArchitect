import { useState } from "react";
import { centres } from "../../../shared/ministry/core/baseline";
import type { TransferResponse } from "../../../shared/ministry/resilience/contract";
import type { CentreId } from "../../../shared/ministry/resilience/topology";
import { Callout, Card, ProvenanceBadge, Slider, Stat, Toggle } from "../core";
import { useI18n } from "../../i18n";
import { overflowCentre, startCentre, type OverflowRequest } from "./use-pull-the-plug";

const centreName = (id: CentreId): string => centres.find((centre) => centre.id === id)?.name ?? id;

export interface OverflowPanelProps {
  callId: string | null;
  centre: CentreId;
  hasTurns: boolean;
  transfer: TransferResponse | null;
  onOverflow(request: OverflowRequest): void;
}

export function OverflowPanel({ callId, centre, hasTurns, transfer, onOverflow }: OverflowPanelProps) {
  const { tr, locale } = useI18n();
  const [lagMs, setLagMs] = useState(0);
  const [lost, setLost] = useState(false);
  const moved = centre === overflowCentre;
  const disabled = !callId || !hasTurns || moved;

  return (
    <Card title="Overflow the call between centres" aside="AI session follows the call ID">
      <p className="res-hint">
        {tr("The AI session is keyed by the call identifier, not by a building. When the call overflows to a centre served by the other hub, only what replication has delivered arrives; the rest is listed, never reconstructed.")}
      </p>
      <Slider label="Replication lag between hubs" value={lagMs} min={0} max={6000} step={100} unit=" ms"
        onChange={setLagMs} provenance="unmeasured" hint="An input, not a measurement: the shadow pilot must measure the real hub-to-hub lag." />
      <Toggle label="Replication link lost (full loss)" checked={lost} onChange={setLost}
        hint="Nothing written to the session reaches the receiving hub." />
      <button type="button" className="res-btn res-btn-primary" disabled={disabled}
        onClick={() => onOverflow({ replicationLagMs: lagMs, replicationLost: lost })}>
        {tr("Overflow this call")} {centreName(startCentre)} {"\u2192"} {centreName(overflowCentre)}
      </button>
      {!callId || !hasTurns ? <p className="res-empty">{tr("Start a call and let a few turns through first.")}</p> : null}

      {transfer && (
        <div className="res-transfer" aria-live="polite">
          <p className="res-transfer-route">
            <span className="res-code">{transfer.callId}</span>: {centreName(transfer.from.centre)} ({tr("hub")} {transfer.from.hub}) {"\u2192"} {centreName(transfer.to.centre)} ({tr("hub")} {transfer.to.hub})
            {transfer.crossHub ? "" : ` · ${tr("same hub: nothing to replicate")}`}
          </p>
          <p className="res-hint">
            {transfer.replicationLost
              ? tr("Replication link lost when the call overflowed.")
              : `${tr("Replication lag applied when the call overflowed")}: ${transfer.replicationLagMs.toLocaleString(locale)} ms.`}{" "}
            <ProvenanceBadge kind="unmeasured" />
          </p>
          <div className="k-grid stats">
            <Stat label="Turns carried" value={`${transfer.carried.turns} / ${transfer.before.turns}`} provenance="measured" tone={transfer.carried.turns === transfer.before.turns ? "good" : "warn"} />
            <Stat label="Draft facts carried" value={`${transfer.carried.facts} / ${transfer.before.facts}`} provenance="measured" tone={transfer.carried.facts === transfer.before.facts ? "good" : "warn"} />
            <Stat label="Corrections carried" value={`${transfer.carried.corrections} / ${transfer.before.corrections}`} provenance="measured" />
          </div>
          {transfer.missingContext.length === 0 ? (
            <Callout tone="good" title="Nothing missing">
              {tr("Everything written to the AI session had reached the receiving hub. The operator at the new centre sees the full context.")}
            </Callout>
          ) : (
            <>
              <div className="res-stages-head">
                <h4>{tr("Missing context")}</h4>
                <ProvenanceBadge kind="measured" />
              </div>
              <ul className="res-missing" aria-label={tr("Missing AI context")}>
                {transfer.missingContext.map((line) => <li key={line}>{line}</li>)}
              </ul>
              {transfer.notice && <Callout tone="warn">{transfer.notice}</Callout>}
            </>
          )}
        </div>
      )}
    </Card>
  );
}
