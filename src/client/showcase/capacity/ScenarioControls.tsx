import { centres } from "../../../shared/ministry/core/baseline";
import { centreIds, type AiParams } from "../../../shared/ministry/capacity/queue-sim";
import { describeForm, presets, type ScenarioForm, type ScenarioPreset } from "../../../shared/ministry/capacity/presets";
import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge, Slider } from "../core";
import "./capacity.css";

const hourLabel = (hour: number): string => `${String(hour).padStart(2, "0")}:00`;

interface ScenarioControlsProps {
  form: ScenarioForm;
  onForm(form: ScenarioForm): void;
  ai: AiParams;
  onAi(ai: AiParams): void;
  meanServiceSeconds: number;
  onMeanService(value: number): void;
  presetId: ScenarioPreset["id"] | null;
  onPreset(preset: ScenarioPreset): void;
  onRun(): void;
  stale: boolean;
  replications: number;
}

/** Presets, the stress and AI controls, and the Run button. Changing a control marks the results stale until Run. */
export function ScenarioControls({
  form, onForm, ai, onAi, meanServiceSeconds, onMeanService, presetId, onPreset, onRun, stale, replications
}: ScenarioControlsProps) {
  const { tr } = useI18n();
  const selected = presets.find((preset) => preset.id === presetId);
  const setForm = (patch: Partial<ScenarioForm>) => onForm({ ...form, ...patch });
  const setAi = (patch: Partial<AiParams>) => onAi({ ...ai, ...patch });

  return (
    <Card title="Scenario" aside="The roster stays at a normal day's plan">
      <div className="cap-presets" role="group" aria-label={tr("Scenario presets")}>
        {presets.map((preset) => (
          <button key={preset.id} type="button" className="cap-preset" aria-pressed={preset.id === presetId} onClick={() => onPreset(preset)}>
            {tr(preset.label)}
          </button>
        ))}
      </div>
      <p className="cap-preset-note">
        {selected ? (
          <>
            <b>{tr(selected.summary)}</b> <span>{tr(selected.basis)}</span>{" "}
            {selected.source && <a href={selected.source.url} target="_blank" rel="noreferrer">{selected.source.label}</a>}{" "}
            <ProvenanceBadge kind="modelled" />
          </>
        ) : (
          <span>{tr("Custom scenario:")} {describeForm(form)}</span>
        )}
      </p>

      <div className="cap-controls">
        <fieldset className="cap-fieldset">
          <legend>{tr("Staffing and handling")}</legend>
          <Slider id="cap-sick" label="Sick leave" value={form.sickLeavePercent} min={0} max={30} step={1} unit="%"
            onChange={(value) => setForm({ sickLeavePercent: value })} hint="Share of planned seats empty all day." />
          <Slider id="cap-handling" label="Mean handling time" value={meanServiceSeconds} min={240} max={420} step={10} unit=" s"
            onChange={onMeanService} provenance="unmeasured"
            hint="Case-study assumption, not published. Changing it refits the model." />
        </fieldset>

        <fieldset className="cap-fieldset">
          <legend>{tr("Surge or storm")}</legend>
          <Slider id="cap-surge" label="Surge multiplier" value={form.surgeMultiplier} min={1} max={4} step={0.05}
            onChange={(value) => setForm({ surgeMultiplier: value })} format={(value) => (value <= 1 ? tr("none") : `×${value.toFixed(2)}`)} />
          <Slider id="cap-surge-start" label="Surge starts" value={form.surgeStartHour} min={0} max={23} step={1}
            onChange={(value) => setForm({ surgeStartHour: value })} format={hourLabel} />
          <Slider id="cap-surge-duration" label="Surge lasts" value={form.surgeDurationHours} min={1} max={24} step={1} unit=" h"
            onChange={(value) => setForm({ surgeDurationHours: value })} />
          <label className="cap-field">
            <span>{tr("Surge focus")}</span>
            <select
              value={form.surgeFocus}
              onChange={(event) => setForm({ surgeFocus: centreIds.find((id) => id === event.target.value) ?? "network" })}
            >
              <option value="network">{tr("Whole network")}</option>
              {centres.map((centre) => <option key={centre.id} value={centre.id}>{centre.name}</option>)}
            </select>
          </label>
        </fieldset>

        <fieldset className="cap-fieldset">
          <legend>{tr("Call spike")}</legend>
          <Slider id="cap-burst" label="Extra calls" value={form.burstExtraCalls} min={0} max={800} step={10}
            onChange={(value) => setForm({ burstExtraCalls: value })} format={(value) => (value === 0 ? tr("none") : `+${value}`)} />
          <Slider id="cap-burst-window" label="Arriving within" value={form.burstWithinMinutes} min={1} max={30} step={1} unit=" min"
            onChange={(value) => setForm({ burstWithinMinutes: value })} />
          <Slider id="cap-burst-start" label="Spike at" value={form.burstStartHour} min={0} max={23} step={1}
            onChange={(value) => setForm({ burstStartHour: value })} format={hourLabel} />
        </fieldset>

        <fieldset className="cap-fieldset">
          <legend>{tr("AI assist")}</legend>
          <Slider id="cap-reduction" label="Handling-time reduction" value={Math.round(ai.handlingReduction * 100)} min={0} max={40} step={1} unit="%"
            onChange={(value) => setAi({ handlingReduction: value / 100 })} provenance="modelled"
            hint="Case-study target; the pilot must measure it." />
          <Slider id="cap-deflection" label="Non-belonging calls resolved without an operator" value={Math.round(ai.nonBelongingDeflection * 100)} min={0} max={60} step={1} unit="%"
            onChange={(value) => setAi({ nonBelongingDeflection: value / 100 })} provenance="modelled"
            hint="Share of the 19% of notifications that do not belong to 112." />
          <Slider id="cap-availability" label="AI availability" value={Math.round(ai.aiAvailability * 100)} min={50} max={100} step={1} unit="%"
            onChange={(value) => setAi({ aiAvailability: value / 100 })} provenance="modelled"
            hint="Chance the assistant is up for a call; when it is down, humans work as today." />
        </fieldset>
      </div>

      <div className="cap-run">
        <button type="button" className="cap-btn cap-btn-primary" onClick={onRun}>{tr("Run simulation")}</button>
        <span role="status" className={stale ? "cap-stale" : "cap-fresh"}>
          {stale
            ? tr("Settings changed since the last run. Run again to update.")
            : `${tr("Results are current:")} ${replications} ${tr("simulated days, each with and without AI.")}`}
        </span>
      </div>
    </Card>
  );
}
