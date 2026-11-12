import { useEffect, useState } from "react";
import type { HumanRole, IncidentRecord, IncidentRecordField, RecordReview } from "../shared/types";
import { useI18n } from "./i18n";

const fields: [IncidentRecordField, string][] = [
  ["classification", "Classification"], ["summary", "Summary"], ["location", "Location"],
  ["caller", "Caller"], ["people", "People"], ["hazards", "Hazards"], ["response", "Response"]
];
const valuesOf = (record?: IncidentRecord): Record<IncidentRecordField, string> => ({
  classification: record?.classification ?? "", summary: record?.summary ?? "",
  location: record?.location ?? "", caller: record?.caller ?? "", people: record?.people ?? "",
  hazards: record?.hazards ?? "", response: record?.response ?? ""
});

export function IncidentEditor({
  record, role, canEdit, liveOpen, busy, onSave, onApprove, readOnlyEvaluation = false
}: {
  record?: IncidentRecord;
  role: HumanRole;
  canEdit: boolean;
  liveOpen: boolean;
  busy: boolean;
  onSave: (changes: Partial<Record<IncidentRecordField, string>>, revision: number) => Promise<boolean>;
  onApprove: (review: RecordReview) => Promise<boolean>;
  readOnlyEvaluation?: boolean;
}) {
  const { t, tr, locale } = useI18n();
  const [draft, setDraft] = useState(() => valuesOf(record));
  const [base, setBase] = useState(() => valuesOf(record));
  const [dirty, setDirty] = useState(false);
  const [revision, setRevision] = useState(record?.revision ?? 0);
  const [acknowledgedFields, setAcknowledged] = useState<string[]>([]);
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!dirty) {
      setDraft(valuesOf(record));
      setBase(valuesOf(record));
      setRevision(record?.revision ?? 0);
    }
  }, [record, dirty]);
  useEffect(() => {
    setAcknowledged([]);
    setNote("");
  }, [record?.id, record?.revision]);

  if (!record) return <p className="muted">{t("The incident draft will be built from confirmed facts.")}</p>;
  const uncertaintiesAcknowledged = record.unconfirmedFields.every(field => acknowledgedFields.includes(field));
  const reviewReady = !record.unconfirmedFields.length || (uncertaintiesAcknowledged && note.trim().length > 0);
  const save = async () => {
    const changes: Partial<Record<IncidentRecordField, string>> = {};
    for (const [key] of fields) if (draft[key] !== base[key]) changes[key] = draft[key];
    if (await onSave(changes, revision)) setDirty(false);
  };
  return (
    <div className="record">
      <div className="record-progress">
        <div><span className="eyebrow">{t("Draft completeness")}</span><strong>{record.completeness.toLocaleString(locale)}%</strong></div>
        <div className="progress-track"><span style={{ width: `${record.completeness}%` }} /></div>
        <span className={`record-state ${record.status}`}>{tr(record.status)}</span>
      </div>
      <div className="record-fields">
        {fields.map(([key, label]) => (
          <label key={key}>
            <span>{tr(label)}</span>
            <textarea aria-label={tr(label)} value={draft[key]} readOnly={!canEdit} disabled={busy} rows={key === "summary" ? 3 : 2}
              onChange={event => {
                if (!dirty) {
                  setBase(valuesOf(record));
                  setRevision(record.revision ?? 0);
                }
                setDraft(current => ({ ...current, [key]: event.target.value }));
                setDirty(true);
              }} />
            {!!record.fieldSources?.[key]?.length && <small>{t("source")} {record.fieldSources[key]?.join(", ")}</small>}
          </label>
        ))}
      </div>
      {dirty && <div className="record-actions">
        <button className="secondary-button" type="button" disabled={busy || fields.some(([key]) => !draft[key].trim())}
          onClick={() => void save()}>{t("Save record corrections")}</button>
        <button className="ghost-button" type="button" disabled={busy} onClick={() => setDirty(false)}>{t("Reload latest draft")}</button>
      </div>}
      {!readOnlyEvaluation && !!record.unconfirmedFields.length && <fieldset className="review-checklist">
        <legend>{t("Review every remaining uncertainty")}</legend>
        {record.unconfirmedFields.map(field => <label key={field}>
          <input type="checkbox" disabled={!canEdit || busy || liveOpen} checked={acknowledgedFields.includes(field)}
            onChange={event => setAcknowledged(current => event.target.checked ? [...current, field] : current.filter(item => item !== field))} />
          <span>{tr(field)}</span>
        </label>)}
        <label><span>{t("Review note and unresolved information")}</span>
          <textarea value={note} onChange={event => setNote(event.target.value)} disabled={!canEdit || busy || liveOpen} maxLength={2000} />
        </label>
      </fieldset>}
      {!readOnlyEvaluation && liveOpen && <p className="inline-warning">{t("End the live call before approving the record.")}</p>}
      {!readOnlyEvaluation && record.status === "draft" && <button className="secondary-button" type="button"
        disabled={!canEdit || busy || liveOpen || dirty || !reviewReady}
        onClick={() => void onApprove({ role, acknowledgedFields, note, expectedRevision: record.revision ?? 0 })}>
        {t("Review and approve record")}
      </button>}
      {record.reviewedAt && <p className="muted">{t("Reviewed by")} {record.reviewedBy} · {new Date(record.reviewedAt).toLocaleString(locale)} · {record.reviewNote}</p>}
    </div>
  );
}
