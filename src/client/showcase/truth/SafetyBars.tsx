import type { BenchmarkResult } from "../../../shared/ministry/truth/benchmark";
import { useI18n } from "../../i18n";
import { Bar, Callout, Card, ProvenanceBadge } from "../core";
import { percent, percentRange } from "./format";

/** Round a rate up to a tidy axis maximum so that small silent-error rates remain visible next to the flag burden. */
const axisMaximum = (largest: number): number => Math.max(0.1, Math.ceil(largest * 20) / 20);

/** The safety trade-off: wrong-and-unflagged (silent) versus correct-but-flagged (burden), on one shared scale per run. */
export function SafetyBars({ result }: { result: BenchmarkResult }) {
  const { tr } = useI18n();
  const groups = result.byCondition;
  const maximum = axisMaximum(Math.max(...groups.flatMap((group) => [group.summary.silentErrorRate.value, group.summary.flagBurden.value])));

  return (
    <Card title="Silent errors versus flag burden" aside={<><ProvenanceBadge kind="measured" /> <ProvenanceBadge kind="modelled" /></>}>
      <Callout tone="bad" title="Silent error">
        {tr("Wrong and not flagged for read-back: the number the design must drive to zero. Flag burden is the price: correct entities the operator reads back anyway.")}
      </Callout>
      <ul className="truth-safety" aria-label={tr("Silent errors and flag burden per channel condition")}>
        {groups.map((group) => {
          const { summary } = group;
          const label = result.conditions.find((condition) => condition.id === group.id)!.label;
          return (
            <li key={group.id}>
              <h4>
                {tr(label)}
                <small>{tr("assumed WER")} {percent(group.meanTargetWer, 1)} · {tr("realised")} {percent(summary.wer.value, 1)}</small>
              </h4>
              <Bar label={tr("Silent errors")} value={summary.silentErrorRate.value} max={maximum} tone="red"
                trailing={percent(summary.silentErrorRate.value, 1)} />
              <Bar label={tr("Flag burden")} value={summary.flagBurden.value} max={maximum} tone="amber"
                trailing={percent(summary.flagBurden.value, 1)} />
              <p className="truth-hint">
                {tr("Silent errors: share of all entities, 95% interval")} {percentRange(summary.silentErrorRate, 1)}.{" "}
                {tr("Flag burden: share of correct entities.")}{" "}
                {tr("Wrong entities caught by read-back")}: {percent(summary.catchRate.value)} ({percentRange(summary.catchRate)}) ·{" "}
                {summary.readbacksPerCall.toFixed(1)} {tr("read-backs per call")}.
              </p>
            </li>
          );
        })}
      </ul>
      <p className="truth-hint">{tr("Both bars share one scale")}: 0–{percent(maximum)}. {tr("Rates and the realised WER are MEASURED; the assumed WER is MODELLED.")}</p>
    </Card>
  );
}
