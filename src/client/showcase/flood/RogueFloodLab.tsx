import { useMemo, useState } from "react";
import type { PresetId } from "../../../shared/ministry/flood/ladder";
import { defaultStudySettings, runStudy, type Study } from "../../../shared/ministry/flood/study";
import { useI18n } from "../../i18n";
import { Callout, LabFrame, ProvenanceLegend } from "../core";
import { createFormat } from "../capacity/format";
import { Controls } from "./Controls";
import { CostCard } from "./CostCard";
import { EvidenceCards } from "./EvidenceCards";
import { LadderCard } from "./LadderCard";
import { LimitsCard } from "./LimitsCard";
import { MatrixCard } from "./MatrixCard";
import { SensitivityCard } from "./SensitivityCard";
import { TimelineCard } from "./TimelineCard";
import { rogueFloodMeta } from "./meta";
import { describeOutcome } from "./outcome";
import { defaultInputs, settingsFromInputs, type LabInputs } from "./state";
import "./flood.css";

export interface RogueFloodLabProps {
  /** Simulated days per rung. Six on screen; tests use fewer for speed. */
  replications?: number;
  initialPreset?: PresetId;
}

/** The rung the lab opens on: the campaign lane, where the benefit and the price are both visible. */
const OPENING_RUNG = 3;

/**
 * The rogue flood: thousands of fake calls, many of them impossible to place on a map, fired at the six-centre network under a
 * ladder of defences, with what each defence costs the callers it catches, what the real software does with a fake call, and
 * what the real application did under a flood. Every number says where it comes from.
 */
export function RogueFloodLab({ replications = defaultStudySettings.reps, initialPreset }: RogueFloodLabProps) {
  const { t, tr, locale } = useI18n();
  const fmt = useMemo(() => createFormat(locale), [locale]);
  const [inputs, setInputs] = useState<LabInputs>({ ...defaultInputs, ...(initialPreset ? { presetId: initialPreset } : {}) });
  const [fired, setFired] = useState<LabInputs>(inputs);
  const [study, setStudy] = useState<Study>(() => runStudy(settingsFromInputs(inputs, replications)));
  const [selected, setSelected] = useState(OPENING_RUNG);
  const [running, setRunning] = useState(false);
  const stale = JSON.stringify(inputs) !== JSON.stringify(fired);

  const fire = (next: LabInputs) => {
    setRunning(true);
    // Let the button repaint first: a day of simulation takes a fraction of a second.
    setTimeout(() => {
      setStudy(runStudy(settingsFromInputs(next, replications)));
      setFired(next);
      setRunning(false);
    }, 20);
  };

  const change = (next: LabInputs) => {
    setInputs(next);
    if (next.presetId !== inputs.presetId) fire(next);
  };

  const outcome = describeOutcome(study, selected, fmt, { t, tr });
  const settings = study.settings;

  return (
    <div data-lab="rogue-flood" className="fl-root">
      <LabFrame eyebrow="Resilience under attack" title="The rogue flood" subtitle={rogueFloodMeta.tagline}>
        <div className="fl-stack">
          <Controls inputs={inputs} onInputs={change} onRun={() => fire(inputs)} stale={stale} running={running} />

          <Callout tone={outcome.tone} title={outcome.headline}>
            <p>{outcome.verdict}</p>
            <p>{outcome.price}</p>
          </Callout>

          <LadderCard study={study} selected={selected} onSelect={setSelected} fmt={fmt} />
          <TimelineCard study={study} selected={selected} fmt={fmt} />
          <CostCard study={study} selected={selected} fmt={fmt} />
          <MatrixCard settings={{ ...settings, reps: 3 }} fmt={fmt} />
          <SensitivityCard settings={{ ...settings, reps: 3 }} rungId={study.rungs[selected].rung.id} fmt={fmt} />
          <EvidenceCards fmt={fmt} />
          <LimitsCard settings={settings} />

          <section aria-label={tr("How to read the numbers")}>
            <h3>{tr("How to read the numbers")}</h3>
            <ProvenanceLegend kinds={["measured", "modelled", "published", "unmeasured"]} />
          </section>
        </div>
      </LabFrame>
    </div>
  );
}
