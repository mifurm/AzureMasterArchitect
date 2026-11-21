import { finnishChestPainScript, ukrainianCollapseScript, type CallScript } from "../../../shared/ministry/core/scripts";
import { centres } from "../../../shared/ministry/core/baseline";
import type { RevealKind } from "../../../shared/ministry/core/scripts";
import type { CorrectionResponse, ResilienceState, StageResult } from "../../../shared/ministry/resilience/contract";
import type { CentreId, HubId } from "../../../shared/ministry/resilience/topology";
import { Card, ProvenanceBadge, Segmented, Stat } from "../core";
import { useI18n } from "../../i18n";
import { breakerText, breakerTone, remainingCooldownMs, type BreakerTone } from "./breaker";
import { CorrectionForm } from "./CorrectionForm";
import { startCentre, type CallEntry, type CallPace, type CallPhase } from "./use-pull-the-plug";

export const callScripts: readonly { script: CallScript; label: string }[] = [
  { script: ukrainianCollapseScript, label: "Ukrainian caller" },
  { script: finnishChestPainScript, label: "Finnish caller" }
];

export const formatMs = (ms: number): string => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`);

const centreName = (id: CentreId): string => centres.find((centre) => centre.id === id)?.name ?? id;

const stageWord: Record<StageResult["status"], string> = { ok: "ok", degraded: "degraded", failed: "failed", skipped: "skipped" };

export interface CallPanelProps {
  phase: CallPhase;
  callId: string | null;
  centre: CentreId;
  entries: CallEntry[];
  state: ResilienceState | null;
  now: number;
  receivedAt: number;
  scriptId: string;
  onScriptChange(id: string): void;
  pace: CallPace;
  turnIntervalMs: number;
  onPaceChange(pace: CallPace): void;
  onStart(): void;
  onStop(): void;
  timeToDegradeMs: number | null;
  timeToRecoverMs: number | null;
  corrections: readonly CorrectionResponse[];
  onCorrect(kind: RevealKind, value: string): void;
}

export function CallPanel({
  phase, callId, centre, entries, state, now, receivedAt, scriptId, onScriptChange, pace, turnIntervalMs, onPaceChange, onStart, onStop,
  timeToDegradeMs, timeToRecoverMs, corrections, onCorrect
}: CallPanelProps) {
  const { tr } = useI18n();
  const running = phase === "running";
  const latest = entries.length ? entries[entries.length - 1].turn : undefined;
  const bannerTone = latest ? (latest.notices[0]?.tone ?? "good") : "info";
  const bannerText = latest
    ? latest.banner ?? `${tr("AI assistance is running normally on hub")} ${latest.homeHub}.`
    : tr("No call in progress. Start a call to see what the operator sees.");
  const extraNotices = latest ? latest.notices.slice(1) : [];

  return (
    <Card title="Live call" aside={callId ? `${callId} · ${centreName(centre)}` : undefined}>
      <div className="res-call-controls">
        {!running && (
          <>
            <Segmented label="Call script" value={scriptId} onChange={onScriptChange}
              options={callScripts.map(({ script, label }) => ({ value: script.id, label }))} />
            <Segmented<CallPace> label="Call pace" value={pace} onChange={onPaceChange}
              options={[
                { value: "fast", label: `${(turnIntervalMs / 1000).toFixed(1)} s per turn`, hint: "Short call, quick to run" },
                { value: "realtime", label: "Script real time", hint: "Lasts as long as the real call, long enough to watch a breaker open, cool down and close again" }
              ]} />
          </>
        )}
        {running ? (
          <button type="button" className="res-btn res-btn-plain" onClick={onStop}>{tr("Stop call")}</button>
        ) : (
          <button type="button" className="res-btn res-btn-primary" onClick={onStart}>
            {tr("Start call at")} {centreName(startCentre)}
          </button>
        )}
        <span className="res-phase">{tr(phase === "idle" ? "ready" : phase)}</span>
      </div>

      <div className={`res-banner res-banner-${bannerTone}`} role="status" aria-label={tr("Operator banner")}>
        {bannerText}
      </div>
      {extraNotices.length > 0 && (
        <ul className="res-notices" aria-label={tr("More notices for the operator")}>
          {extraNotices.map((notice) => <li key={notice.id + notice.text} className={`res-notice-${notice.tone}`}>{notice.text}</li>)}
        </ul>
      )}

      <div className={`res-failover ${latest?.failedOverTo ? "res-failover-on" : ""}`} role="status" aria-label={tr("Failover indicator")}>
        {latest
          ? latest.failedOverTo
            ? <><strong>{tr("FAILOVER")}</strong> {tr("Served by hub")} {latest.failedOverTo}, {tr("failed over from hub")} {latest.homeHub}</>
            : <>{tr("Served by home hub")} {latest.homeHub}</>
          : tr("No call yet")}
      </div>

      <div className="res-stages-head">
        <h4>{tr("Stages of the latest turn")}</h4>
        <ProvenanceBadge kind="measured" />
      </div>
      {latest ? (
        <ul className="res-stages" aria-label={tr("Stages of the latest turn")}>
          {latest.stages.map((stage) => {
            if (stage.status === "skipped") {
              return (
                <li key={stage.name} className="res-chip res-chip-skipped" aria-label={`${stage.name}: skipped. ${stage.message}`}>
                  <span className="res-chip-name">{stage.name}</span>
                  <span className="res-chip-status">{tr("skipped")}</span>
                  <span className="res-chip-message">{stage.message}</span>
                </li>
              );
            }
            const describe = (hub: HubId | null): { tone: BreakerTone; text: string } => {
              const live = hub ? state?.dependencies.find((entry) => entry.hub === hub && entry.dependency === stage.name) : undefined;
              const remaining = remainingCooldownMs(live, now, receivedAt);
              const tone: BreakerTone = live ? breakerTone(live, remaining) : (stage.breakerState ?? "unknown");
              return { tone, text: breakerText(tone, live ? remaining : null) };
            };
            const served = describe(stage.hub ?? latest.homeHub);
            const home = stage.failedOverFrom ? describe(stage.failedOverFrom) : null;
            return (
              <li key={stage.name} className={`res-chip res-chip-${stage.status}`}
                aria-label={`${stage.name}: ${stageWord[stage.status]}, hub ${stage.hub ?? latest.homeHub}, ${formatMs(stage.latencyMs)}, circuit ${served.text}${home ? `; hub ${stage.failedOverFrom} circuit ${home.text}` : ""}`}>
                <span className="res-chip-name">{stage.name}</span>
                <span className="res-chip-status">{tr(stageWord[stage.status])}</span>
                <span className="res-chip-meta">{tr("hub")} {stage.hub ?? latest.homeHub} · {formatMs(stage.latencyMs)}</span>
                <span className={`res-breaker res-breaker-${served.tone}`}>{tr("circuit")} {tr(served.text)}</span>
                {home && <span className={`res-breaker res-breaker-${home.tone}`}>{tr("hub")} {stage.failedOverFrom}: {tr("circuit")} {tr(home.text)}</span>}
                <span className="res-chip-message">{stage.message}</span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="res-empty">{tr("Stage results appear here once the first turn has been processed.")}</p>
      )}

      <div className="res-measures">
        <Stat label="Time to degrade" provenance="measured" tone={timeToDegradeMs === null ? "plain" : "warn"}
          value={timeToDegradeMs === null ? "\u2014" : formatMs(timeToDegradeMs)}
          sub="Fault injected, then the first turn that showed degraded service. Inject while a call is running." />
        <Stat label="Time to recover" provenance="measured" tone={timeToRecoverMs === null ? "plain" : "good"}
          value={timeToRecoverMs === null ? "\u2014" : formatMs(timeToRecoverMs)}
          sub="Everything restored, then the first turn with every stage nominal. Includes the breaker cooldown." />
      </div>

      <h4 className="res-transcript-title">{tr("What the operator sees")}</h4>
      {entries.length === 0 ? (
        <p className="res-empty">{tr("The AI transcript appears here, line by line.")}</p>
      ) : (
        <ol className="res-transcript" aria-label={tr("Call transcript as the operator sees it")}>
          {entries.map(({ id, line, turn }) => (
            <li key={id} className={`res-turn res-turn-${turn.speaker}`}>
              <span className="res-turn-meta">#{turn.turnIndex} · {tr(turn.speaker)} · {turn.lang}</span>
              {turn.transcript !== null ? (
                <p className="res-turn-text">{turn.transcript}</p>
              ) : (
                <>
                  <p className="res-turn-text res-turn-missing">{tr("transcript unavailable")}</p>
                  <p className="res-turn-heard">{tr("Heard on the line (scripted audio, not AI):")} {line.text}</p>
                </>
              )}
              {turn.translation && <p className="res-turn-translation">{turn.translation}</p>}
              {(turn.facts.length > 0 || turn.flagged.length > 0) && (
                <ul className="res-facts" aria-label={tr("Draft facts for this turn")}>
                  {turn.facts.map((fact) => (
                    <li key={fact.kind} className="res-fact" title={`${tr("Evidence")}: ${fact.evidence}`}>{tr("draft")} {fact.kind}: {fact.value}</li>
                  ))}
                  {turn.flagged.map((fact) => (
                    <li key={`${fact.kind}-flagged`} className="res-fact res-fact-flagged" title={fact.detail}>
                      {tr("flagged, not written")} {fact.kind}: {fact.value}
                    </li>
                  ))}
                </ul>
              )}
              {turn.location && <p className={`res-location res-location-${turn.location.status}`}>{tr("Address check")} <ProvenanceBadge kind="measured" /> {turn.location.detail}</p>}
            </li>
          ))}
        </ol>
      )}
      <CorrectionForm disabled={!callId || entries.length === 0} corrections={corrections} onCorrect={onCorrect} />
    </Card>
  );
}
