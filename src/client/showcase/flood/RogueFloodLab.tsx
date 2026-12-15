import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { PresetId } from "../../../shared/ministry/flood/ladder";
import { defaultStudySettings, studySteps, type Study } from "../../../shared/ministry/flood/study";
import { useI18n } from "../../i18n";
import { Callout, LabFrame, ProvenanceBadge, ProvenanceLegend } from "../core";
import { createFormat, type Format } from "../capacity/format";
import { Controls } from "./Controls";
import { CostCard } from "./CostCard";
import { EvidenceCards, evidenceMeaning } from "./EvidenceCards";
import { Glossary } from "./Glossary";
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
  const [fired, setFired] = useState<LabInputs | null>(null);
  const [study, setStudy] = useState<Study | null>(null);
  const [selected, setSelected] = useState(OPENING_RUNG);
  const [progress, setProgress] = useState<{ done: number; of: number } | null>({ done: 0, of: replications });
  const running = progress !== null;
  const stale = fired !== null && JSON.stringify(inputs) !== JSON.stringify(fired);
  // A study that is superseded, or whose screen has gone, stops at its next day.
  const latest = useRef(0);

  const fire = useCallback((next: LabInputs) => {
    const mine = latest.current + 1;
    latest.current = mine;
    const steps = studySteps(settingsFromInputs(next, replications));
    setProgress({ done: 0, of: replications });
    // One simulated day at a time, with the browser free to repaint between them.
    const advance = () => {
      if (mine !== latest.current) return;
      const step = steps.next();
      if (step.done) {
        setStudy(step.value);
        setFired(next);
        setProgress(null);
        return;
      }
      setProgress(step.value);
      setTimeout(advance, 0);
    };
    setTimeout(advance, 20);
  }, [replications]);

  useEffect(() => {
    fire(inputs);
    return () => { latest.current += 1; };
    // The first study is fired once, on the settings the lab opened with; a later one is fired by a control.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const change = (next: LabInputs) => {
    setInputs(next);
    if (next.presetId !== inputs.presetId) fire(next);
  };

  return (
    <div data-lab="rogue-flood" className="fl-root">
      <LabFrame eyebrow="Resilience under attack" title="The rogue flood" subtitle={rogueFloodMeta.tagline}>
        <div className="fl-stack">
          <p className="fl-lede">
            {tr("A flood of fake calls does not have to fool anyone: it only has to keep the operators busy while the people who really need help wait. This lab fires six kinds of flood, many of them from lines that cannot be placed on a map, at a model of the Finnish emergency response centres. It asks who still gets through, what each defence costs the callers it catches, and what no defence can promise. The defences are a ladder of steps, called rungs, each including the steps below it: more staff called in, an assistant that flags doubtful calls, a slower queue for calls that look alike, a slower queue for calls that cannot be placed, and a block at the telephone carrier.")}
          </p>
          {study && <OutcomeCallout study={study} selected={selected} fmt={fmt} />}
          {study && <Glossary />}
          <Controls inputs={inputs} onInputs={change} onRun={() => fire(inputs)} stale={stale} running={running} progress={progress} fmt={fmt} />

          {study ? (
            <>
              <LadderCard study={study} selected={selected} onSelect={setSelected} fmt={fmt} />
              <TimelineCard study={study} selected={selected} fmt={fmt} />
              <CostCard study={study} selected={selected} fmt={fmt} />
              <MatrixCard settings={study.settings} fmt={fmt} />
              <SensitivityCard settings={study.settings} rungId={study.rungs[selected].rung.id} fmt={fmt} />
              <EvidenceCards fmt={fmt} />
              <LimitsCard settings={study.settings} />
            </>
          ) : (
            <p className="fl-note" role="status">{t("Running the flood: simulated day {done} of {of}", { done: Math.min((progress?.done ?? 0) + 1, replications), of: replications })}</p>
          )}

          <section aria-label={tr("How to read the numbers")}>
            <h3>{tr("How to read the numbers")}</h3>
            <ProvenanceLegend kinds={["measured", "modelled", "published", "unmeasured"]} meanings={{ measured: evidenceMeaning }} />
          </section>
        </div>
      </LabFrame>
    </div>
  );
}

/** The answer first: what the flood does with no extra defence, what the chosen rung does about it, and what that rung costs. */
function OutcomeCallout({ study, selected, fmt }: { study: Study; selected: number; fmt: Format }) {
  const { t, tr } = useI18n();
  const outcome = describeOutcome(study, selected, fmt, { t, tr });
  return (
    <Callout tone={outcome.tone} title={outcome.headline}>
      <p>{outcome.verdict}</p>
      <p>{outcome.price}</p>
      <p>{t("The answer hangs mostly on three things nobody has measured: what a fake call costs an operator, how many of a campaign's calls evade its signature, and how long a flagged call takes. The ranking below says by how much.")}</p>
      <p className="fl-outcome-badge">
        <ProvenanceBadge kind="modelled" />
        <span>{tr("A model of the flood, on the assumptions listed below; read it with the rung you chose in the ladder.")}</span>
      </p>
    </Callout>
  );
}
