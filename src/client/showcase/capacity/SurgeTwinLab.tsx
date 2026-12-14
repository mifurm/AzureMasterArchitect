import { useMemo, useState } from "react";
import { defaultAi, type AiParams } from "../../../shared/ministry/capacity/queue-sim";
import { presets, type ScenarioForm, type ScenarioPreset } from "../../../shared/ministry/capacity/presets";
import { defaultTwinSettings, runTwin, type TwinRun } from "../../../shared/ministry/capacity/twin";
import { computeValue, defaultValueInputs } from "../../../shared/ministry/capacity/value-model";
import { actual2025, actualH12026 } from "../../../shared/ministry/core/baseline";
import { useI18n } from "../../i18n";
import { Callout, Card, LabFrame, ProvenanceBadge, ProvenanceLegend } from "../core";
import { AssumptionsCard } from "./AssumptionsCard";
import { CalibrationCard } from "./CalibrationCard";
import { createFormat } from "./format";
import { KpiGrid } from "./KpiGrid";
import { surgeTwinMeta } from "./meta";
import { describeOutcome } from "./outcome";
import { ScenarioControls } from "./ScenarioControls";
import { PLAYBACK_MS, TwinStage } from "./TwinStage";
import { ValueCard } from "./ValueCard";
import "./capacity.css";

export interface SurgeTwinLabProps {
  /** Simulated days per run. 30 on screen; tests use fewer for speed. */
  replications?: number;
  /** Play the day as soon as a run finishes. Off for people who prefer reduced motion. */
  autoPlay?: boolean;
  initialPreset?: ScenarioPreset["id"];
}

const prefersReducedMotion = (): boolean =>
  typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const AFTERNOON_PEAK_SECONDS = 17 * 3_600;

const operatorHoursPerDutyFte = actual2025.notificationsPerDutyFte / actualH12026.notificationsPerOperatorHour;

const weaknesses = [
  "Catchment weights are illustrative: the Agency does not publish each centre's share of the daily notifications.",
  "Per-centre rosters are unknown: every centre is sized from its assumed share and the published productivity of 7.3 notifications per operator-hour.",
  "No abandonment or re-dial: callers never hang up or call again, so a long queue only drains and extreme scenarios overstate the waits. The rogue flood lab models both.",
  "Arrivals are Poisson and the router sees exact waits: real calls cluster around incidents and wait estimates are rougher.",
  "One handling-time distribution for every call: non-belonging calls are probably shorter, so deflecting them saves less than modelled.",
  "The roster is a normal day's plan in every scenario; real rosters are reinforced for known peaks such as Midsummer.",
  "The hourly demand profile is an assumption: the Agency publishes no hourly figures.",
  `The FTE conversion uses ${defaultValueInputs.productiveHoursPerFte.toLocaleString("en-GB")} productive hours per FTE. If an operator-hour is a console hour, ` +
    `the published ${actual2025.notificationsPerDutyFte.toLocaleString("en-GB")} notifications per duty FTE at ${actualH12026.notificationsPerOperatorHour} per operator-hour imply only about ` +
    `${Math.round(operatorHoursPerDutyFte)} operator-hours per FTE-year, so the FTE equivalent could be ` +
    `${(defaultValueInputs.productiveHoursPerFte / operatorHoursPerDutyFte).toFixed(1)} times larger: the headline is the cautious reading.`
] as const;

/**
 * The surge twin: a discrete-event model of the six-centre network, fitted to the published 2025 answer times, that the
 * audience stresses with and without AI while the Ministry's own steering KPIs move. Every number carries its provenance.
 */
