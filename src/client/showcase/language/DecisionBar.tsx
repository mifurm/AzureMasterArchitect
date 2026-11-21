import { useEffect, useRef } from "react";
import { languages } from "../../../shared/ministry/core/languages";
import { useI18n } from "../../i18n";
import { formatClock } from "../core";
import type { AuditEntry, Outcome } from "./useCallSession";
import type { Gate } from "./timeline";
import { textProps } from "./ui";

/** The place where the clock waits: a human decides. One of two kinds: a translated question for the caller, or the alarm. */
export function DecisionBar({ gate, onDecide }: { gate: Gate; onDecide(gate: Gate, outcome: Outcome): void }) {
  const { tr } = useI18n();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); }, [gate.id]);
  const suggestion = gate.suggestion;
  return (
    <div className="lng-gate" role="group" aria-label={tr("Human decision required")} ref={ref} data-gate={gate.kind}>
      {gate.kind === "outbound" && suggestion ? (
        <>
          <div className="lng-gate-copy">
            <strong>{tr("A human decides.")}</strong>
            <p>{tr("The AI proposes this question for the caller, in her language. Nothing is voiced to the caller until the operator approves it.")}</p>
            <blockquote className="lng-gate-quote" {...textProps(suggestion.lang)}>{suggestion.text}</blockquote>
            <small>
              {tr("The operator's question")} ({tr("Finnish")}): <span lang="fi">{suggestion.finnish}</span>
              {suggestion.english && <> · <span lang="en">{suggestion.english}</span></>}
            </small>
          </div>
          <div className="lng-gate-actions">
            <button type="button" className="primary-button" autoFocus onClick={() => onDecide(gate, "approved")}>
              {tr("Say it to the caller (operator approves)")}
            </button>
            <button type="button" className="ghost-button" onClick={() => onDecide(gate, "skipped")}>{tr("Don't say it")}</button>
          </div>
        </>
      ) : (
        <>
          <div className="lng-gate-copy">
            <strong>{tr("A human decides.")}</strong>
            <p>{tr("The AI has prepared the incident, position, urgency class and eligible units. It cannot send the alarm.")}</p>
          </div>
          <div className="lng-gate-actions">
            <button type="button" className="primary-button" autoFocus onClick={() => onDecide(gate, "approved")}>
              {tr("Approve alarm (operator)")}
            </button>
          </div>
        </>
      )}
    </div>
  );
}

const nameOf = (code: AuditEntry["lang"]): string => (code ? languages[code].englishName : "");

/** Every decision a human took in this call, in order. Empty means nothing was said to the caller and no alarm was sent. */
export function AuditLog({ entries }: { entries: readonly AuditEntry[] }) {
  const { tr } = useI18n();
  if (!entries.length) {
    return (
      <p className="lng-muted">{tr("No operator decisions yet. Nothing has been said to the caller and no alarm has been sent.")}</p>
    );
  }
  return (
    <ol className="lng-audit" aria-label={tr("Operator decisions (audit log)")}>
      {entries.map((entry) => (
        <li key={`${entry.id}-${entry.kind}`} data-kind={entry.kind}>
          <time>{formatClock(entry.atMs, true)}</time>
          <span>
            {entry.kind === "outbound-approved" && (
              <><b>{tr("Operator approved")}</b> · {tr("said to the caller in")} {tr(nameOf(entry.lang))} · <q {...(entry.lang ? textProps(entry.lang) : {})}>{entry.text}</q></>
            )}
            {entry.kind === "outbound-skipped" && (
              <><b>{tr("Operator skipped")}</b> · {tr("not said to the caller")} · <q {...(entry.lang ? textProps(entry.lang) : {})}>{entry.text}</q></>
            )}
            {entry.kind === "alarm-approved" && <b>{tr("Operator approved the alarm")}</b>}
            {entry.kind === "language-confirmed" && (
              <><b>{tr("Operator confirmed the language with the caller")}</b>: {tr(nameOf(entry.lang))}</>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}
