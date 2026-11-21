import { useState } from "react";
import { sources } from "../../../shared/ministry/core/baseline";
import type { SourceRef } from "../../../shared/ministry/core/provenance";
import { ukrainianCollapseScript } from "../../../shared/ministry/core/scripts";
import { failureModes, type FailureModeId } from "../../../shared/ministry/resilience/failure-modes";
import { ericaAvailability } from "../../../shared/ministry/resilience/erica-availability";
import { isTurnDegraded } from "../../../shared/ministry/resilience/evidence";
import { Callout, Card, LabFrame, ProvenanceBadge, ProvenanceLegend, SourceList, Stat } from "../core";
import { useI18n } from "../../i18n";
import { AvailabilityPanel } from "./AvailabilityPanel";
import { CallPanel, callScripts } from "./CallPanel";
import { CapacityPanel } from "./CapacityPanel";
import { ControlPanel } from "./ControlPanel";
import { FailureTablePanel } from "./FailureTablePanel";
import { OverflowPanel } from "./OverflowPanel";
import { Schematic } from "./Schematic";
import { SovereigntyPanel } from "./SovereigntyPanel";
import { createHttpTransport, type ResilienceTransport } from "./transport";
import { usePullThePlug, useTicker, type CallPace } from "./use-pull-the-plug";
import "./res.css";

const defaultTransport = createHttpTransport();

const labSources: readonly SourceRef[] = [
  sources.accounts2025,
  {
    label: "Microsoft Learn: Azure Local disconnected operations overview",
    url: "https://learn.microsoft.com/en-us/azure/azure-sovereign-clouds/private/azure-local/disconnected-operations-overview"
  },
  {
    label: "Microsoft Learn: AKS disconnected operations",
    url: "https://learn.microsoft.com/en-us/azure/aks/aksarc/disconnected-operations-aks"
  },
  {
    label: "Microsoft Learn: Foundry Local disconnected operations preparation",
    url: "https://learn.microsoft.com/en-us/azure/azure-sovereign-clouds/private/foundry-local/disconnected-operations/how-to-prepare"
  }
];

const failureModeIds = new Set<string>(failureModes.map((mode) => mode.id));

type AiStatus = "Idle" | "Full" | "Degraded" | "Unavailable";
const aiTones: Record<AiStatus, "plain" | "good" | "warn" | "bad"> = { Idle: "plain", Full: "good", Degraded: "warn", Unavailable: "bad" };

export interface PullThePlugLabProps {
  /** Defaults to the HTTP API of this server. Tests inject a fake. */
  transport?: ResilienceTransport;
  /** Minimum time between two streamed call turns. */
  turnIntervalMs?: number;
  /** Time between state refreshes. */
  pollIntervalMs?: number;
}

