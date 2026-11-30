import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../i18n";
import type { IncidentRecord, IncidentRecordField, RecordReview } from "../../../shared/types";
import { Icon } from "../icons";
import type { CallActions } from "../shift/actions";
import type { CallView } from "../shift/callView";
import { Dialog } from "../ui/Dialog";
import { focusSoon } from "../ui/focus";
import { percent } from "../ui/format";
import { formatTimeOfDay } from "../ui/time";
import { recordValueText, roleText } from "./callPresentation";

export const recordFields: { key: IncidentRecordField; label: "Classification" | "Summary" | "Location" | "Caller" | "People" | "Hazards" | "Response" }[] = [
  { key: "classification", label: "Classification" },
  { key: "summary", label: "Summary" },
  { key: "location", label: "Location" },
  { key: "caller", label: "Caller" },
  { key: "people", label: "People" },
  { key: "hazards", label: "Hazards" },
  { key: "response", label: "Response" }
];

const words = (text: string) => text.trim().split(/\s+/).filter(Boolean).length;
/** What the system writes into a field where nobody has answered yet (the server's own list): writing there starts from nothing. */
const placeholderText = /^(Not confirmed|Not asked|No caller statements yet|No dispatch decision has been made)$/;
/** The bar the server applies to a review note while uncertainties remain. */
export const reviewNoteValid = (note: string): boolean => note.trim().length >= 10 && words(note) >= 2;

export function ReviewDialog({ view, record, actions, busy, error, onClose }: {
  view: CallView; record: IncidentRecord; actions: CallActions; busy: boolean; error?: string; onClose(): void;
}) {
  const { t, tr } = useI18n();
  const [acknowledged, setAcknowledged] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const uncertain = record.unconfirmedFields;
  const allAcknowledged = uncertain.every(field => acknowledged.includes(field));
  const ready = uncertain.length === 0 || (allAcknowledged && reviewNoteValid(note));
  // A button that is not yet available says what it is waiting for.
  const waitingFor = ready ? undefined
    : !allAcknowledged ? t("Acknowledge each open item to continue.")
      : t("Add a review note of at least 10 characters and two words to continue.");

  const submit = async () => {
    if (!ready || busy) return;
    const closed = await actions.closeIncident({ acknowledgedFields: acknowledged, note: note.trim(), expectedRevision: record.revision ?? 0 });
    if (closed) {
      onClose();
      // The incident is done and its record read-only: the next thing is the next call, not the top of the page.
      focusSoon('[data-focus="answer-next"]', "#op-main");
    }
  };

  // The open items are the record's own words for what is unconfirmed; the response needs saying what happened to the proposal.
  const hint = (field: string): string | undefined => {
    if (field !== "Response") return undefined;
    if (view.decision === "awaiting" || view.decision === "blocked") return t("The proposed response was not decided, so no unit was alerted from this system.");
    if (view.byHand || view.decision === "rejected") return t("No response is recorded yet: write it in the record, or acknowledge that it was handled outside this system.");
    return undefined;
  };

  return (
    <Dialog title={t("Review and close incident")} onClose={onClose} width={620}
      footer={<>
        {waitingFor && <span className="op-footer-why" role="status"><Icon name="info" size={14} />{waitingFor}</span>}
        <button type="button" className="op-btn ghost" onClick={onClose}>{t("Cancel")}</button>
        <button type="button" className="op-btn primary" disabled={!ready || busy} onClick={() => void submit()}>
          <Icon name="check" size={16} />{t("Approve record and close incident")}
        </button>
      </>}>
      <p className="op-dialog-note">{t("You are approving this record as your own. Check each field; correct anything the assistant got wrong before you close.")}</p>
      <dl className="op-review-fields">
        {recordFields.map(field => (
          <div key={field.key}><dt>{t(field.label)}</dt><dd dir="auto">{recordValueText(field.key, record[field.key], tr)}</dd></div>
        ))}
      </dl>
      {uncertain.length > 0 ? (
        <fieldset className="op-review-uncertain">
          <legend><Icon name="alert" size={14} />{t("Open items: acknowledge each one")}</legend>
          {uncertain.map(field => (
            <label key={field} className="op-check">
              <input type="checkbox" data-autofocus={field === uncertain[0] ? "" : undefined} checked={acknowledged.includes(field)}
                onChange={event => setAcknowledged(current => event.target.checked ? [...current, field] : current.filter(item => item !== field))} />
              <span>{tr(field)}{hint(field) && <small className="op-check-why">{hint(field)}</small>}</span>
            </label>
          ))}
          <label className="op-field">
            <span>{t("Review note and unresolved information")}</span>
            <textarea className="op-input" rows={3} maxLength={2000} value={note} onChange={event => setNote(event.target.value)} />
          </label>
          <p className={`op-field-hint ${note && !reviewNoteValid(note) ? "bad" : ""}`}>{t("At least 10 characters and two words.")}</p>
        </fieldset>
      ) : (
        <p className="op-review-clear"><Icon name="check-circle" size={15} className="ok" />{t("Nothing is open.")}</p>
      )}
      {error && <p className="op-field-hint bad" role="alert"><Icon name="alert" size={13} />{tr(error)}</p>}
      {view.call.state !== "ended" && <p className="op-field-hint"><Icon name="info" size={13} />{t("End the call before approving the record.")}</p>}
    </Dialog>
  );
}

