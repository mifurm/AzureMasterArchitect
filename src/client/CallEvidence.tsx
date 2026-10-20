import { useState } from "react";
import type { RecordingSummary, SimulationSession } from "../shared/types";
import { api } from "./api";
import { useI18n } from "./i18n";

export function CallEvidence({ session, onReassess }: {
  session: SimulationSession;
  onReassess?: (note: string) => Promise<boolean>;
}) {
  const { t, tr, locale } = useI18n();
  const [recordings, setRecordings] = useState<RecordingSummary[]>([]);
  const [error, setError] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [reviewNote, setReviewNote] = useState("");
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
  return <div className="call-evidence">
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
