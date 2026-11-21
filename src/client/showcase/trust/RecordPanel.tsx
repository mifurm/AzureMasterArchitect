import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { fieldLabels, incidentVocabulary, type DisplayField } from "../../../shared/ministry/trust/canary";
import { digitsOf } from "../../../shared/ministry/truth/normalise";
import type { CorpusLang } from "../../../shared/ministry/truth/types";
import type { FlagReason } from "../../../shared/ministry/truth/uncertainty";
import { useI18n } from "../../i18n";

// The same wording as the truth lab, so the two labs read alike and share translations.
export const reasonText: Record<FlagReason, string> = {
  "low-confidence": "a word was uncertain",
  "digit-doubt": "a digit was uncertain",
  unaligned: "it could not be tied to heard words",
  implausible: "it failed a format check"
};

/** The AI's value with each digit it doubts shown as a highlighted ?, as in the truth lab's entity list. */
const valueWithDoubt = (value: string, doubtful: readonly number[] | undefined, doubtLabel: string): ReactNode[] => {
  if (!doubtful?.length) return [value];
  const parts: ReactNode[] = [];
  let text = "";
  let digitIndex = 0;
  for (const [position, character] of Array.from(value).entries()) {
    if (!/\d/.test(character)) {
      text += character;
      continue;
    }
    if (doubtful.includes(digitIndex)) {
      if (text) parts.push(text);
      text = "";
      parts.push(<mark key={position} className="trs-doubt" title={doubtLabel}>?<span className="trs-sr"> ({doubtLabel})</span></mark>);
    } else {
      text += character;
    }
    digitIndex += 1;
  }
  if (text) parts.push(text);
  return parts;
};

/** What the answer revealed about one field, shown after the record is filed. */
export interface FieldVerdict {
  wrong: boolean;
  aiValue: string;
  truthValue: string;
  changedWrongly: boolean;
}

export interface FieldRowProps {
  field: DisplayField;
  number: number;
  lang: CorpusLang;
  /** The words of the call the AI took this field from. */
  quote: string;
  evidenceOpen: boolean;
  editing: boolean;
  fixedValue?: string;
  locked: boolean;
  verdict?: FieldVerdict;
  onToggleEvidence(): void;
  onEdit(open: boolean): void;
  onApply(value: string): void;
  onUndo(): void;
}

/** What the transcript says, ready to copy into the record. The incident has no such words: it is chosen from the labels. */
const suggestionFrom = (field: DisplayField, quote: string): string | undefined => {
  if (field.id === "incident") return undefined;
  const value = field.id === "age" ? digitsOf(quote) : quote;
  return value || undefined;
};

function FixEditor({ field, current, suggestion, onApply, onCancel }: {
  field: DisplayField; current: string; suggestion?: string; onApply(value: string): void; onCancel(): void;
}) {
  const { tr } = useI18n();
  const id = useId();
  const [draft, setDraft] = useState(current);
  const control = useRef<HTMLInputElement & HTMLSelectElement>(null);
  useEffect(() => { control.current?.focus(); }, []);
  return (
    <form
      className="trs-fix"
      onSubmit={(event) => { event.preventDefault(); onApply(draft); }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        onCancel();
      }}
    >
      <label htmlFor={id}>{tr("Corrected value")}: {tr(fieldLabels[field.id])}</label>
      <div className="trs-fix-row">
        {field.id === "incident" ? (
          <select id={id} ref={control} value={draft} onChange={(event) => setDraft(event.target.value)}>
            {incidentVocabulary.map((label) => <option key={label} value={label}>{tr(label)}</option>)}
          </select>
        ) : (
          <input id={id} ref={control} type="text" value={draft} inputMode={field.id === "age" ? "numeric" : undefined}
            autoComplete="off" onChange={(event) => setDraft(event.target.value)} />
        )}
        <button type="submit" className="trs-btn trs-btn-small">{tr("Apply")}</button>
        <button type="button" className="trs-btn trs-btn-small trs-btn-ghost" onClick={onCancel}>{tr("Cancel")}</button>
      </div>
      {suggestion !== undefined && (
        <button type="button" className="trs-chip" onClick={() => onApply(suggestion)}>
          {tr("Use what the caller said")}: <b>{suggestion}</b>
        </button>
      )}
    </form>
  );
}

