import { useState } from "react";
import { languages } from "../../../shared/ministry/core/languages";
import type { BenchmarkResult, Summary } from "../../../shared/ministry/truth/benchmark";
import type { ChannelId } from "../../../shared/ministry/truth/channel";
import { entityKinds, entityKindLabels, type CorpusLang } from "../../../shared/ministry/truth/types";
import { useI18n } from "../../i18n";
import { Bar, Card, ProvenanceBadge } from "../core";
import { percent, percentRange, percentWithRange } from "./format";

type Selection = { lang: CorpusLang | "all"; condition: ChannelId | "all" };

const stops: readonly { at: number; rgb: readonly [number, number, number] }[] = [
  { at: 0.4, rgb: [255, 107, 111] },
  { at: 0.7, rgb: [255, 186, 99] },
  { at: 1, rgb: [103, 227, 190] }
];

/** Red below 40% accuracy, amber around 70%, mint at 100%. */
const accuracyColour = (accuracy: number): string => {
  const clamped = Math.min(1, Math.max(stops[0].at, accuracy));
  const upper = stops.findIndex((stop) => stop.at >= clamped);
  const high = stops[Math.max(1, upper)];
  const low = stops[Math.max(1, upper) - 1];
  const share = (clamped - low.at) / (high.at - low.at);
  return low.rgb.map((channel, index) => Math.round(channel + (high.rgb[index] - channel) * share)).join(", ");
};

const languageName = (lang: CorpusLang | "all"): string => (lang === "all" ? "All languages" : languages[lang].englishName);

const lookup = (result: BenchmarkResult, selection: Selection): { summary: Summary; targetWer: number } => {
  const { lang, condition } = selection;
  if (lang !== "all" && condition !== "all") {
    const cell = result.cells.find((entry) => entry.lang === lang && entry.condition === condition)!;
    return { summary: cell.summary, targetWer: cell.targetWer };
  }
  if (lang !== "all") {
    const group = result.byLanguage.find((entry) => entry.id === lang)!;
    return { summary: group.summary, targetWer: group.meanTargetWer };
  }
  if (condition !== "all") {
    const group = result.byCondition.find((entry) => entry.id === condition)!;
    return { summary: group.summary, targetWer: group.meanTargetWer };
  }
  return { summary: result.overall.summary, targetWer: result.overall.meanTargetWer };
};