/** What wrote a field when it was not typed into it: alerting a unit fills the response and location, rejecting a proposal fills the response, and confirming a fact or verifying the address fills theirs. */
type Via = "alert" | "rejection" | "confirmation" | "verification";

const viaChip = (via: Via | undefined, t: (key: "Set by your alert" | "Set by your rejection" | "Confirmed by you" | "Location verified by you" | "Edited by you") => string): string =>
  via === "alert" ? t("Set by your alert") : via === "rejection" ? t("Set by your rejection")
    : via === "confirmation" ? t("Confirmed by you") : via === "verification" ? t("Location verified by you") : t("Edited by you");

function FieldRow({ record, field, label, editable, busy, actions, sources, via, edit }: {
  record: IncidentRecord; field: IncidentRecordField; label: string; editable: boolean; busy: boolean; actions: CallActions; sources: number; via?: Via;
  /** Set when something else asked for this field to be written now. */
  edit?: number;
}) {
  const { t, tr } = useI18n();
  const [editingNow, setEditing] = useState(false);
  // The box goes with the right to write: a record that has been approved and closed takes no more edits, whatever was typed in it.
  const editing = editingNow && editable;
  useEffect(() => { if (!editable) setEditing(false); }, [editable]);
  const [draft, setDraft] = useState(record[field]);
  useEffect(() => { if (!editing) setDraft(record[field]); }, [record, field, editing]);
  // Asked to write it fresh: the current text is the draft's placeholder, not something to edit down to what happened.
  const handled = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (!edit || !editable || handled.current === edit) return;
    handled.current = edit;
    setDraft("");
    setEditing(true);
  }, [edit, editable]);
  // Leaving the box (Save, Cancel, Esc) gives the keyboard back to the pencil it came from, which the box had replaced.
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editing) focusSoon(`[data-edit-field="${field}"]`);
    wasEditing.current = editing;
  }, [editing, field]);
  // A field the system has not been able to fill ("Not confirmed") is written fresh; anything else is edited from its end.
  const startEditing = () => {
    if (placeholderText.test(record[field].trim())) setDraft("");
    setEditing(true);
  };
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const box = area.current;
    if (editing && box) box.setSelectionRange(box.value.length, box.value.length);
  }, [editing]);
  const edited = record.operatorEditedFields?.includes(field);
  const save = async () => {
    if (!draft.trim() || draft === record[field]) { setEditing(false); return; }
    if (await actions.saveRecord({ [field]: draft }, record.revision ?? 0)) setEditing(false);
  };
  return (
    <div className={`op-rr ${editing ? "editing" : ""}`}>
      <dt>{label}</dt>
      <dd>
        {editing ? (
          <div className="op-rr-edit">
            <textarea ref={area} className="op-input" rows={field === "summary" ? 4 : 2} value={draft} maxLength={10000} aria-label={label} autoFocus
              placeholder={edit && field === "response" ? t("Which unit was alerted, and when") : undefined}
              onChange={event => setDraft(event.target.value)}
              onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); setEditing(false); } if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void save(); }} />
            <div className="op-f-edit-actions">
              <button type="button" className="op-btn primary sm" disabled={busy || !draft.trim()} onClick={() => void save()}><Icon name="check" size={14} />{t("Save")}</button>
              <button type="button" className="op-btn ghost sm" onClick={() => { setDraft(record[field]); setEditing(false); }}>{t("Cancel")}</button>
              <span className="op-key-hint">{t("Ctrl+Enter saves, Esc cancels")}</span>
            </div>
          </div>
        ) : <span dir="auto" className="op-rr-value">{recordValueText(field, record[field], tr)}</span>}
      </dd>
      <dd className="op-rr-meta">
        {edited && <span className="op-chip sm op-t-cyan"><Icon name="user" size={11} />{viaChip(via, t)}</span>}
        {sources > 0 && !edited && <span className="op-rr-src" title={t("Sources in the transcript and audit trail")}>{sources === 1 ? t("1 source") : t("{count} sources", { count: sources })}</span>}
        {editable && !editing && <button type="button" className="op-icon-btn sm" data-edit-field={field} aria-label={`${t("Edit")}: ${label}`} disabled={busy} onClick={startEditing}><Icon name="edit" size={14} /></button>}
      </dd>
    </div>
  );
}