export function PullThePlugLab({ transport = defaultTransport, turnIntervalMs = 1200, pollIntervalMs = 1000 }: PullThePlugLabProps) {
  const { tr, locale } = useI18n();
  const lab = usePullThePlug(transport, { turnIntervalMs, pollIntervalMs });
  const [scriptId, setScriptId] = useState(ukrainianCollapseScript.id);
  const [pace, setPace] = useState<CallPace>("fast");

  const anyCircuitOpen = lab.state?.dependencies.some((dependency) => dependency.breaker.state === "open") ?? false;
  const now = useTicker(anyCircuitOpen);

  const latest = lab.entries.length ? lab.entries[lab.entries.length - 1].turn : undefined;
  const servingHub = latest ? (latest.failedOverTo ?? latest.homeHub) : null;
  const callRunning = lab.phase === "running";
  const aiStatus: AiStatus = !latest ? "Idle" : !latest.aiAvailable ? "Unavailable" : isTurnDegraded(latest) ? "Degraded" : "Full";

  const activeFailureIds: FailureModeId[] = [
    ...(latest?.notices.map((notice) => notice.id).filter((id): id is FailureModeId => failureModeIds.has(id)) ?? []),
    ...(lab.transfer && lab.transfer.missingContext.length > 0 ? (["session-transfer-failed"] as const) : [])
  ];

  const script = (callScripts.find((entry) => entry.script.id === scriptId) ?? callScripts[0]).script;
  const verdictWord = lab.verdict.status === "up" ? "UP" : lab.verdict.status === "down" ? "DOWN" : "NOT VERIFIED";

  return (
    <div data-lab="pull-the-plug" className="res-root">
      <LabFrame
        eyebrow="Resilience"
        title="Pull the plug"
        actions={<span className="res-synthetic">{tr("Synthetic only: scripted calls, no audio, no personal data")}</span>}
        subtitle="Kill AI components during a live call. The call, ERICA and dispatch never notice; the AI degrades exactly as the failure table says; the second hub takes over. The circuit breakers, timeouts, retries and failover are the real resilience layer, running against simulated model endpoints."
      >
        {lab.error && (
          <Callout tone="bad" title="The resilience API is not responding">
            {lab.error} {tr("Nothing on this page is simulated in the browser: without the API there are no breaker states, timings or transcripts to show.")}
          </Callout>
        )}

        <div className="res-strip">
          <div className={`res-ops-badge res-ops-badge-${lab.verdict.status}`} role="status" aria-label={tr("Operational plane")}>
            <span className="res-ops-badge-line">
              <span>{tr("Operational plane")}:</span> <strong>{tr(verdictWord)}</strong>
            </span>
            <small>
              {lab.verdict.status === "unknown"
                ? tr("No response to base a claim on.")
                : `${tr("telephony, ERICA, dispatch; checked in")} ${lab.verdict.checked} ${tr(lab.verdict.checked === 1 ? "response" : "responses")}`}
            </small>
            <ProvenanceBadge kind="measured" />
          </div>
          <Stat label="AI assistance" value={tr(aiStatus)} tone={aiTones[aiStatus]} provenance="measured"
            sub={latest ? (latest.banner ?? "Running normally.") : "Start a call to see it."} />
          <Stat label="Serving hub" value={servingHub ?? "\u2014"} tone={latest?.failedOverTo ? "warn" : "plain"} provenance="measured"
            sub={latest ? (latest.failedOverTo ? `Failed over from hub ${latest.homeHub}` : `Home hub ${latest.homeHub}`) : "No call yet."} />
          <Stat label="ERICA availability target, monthly, at least" tone="accent" provenance="target"
            value={`${ericaAvailability.targetPercent.toLocaleString(locale, { minimumFractionDigits: 3 })}%`}
            sub={`${tr("2025 missed it in")} ${ericaAvailability.misses2025.length} ${tr("months (published, below).")}`} />
        </div>

        <Card title="AI plane above the line, operational plane below it" aside={<ProvenanceBadge kind="measured" />}>
          <div className="res-schematic-scroll">
            <Schematic state={lab.state} verdict={lab.verdict} callCentre={callRunning ? lab.centre : null}
              homeHub={callRunning ? (latest?.homeHub ?? null) : null} servingHub={callRunning ? servingHub : null} now={now} receivedAt={lab.receivedAt} />
          </div>
          <ul className="res-legend" aria-label={tr("How to read the schematic")}>
            <li><i className="res-swatch res-swatch-closed" />{tr("circuit closed: the hub's endpoint answers")}</li>
            <li><i className="res-swatch res-swatch-open" />{tr("circuit open: calls fail fast, with a cooldown countdown")}</li>
            <li><i className="res-swatch res-swatch-probe" />{tr("half-open: the next call is the probe")}</li>
            <li><i className="res-swatch res-swatch-fault" />{tr("marker on a box: the fault YOU injected. The system only learns about it through failing calls")}</li>
          </ul>
        </Card>

        <div className="k-grid two res-main-grid">
          <Card title="Inject faults" aside={<ProvenanceBadge kind="measured" />}>
            <ControlPanel state={lab.state} now={now} receivedAt={lab.receivedAt} onChaos={(action) => void lab.chaos(action)} />
          </Card>
          <CallPanel phase={lab.phase} callId={lab.callId} centre={lab.centre} entries={lab.entries} state={lab.state} now={now} receivedAt={lab.receivedAt}
            scriptId={scriptId} onScriptChange={setScriptId} pace={pace} turnIntervalMs={turnIntervalMs} onPaceChange={setPace}
            onStart={() => lab.startCall(script, pace)} onStop={lab.stopCall}
            timeToDegradeMs={lab.timeToDegradeMs} timeToRecoverMs={lab.timeToRecoverMs}
            corrections={lab.corrections} onCorrect={(kind, value) => void lab.correct(kind, value)} />
        </div>

        <div className="k-grid two res-main-grid">
          <OverflowPanel callId={lab.callId} centre={lab.centre} hasTurns={lab.entries.length > 0} transfer={lab.transfer}
            onOverflow={(request) => void lab.overflow(request)} />
          <CapacityPanel />
        </div>

        <SovereigntyPanel state={lab.state} onRoute={(routing) => void lab.chaos({ routing })} />

        <div className="k-grid two res-main-grid">
          <AvailabilityPanel />
          <Card title="What this demonstrates, and what it does not">
            <Callout tone="good" title="Measured here, by running the code">
              {tr("Circuit-breaker states, cooldown countdowns, timeouts, retries, failover, graceful degradation per the failure table, the validation that flags unsupported suggestions, and the session handoff that lists missing context. Timings come from server timestamps of this session.")}
            </Callout>
            <Callout tone="warn" title="Not measured here">
              {tr("Model quality: the endpoints are simulated and replay synthetic call scripts. Real ERICA and telephony: the operational plane is a separate stub that the AI plane cannot reach, so the badge shows that no AI failure produced an error in the call path, not that ERICA is healthy. Azure Local latency and replication lag are assumptions until a pilot measures them.")}
            </Callout>
            <ProvenanceLegend />
            <SourceList sources={labSources} />
          </Card>
        </div>

        <FailureTablePanel activeIds={activeFailureIds} />
      </LabFrame>
    </div>
  );
}
