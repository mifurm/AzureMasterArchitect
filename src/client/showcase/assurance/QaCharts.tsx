import type { CSSProperties } from "react";
import type { OperatorVariance, TriageMatrix } from "../../../shared/ministry/assurance/qa";
import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge } from "../core";
import { oneDecimal, pct, whole } from "./format";

const WIDTH = 640;
const LEFT = 78;
const RIGHT = 18;
const TOP = 14;
const ROW = 30;
const BOTTOM = 30;
const TICKS = [0, 25, 50, 75, 100] as const;

export function OperatorStrip({ variance, criticalIds, selectedId, onSelect }: {
  variance: OperatorVariance;
  criticalIds: ReadonlySet<string>;
  selectedId: string;
  onSelect(id: string): void;
}) {
  const { tr } = useI18n();
  const height = TOP + variance.operators.length * ROW + BOTTOM;
  const x = (score: number): number => LEFT + (Math.max(0, Math.min(100, score)) / 100) * (WIDTH - LEFT - RIGHT);
  const means = variance.operators.map((operator) => operator.meanScore);
  const label = `${tr("Strip chart of call scores by operator. Operator means range from")} ${whole(Math.min(...means))} ${tr("to")} ${whole(Math.max(...means))}.`;

  return (
    <Card title="Variance across operators" aside={<ProvenanceBadge kind="measured" />} className="asu-variance">
      <figure className="asu-figure">
        <svg viewBox={`0 0 ${WIDTH} ${height}`} className="asu-strip" role="img" aria-label={label}>
          <title>{label}</title>
          {TICKS.map((tick) => (
            <g key={tick}>
              <line className="grid" x1={x(tick)} x2={x(tick)} y1={TOP - 4} y2={height - BOTTOM + 2} />
              <text className="tick" x={x(tick)} y={height - BOTTOM + 16} textAnchor="middle">{tick}</text>
            </g>
          ))}
          <line className="overall" x1={x(variance.grandMean)} x2={x(variance.grandMean)} y1={TOP - 4} y2={height - BOTTOM + 2} />
          {variance.operators.map((operator, index) => {
            const cy = TOP + index * ROW + ROW / 2;
            return (
              <g key={operator.operatorId}>
                <text className="label" x={LEFT - 10} y={cy + 4} textAnchor="end">{operator.operatorId}</text>
                <line className="band" x1={x(operator.minScore)} x2={x(operator.maxScore)} y1={cy} y2={cy} />
                {operator.scores.map((entry) => (
                  <circle key={entry.callId} className={`dot${criticalIds.has(entry.callId) ? " critical" : ""}${entry.callId === selectedId ? " selected" : ""}`}
                    cx={x(entry.score)} cy={cy} r={entry.callId === selectedId ? 6.5 : 4.5} onClick={() => onSelect(entry.callId)}>
                    <title>{`${entry.callId}: ${whole(entry.score)}`}</title>
                  </circle>
                ))}
                <path className="mean" d={`M ${x(operator.meanScore)} ${cy - 8} l 5 8 l -5 8 l -5 -8 Z`}>
                  <title>{`${operator.operatorId} ${tr("mean")} ${whole(operator.meanScore)}`}</title>
                </path>
              </g>
            );
          })}
          <text className="tick" x={(LEFT + WIDTH - RIGHT) / 2} y={height - 2} textAnchor="middle">{tr("Call score (share of applicable rubric items passed)")}</text>
        </svg>
        <figcaption className="asu-muted">
          {tr("Dots are calls (red ring: critical finding), diamonds are operator means, the dashed line is the overall mean. Between-operator spread")} {oneDecimal(variance.spread)} {tr("points; share of score variance between operators (ICC)")} {variance.icc.toFixed(2)}
          {variance.skillRankCorrelation !== null && <>; {tr("rank correlation with the generator's latent skill")} {variance.skillRankCorrelation.toFixed(2)}</>}.
        </figcaption>
      </figure>
      <div className="asu-scroll">
        <table className="k-table asu-table">
          <caption className="asu-sr">{tr("Operator score summary")}</caption>
          <thead>
            <tr>
              <th scope="col">{tr("Operator")}</th><th scope="col">{tr("Calls")}</th><th scope="col">{tr("Mean")}</th>
              <th scope="col">{tr("Range")}</th><th scope="col">{tr("SD")}</th><th scope="col" title={tr("The generator's input. A real review never knows it.")}>{tr("Latent skill")}</th>
            </tr>
          </thead>
          <tbody>
            {variance.operators.map((operator) => (
              <tr key={operator.operatorId}>
                <td className="k-mono">{operator.operatorId}</td>
                <td>{operator.calls}</td>
                <td><b>{whole(operator.meanScore)}</b></td>
                <td>{whole(operator.minScore)}–{whole(operator.maxScore)}</td>
                <td>{oneDecimal(operator.sdScore)}</td>
                <td>{operator.latentSkill.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export function TriageGrid({ matrix }: { matrix: TriageMatrix }) {
  const { tr } = useI18n();
  const peak = Math.max(1, ...matrix.counts.flat());
  const kind = (assessed: number, outcome: number): "exact" | "over" | "under" =>
    assessed === outcome ? "exact" : assessed < outcome ? "over" : "under";
  const meaning = { exact: "relevant: assessed class matches the outcome", over: "over-triage: assessed more urgent than the outcome", under: "under-triage: assessed less urgent than the outcome" } as const;

  return (
    <Card title="Risk-assessment relevance (osuvuus)" aside={<ProvenanceBadge kind="measured" />} className="asu-triage">
      <div className="asu-scroll">
        <table className="asu-heat">
          <caption className="asu-sr">{tr("Counts of EMS calls by the urgency class the operator assessed (rows) and the class the patient's condition warranted (columns).")}</caption>
          <thead>
            <tr>
              <th scope="col" rowSpan={2} className="corner">{tr("Assessed class ↓")}</th>
              <th scope="colgroup" colSpan={matrix.classes.length}>{tr("Outcome class (what the patient's condition warranted) →")}</th>
              <th scope="col" rowSpan={2}>{tr("Total")}</th>
            </tr>
            <tr>
              {matrix.classes.map((outcome) => <th key={outcome} scope="col">{outcome}</th>)}
            </tr>
          </thead>
          <tbody>
            {matrix.classes.map((assessed, rowIndex) => (
              <tr key={assessed}>
                <th scope="row">{assessed}</th>
                {matrix.classes.map((outcome, columnIndex) => {
                  const count = matrix.counts[rowIndex][columnIndex];
                  const type = kind(rowIndex, columnIndex);
                  return (
                    <td key={outcome} className={`cell ${type}${count === 0 ? " zero" : ""}`}
                      style={{ "--asu-heat": count / peak } as CSSProperties}
                      title={`${tr("Assessed")} ${assessed}, ${tr("outcome")} ${outcome}: ${count} — ${tr(meaning[type])}`}>
                      {count}
                    </td>
                  );
                })}
                <td className="total">{matrix.counts[rowIndex].reduce((total, value) => total + value, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="asu-key" aria-label={tr("How to read the grid")}>
        <li><i className="exact" /> {tr("relevant (diagonal)")}</li>
        <li><i className="over" /> {tr("over-triage: assessed more urgent than the outcome")}</li>
        <li><i className="under" /> {tr("under-triage: assessed less urgent than the outcome")}</li>
      </ul>
      <p className="asu-muted">
        {tr("Relevance rate")} <b>{pct(matrix.relevance.value)}</b> ({matrix.exact} {tr("of")} {matrix.total}; 95% {tr("interval")} {pct(matrix.relevance.low)}–{pct(matrix.relevance.high)}) · {tr("over-triage")} {matrix.overTriage} · {tr("under-triage")} {matrix.underTriage} · {tr("within one class")} {pct(matrix.withinOne / Math.max(1, matrix.total))} · {tr("class A conditions assessed as A")} {matrix.sensitivityA.successes} {tr("of")} {matrix.sensitivityA.total}.
      </p>
    </Card>
  );
}