/** One field of the AI-prefilled record: its value, doubt flag, evidence and correction. */
export function FieldRow({
  field, number, lang, quote, evidenceOpen, editing, fixedValue, locked, verdict,
  onToggleEvidence, onEdit, onApply, onUndo
}: FieldRowProps) {
  const { tr } = useI18n();
  const quoteId = useId();
  const label = tr(fieldLabels[field.id]);
  const fixed = fixedValue !== undefined;
  const shown = (value: string) => (field.id === "incident" ? tr(value) : value);
  const flag = fixed ? undefined : field.flag;
  const evidenceText = evidenceOpen ? tr("Hide evidence") : tr("Show evidence");
  const valueNode = fixedValue !== undefined
    ? shown(fixedValue)
    : field.id === "incident" ? tr(field.value) : valueWithDoubt(field.value, flag?.doubtfulDigitIndexes, tr("uncertain digit"));

  return (
    <li className={`trs-field${fixed ? " is-fixed" : ""}${flag ? " is-flagged" : ""}${evidenceOpen ? " is-open" : ""}`} data-field={field.id}>
      <div className="trs-field-head">
        <span className="trs-field-no" aria-hidden="true">{number}</span>
        <span className="trs-field-label">{label}</span>
        {flag && <span className="trs-flag">{tr("read back")}</span>}
        {fixed && <span className="trs-tag is-fixed">{tr("corrected by you")}</span>}
      </div>
      <div className="trs-field-value" lang={field.id === "address" ? lang : undefined}>{valueNode}</div>
      {fixed && <p className="trs-field-note">{tr("The AI wrote")}: <span className="trs-was">{shown(field.value)}</span></p>}
      {flag && (
        <p className="trs-field-note">{tr("Flagged because")} {flag.reasons.map((reason) => tr(reasonText[reason])).join(", ")}.</p>
      )}
      {!locked && (
        <div className="trs-field-actions">
          <button type="button" className="trs-btn trs-btn-small" aria-expanded={evidenceOpen} aria-controls={quoteId}
            aria-label={`${evidenceText}: ${label}`} aria-keyshortcuts={String(number)} onClick={onToggleEvidence}>
            {evidenceText}
          </button>
          <button type="button" className="trs-btn trs-btn-small trs-btn-fix" aria-expanded={editing}
            aria-label={`${tr("Fix")}: ${label}`} aria-keyshortcuts={`Shift+${number}`} onClick={() => onEdit(!editing)}>
            {tr("Fix")}
          </button>
          {fixed && (
            <button type="button" className="trs-btn trs-btn-small trs-btn-ghost" aria-label={`${tr("Undo fix")}: ${label}`} onClick={onUndo}>
              {tr("Undo")}
            </button>
          )}
        </div>
      )}
      <div id={quoteId}>
        {evidenceOpen && (
          <p className="trs-evidence">
            <span>{tr("In the call")}:</span> <q lang={lang}>{quote}</q>
          </p>
        )}
      </div>
      {editing && !locked && (
        <FixEditor field={field} current={fixedValue ?? field.value} suggestion={suggestionFrom(field, quote)} onApply={onApply} onCancel={() => onEdit(false)} />
      )}
      {verdict && (
        <p className={`trs-verdict ${verdict.wrong ? "is-bad" : verdict.changedWrongly ? "is-warn" : "is-ok"}`}>
          {verdict.wrong
            ? `✗ ${tr("The AI got this wrong")}: ${tr("it wrote")} “${shown(verdict.aiValue)}”, ${tr("the caller said")} “${shown(verdict.truthValue)}”.`
            : verdict.changedWrongly
              ? `⚠ ${tr("This field was already right. Your change would have introduced an error.")}`
              : `✓ ${tr("Matched the call.")}`}
        </p>
      )}
    </li>
  );
}
