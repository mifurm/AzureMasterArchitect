import { useMemo, useState } from "react";
import {
  incidentClasses, questionName, rubric,
  type CallReview, type Evidence, type RubricId, type RubricResult, type SyntheticCall
} from "../../../shared/ministry/assurance/qa";
import { languages } from "../../../shared/ministry/core/languages";
import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge, formatClock } from "../core";
import { whole } from "./format";
import { segmentText, segmentTone, type MarkSpan } from "./qa-segments";

type SortKey = "score" | "call" | "operator";

const rubricTitle = (id: RubricId): string => rubric.find((item) => item.id === id)?.title ?? id;

export function CallsTable({ calls, reviews, criticalIds, selectedId, onSelect }: {
  calls: readonly SyntheticCall[];
  reviews: readonly CallReview[];
  criticalIds: ReadonlySet<string>;
  selectedId: string;
  onSelect(id: string): void;
}) {
  const { tr } = useI18n();
  const [sort, setSort] = useState<{ key: SortKey; direction: "asc" | "desc" }>({ key: "score", direction: "asc" });
  const reviewById = useMemo(() => new Map(reviews.map((review) => [review.callId, review])), [reviews]);
  const rows = useMemo(() => {
    const order = (left: SyntheticCall, right: SyntheticCall): number => {
      const byId = left.id.localeCompare(right.id);
      if (sort.key === "score") return ((reviewById.get(left.id)?.score ?? 0) - (reviewById.get(right.id)?.score ?? 0)) || byId;
      if (sort.key === "operator") return left.operatorId.localeCompare(right.operatorId) || byId;
      return byId;
    };
    return [...calls].sort((left, right) => (sort.direction === "asc" ? order(left, right) : order(right, left)));
  }, [calls, reviewById, sort]);

  const toggle = (key: SortKey) => setSort((current) => ({
    key, direction: current.key === key && current.direction === "asc" ? "desc" : "asc"
  }));
  const header = (key: SortKey, label: string) => {
    const active = sort.key === key;
    const arrow = active ? (sort.direction === "asc" ? "▲" : "▼") : "↕";
    return (
      <th scope="col" aria-sort={active ? (sort.direction === "asc" ? "ascending" : "descending") : "none"}>
        <button type="button" className="asu-sort" onClick={() => toggle(key)}>{tr(label)} <span aria-hidden="true">{arrow}</span></button>
      </th>
    );
  };

  return (
    <Card title="Calls reviewed by the copilot" aside={<ProvenanceBadge kind="measured" />} className="asu-calls">
      <div className="asu-scroll asu-calls-scroll">
        <table className="k-table asu-table">
          <caption className="asu-sr">{tr("All synthetic calls with their copilot score, sortable by score, call or operator. Select a call to read its transcript.")}</caption>
          <thead>
            <tr>
              {header("score", "Score")}
              {header("call", "Call")}
              {header("operator", "Operator")}
              <th scope="col" className="asu-col-aux">{tr("Language")}</th>
              <th scope="col" className="asu-col-aux">{tr("Incident")}</th>
              <th scope="col">{tr("Class assessed → outcome")}</th>
              <th scope="col">{tr("Failed items")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((call) => {
              const review = reviewById.get(call.id);
              if (!review) return null;
              const selected = call.id === selectedId;
              return (
                <tr key={call.id} className={`asu-row${selected ? " selected" : ""}`} onClick={() => onSelect(call.id)}>
                  <td>
                    <span className="asu-score"><b>{whole(review.score)}</b><i style={{ width: `${review.score}%` }} /></span>
                  </td>
                  <td>
                    <button type="button" className="asu-link" aria-current={selected ? "true" : undefined}
                      aria-label={`${tr("Open call")} ${call.id}`} onClick={(event) => { event.stopPropagation(); onSelect(call.id); }}>
                      {call.id}
                    </button>
                    {criticalIds.has(call.id) && (
                      <span className="asu-chip asu-chip-fail" role="img" aria-label={tr("Critical finding")}
                        title={tr("Critical finding: location, consciousness or alarm timing failed, or urgency was under-assessed")}>!</span>
                    )}
                  </td>
                  <td className="k-mono">{call.operatorId}</td>
                  <td className="asu-col-aux">{call.language.toUpperCase()}</td>
                  <td className="asu-col-aux">{tr(incidentClasses[call.incidentClass].label)}</td>
                  <td className="k-mono">{call.assessedClass}{call.outcomeClass ? ` → ${call.outcomeClass}` : " → n/a"}</td>
                  <td>
                    {review.failed.length === 0 ? <span className="asu-muted">{tr("none")}</span> : review.failed.map((item) => (
                      <span key={item} className="asu-chip asu-chip-fail" title={`${item} ${tr(rubricTitle(item))}`}>{item}</span>
                    ))}
                    {review.discrepancies > 0 && (
                      <span className="asu-chip asu-chip-warn" title={tr("The operator's own log and the transcript disagree on this many items")}>
                        {tr("log")} ≠ {review.discrepancies}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function EvidenceChip({ evidence }: { evidence: Evidence }) {
  const { tr } = useI18n();
  if (evidence.kind === "turn") {
    return <span className={`asu-ev asu-ev-${evidence.tone}`}><b>{evidence.turnId}</b> “{evidence.text}”</span>;
  }
  if (evidence.kind === "log") return <span className="asu-ev asu-ev-log">{tr("log")} · {evidence.field}: {evidence.value}</span>;
  if (evidence.kind === "record") return <span className="asu-ev asu-ev-log">{tr("record")} · {evidence.field}: {evidence.value}</span>;
  return <span className="asu-ev asu-ev-absent">{tr("not found")} · {evidence.searched}</span>;
}

const statusLabel = (result: RubricResult): { text: string; className: string } =>
  !result.applicable ? { text: "N/A", className: "asu-chip-na" }
    : result.passed ? { text: "PASS", className: "asu-chip-pass" } : { text: "FAIL", className: "asu-chip-fail" };

const describeMissing = (result: RubricResult): string => result.missing.map(questionName).join(", ");

export function CallDrilldown({ call, review, critical }: { call: SyntheticCall; review: CallReview; critical: boolean }) {
  const { tr } = useI18n();
  const [focus, setFocus] = useState<RubricId | null>(null);
  const spansByTurn = useMemo(() => {
    const map = new Map<string, MarkSpan[]>();
    for (const result of review.results) {
      if (!result.applicable || (focus !== null && result.item !== focus)) continue;
      for (const evidence of result.evidence) {
        if (evidence.kind !== "turn") continue;
        map.set(evidence.turnId, [...(map.get(evidence.turnId) ?? []), { start: evidence.start, end: evidence.end, item: result.item, tone: evidence.tone }]);
      }
    }
    return map;
  }, [review, focus]);
  const info = incidentClasses[call.incidentClass];

  return (
    <Card title="Call drill-down" aside={<ProvenanceBadge kind="measured" />} className="asu-drill">
      <header className="asu-drill-head">
        <h4>{call.id} · {call.operatorId}</h4>
        <p>
          {languages[call.language].englishName} · {tr(info.label)} · {tr("assessed")} {call.assessedClass}
          {call.outcomeClass ? ` · ${tr("outcome")} ${call.outcomeClass}` : ""} · {whole(call.durationSeconds)} s · {tr("score")} <b>{whole(review.score)}</b>
          {critical && <span className="asu-chip asu-chip-fail">{tr("critical finding")}</span>}
        </p>
      </header>

      <ul className="asu-results" aria-label={tr("Rubric results with evidence")}>
        {review.results.map((result) => {
          const status = statusLabel(result);
          return (
            <li key={result.item} className={`asu-result${focus === result.item ? " focused" : ""}`}>
              <button type="button" className="asu-result-head" aria-pressed={focus === result.item} disabled={!result.applicable}
                onClick={() => setFocus((current) => (current === result.item ? null : result.item))}>
                <span className={`asu-chip ${status.className}`}>{status.text}</span>
                <b>{result.item}</b>
                <span>{tr(rubricTitle(result.item))}</span>
              </button>
              <p className="asu-detail">{result.detail}{result.missing.length > 0 && result.item !== "R7" && ` (${tr("missing")}: ${describeMissing(result)})`}</p>
              {result.applicable && (
                <div className="asu-evs">
                  {result.evidence.map((evidence, index) => <EvidenceChip key={index} evidence={evidence} />)}
                  {result.logClaim !== null && (
                    <span className={`asu-ev ${result.logAgrees ? "asu-ev-log" : "asu-ev-warn"}`}>
                      {tr("operator's log")}: {result.logClaim ? tr("done") : tr("not done")}{result.logAgrees ? "" : ` — ${tr("disagrees with the transcript")}`}
                    </span>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <h4 className="asu-subhead">{tr("Transcript")}{focus ? ` · ${tr("evidence for")} ${focus}` : ` · ${tr("all evidence")}`}</h4>
      <ol className="asu-transcript" aria-label={tr("Synthetic call transcript with highlighted evidence")}>
        {call.turns.map((turn) => {
          const segments = segmentText(turn.text, spansByTurn.get(turn.id) ?? []);
          return (
            <li key={turn.id} className={`asu-turn asu-turn-${turn.speaker}`}>
              <span className="asu-turn-time">{formatClock(turn.atSeconds * 1000)}</span>
              <span className="asu-turn-id">{turn.id}</span>
              <span className="asu-turn-role">{turn.speaker === "operator" ? tr("Operator") : tr("Caller")}</span>
              <span className="asu-turn-text">
                {segments.map((segment, index) => {
                  const tone = segmentTone(segment);
                  return tone
                    ? <mark key={index} className={`asu-mark asu-mark-${tone}`} title={segment.marks.map((mark) => mark.item).join(", ")}>{segment.text}</mark>
                    : <span key={index}>{segment.text}</span>;
                })}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="asu-muted asu-legend">
        <mark className="asu-mark asu-mark-support">{tr("green")}</mark> {tr("supports a pass")} · <mark className="asu-mark asu-mark-gap">{tr("amber")}</mark> {tr("shows the gap or could not be confirmed")}
      </p>
    </Card>
  );
}
