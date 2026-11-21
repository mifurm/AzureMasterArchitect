import { useState, type FormEvent } from "react";
import type { RevealKind } from "../../../shared/ministry/core/scripts";
import { maxCorrectionLength, type CorrectionResponse } from "../../../shared/ministry/resilience/contract";
import { revealKinds } from "../../../shared/ministry/resilience/topology";
import { useI18n } from "../../i18n";

export interface CorrectionFormProps {
  disabled: boolean;
  corrections: readonly CorrectionResponse[];
  onCorrect(kind: RevealKind, value: string): void;
}

/** The operator, not the AI, has the last word on a fact. A correction outranks anything the AI extracts later. */
export function CorrectionForm({ disabled, corrections, onCorrect }: CorrectionFormProps) {
  const { tr } = useI18n();
  const [kind, setKind] = useState<RevealKind>("location");
  const [value, setValue] = useState("");

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const trimmed = value.trim();
    if (disabled || !trimmed) return;
    onCorrect(kind, trimmed);
    setValue("");
  };

  return (
    <form className="res-correct" onSubmit={submit} aria-label={tr("Operator correction")}>
      <h4>{tr("Operator correction: a human decision")}</h4>
      <div className="res-correct-fields">
        <label>
          <span>{tr("Fact")}</span>
          <select value={kind} onChange={(event) => setKind(event.target.value as RevealKind)}>
            {revealKinds.map((option) => <option key={option} value={option}>{option}</option>)}
          </select>
        </label>
        <label>
          <span>{tr("Corrected value")}</span>
          <input type="text" value={value} maxLength={maxCorrectionLength} onChange={(event) => setValue(event.target.value)} />
        </label>
        <button type="submit" className="res-btn res-btn-plain" disabled={disabled || !value.trim()}>{tr("Record correction")}</button>
      </div>
      {corrections.length > 0 && (
        <ul className="res-corrections" aria-label={tr("Operator corrections")}>
          {corrections.map((correction) => (
            <li key={`${correction.at}-${correction.kind}`}>
              <strong>{correction.kind}</strong>: {correction.from ?? tr("nothing recorded")} {"\u2192"} {correction.to}
              <span className="res-tag res-tag-live">{tr("operator-confirmed")}</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
