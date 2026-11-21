import type { ReactNode } from "react";
import { languages } from "../../../shared/ministry/core/languages";
import { entityKindLabels, type CorpusLang } from "../../../shared/ministry/truth/types";
import type { FlagReason, FlaggedEntity } from "../../../shared/ministry/truth/uncertainty";
import { useI18n } from "../../i18n";
import type { EntityItem } from "./model";

const reasonText: Record<FlagReason, string> = {
  "low-confidence": "a word was uncertain",
  "digit-doubt": "a digit was uncertain",
  unaligned: "it could not be tied to heard words",
  implausible: "it failed a format check"
};

/** The extracted value as heard. Digits the recogniser doubts are shown as a highlighted "?", e.g. 040 555 0?12. */
const heardValue = (entity: FlaggedEntity, doubtLabel: string): ReactNode[] => {
  const parts: ReactNode[] = [];
  let text = "";
  let digitIndex = 0;
  for (const [position, character] of Array.from(entity.span).entries()) {
    if (!/\p{Nd}/u.test(character)) {
      text += character;
      continue;
    }
    if (entity.doubtfulDigitIndexes?.includes(digitIndex)) {
      if (text) parts.push(text);
      text = "";
      parts.push(<mark key={position} className="truth-doubt" title={`${doubtLabel}: ${character}`}>?<span className="truth-sr"> ({doubtLabel})</span></mark>);
    } else {
      text += character;
    }
    digitIndex += 1;
  }
  if (text) parts.push(text);
  return parts;
};

/** Entities the pipeline produced for one utterance, checked against what the caller said. Flagged ones can be read back. */
export function EntityList({ items, lang, readBack, onReadBack }: {
  items: readonly EntityItem[];
  lang: CorpusLang;
  readBack: ReadonlySet<string>;
  onReadBack(key: string): void;
}) {
  const { tr } = useI18n();
  const direction = languages[lang].rtl ? "rtl" : "ltr";
  if (items.length === 0) return <p className="truth-hint">{tr("The pipeline extracted nothing from this utterance.")}</p>;

  return (
    <ul className="truth-entities" aria-label={tr("Extracted entities")}>
      {items.map((item) => {
        const ok = item.status === "correct";
        const done = readBack.has(item.key);
        return (
          <li key={item.key} className={`truth-entity is-${item.status}${item.silent ? " is-silent" : ""}`}>
            <div className="truth-entity-head">
              <span className="truth-kind">{tr(entityKindLabels[item.kind])}</span>
              <span className={`truth-mark ${ok ? "is-ok" : "is-bad"}`} role="img" aria-label={ok ? tr("correct") : tr("wrong")}>{ok ? "✓" : "✗"}</span>
              {item.flagged && <span className="truth-flag">{tr("read back")}</span>}
              {item.silent && <span className="truth-silent-tag">{tr("silent error")}</span>}
            </div>
            <div className="truth-entity-value" lang={lang} dir={direction}>
              {item.extracted
                ? heardValue(item.extracted, tr("uncertain digit"))
                : <em>{tr("Not found in the transcript: the field stays empty, so the operator asks again.")}</em>}
            </div>
            {item.status === "spurious" && <p className="truth-entity-note">{tr("The caller never said this.")}</p>}
            {item.flagged && item.extracted && (
              <p className="truth-entity-note">{tr("Flagged because")} {item.extracted.reasons.map((reason) => tr(reasonText[reason])).join(", ")}.</p>
            )}
            {item.silent && <p className="truth-entity-note is-bad">{tr("Wrong and not flagged: nobody would read this back.")}</p>}
            {item.flagged && !done && (
              <button type="button" className="truth-btn truth-btn-small" onClick={() => onReadBack(item.key)}>
                {tr("Read back with caller")}
              </button>
            )}
            {item.flagged && done && (
              <p className="truth-confirmed" role="status">
                {item.status === "correct" && <>{tr("Caller confirms")}: <b lang={lang} dir={direction}>{item.truth?.span}</b>. {tr("No change: the cost of caution.")}</>}
                {item.status === "wrong" && <>{tr("Caller corrects")}: <b lang={lang} dir={direction}>{item.truth?.span}</b>. {tr("Caught by the operator.")}</>}
                {item.status === "spurious" && <>{tr("Caller: that was never said. Entity removed.")}</>}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}
