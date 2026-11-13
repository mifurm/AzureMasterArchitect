import { useEffect, useState } from "react";
import type { AnalyticsResponse } from "../shared/analytics";
import { api } from "./api";
import { useI18n } from "./i18n";

export function AnalyticsDashboard() {
  const { t, locale } = useI18n();
  const [data, setData] = useState<AnalyticsResponse>();
  const [error, setError] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    void api.analytics().then(value => {
      if (active) setData(value);
    }).catch((failure: unknown) => {
      if (active) setError(failure instanceof Error ? failure.message : "Analytics could not load.");
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [refresh]);
  const activity = data?.activity;
  const maxDaily = Math.max(1, ...(activity?.daily.map(day => day.sessions) ?? []));
  return <section className="activity-dashboard" aria-label={t("Gathered application activity")}>
    <header className="executive-header">
      <div>
        <span className="eyebrow">MICROSOFT FABRIC · POWER BI</span>
        <h1>{t("Gathered application activity")}</h1>
        <p>{activity?.source === "documentdb"
          ? t("Measured synthetic sessions from DocumentDB. Not live emergency-service performance.")
          : t("Measured synthetic sessions from PostgreSQL. Not live emergency-service performance.")}</p>
      </div>
      <button className="secondary-button" type="button" disabled={loading} onClick={() => setRefresh(value => value + 1)}>
        {t("Refresh analytics")}
      </button>
    </header>
    {loading && <p role="status">{t("Loading activity analytics…")}</p>}
    {error && <p role="alert">{t("Analytics could not load.")} {error}</p>}
    {activity && <>
      <p className="muted">{t("Last database snapshot")}: {new Date(activity.generatedAt).toLocaleString(locale)}
        {loading || error ? ` · ${t("Previously loaded data")}` : ""}</p>
      <div className="executive-kpis">
        {([
          ["Saved sessions", activity.totalSessions],
          ["Live-mode synthetic sessions", activity.liveSessions],
          ["Completed sessions", activity.completedSessions],
          ["Sessions currently in manual mode", activity.manualSessions],
          ["Sessions with dispatch approved", activity.dispatchApprovedSessions],
          ["Unresolved gaps", activity.openGaps]
        ] as const).map(([label, count]) => <article className="executive-kpi" key={label}>
          <span>{t(label)}</span><strong>{count.toLocaleString(locale)}</strong>
        </article>)}
      </div>
      <div className="executive-main-grid">
        <article className="panel">
          <h3>{t("Session creation · last 30 days")}</h3>
          <p className="muted">{t("Totals cover all saved sessions; the trend covers the last 30 UTC days. Days without entries have zero sessions.")}</p>
          {!activity.daily.length ? <p>{t("No sessions in this period.")}</p> :
            <table className="activity-trend">
              <thead><tr><th>{t("Date")}</th><th>{t("Saved sessions")}</th><th>{t("Completed sessions")}</th></tr></thead>
              <tbody>{activity.daily.map(day => <tr key={day.date}>
                <td>{day.date}</td>
                <td><span className="activity-bar" style={{ width: `${day.sessions / maxDaily * 80}%` }} /> {day.sessions.toLocaleString(locale)}</td>
                <td>{day.completed.toLocaleString(locale)}</td>
              </tr>)}</tbody>
            </table>}
        </article>
        <article className="panel">
          <h3>{t("Processing latency")}</h3>
          <p>{t("Average server processing")}: <strong>{activity.averageProcessingMs === null ? t("Not measured") :
            `${activity.averageProcessingMs.toLocaleString(locale, { maximumFractionDigits: 1 })} ms`}</strong></p>
          <p>{t("Latency samples")}: {activity.latencySamples.toLocaleString(locale)}</p>
          <p>{t("Samples above their recorded budget")}: {activity.latencyExceededSamples.toLocaleString(locale)}</p>
          <p className="muted">{t("No handling-time, clinical-accuracy or centre-performance claims are inferred from these activity counts.")}</p>
        </article>
      </div>
      <article className="panel fabric-report-panel">
        <h2>{t("Microsoft Fabric reporting")}</h2>
        {data.fabric.status === "configured" && data.fabric.reportUrl ? <>
          <p>{t("Report configured. Sign in with an authorized Power BI account. Report freshness is shown inside the report, not by the database snapshot above.")}</p>
          <a className="secondary-button" href={data.fabric.reportUrl} target="_blank" rel="noopener noreferrer">{t("Open Power BI report")}</a>
          <iframe title={t("Microsoft Fabric reporting")} src={data.fabric.reportUrl} allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
        </> : <div className="fabric-setup">
          <strong>{t("Fabric workspace not configured")}</strong>
          {activity.source === "documentdb" ? <p>{t("Fabric SQL analytics views are unavailable with DocumentDB. No data has been sent to Fabric by this application.")}</p> : <>
            <p>{t("The ingestion contract and deployment assets are ready. No data has been sent to Fabric by this application.")}</p>
            <ol>
              <li>{t("Create a capacity-backed Fabric workspace and Lakehouse.")}</li>
              <li>{t("Connect Data Factory to the read-only analytics views and schedule snapshot ingestion.")}</li>
              <li>{t("Publish the Power BI report, grant viewer access and configure workspace, report and tenant IDs.")}</li>
            </ol>
            <p>{t("The activity visuals above query PostgreSQL directly; they are not Fabric-hosted visuals.")}</p>
          </>}
        </div>}
      </article>
    </>}
  </section>;
}