export function SurgeTwinLab({ replications = 30, autoPlay = true, initialPreset = "normal" }: SurgeTwinLabProps) {
  const { tr, locale } = useI18n();
  const fmt = useMemo(() => createFormat(locale), [locale]);
  const start = presets.find((preset) => preset.id === initialPreset) ?? presets[0];

  const [presetId, setPresetId] = useState<ScenarioPreset["id"] | null>(start.id);
  const [form, setForm] = useState<ScenarioForm>(start.form);
  const [ai, setAi] = useState<AiParams>(defaultAi);
  const [meanServiceSeconds, setMeanServiceSeconds] = useState(defaultTwinSettings.meanServiceSeconds);
  const [rate, setRate] = useState(defaultValueInputs.loadedRateEurPerHour);
  const [runningCostMillions, setRunningCostMillions] = useState(0);
  const [run, setRun] = useState<TwinRun>(() => runTwin({ ...defaultTwinSettings, form: start.form, reps: replications }));
  const [runId, setRunId] = useState(0);
  const [motionAllowed] = useState(() => autoPlay && !prefersReducedMotion());

  const execute = (next: { form: ScenarioForm; ai: AiParams; meanServiceSeconds: number }) => {
    setRun(runTwin({ ...defaultTwinSettings, ...next, reps: replications }));
    setRunId((id) => id + 1);
  };

  const choosePreset = (preset: ScenarioPreset) => {
    setPresetId(preset.id);
    setForm(preset.form);
    execute({ form: preset.form, ai, meanServiceSeconds });
  };

  const editForm = (next: ScenarioForm) => {
    setPresetId(null);
    setForm(next);
  };

  const stale = JSON.stringify([form, ai, meanServiceSeconds]) !==
    JSON.stringify([run.settings.form, run.settings.ai, run.settings.meanServiceSeconds]);

  // The economics are arithmetic on the last run's workload reduction, so they update live without a new simulation.
  const value = useMemo(() => computeValue({
    ...run.value.inputs,
    loadedRateEurPerHour: rate,
    aiRunningCostEurPerYear: runningCostMillions * 1_000_000
  }), [run, rate, runningCostMillions]);

  const shown = presets.find((preset) => JSON.stringify(preset.form) === JSON.stringify(run.settings.form));
  const outcome = describeOutcome(run, value, shown ? tr(shown.label) : tr("Custom scenario"), fmt);
  const { representative } = run.summary;
  const hasEvents = run.settings.form.sickLeavePercent > 0 || run.settings.form.surgeMultiplier > 1 || run.settings.form.burstExtraCalls > 0;
  // A stressed day rests at its worst moment; a normal day at the afternoon peak of demand, not the morning ramp.
  const restingSecond = hasEvents && representative.baseline.peakQueue > 0 ? representative.baseline.peakQueueAtSecond : AFTERNOON_PEAK_SECONDS;

  return (
    <div data-lab="surge-twin" className="cap-root">
      <LabFrame eyebrow="Steering KPIs" title="Surge twin" subtitle={surgeTwinMeta.tagline}>
        <ScenarioControls
          form={form}
          onForm={editForm}
          ai={ai}
          onAi={setAi}
          meanServiceSeconds={meanServiceSeconds}
          onMeanService={setMeanServiceSeconds}
          presetId={presetId}
          onPreset={choosePreset}
          onRun={() => execute({ form, ai, meanServiceSeconds })}
          stale={stale}
          replications={replications}
        />

        <Callout tone={outcome.tone} title={outcome.headline}>{outcome.verdict}</Callout>

        <Card title="A simulated day, with and without AI" aside={`${tr("Playback")}: ${PLAYBACK_MS / 1000} s ${tr("per day")}`}>
          <TwinStage
            baseline={representative.baseline}
            assisted={representative.assisted}
            runId={runId}
            autoPlay={motionAllowed && runId > 0}
            restingSecond={restingSecond}
          />
          <p className="cap-note">
            {tr("The animation shows day")} {representative.replication + 1} {tr("of")} {run.summary.reps}: {tr("the one with the median baseline mean answer time. The same calls arrive in both maps; only the AI settings differ.")}{" "}
            <ProvenanceBadge kind="modelled" />
          </p>
        </Card>

        <Card title="Steering KPIs, with and without AI" aside={`${run.summary.reps} ${tr("simulated days")}`}>
          <KpiGrid run={run} value={value} fmt={fmt} />
          <p className="cap-note">
            {tr("Speed tiles are the mean of the simulated days with the 95% interval of that mean. Notifications per duty FTE without AI is the published 2025 actual; with AI it follows from the capacity the simulation frees.")}{" "}
            {tr("With AI,")} {fmt.share(run.summary.assisted.deflectedShare.mean)} {tr("of notifications are resolved without an operator. They are counted apart and are not in the answer-time statistics, so the AI cannot flatter the speed targets by answering trivial calls.")}
          </p>
        </Card>

        <div className="cap-cards">
          <ValueCard run={run} value={value} rate={rate} onRate={setRate} runningCostMillions={runningCostMillions} onRunningCost={setRunningCostMillions} fmt={fmt} />
          <div className="cap-column">
            <CalibrationCard run={run} fmt={fmt} />
            <AssumptionsCard run={run} fmt={fmt} />
          </div>
        </div>

        <Callout tone="warn" title="Where this model is weak">
          <ul className="cap-weak">
            {weaknesses.map((weakness) => <li key={weakness}>{tr(weakness)}</li>)}
            <li>
              {tr("The handling-time reduction and the deflection are hypotheses, not findings: only a shadow pilot on real calls can measure them.")}{" "}
              <ProvenanceBadge kind="unmeasured" />
            </li>
          </ul>
        </Callout>

        <Card title="How to read the numbers">
          <ProvenanceLegend kinds={["published", "modelled", "target", "unmeasured"]} />
        </Card>
      </LabFrame>
    </div>
  );
}
