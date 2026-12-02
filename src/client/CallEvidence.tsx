import { useRef, useState } from "react";
import type { Language, RecordingSummary, ShadowReview, ShadowReviewInput, SimulationSession } from "../shared/types";
import { api } from "./api";
import { useI18n } from "./i18n";

const referenceLanguages: Language[] = ["Finnish", "Swedish", "English", "Polish", "Russian", "Ukrainian", "Arabic", "Sámi", "Unsupported"];
const areas: ShadowReviewInput["area"][] = ["transcript", "translation", "facts", "draft"];
const outcomes: ShadowReviewInput["outcome"][] = ["match", "omitted", "meaning-changed", "uncertain"];

function ShadowReviewPanel({ session, onReview, busy }: {
  session: SimulationSession;
  onReview?: (review: ShadowReviewInput) => Promise<boolean>;
  busy: boolean;
}) {
  const { t, tr } = useI18n();
  const [referenceId, setReferenceId] = useState("");
  const [language, setLanguage] = useState<Language | "">("");
  const [sourceLineId, setSourceLineId] = useState("");
  const [area, setArea] = useState<ShadowReviewInput["area"] | "">("");
  const [finding, setFinding] = useState("");
  const [outcome, setOutcome] = useState<ShadowReviewInput["outcome"] | "">("");
  const [note, setNote] = useState("");
  const [supersedesId, setSupersedesId] = useState<string>();
  const attempt = useRef<{ key: string; id: string } | undefined>(undefined);
  const reviews = session.shadowReviews ?? [];
  const superseded = new Set(reviews.flatMap(review => review.supersedesId ? [review.supersedesId] : []));
  const current = reviews.filter(review => !superseded.has(review.id));
  const speechLines = session.transcript.filter(line => line.source === "speech");
  const reset = () => {
    setReferenceId(""); setLanguage(""); setSourceLineId(""); setArea("");
    setFinding(""); setOutcome(""); setNote(""); setSupersedesId(undefined);
    attempt.current = undefined;
  };
  const correct = (review: ShadowReview) => {
    setReferenceId(review.referenceId); setLanguage(review.referenceLanguage);
    setSourceLineId(review.sourceLineId ?? ""); setArea(review.area); setFinding(review.finding);
    setOutcome(review.outcome); setNote(review.note); setSupersedesId(review.id);
    attempt.current = undefined;
  };
  const submit = async () => {
    if (!onReview || !language || !area || !outcome) return;
    const data = {
      referenceId: referenceId.trim(), referenceLanguage: language,
      ...(sourceLineId ? { sourceLineId } : {}), area, finding: finding.trim(), outcome, note: note.trim(),
      ...(supersedesId ? { supersedesId } : {})
    };
    const key = JSON.stringify(data);
    if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    if (await onReview({ ...data, id: attempt.current.id })) reset();
  };
  return <section aria-label={t("Synthetic shadow review")}>
    <h3>{t("Synthetic shadow review")}</h3>
    <p>{t("Use an independent synthetic reference, not the machine transcript as ground truth. Review counts cover only selected findings and are not an operational safety evaluation.")}</p>
    <p>{t("Reviewer roles are simulated and are not authenticated.")}</p>
    <p>{t("Current reviewed findings")}: {current.length}</p>
    {referenceLanguages.map(item => {
      const subset = current.filter(review => review.referenceLanguage === item);
      if (!subset.length) return null;
      return <p key={item}>{tr(item)} · n={subset.length} · {tr("match")}: {subset.filter(review => review.outcome === "match").length}
        {" · "}{tr("omitted")}: {subset.filter(review => review.outcome === "omitted").length}
        {" · "}{tr("meaning-changed")}: {subset.filter(review => review.outcome === "meaning-changed").length}
        {" · "}{tr("uncertain")}: {subset.filter(review => review.outcome === "uncertain").length}</p>;
    })}
    {current.map(review => <article className="call-gap" key={review.id}>
      <strong>{review.referenceId} · {tr(review.referenceLanguage)} · {tr(review.area)} · {tr(review.outcome)}</strong>
      <p>{review.finding} — {review.note}</p>
      <small>{review.sourceLineId ?? t("No matching recognized turn")}</small>
      {onReview && <button type="button" className="ghost-button" disabled={busy}
        onClick={() => correct(review)}>{t("Correct this review")}</button>}
    </article>)}
    {!session.callClosed && <p>{t("End the synthetic shadow capture before reviewing its outputs.")}</p>}
    {session.callClosed && onReview && <div className="review-checklist">
      {supersedesId && <p>{t("Correcting an existing review; earlier evidence remains in the audit history.")}</p>}
      <label>{t("Synthetic reference ID")}
        <input value={referenceId} maxLength={200} disabled={busy || !!supersedesId}
          onChange={event => setReferenceId(event.target.value)} />
      </label>
      <label>{t("Reference language")}
        <select value={language} disabled={busy} onChange={event =>
          setLanguage(referenceLanguages.find(item => item === event.target.value) ?? "")}>
          <option value="">{t("Select a language")}</option>
          {referenceLanguages.map(item => <option key={item} value={item}>{tr(item)}</option>)}
        </select>
      </label>
      <label>{t("Matched recognized turn (optional)")}
        <select value={sourceLineId} disabled={busy} onChange={event => setSourceLineId(event.target.value)}>
          <option value="">{t("No matching recognized turn")}</option>
          {speechLines.map(line => <option key={line.id} value={line.id}>
            {line.id} · {line.original.slice(0, 80)}
          </option>)}
        </select>
      </label>
      <label>{t("Output area")}
        <select value={area} disabled={busy || !!supersedesId} onChange={event =>
          setArea(areas.find(item => item === event.target.value) ?? "")}>
          <option value="">{t("Select an output area")}</option>
          {areas.map(item => <option key={item} value={item}>{tr(item)}</option>)}
        </select>
      </label>
      <label>{t("Reference finding")}
        <input value={finding} maxLength={200} disabled={busy || !!supersedesId}
          onChange={event => setFinding(event.target.value)} />
      </label>
      <label>{t("Review outcome")}
        <select value={outcome} disabled={busy} onChange={event =>
          setOutcome(outcomes.find(item => item === event.target.value) ?? "")}>
          <option value="">{t("Select an outcome")}</option>
          {outcomes.map(item => <option key={item} value={item}>{tr(item)}</option>)}
        </select>
      </label>
      <label>{t("Review explanation")}
        <textarea value={note} maxLength={2000} disabled={busy} onChange={event => setNote(event.target.value)} />
      </label>
      <button type="button" className="secondary-button"
        disabled={busy || !referenceId.trim() || !language || !area || !finding.trim() || !outcome || !note.trim()}
        onClick={() => void submit()}>{t("Save synthetic review")}</button>
      {supersedesId && <button type="button" className="ghost-button" disabled={busy} onClick={reset}>{t("Cancel correction")}</button>}
    </div>}
  </section>;
}

