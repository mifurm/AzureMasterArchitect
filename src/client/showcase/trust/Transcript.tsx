import type { ReactNode } from "react";
import { languages } from "../../../shared/ministry/core/languages";
import type { DisplayModel, EvidenceSpan, FieldId } from "../../../shared/ministry/trust/canary";
import { useI18n } from "../../i18n";

export interface Highlight {
  field: FieldId;
  /** The number of the field in the record, shown next to the highlighted words. */
  number: number;
  label: string;
  span: EvidenceSpan;
  /** `reveal` marks the words behind a planted error once the answer is in. */
  tone: "evidence" | "reveal";
}

const segmentsOf = (text: string, marks: readonly Highlight[], evidenceFor: (label: string) => string): ReactNode[] => {
  const out: ReactNode[] = [];
  let cursor = 0;
  for (const mark of [...marks].sort((a, b) => a.span.start - b.span.start)) {
    if (mark.span.start < cursor) continue;
    if (mark.span.start > cursor) out.push(text.slice(cursor, mark.span.start));
    out.push(
      <mark key={mark.field} className={`trs-mark is-${mark.tone}`} data-field={mark.field}>
        {text.slice(mark.span.start, mark.span.end)}
        <sup aria-hidden="true">{mark.number}</sup>
        <span className="trs-sr"> ({evidenceFor(mark.label)})</span>
      </mark>
    );
    cursor = mark.span.end;
  }
  out.push(text.slice(cursor));
  return out;
};

/** The call, line by line. Words the operator asked evidence for are highlighted and numbered like the record's fields. */
export function Transcript({ display, highlights }: { display: DisplayModel; highlights: readonly Highlight[] }) {
  const { tr } = useI18n();
  const direction = languages[display.lang].rtl ? "rtl" : "ltr";
  return (
    <ol className="trs-lines" aria-label={tr("Call transcript")}>
      {display.lines.map((line) => (
        <li key={line.id} className={`trs-line is-${line.speaker}`}>
          <span className="trs-speaker">{tr(line.speaker === "operator" ? "Operator" : "Caller")}</span>
          <span className="trs-said" lang={display.lang} dir={direction}>
            {segmentsOf(line.text, highlights.filter((mark) => mark.span.lineId === line.id), (label) => `${tr("evidence for")} ${tr(label)}`)}
          </span>
        </li>
      ))}
    </ol>
  );
}
