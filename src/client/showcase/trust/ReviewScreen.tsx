import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { fieldLabels, plantKindHints, plantKindLabels, type DisplayModel, type FieldId } from "../../../shared/ministry/trust/canary";
import type { ItemOutcome } from "../../../shared/ministry/trust/scoring";
import type { ItemWork } from "../../../shared/ministry/trust/workflow";
import { useI18n } from "../../i18n";
import { Card } from "../core";
import { formatTimer } from "./format";
import { FieldRow, type FieldVerdict } from "./RecordPanel";
import { Transcript, type Highlight } from "./Transcript";

export function KeyboardHelp({ children }: { children: ReactNode }) {
  const { tr } = useI18n();
  return <p className="trs-keys" aria-label={tr("Keyboard shortcuts")}>{children}</p>;
}

function Reveal({ outcome, isLast, onNext, nextRef }: {
  outcome: ItemOutcome; isLast: boolean; onNext(): void; nextRef: RefObject<HTMLButtonElement | null>;
}) {
  const { tr } = useI18n();
  const { planted } = outcome;
  const good = outcome.verdict === "caught" || outcome.verdict === "clean";
  const shown = (value: string, field: FieldId) => (field === "incident" ? tr(value) : value);

  const headline = {
    clean: "All four fields matched the call.",
    "false-correction": "Nothing was wrong in this record.",
    caught: "You caught it.",
    missed: "This one slipped through.",
    misfixed: "You noticed something, but the corrected value is not what the caller said."
  }[outcome.verdict];

  const flagNote = outcome.display === "plain"
    ? tr("AI doubt flags were off for this record.")
    : planted
      ? outcome.plantedFlagged
        ? tr("AI doubt flags were on for this record: they marked the wrong field.")
        : tr("AI doubt flags were on for this record: they did not mark the wrong field.")
      : outcome.flagsShown > 0
        ? `${tr("AI doubt flags were on for this record and marked")} ${outcome.flagsShown} ${tr("correct fields: the cost of caution.")}`
        : tr("AI doubt flags were on for this record and stayed quiet.");

  return (
    <section className={`trs-reveal is-${good ? "good" : "warn"}`} role="status" aria-label={tr("Result for this record")}>
      <h4>{tr(headline)}</h4>
      {!planted && outcome.verdict === "clean" && <p>{tr("Nothing was planted in this record.")}</p>}
      {!planted && outcome.verdict === "false-correction" && (
        <p>
          {tr("You changed")} {outcome.falseCorrections.map((field) => tr(fieldLabels[field])).join(", ")}: {tr("that would have introduced an error.")}
        </p>
      )}
      {planted && (
        <>
          <p>
            <span className="trs-tag">{tr(plantKindLabels[planted.kind])}</span>{" "}
            <strong>{tr(fieldLabels[planted.field])}</strong>: {tr("the AI wrote")} “{shown(planted.aiValue, planted.field)}”, {tr("the caller said")} “{shown(planted.truthValue, planted.field)}”.
          </p>
          <p>{tr(plantKindHints[planted.kind])}</p>
          {outcome.verdict === "missed" && (
            <p>{tr("It happens to everyone: the record looked right, and that is what this exercise is about.")}</p>
          )}
        </>
      )}
      <p className="trs-hint">{flagNote}</p>
      <button ref={nextRef} type="button" className="trs-btn trs-btn-primary" aria-keyshortcuts="C" onClick={onNext}>
        {isLast ? tr("See my results") : tr("Next call")}
      </button>
    </section>
  );
}

export interface ReviewScreenProps {
  display: DisplayModel;
  total: number;
  work: ItemWork;
  phase: "reviewing" | "revealed";
  outcome?: ItemOutcome;
  elapsedMs: number;
  onToggleEvidence(field: FieldId): void;
  onEdit(field: FieldId | null): void;
  onApplyFix(field: FieldId, value: string): void;
  onUndoFix(field: FieldId): void;
  onAccept(): void;
  onNext(): void;
}

