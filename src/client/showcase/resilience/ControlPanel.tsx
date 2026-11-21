import type { ChaosAction, DependencyState, ResilienceState } from "../../../shared/ministry/resilience/contract";
import { dependencyLabels, dependencyNames, hubIds, modesFor, type DependencyMode, type DependencyName, type HubId } from "../../../shared/ministry/resilience/topology";
import { ProvenanceBadge } from "../core";
import { useI18n } from "../../i18n";
import { breakerText, breakerTone, remainingCooldownMs } from "./breaker";

const quickActions: readonly { label: string; action: ChaosAction; tone: "danger" | "warn" }[] = [
  { label: "Kill ASR on both hubs", action: { dependency: "asr", hub: "both", mode: "fail" }, tone: "danger" },
  { label: "Kill translation on both hubs", action: { dependency: "translation", hub: "both", mode: "fail" }, tone: "danger" },
  { label: "Corrupt extraction on both hubs", action: { dependency: "extraction", hub: "both", mode: "contradict" }, tone: "warn" },
  { label: "Corrupt geocoder on both hubs", action: { dependency: "geocoder", hub: "both", mode: "contradict" }, tone: "warn" },
  { label: "Kill ERICA adapter on both hubs", action: { dependency: "erica-adapter", hub: "both", mode: "fail" }, tone: "danger" },
  { label: "Kill hub A", action: { dependency: "all", hub: "A", mode: "fail" }, tone: "danger" },
  { label: "Kill hub B", action: { dependency: "all", hub: "B", mode: "fail" }, tone: "danger" },
  { label: "Kill both hubs", action: { dependency: "all", hub: "both", mode: "fail" }, tone: "danger" }
];

const modeButtons: readonly { mode: DependencyMode; verb: string }[] = [
  { mode: "fail", verb: "Kill" },
  { mode: "slow", verb: "Slow" },
  { mode: "flaky", verb: "Flaky" },
  { mode: "contradict", verb: "Corrupt" },
  { mode: "ok", verb: "Restore" }
];

const modeWord: Record<DependencyMode, string> = { ok: "healthy", fail: "dead", slow: "slow", flaky: "flaky", contradict: "corrupt" };

export interface ControlPanelProps {
  state: ResilienceState | null;
  now: number;
  receivedAt: number;
  onChaos(action: ChaosAction): void;
}

export function ControlPanel({ state, now, receivedAt, onChaos }: ControlPanelProps) {
  const { tr, locale } = useI18n();
  const number = (value: number) => value.toLocaleString(locale);
  const find = (hub: HubId, dependency: DependencyName): DependencyState | undefined =>
    state?.dependencies.find((entry) => entry.hub === hub && entry.dependency === dependency);
  const available = state !== null;

  return (
    <div className="res-controls">
      <div className="res-quick" role="group" aria-label={tr("Quick faults")}>
        {quickActions.map(({ label, action, tone }) => (
          <button key={label} type="button" className={`res-btn res-btn-${tone}`} disabled={!available} onClick={() => onChaos(action)}>
            {tr(label)}
          </button>
        ))}
        <button type="button" className="res-btn res-btn-danger" disabled={!available}
          onClick={() => onChaos({ wan: state?.wan === "down" ? "up" : "down" })}>
          {tr(state?.wan === "down" ? "Restore WAN" : "Cut WAN")}
        </button>
        <button type="button" className="res-btn res-btn-good" disabled={!available} onClick={() => onChaos({ reset: true })}>
          {tr("Restore everything")}
        </button>
      </div>
      <p className="res-hint">
        {tr("Restore fixes the endpoint, but the real circuit breaker only closes after its cooldown and a successful half-open probe. Restore everything is the ops escape hatch that also resets the breakers.")}
      </p>

      <div className="res-hubs">
        {hubIds.map((hub) => (
          <section key={hub} className="res-hub-card" aria-label={`${tr("Hub")} ${hub} ${tr("dependencies")}`}>
            <h4>{tr("Hub")} {hub}</h4>
            <ul>
              {dependencyNames.map((dependency) => {
                const entry = find(hub, dependency);
                const remaining = remainingCooldownMs(entry, now, receivedAt);
                const tone = breakerTone(entry, remaining);
                const mode = entry?.mode ?? "ok";
                return (
                  <li key={dependency}>
                    <div className="res-dep-head">
                      <span className="res-dep-name">{tr(dependencyLabels[dependency])}</span>
                      <span className={`res-mode res-mode-${mode}`}>{tr(modeWord[mode])}</span>
                      <span className={`res-breaker res-breaker-${tone}`}>{tr("circuit")} {tr(breakerText(tone, remaining))}</span>
                    </div>
                    <div className="res-dep-buttons" role="group" aria-label={`${dependency} ${tr("on hub")} ${hub}`}>
                      {modeButtons.filter(({ mode: target }) => modesFor(dependency).includes(target)).map(({ mode: target, verb }) => (
                        <button key={target} type="button" className={`res-btn res-btn-small res-btn-${target === "ok" ? "good" : "plain"}`}
                          aria-pressed={mode === target} disabled={!available}
                          aria-label={`${tr(verb)} ${dependency} ${tr("on hub")} ${hub}`}
                          onClick={() => onChaos({ dependency, hub, mode: target })}>
                          {tr(verb)}
                        </button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      {state && (
        <div className="res-settings">
          <div className="res-stages-head">
            <h4>{tr("Resilience layer settings")}</h4>
            <ProvenanceBadge kind="modelled" />
          </div>
          <p className="res-hint">
            {`${tr("The real layer in src/server/resilience.ts, tuned so that an outage shows within seconds")}: ${tr("timeout")} ${number(state.options.timeoutMs)} ms, ${number(state.options.retries)} ${tr("retry")}, ${tr("circuit opens after")} ${number(state.options.breakerThreshold)} ${tr("consecutive failures")}, ${tr("cooldown")} ${(state.options.breakerCooldownMs / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })} s. ${tr("A slow endpoint adds")} ${number(state.options.slowExtraMs)} ms; ${tr("a flaky endpoint fails")} ${Math.round(state.options.flakyFailureRate * 100)}% ${tr("of its calls")}.`}
          </p>
        </div>
      )}
    </div>
  );
}