export function CallEvidence({ session, onReassess, onReviewResponse, onShadowReview, busy = false }: {
  session: SimulationSession;
  onReassess?: (note: string) => Promise<boolean>;
  onReviewResponse?: (note: string, sourceLineId: string) => Promise<boolean>;
  onShadowReview?: (review: ShadowReviewInput) => Promise<boolean>;
  busy?: boolean;
}) {
  const { t, tr, locale } = useI18n();
  const [recordings, setRecordings] = useState<RecordingSummary[]>([]);
  const [error, setError] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [reviewNote, setReviewNote] = useState("");
  const [responseNote, setResponseNote] = useState("");
  const [reviewedSource, setReviewedSource] = useState<string>();
  const refresh = async () => {
    setError(undefined);
    setLoading(true);
    try {
      const result = await api.recordings(session.id);
      if (!Array.isArray(result)) throw new Error("Recording metadata response is invalid.");
      setRecordings(result);
      setLoaded(true);
    } catch (caught) {
      console.error("Recording evidence could not be loaded.", caught);
      setError(caught instanceof Error ? caught.message : "Recording evidence could not be loaded.");
      setLoaded(false);
    } finally {
      setLoading(false);
    }
  };
  const timings = (session.latency ?? []).filter(sample => sample.stage === "transcript-processing")
    .map(sample => sample.durationMs).sort((left, right) => left - right);
  const percentile = (fraction: number) => timings[Math.max(0, Math.ceil(timings.length * fraction) - 1)];
  const responseGap = session.gaps?.find(gap => gap.id === "dispatch:review" && gap.status === "open");
  const latestResponseSource = responseGap?.sourceLineIds.at(-1);
  return <div className="call-evidence">
    {session.assistanceMode === "shadow" && <ShadowReviewPanel session={session} onReview={onShadowReview} busy={busy} />}
    {session.protocolEvidence && <p className="inline-warning">{session.protocolEvidence.explanation}</p>}
    {!!session.gaps?.length && <section>
      <h3>{t("Call gaps and resolution")}</h3>
      {session.gaps.map(gap => <article className={`call-gap gap-${gap.status}`} key={gap.id}>
        <strong>{gap.status === "open" ? t("Open") : gap.status === "resolved" ? t("Resolved") : t("Escalated")}</strong>
        <p><b>{t("Assessment")}:</b> {gap.assessment}</p>
        {gap.action && <p><b>{t("Action")}:</b> {gap.action}</p>}
        {gap.check && <p><b>{t("Check")}:</b> {gap.check}</p>}
        {gap.adjustment && <p><b>{t("Adjustment")}:</b> {gap.adjustment}</p>}
        <small>{t("source")} {gap.sourceLineIds.join(", ")}</small>
      </article>)}
      {session.callClosed && onReassess && !session.dispatchApproved && <label className="review-checklist">
        <span>{t("Gap-review reason")}</span>
        <textarea value={reviewNote} maxLength={2000} onChange={event => setReviewNote(event.target.value)} />
        <button type="button" className="secondary-button" disabled={!reviewNote.trim()}
          onClick={() => void onReassess(reviewNote).then(success => { if (success) setReviewNote(""); })}>{t("Reassess resolved gaps")}</button>
      </label>}
      {responseGap && onReviewResponse && <div className="review-checklist">
        <label><span>{t("Response review note")}</span>
          <textarea value={responseNote} maxLength={2000} disabled={busy} onChange={event => {
            setReviewedSource(current => current ?? latestResponseSource);
            setResponseNote(event.target.value);
          }} />
        </label>
        {reviewedSource && reviewedSource !== latestResponseSource && <>
          <p>{t("The response evidence changed. Reload this review before acknowledging.")}</p>
          <button type="button" className="ghost-button" disabled={busy} onClick={() => {
            setResponseNote("");
            setReviewedSource(undefined);
          }}>{t("Reload latest response evidence")}</button>
        </>}
        <button type="button" className="secondary-button"
          disabled={busy || !responseNote.trim() || !reviewedSource || reviewedSource !== latestResponseSource}
          onClick={() => {
            if (!reviewedSource) return;
            void onReviewResponse(responseNote, reviewedSource).then(success => {
              if (success) { setResponseNote(""); setReviewedSource(undefined); }
            });
          }}>{t("Review updated response evidence")}</button>
      </div>}
    </section>}
    {!!timings.length && <section>
      <h3>{t("Measured processing latency")}</h3>
      <p>n={timings.length.toLocaleString(locale)} · p50={percentile(0.5)?.toLocaleString(locale, { maximumFractionDigits: 2 })}ms · p95={percentile(0.95)?.toLocaleString(locale, { maximumFractionDigits: 2 })}ms</p>
      <p className="muted">{t("No approved operational latency threshold is claimed.")}</p>
    </section>}
    <section>
      <h3>{t("Recording evidence")}</h3>
      <button className="ghost-button" type="button" disabled={loading} onClick={() => void refresh()}>{t("Refresh recording evidence")}</button>
      {error && <p className="error-banner" role="alert">{tr(error)}</p>}
      {!loaded && !error && <p className="muted">{t("Load recording evidence to inspect attached audio.")}</p>}
      {loaded && !recordings.length && <p className="muted">{t("No recording is attached to this call.")}</p>}
      {recordings.map(recording => <article key={recording.id}>
        <p>{recording.id} · {recording.contentType} · {recording.byteLength.toLocaleString(locale)} B · {recording.status === "completed" ? t("Complete") : t("Incomplete")}</p>
        {recording.byteLength > 0 && <audio controls preload="none"
          src={`/api/sessions/${encodeURIComponent(session.id)}/recordings/${encodeURIComponent(recording.id)}/audio`} />}
      </article>)}
    </section>
  </div>;
}
