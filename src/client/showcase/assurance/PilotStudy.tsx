import { useMemo, useState } from "react";
import {
  CROSSOVER_LIMITS, PILOT_HYPOTHESES, achievedPower, detectableEffect, generateCrossover, requiredSampleSize, type DesignKind
} from "../../../shared/ministry/assurance/pilot";
import { useI18n } from "../../i18n";
import { Callout, Card, ProvenanceBadge, Segmented, Slider, Stat } from "../core";
import { pct } from "./format";

const CROSSOVER_SEED = 112;
const CALLS_SEARCH_LIMIT = 40;
const CURVE_MAX_OPERATORS = 60;
const CV_TABLE = [0.25, 0.4, 0.6] as const;

const WIDTH = 440;
const HEIGHT = 200;
const PAD = { left: 40, right: 12, top: 12, bottom: 38 };

function PowerCurve({ points, cohort, required, target }: {
  points: readonly { n: number; power: number }[]; cohort: number; required: number; target: number;
}) {
  const { tr } = useI18n();
  const maxN = points[points.length - 1].n;
  const x = (n: number): number => PAD.left + ((n - 2) / Math.max(1, maxN - 2)) * (WIDTH - PAD.left - PAD.right);
  const y = (power: number): number => PAD.top + (1 - power) * (HEIGHT - PAD.top - PAD.bottom);
  const onChart = required <= maxN;
  const label = `${tr("Power by number of trainee operators. Power reaches")} ${pct(target)} ${tr("at")} ${required} ${tr("operators; a cohort of")} ${cohort} ${tr("has")} ${pct(points.find((point) => point.n === cohort)?.power ?? 0)}.`;
  const ticks = Array.from({ length: Math.floor(maxN / 5) }, (_, index) => (index + 1) * 5);
  return (
    <figure className="asu-figure">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} className="asu-curve" role="img" aria-label={label}>
        <title>{label}</title>
        {[0, 0.5, 1].map((level) => (
          <g key={level}>
            <line className="grid" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(level)} y2={y(level)} />
            <text className="tick" x={PAD.left - 6} y={y(level) + 3} textAnchor="end">{pct(level)}</text>
          </g>
        ))}
        {ticks.map((tick) => <text key={tick} className="tick" x={x(tick)} y={HEIGHT - PAD.bottom + 14} textAnchor="middle">{tick}</text>)}
        <line className="target" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(target)} y2={y(target)} />
        <line className="cohort" x1={x(cohort)} x2={x(cohort)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />
        {onChart && <line className="required" x1={x(required)} x2={x(required)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
        <polyline className="curve" fill="none" points={points.map((point) => `${x(point.n)},${y(point.power)}`).join(" ")} />
        <text className="tick" x={WIDTH / 2} y={HEIGHT - 5} textAnchor="middle">{tr("Trainee operators")}</text>
      </svg>
      <figcaption className="asu-muted">
        <i className="asu-swatch required" /> {tr("needed")} ({required}{onChart ? "" : `, ${tr("beyond the chart")}`}) · <i className="asu-swatch cohort" /> {tr("your cohort")} ({cohort}) · {tr("dashed: target power")}
      </figcaption>
    </figure>
  );
}

export function PilotStudy() {
  const { tr } = useI18n();
  const [design, setDesign] = useState<DesignKind>("paired");
  const [effectPct, setEffectPct] = useState(Math.round(PILOT_HYPOTHESES.handlingTimeReduction * 100));
  const [cv, setCv] = useState(0.4);
  const [icc, setIcc] = useState(0.25);
  const [calls, setCalls] = useState(8);
  const [powerPct, setPowerPct] = useState(80);
  const [cohort, setCohort] = useState(10);

  const effect = effectPct / 100;
  const options = useMemo(() => ({ cv, power: powerPct / 100, design, icc, callsPerOperator: calls }) as const, [cv, powerPct, design, icc, calls]);
  const sample = useMemo(() => requiredSampleSize({ ...options, effect }), [options, effect]);
  const detectable = useMemo(() => detectableEffect(cohort, options), [cohort, options]);
  const powerAtCohort = useMemo(() => achievedPower(cohort, { effect, cv, design, icc, callsPerOperator: calls }), [cohort, effect, cv, design, icc, calls]);
  const callsToFit = useMemo(() => {
    for (let candidate = calls; candidate <= CALLS_SEARCH_LIMIT; candidate += 1) {
      if (requiredSampleSize({ ...options, effect, callsPerOperator: candidate }).n <= cohort) return candidate;
    }
    return null;
  }, [options, effect, calls, cohort]);
  const curve = useMemo(() => {
    const maxN = Math.min(CURVE_MAX_OPERATORS, Math.max(20, sample.n + 6, cohort + 4));
    return Array.from({ length: maxN - 1 }, (_, index) => {
      const n = index + 2;
      return { n, power: achievedPower(n, { effect, cv, design, icc, callsPerOperator: calls }) };
    });
  }, [sample.n, cohort, effect, cv, design, icc, calls]);
  const sensitivity = useMemo(() => CV_TABLE.map((value) => ({
    cv: value,
    paired: requiredSampleSize({ ...options, effect, cv: value, design: "paired" }),
    independent: requiredSampleSize({ ...options, effect, cv: value, design: "independent" })
  })), [options, effect]);
  const schedule = useMemo(() => generateCrossover({ operators: cohort, callsPerCondition: calls, seed: CROSSOVER_SEED }), [cohort, calls]);

  const feasible = sample.n <= cohort;
  const perArm = design === "independent";
  const scriptSlots = schedule.scripts.filter((script) => script.set === "X");

  return (
    <>
      <Card title="How many trainee-operator calls do we need?" aside={<ProvenanceBadge kind="modelled" />} className="asu-study">
        <p className="asu-lead">
          {tr("How many trainee-operator calls do we need to detect a")} <b>{effectPct}%</b> {tr("handling-time reduction?")}
        </p>
        <div className="asu-calc">
          <div className="asu-controls">
            <Segmented<DesignKind> label="Design" value={design} onChange={setDesign} options={[
              { value: "paired", label: "Crossover", hint: "Each trainee handles scripted calls with and without the assistant: their own control." },
              { value: "independent", label: "Parallel groups", hint: "Different trainees in each arm: operator differences stay in the comparison." }
            ]} />
            <Slider label="Reduction to detect" value={effectPct} min={5} max={30} unit="%" provenance="target" onChange={setEffectPct}
              hint="The case-study hypothesis (scope.md): 15% shorter handling. A hypothesis to test, never a result." />
            <Slider label="Handling-time variability (cv)" value={cv} min={0.2} max={0.8} step={0.05} provenance="modelled" onChange={setCv}
              format={(value) => value.toFixed(2)} hint="Standard deviation divided by the mean of one scripted call. The first session measures it." />
            <Slider label="Operator effect (ICC)" value={icc} min={0} max={0.6} step={0.05} provenance="modelled" onChange={setIcc}
              format={(value) => value.toFixed(2)} hint="Share of handling-time variance that lies between operators. Operators differ, which is what a crossover exploits." />
            <Slider label="Calls per trainee and condition" value={calls} min={CROSSOVER_LIMITS.minCalls} max={CROSSOVER_LIMITS.maxCalls} provenance="target" onChange={setCalls} />
            <Slider label="Trainee cohort" value={cohort} min={CROSSOVER_LIMITS.minOperators} max={CROSSOVER_LIMITS.maxOperators} provenance="target" onChange={setCohort} />
            <Slider label="Power" value={powerPct} min={70} max={95} step={5} unit="%" provenance="target" onChange={setPowerPct}
              hint="Two-sided significance level 0.05." />
          </div>

          <div className="asu-answer" role="status" aria-live="polite">
            <p className="asu-answer-line">
              {perArm
                ? <><b>{sample.n} {tr("trainees in each of two groups")}</b> ({2 * sample.n} {tr("in all")}), {tr("each handling")} <b>{calls} {tr("scripted calls")}</b>: <b className="asu-total">{sample.totalCalls} {tr("calls")}</b>.</>
                : <><b>{sample.n} {tr("trainee operators")}</b>, {tr("each handling")} <b>{calls} {tr("scripted calls with and")} {calls} {tr("without")}</b> {tr("the assistant")}: <b className="asu-total">{sample.totalCalls} {tr("calls")}</b> {tr("in all")}.</>}
            </p>
            <div className="k-grid stats">
              <Stat label={perArm ? "Trainees per group" : "Trainee operators needed"} value={sample.n} tone={feasible ? "good" : "warn"} provenance="modelled" sub={`${tr("with a cohort of")} ${cohort}`} />
              <Stat label="Scripted calls in all" value={sample.totalCalls} provenance="modelled" sub={`${sample.callsPerCondition} ${tr("per condition")}`} />
              <Stat label="Detectable with your cohort" value={detectable >= 1 ? "not reachable" : pct(detectable, 1)} tone={detectable <= effect ? "good" : "warn"} provenance="modelled"
                sub={`${tr("smallest reduction at")} ${powerPct}% ${tr("power")}`} />
              <Stat label={`Power for ${effectPct}% with your cohort`} value={pct(powerAtCohort)} tone={powerAtCohort >= powerPct / 100 ? "good" : "warn"} provenance="modelled"
                sub={`${tr("target")} ${powerPct}%`} />
            </div>
            <Callout tone={feasible ? "good" : "warn"} title={feasible ? "The cohort is large enough" : "The cohort is too small for this reduction"}>
              {feasible
                ? <>{tr("A cohort of")} {cohort} {tr("covers the")} {sample.n} {tr("needed. The design effect is")} {sample.designEffect.toFixed(2)}; {tr("standardised effect d")} = {sample.standardisedEffect.toFixed(2)}.</>
                : callsToFit === null
                  ? <>{tr("Even")} {CALLS_SEARCH_LIMIT} {tr("calls per trainee do not reach")} {effectPct}% {tr("with")} {cohort} {tr("trainees: between-call noise is small next to the operator effect, so recruit more trainees or accept a larger detectable reduction.")}</>
                  : <>{tr("With")} {cohort} {tr("trainees, each needs")} <b>{callsToFit} {tr("calls per condition")}</b> {tr("to detect")} {effectPct}%. {tr("Or accept that this cohort detects only")} {detectable >= 1 ? "n/a" : pct(detectable, 1)} {tr("or more.")}</>}
            </Callout>
            <PowerCurve points={curve} cohort={cohort} required={sample.n} target={powerPct / 100} />
          </div>
        </div>

        <div className="asu-scroll">
          <table className="k-table asu-table asu-sensitivity">
            <caption className="asu-sr">{tr("Operators and calls needed for three levels of handling-time variability")}</caption>
            <thead>
              <tr><th scope="col">{tr("Variability (cv)")}</th><th scope="col">{tr("Crossover: operators")}</th><th scope="col">{tr("Crossover: calls")}</th><th scope="col">{tr("Parallel: per group")}</th><th scope="col">{tr("Parallel: calls")}</th></tr>
            </thead>
            <tbody>
              {sensitivity.map((row) => (
                <tr key={row.cv}>
                  <td>{row.cv.toFixed(2)}</td><td>{row.paired.n}</td><td>{row.paired.totalCalls}</td><td>{row.independent.n}</td><td>{row.independent.totalCalls}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="asu-muted">
          {tr("Normal approximation with Student-t critical values at the degrees of freedom the analysis would really have, and a design effect for clustering by operator. Conservative: the standard deviation is assumed not to shrink with the mean. cv and ICC are assumptions to replace with training-room data.")}
        </p>
      </Card>

      <Card title="Training-room crossover schedule" aside={<ProvenanceBadge kind="measured" />} className="asu-schedule">
        <Callout tone="info" title="The training room is the first place real humans can be measured without real calls">
          {tr("Trainee operators handle scripted role-play calls with and without the assistant, so handling time, SUS, NASA-TLX and override behaviour get a real baseline before any real caller is involved. It needs no live data, no ERICA connection and no Gate B approval.")}
        </Callout>
        <div className="asu-scroll">
          <table className="k-table asu-table asu-crossover">
            <caption className="asu-sr">{tr("Counterbalanced crossover schedule: condition, script set and call order per trainee and session")}</caption>
            <thead><tr><th scope="col">{tr("Trainee")}</th><th scope="col">{tr("Sequence")}</th><th scope="col">{tr("Session 1")}</th><th scope="col">{tr("Session 2")}</th></tr></thead>
            <tbody>
              {schedule.rows.map((row) => (
                <tr key={row.operator}>
                  <th scope="row" className="k-mono">{row.operator}</th>
                  <td className="k-mono">{row.sequence}</td>
                  {row.sessions.map((session) => (
                    <td key={session.session}>
                      <span className={`asu-chip ${session.condition === "assisted" ? "asu-chip-pass" : "asu-chip-na"}`}>{tr(session.condition === "assisted" ? "ASSISTED" : "UNASSISTED")}</span>
                      <span className="asu-order">{session.scripts.map((script) => `${script.set}${script.slot}`).join(" ")}</span>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="asu-balance" aria-label={tr("Balance checks")}>
          <li><b>{tr("Trainees per sequence")}</b> {Object.entries(schedule.balance.sequenceCounts).map(([id, count]) => `${id} ${count}`).join(" · ")}</li>
          <li><b>{tr("Assisted first / unassisted first")}</b> {schedule.balance.assistedFirst} / {schedule.balance.unassistedFirst}</li>
          <li><b>{tr("Each script, assisted versus unassisted: largest gap")}</b> {schedule.balance.scriptConditionSpread}</li>
          <li><b>{tr("Each script, most versus least used position: largest gap")}</b> {schedule.balance.positionSpread}</li>
        </ul>
        <details className="asu-scripts">
          <summary>{tr("Role-play scripts (set X is matched to set Y slot by slot)")}</summary>
          <ol>
            {scriptSlots.map((script) => <li key={script.id}>{`${script.set}${script.slot} / Y${script.slot}`}: {tr(script.label)}</li>)}
          </ol>
        </details>
        <p className="asu-muted">
          {tr("Four sequences balance condition order and which matched script set is used with the assistant; call order within a session follows a Latin square, so no script always comes first. With an odd cohort one sequence has one trainee fewer; the gaps above show it.")}
        </p>
      </Card>
    </>
  );
}