export function RecordPanel({ view, actions, busy, readOnly, edit }: {
  view: CallView; actions: CallActions; busy: boolean; readOnly: boolean;
  /** A field to open for writing, with a nonce so asking twice works. */
  edit?: { field: IncidentRecordField; nonce: number };
}) {
  const { t, tr, locale } = useI18n();
  const record = view.record;
  if (!record) {
    return <div className="op-record-empty"><Icon name="file-text" size={28} /><p>{t("The incident record is drafted from the confirmed facts as the call goes on.")}</p></div>;
  }
  const ended = view.call.state === "ended";
  const approved = record.status === "approved";
  return (
    <div className="op-record">
      <div className="op-rec-head">
        <div className="op-rh-id">
          <h2 className="op-num">{view.incidentNumber}</h2>
          <span className={`op-chip ${approved ? "op-t-mint" : "op-t-mute"}`}>{approved ? t("Approved") : t("Draft")}</span>
        </div>
        <div className="op-rh-meter"><span className="op-meter" aria-hidden="true"><i style={{ "--v": `${record.completeness}%` } as React.CSSProperties} /></span><b>{percent(record.completeness, locale)}</b><span className="op-sub">{t("complete")}</span></div>
      </div>
      {!approved && record.unconfirmedFields.length > 0 && (
        <p className="op-rec-warn"><Icon name="alert" size={15} /><b>{record.unconfirmedFields.length === 1 ? t("1 open item") : t("{count} open items", { count: record.unconfirmedFields.length })}</b>{record.unconfirmedFields.map(field => tr(field)).join(" · ")}</p>
      )}
      <dl className="op-rec-list">
        {recordFields.map(field => {
          // What a decision or a confirmation writes itself is labelled so, rather than passed off as a hand edit.
          const confirmed = view.factGroups.flatMap(group => group.facts)
            .find(item => item.byOperator && (item.fact.key === "patient" ? "people" : item.fact.key) === field.key);
          const verifiedHere = field.key === "location" && record.location === view.verifiedLocation?.label;
          // What the operator did themselves is named before what the alert wrote after it: an address they verified is theirs.
          const via: Via | undefined = verifiedHere && view.locationByOperator ? "verification"
            : view.decision === "approved" && ((field.key === "response" && / approved by human /.test(record.response)) || verifiedHere) ? "alert"
              : field.key === "response" && view.decision === "rejected" && /^Proposal rejected by human /.test(record.response) ? "rejection"
                : confirmed && confirmed.fact.value === record[field.key] ? "confirmation"
                  : undefined;
          return (
            <FieldRow key={field.key} record={record} field={field.key} label={t(field.label)} editable={!readOnly && !approved} busy={busy} actions={actions}
              sources={record.fieldSources?.[field.key]?.length ?? 0} via={via} edit={edit?.field === field.key ? edit.nonce : undefined} />
          );
        })}
      </dl>
      {approved && record.reviewedAt && (
        <p className="op-rec-reviewed"><Icon name="check-circle" size={15} className="ok" />{t("Reviewed by {role} at {time}.", { role: roleText(record.reviewedBy ?? "", tr), time: formatTimeOfDay(record.reviewedAt, locale) })}{record.reviewNote ? ` ${record.reviewNote}` : ""}</p>
      )}
      {!approved && (
        <div className="op-rec-gate">
          <h3>{t("To close this incident")}</h3>
          <ul>
            <li className={ended ? "ok" : "wait"}><Icon name={ended ? "check-circle" : "hourglass"} size={15} />{t("The call has ended")}<span>{ended ? t("done") : t("enabled when the call ends")}</span></li>
            <li className={record.unconfirmedFields.length ? "wait" : "ok"}><Icon name={record.unconfirmedFields.length ? "hourglass" : "check-circle"} size={15} />{t("Open items acknowledged")}<span>{record.unconfirmedFields.length ? t("{count} to acknowledge at review", { count: record.unconfirmedFields.length }) : t("none")}</span></li>
          </ul>
        </div>
      )}
    </div>
  );
}
