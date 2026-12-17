import { presetById, presets } from "../../../shared/ministry/flood/ladder";
import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge, Slider, SourceList, Toggle } from "../core";
import type { Format } from "../capacity/format";
import { describeBasis } from "./basis";
import type { LabInputs } from "./state";

interface ControlsProps {
  inputs: LabInputs;
  onInputs(next: LabInputs): void;
  onRun(): void;
  stale: boolean;
  running: boolean;
  /** Simulated days done of the days asked for, while a study runs. */
  progress: { done: number; of: number } | null;
  fmt: Format;
}

const percent = (value: number): string => `${Math.round(value * 100)}\u00a0%`;

/** Which flood, how big, how hard to place on a map, and the few assumptions the answer leans on most. */
export function Controls({ inputs, onInputs, onRun, stale, running, progress, fmt }: ControlsProps) {
  const { t, tr, locale } = useI18n();
  const preset = presetById(inputs.presetId);
  const set = (change: Partial<LabInputs>) => onInputs({ ...inputs, ...change });
  const fraction = (value: number): string => `${(value * 100).toLocaleString(locale, { maximumFractionDigits: 1 })}\u00a0%`;
  return (
    <Card title="Choose the flood" aside={<ProvenanceBadge kind="modelled" />}>
      <ul className="fl-presets" aria-label={tr("Attacks")}>
        {presets.map((item) => (
          <li key={item.id}>
            <button type="button" className="fl-preset" aria-pressed={item.id === inputs.presetId} onClick={() => set({ presetId: item.id })}>
              <strong>{tr(item.label)}</strong>
              <span>{tr(item.summary)}</span>
            </button>
          </li>
        ))}
      </ul>
      <p className="fl-note">{describeBasis(preset.basis, { t, tr }, fmt)}</p>
      {preset.source && <SourceList sources={[preset.source]} />}

      <div className="fl-controls">
        <Slider label="Flood size" value={inputs.intensity} min={0.25} max={3} step={0.25} format={(value) => `×${value}`}
          hint="multiplies every wave of the attack" provenance="modelled" onChange={(intensity) => set({ intensity })} />
        <Slider label="What a fake call costs an operator" value={inputs.operatorTime} min={0.5} max={2} step={0.25} format={(value) => `×${value}`}
          hint="assumed, and the answer hangs on it most: it scales the seconds of every fake call, flagged or not" provenance="modelled"
          onChange={(operatorTime) => set({ operatorTime })} />
        <div>
          <Toggle label="Set the share of fake calls that cannot be placed on a map" checked={inputs.setNoPosition}
            hint="otherwise each attack uses its own" onChange={(setNoPosition) => set({ setNoPosition })} />
          <Slider label="Fake calls with no usable position" value={inputs.noPositionShare} min={0} max={1} step={0.05}
            format={(value) => (inputs.setNoPosition ? percent(value) : tr("each attack's own"))} disabled={!inputs.setNoPosition}
            provenance="modelled" onChange={(noPositionShare) => set({ noPositionShare })} />
        </div>
        <div>
          <Toggle label="Set the share of the flood that hides from the detector" checked={inputs.setEvasion}
            hint="rotating numbers, other carriers" onChange={(setEvasion) => set({ setEvasion })} />
          <Slider label="Calls that evade the signature" value={inputs.evasion} min={0} max={0.9} step={0.05}
            format={(value) => (inputs.setEvasion ? percent(value) : tr("each attack's own"))} disabled={!inputs.setEvasion}
            provenance="modelled" onChange={(evasion) => set({ evasion })} />
        </div>
        <Slider label="Genuine calls with no usable position" value={inputs.genuineNoPosition} min={0.01} max={0.2} step={0.01} format={percent}
          hint="not published; decides what a located-first lane costs" provenance="modelled"
          onChange={(genuineNoPosition) => set({ genuineNoPosition })} />
        <Slider label="Genuine callers who share the campaign's origin" value={inputs.sharedOrigin} min={0} max={0.1} step={0.0025} format={fraction}
          hint="a guess; decides who a campaign lane or a block catches by mistake" provenance="modelled"
          onChange={(sharedOrigin) => set({ sharedOrigin })} />
        <Slider label="Slow lane's guaranteed share of service" value={inputs.laneShare} min={0.02} max={0.4} step={0.02} format={percent}
          hint="the price of a lane, paid by everybody else" provenance="modelled" onChange={(laneShare) => set({ laneShare })} />
        <Slider label="Supervisor approves a lane in" value={inputs.approvalMinutes} min={1} max={15} step={1} format={(value) => `${value} min`}
          provenance="modelled" onChange={(approvalMinutes) => set({ approvalMinutes })} />
        <Toggle label="The AI plane is up" checked={inputs.aiPlaneUp} hint="switch off to fail it during the attack" onChange={(aiPlaneUp) => set({ aiPlaneUp })} />
        <Toggle label="Adaptive attacker" checked={inputs.adaptiveRotation} hint="rotates half of subsequent calls to new origins once a campaign is laned or blocked" onChange={(adaptiveRotation) => set({ adaptiveRotation })} />
      </div>

      <div className="fl-actions">
        <button type="button" className="fl-btn fl-btn-primary" onClick={onRun} disabled={running}>
          {running ? tr("Running…") : tr("Fire the flood")}
        </button>
        {running && progress && (
          <span className="fl-stale" role="status">{t("Simulated day {done} of {of}", { done: Math.min(progress.done + 1, progress.of), of: progress.of })}</span>
        )}
        {stale && !running && <span className="fl-stale" role="status">{tr("The settings changed: fire the flood again to see them.")}</span>}
      </div>
    </Card>
  );
}