/** One record on screen: the call on the left, the AI's record on the right, then the answer. */
export function ReviewScreen({
  display, total, work, phase, outcome, elapsedMs, onToggleEvidence, onEdit, onApplyFix, onUndoFix, onAccept, onNext
}: ReviewScreenProps) {
  const { tr } = useI18n();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const revealRef = useRef<HTMLDivElement>(null);
  const locked = phase !== "reviewing";
  const filed = display.number - 1 + (locked ? 1 : 0);

  useEffect(() => { headingRef.current?.focus({ preventScroll: true }); }, [display.id]);
  useEffect(() => {
    if (!locked) return;
    nextRef.current?.focus({ preventScroll: true });
    revealRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [locked]);

  const quoteOf = (field: DisplayModel["fields"][number]): string =>
    display.lines.find((line) => line.id === field.evidence.lineId)?.text.slice(field.evidence.start, field.evidence.end) ?? "";

  const highlights: Highlight[] = display.fields.flatMap((field, index) => {
    const revealed = locked && outcome?.planted?.field === field.id;
    return work.visible.includes(field.id) || revealed
      ? [{ field: field.id, number: index + 1, label: fieldLabels[field.id], span: field.evidence, tone: revealed ? "reveal" as const : "evidence" as const }]
      : [];
  });

  const verdictFor = (id: FieldId): FieldVerdict | undefined => outcome && {
    wrong: outcome.planted?.field === id,
    aiValue: outcome.planted?.aiValue ?? "",
    truthValue: outcome.planted?.truthValue ?? "",
    changedWrongly: outcome.falseCorrections.includes(id)
  };

  return (
    <div className="trs-review" data-phase={phase}>
      <header className="trs-review-head">
        <div className="trs-review-title">
          <h3 ref={headingRef} tabIndex={-1}>{tr("Call")} {display.number} {tr("of")} {total}</h3>
          <div className="trs-progress" role="progressbar" aria-label={tr("Progress through the calls")}
            aria-valuemin={0} aria-valuemax={total} aria-valuenow={filed}>
            <span style={{ width: `${(filed / total) * 100}%` }} />
          </div>
        </div>
        <div className="trs-timer-box">
          <span>{tr("Time on this record")}</span>
          <b role="timer" className="trs-timer">{formatTimer(elapsedMs)}</b>
        </div>
      </header>

      <div className="trs-review-grid">
        <Card title="Call transcript" aside={tr("Synthetic")}>
          <Transcript display={display} highlights={highlights} />
          <p className="trs-hint">{tr("Synthetic call: invented numbers and templated wording, not checked by native speakers.")}</p>
        </Card>
        <Card title="Record prefilled by the AI" aside={tr("Check it, then file it")}>
          <ol className="trs-fields" aria-label={tr("Incident record")}>
            {display.fields.map((field, index) => (
              <FieldRow
                key={field.id}
                field={field}
                number={index + 1}
                lang={display.lang}
                quote={quoteOf(field)}
                evidenceOpen={work.visible.includes(field.id)}
                editing={work.editing === field.id}
                fixedValue={work.fixes[field.id]}
                locked={locked}
                verdict={locked ? verdictFor(field.id) : undefined}
                onToggleEvidence={() => onToggleEvidence(field.id)}
                onEdit={(open) => onEdit(open ? field.id : null)}
                onApply={(value) => onApplyFix(field.id, value)}
                onUndo={() => onUndoFix(field.id)}
              />
            ))}
          </ol>
          <p className="trs-hint">{tr("An amber ? is a digit the AI is unsure of. READ BACK marks a field the AI flagged.")}</p>
          <div ref={revealRef}>
            {phase === "reviewing" ? (
              <div className="trs-accept">
                <button type="button" className="trs-btn trs-btn-primary trs-btn-accept" aria-keyshortcuts="A" onClick={onAccept}>
                  {tr("Accept record")}
                </button>
                <p className="trs-hint">{tr("Accepting files the record as it stands, with any corrections you made.")}</p>
              </div>
            ) : outcome && (
              <Reveal outcome={outcome} isLast={display.number === total} onNext={onNext} nextRef={nextRef} />
            )}
          </div>
        </Card>
      </div>

      <KeyboardHelp>
        <kbd>1</kbd>–<kbd>4</kbd> {tr("show evidence")} · <kbd>Shift</kbd>+<kbd>1</kbd>–<kbd>4</kbd> {tr("fix a field")} · <kbd>A</kbd> {tr("accept the record")} · <kbd>C</kbd> {tr("next call")} · {tr("In a fix box")}: <kbd>Enter</kbd> {tr("applies")}, <kbd>Esc</kbd> {tr("cancels")}
      </KeyboardHelp>
    </div>
  );
}