/** Language × condition heat-grid of critical-entity accuracy. Interval details follow hover and keyboard focus. */
export function HeatGrid({ result }: { result: BenchmarkResult }) {
  const { tr } = useI18n();
  const [selection, setSelection] = useState<Selection>({ lang: "all", condition: "all" });
  const conditionLabel = (id: ChannelId | "all") =>
    id === "all" ? "All conditions" : result.conditions.find((condition) => condition.id === id)!.label;
  const rows: (CorpusLang | "all")[] = [...result.languages, "all"];
  const columns: (ChannelId | "all")[] = [...result.conditions.map((condition) => condition.id), "all"];
  const active = lookup(result, selection);

  return (
    <Card title="Critical-entity accuracy" aside={<><ProvenanceBadge kind="measured" /> <ProvenanceBadge kind="modelled" /></>} className="truth-heat-card">
      <div className="truth-scroll">
        <table className="truth-heat">
          <caption className="truth-sr">
            {tr("Critical-entity accuracy by language and channel condition. Hover or focus a cell to see its confidence interval.")}
          </caption>
          <thead>
            <tr>
              <th scope="col">{tr("Language")}</th>
              {columns.map((condition) => {
                const target = lookup(result, { lang: "all", condition }).targetWer;
                return (
                  <th scope="col" key={condition}>
                    {tr(conditionLabel(condition))}
                    <small>{tr("assumed WER")} {percent(target, 1)}</small>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((lang) => (
              <tr key={lang}>
                <th scope="row">{tr(languageName(lang))}</th>
                {columns.map((condition) => {
                  const { summary } = lookup(result, { lang, condition });
                  const accuracy = summary.accuracy;
                  const label = `${tr(languageName(lang))}, ${tr(conditionLabel(condition))}: ${tr("entity accuracy")} ${percent(accuracy.value)}, ` +
                    `${tr("95% interval")} ${percentRange(accuracy)}, ${summary.entities} ${tr("entities")}`;
                  const colour = accuracyColour(accuracy.value);
                  const isActive = selection.lang === lang && selection.condition === condition;
                  return (
                    <td key={condition}>
                      <button type="button" className={`truth-heat-cell${isActive ? " is-active" : ""}`}
                        style={{ background: `rgba(${colour}, 0.34)`, borderLeftColor: `rgb(${colour})` }}
                        aria-label={label} title={label} aria-pressed={isActive}
                        onMouseEnter={() => setSelection({ lang, condition })}
                        onFocus={() => setSelection({ lang, condition })}
                        onClick={() => setSelection({ lang, condition })}>
                        {percent(accuracy.value)}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="truth-detail" role="status" aria-live="polite">
        <h4>{tr(languageName(selection.lang))} · {tr(conditionLabel(selection.condition))}</h4>
        <dl>
          <div><dt>{tr("Entity accuracy")}</dt><dd>{percentWithRange(active.summary.accuracy)}</dd></div>
          <div><dt>{tr("Realised WER")}</dt><dd>{percentWithRange(active.summary.wer, 1)} <small>{tr("assumed")} {percent(active.targetWer, 1)}</small></dd></div>
          <div><dt>{tr("Silent errors")}</dt><dd>{percentWithRange(active.summary.silentErrorRate, 1)}</dd></div>
          <div><dt>{tr("Flag burden")}</dt><dd>{percentWithRange(active.summary.flagBurden)}</dd></div>
        </dl>
        {entityKinds.map((kind) => {
          const stats = active.summary.byKind[kind];
          return (
            <Bar key={kind} label={tr(entityKindLabels[kind])} value={stats.accuracy.value} max={1}
              tone={stats.accuracy.value >= 0.8 ? "mint" : stats.accuracy.value >= 0.6 ? "amber" : "red"}
              trailing={percentWithRange(stats.accuracy)} />
          );
        })}
        <p className="truth-hint">
          {tr("Accuracy and realised WER are MEASURED on the synthetic corpus; the assumed WER is a MODELLED assumption. Intervals are 95% Wilson intervals over the entities scored; they are wide when few calls are run.")}
        </p>
      </div>
      <details className="truth-table-fallback">
        <summary>{tr("Show every number as a table")}</summary>
        <div className="truth-scroll">
          <table className="k-table">
            <thead>
              <tr>
                <th scope="col">{tr("Language")}</th><th scope="col">{tr("Condition")}</th><th scope="col">{tr("Assumed WER")}</th>
                <th scope="col">{tr("Realised WER (95% interval)")}</th><th scope="col">{tr("Entity accuracy (95% interval)")}</th>
                <th scope="col">{tr("Silent errors")}</th><th scope="col">{tr("Flag burden")}</th>
                <th scope="col">{tr("Caught by read-back")}</th><th scope="col">{tr("Entities")}</th>
              </tr>
            </thead>
            <tbody>
              {result.cells.map((cell) => (
                <tr key={`${cell.condition}-${cell.lang}`}>
                  <th scope="row">{tr(languageName(cell.lang))}</th>
                  <td>{tr(conditionLabel(cell.condition))}</td>
                  <td>{percent(cell.targetWer, 1)}</td>
                  <td>{percentWithRange(cell.summary.wer, 1)}</td>
                  <td>{percentWithRange(cell.summary.accuracy)}</td>
                  <td>{percent(cell.summary.silentErrorRate.value, 1)}</td>
                  <td>{percent(cell.summary.flagBurden.value)}</td>
                  <td>{percent(cell.summary.catchRate.value)}</td>
                  <td>{cell.summary.entities}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Card>
  );
}
