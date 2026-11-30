import { useEffect, useMemo, useState } from "react";
import { api } from "../../api";
import type { ActivityAnalytics } from "../../../shared/analytics";
import { actual2025 } from "../../../shared/ministry/core/baseline";
import { useI18n } from "../../i18n";
import { Icon } from "../icons";
import { buildCallView, type CallView } from "../shift/callView";
import { useHealth, type Level } from "../shift/health";
import { formatDuration, languageCode, shiftMetrics, type ShiftCall } from "../shift/model";
import { useNow, useShiftState } from "../shift/ShiftProvider";
import { formatShortTime } from "../ui/time";
import { callStateMeta } from "../workstation/callPresentation";
import { EmptyState, PageHeader, Stat, StatusChip, type Tone } from "./parts";

const callState = callStateMeta;

const levelTone: Record<Level, Tone> = { ok: "ok", degraded: "warn", down: "bad", unknown: "mute" };

function LevelChip({ level, ok }: { level: Level; ok: string }) {
  const { t } = useI18n();
  return (
    <StatusChip tone={levelTone[level]} icon={level === "ok" ? "check-circle" : level === "unknown" ? "hourglass" : "alert-circle"}>
      {level === "ok" ? ok : level === "degraded" ? t("Degraded") : level === "down" ? t("Offline") : "…"}
    </StatusChip>
  );
}

/** How long each answered contact waited, against the Agency's published mean, so a slow answer is visible at once. */
function AnswerTimes({ rows }: { rows: { call: ShiftCall; view: CallView }[] }) {
  const { t } = useI18n();
  const answered = rows.filter(row => row.call.answeredAt !== undefined).slice(0, 8);
  if (answered.length === 0) return null;
  const reference = actual2025.meanAnswerSeconds;
  const waits = answered.map(row => (row.call.answeredAt! - row.call.arrivedAt) / 1000);
  const scale = Math.max(reference * 3, ...waits);
  return (
    <section className="op-panel op-answers" aria-labelledby="op-ans-h">
      <header className="op-panel-h">
        <h2 id="op-ans-h"><Icon name="clock" size={16} />{t("Answer times")}</h2>
        <span className="op-sub op-push"><i className="op-ans-ref" aria-hidden="true" />{t("Published mean {seconds} s", { seconds: reference })}</span>
      </header>
      <ul className="op-ans-list">
        {answered.map(({ call }, index) => (
          <li key={call.id}>
            <span className="op-num">#{call.sequence}</span>
            <span className="op-ans-track" aria-hidden="true">
              <i className={waits[index] > reference * 2 ? "slow" : ""} style={{ width: `${Math.max(2, (waits[index] / scale) * 100)}%` }} />
              <b style={{ left: `${(reference / scale) * 100}%` }} />
            </span>
            <span className="op-num">{formatDuration(waits[index] * 1000)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The last days of the platform's own activity, one bar a day; the numbers are the service's, not this shift's. */
function ActivityBars({ daily }: { daily: ActivityAnalytics["daily"] }) {
  const { t, locale } = useI18n();
  const slots = 14;
  const last = daily.length ? Date.parse(daily[daily.length - 1].date) : Date.now();
  const bySlot = new Map(daily.map(day => [day.date, day.sessions]));
  const days = Array.from({ length: slots }, (_, index) => {
    const date = new Date(last - (slots - 1 - index) * 86_400_000).toISOString().slice(0, 10);
    return { date, sessions: bySlot.get(date) ?? 0 };
  });
  const peak = Math.max(1, ...days.map(day => day.sessions));
  const short = (date: string) => new Intl.DateTimeFormat(locale, { day: "numeric", month: "numeric", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
  return (
    <div className="op-act-chart" role="img" aria-label={t("Sessions per day")}>
      <div className="op-act-y" aria-hidden="true"><span>{peak}</span><span>0</span></div>
      <div className="op-act-cols" aria-hidden="true">
        {days.map(day => (
          <span key={day.date} className="op-act-col" title={`${short(day.date)}: ${day.sessions}`}>
            <i className={day.sessions === 0 ? "none" : ""} style={{ height: day.sessions === 0 ? undefined : `${Math.max(4, (day.sessions / peak) * 100)}%` }} />
          </span>
        ))}
      </div>
      <div className="op-act-x" aria-hidden="true"><span>{short(days[0].date)}</span><span>{short(days[days.length - 1].date)}</span></div>
    </div>
  );
}

/**
 * Every contact of the shift on one clock: how long it waited, how long it was on the line and how long it took to close.
 * It shows where the time went, with nothing but the contacts' own timestamps.
 */
function ShiftTimeline({ rows }: { rows: { call: ShiftCall; view: CallView }[] }) {
  const { t, tr, locale } = useI18n();
  const now = useNow();
  const calls = [...rows].reverse();
  if (calls.length === 0) return null;
  const start = Math.min(...calls.map(row => row.call.arrivedAt));
  const span = Math.max(60_000, now - start);
  const at = (time: number) => Math.min(100, Math.max(0, ((time - start) / span) * 100));
  // A segment is at least a sliver wide, so a very short wait is still there to see.
  const segment = (from: number, to: number) => ({ left: `${at(from)}%`, width: `${Math.max(0.8, at(to) - at(from))}%` });

  return (
    <section className="op-panel op-timeline" aria-labelledby="op-tl-h">
      <header className="op-panel-h">
        <h2 id="op-tl-h"><Icon name="activity" size={16} />{t("Shift timeline")}</h2>
        <span className="op-sub op-push op-tl-key" aria-hidden="true">
          <span><i className="wait" />{t("Waited")}</span><span><i className="talk" />{t("On call")}</span><span><i className="wrap" />{t("Wrap-up")}</span>
        </span>
      </header>
      <ul className="op-tl">
        {calls.map(({ call, view }) => {
          const answered = call.answeredAt;
          const ended = call.endedAt;
          const closed = call.closedAt ?? (call.state === "ended" ? now : undefined);
          const stopWaiting = answered ?? call.overflowedAt ?? now;
          const parts = [
            `${t("Waited")} ${formatDuration(stopWaiting - call.arrivedAt)}`,
            answered ? `${t("On call")} ${formatDuration((ended ?? now) - answered)}` : "",
            ended ? `${t("Wrap-up")} ${formatDuration((closed ?? now) - ended)}` : ""
          ].filter(Boolean);
          return (
            <li key={call.id} title={parts.join(" · ")}>
              <span className="op-tl-id op-num">{view.incidentNumber ?? tr(call.template.number)}</span>
              <span className="op-tl-track" aria-hidden="true">
                <i className="wait" style={segment(call.arrivedAt, stopWaiting)} />
                {answered && <i className="talk" style={segment(answered, ended ?? now)} />}
                {ended && <i className="wrap" style={segment(ended, closed ?? now)} />}
              </span>
              <span className="op-sr-only">{parts.join(", ")}</span>
            </li>
          );
        })}
      </ul>
      <p className="op-tl-axis" aria-hidden="true"><span>{formatShortTime(start, locale)}</span><span>{formatShortTime(now, locale)}</span></p>
    </section>
  );
}

/** The shift at a glance: the day's numbers, every contact it has handled, and the health of what the desk relies on. */
export function ShiftPage() {
  const { t, tr, locale } = useI18n();
  const { calls, runtime } = useShiftState();
  const health = useHealth();
  const now = useNow();
  const metrics = shiftMetrics(calls, now);
  const [analytics, setAnalytics] = useState<ActivityAnalytics | "unavailable">();

  useEffect(() => {
    let active = true;
    api.analytics().then(response => { if (active) setAnalytics(response.activity); }).catch(() => { if (active) setAnalytics("unavailable"); });
    return () => { active = false; };
  }, []);

  const rows = useMemo(() => calls.map(call => ({ call, view: buildCallView(call, runtime[call.id]) })).sort((a, b) => b.call.sequence - a.call.sequence), [calls, runtime]);
  const alerts = rows.filter(row => row.view.alertedUnitId).length;
  const outcome = (row: (typeof rows)[number]) => {
    if (row.call.state === "overflowed") return t("Handed to ERC {centre}", { centre: row.call.overflowCentre ?? "" });
    if (row.view.alertedUnitId) return t("Alerted {unit}", { unit: row.view.alertedUnitId });
    if (row.view.decision === "rejected" || (row.view.byHand && row.view.recordedResponse)) return t("Handled by hand");
    // The same words the call header and the response card use for an incident closed over a proposal nobody decided.
    if (row.view.decision === "undecided") return t("Closed without a decision");
    if (row.view.nonUrgent && row.call.state === "closed") return t("No unit needed");
    return row.call.state === "closed" ? t("Closed without an alert") : "—";
  };

  return (
    <div className="op-pg">
      <PageHeader icon="calendar" title={t("Shift")} subtitle={t("This workstation's shift so far, and what the desk depends on.")} />

      <div className="op-stats">
        <Stat label={t("Answered")} value={String(metrics.answered)} />
        <Stat label={t("Average answer time")} value={metrics.averageAnswerMs === undefined ? "—" : formatDuration(metrics.averageAnswerMs)} sub={t("Published mean {seconds} s", { seconds: actual2025.meanAnswerSeconds })} />
        <Stat label={t("Longest wait now")} value={metrics.waiting ? formatDuration(metrics.longestWaitMs) : "—"} tone={metrics.longestWaitMs >= 30_000 ? "warn" : undefined} />
        <Stat label={t("Incidents closed")} value={String(metrics.closed)} sub={metrics.wrapUp ? t("{count} in wrap-up", { count: metrics.wrapUp }) : undefined} />
        <Stat label={t("Units alerted")} value={String(alerts)} />
        <Stat label={t("Handed to other centres")} value={String(metrics.overflowed)} />
      </div>

      <div className="op-shift-layout">
        <div className="op-shift-main">
        <section className="op-panel op-shift-calls">
          <header className="op-panel-h"><h2 id="op-shift-calls-h"><Icon name="list" size={16} />{t("Contacts this shift")}</h2></header>
          {rows.length === 0 ? (
            <EmptyState icon="inbox" title={t("No contact yet")}>{t("Calls arrive on their own while you are available.")}</EmptyState>
          ) : (
            <div className="op-table-wrap" tabIndex={0} role="region" aria-label={t("Contacts this shift")}>
              <table className="op-table">
                <thead>
                  <tr>
                    <th scope="col">#</th>
                    <th scope="col">{t("Contact")}</th>
                    <th scope="col">{t("Status")}</th>
                    <th scope="col">{t("Arrived")}</th>
                    <th scope="col">{t("Wait")}</th>
                    <th scope="col">{t("Duration")}</th>
                    <th scope="col">{t("Outcome")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ call, view }) => {
                    const meta = callState[call.state];
                    const endedAt = call.endedAt ?? (call.state === "active" || call.state === "held" ? now : undefined);
                    return (
                      <tr key={call.id}>
                        <td className="op-num">{call.sequence}</td>
                        <td>
                          <span className="op-cell-main op-num">{view.incidentNumber ?? tr(call.template.number)}</span>
                          <span className="op-lang" title={tr(call.template.language)}>{languageCode(call.template.language)}</span>
                        </td>
                        <td><StatusChip tone={meta.tone}>{t(meta.label)}</StatusChip></td>
                        <td className="op-nowrap">{formatShortTime(call.arrivedAt, locale)}</td>
                        <td className="op-nowrap op-num">{call.answeredAt ? formatDuration(call.answeredAt - call.arrivedAt) : call.overflowedAt ? formatDuration(call.overflowedAt - call.arrivedAt) : formatDuration(now - call.arrivedAt)}</td>
                        <td className="op-nowrap op-num">{call.answeredAt && endedAt ? formatDuration(endedAt - call.answeredAt) : "—"}</td>
                        <td>{outcome({ call, view })}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <ShiftTimeline rows={rows} />
        <AnswerTimes rows={rows} />
        </div>

        <div className="op-shift-side" role="region" aria-label={t("Systems and platform activity")} tabIndex={0}>
          <section className="op-panel" aria-labelledby="op-sys-h">
            <header className="op-panel-h"><h2 id="op-sys-h"><Icon name="cpu" size={16} />{t("Systems")}</h2></header>
            <ul className="op-sys">
              <li><span>{t("Telephony")}</span><StatusChip tone="mute" icon="info">{t("Simulated")}</StatusChip></li>
              <li><span>ERICA</span><StatusChip tone="mute" icon="info">{t("Simulated")}</StatusChip></li>
              <li><span>{t("Workstation service")}</span><LevelChip level={health.service} ok={t("In service")} /></li>
              <li><span>{t("Storage")}</span><LevelChip level={health.storage} ok={t("In service")} /></li>
              <li><span>{t("AI assist")}</span><LevelChip level={health.assist} ok={t("In service")} /></li>
              <li><span>{t("Maps")}</span><StatusChip tone={health.maps === "azure" ? "ok" : "mute"}>{health.maps === "azure" ? t("Azure Maps") : t("Schematic")}</StatusChip></li>
            </ul>
            {health.dependencies.length > 0 && (
              <>
                <h3 className="op-sys-sub">{t("Outbound dependencies")}</h3>
                <ul className="op-sys">
                  {health.dependencies.map(dependency => (
                    <li key={dependency.name}>
                      <span className="op-num">{dependency.name}</span>
                      <StatusChip tone={dependency.state === "closed" ? "ok" : dependency.state === "open" ? "bad" : "warn"}>{t(dependency.state === "closed" ? "Normal" : dependency.state === "open" ? "Circuit open" : "Recovering")}</StatusChip>
                    </li>
                  ))}
                </ul>
              </>
            )}
            <p className="op-sys-note"><Icon name="info" size={13} />{t("This environment has no telephony; calls are simulated.")}</p>
          </section>

          <section className="op-panel" aria-labelledby="op-act-h">
            <header className="op-panel-h"><h2 id="op-act-h"><Icon name="activity" size={16} />{t("Platform activity")}</h2><span className="op-chip sm op-t-mute">{t("all shifts")}</span></header>
            {analytics === undefined && <p className="op-empty-line">{t("Loading…")}</p>}
            {analytics === "unavailable" && <p className="op-empty-line">{t("The activity figures could not be loaded.")}</p>}
            {analytics && analytics !== "unavailable" && (() => {
              const activeDays = analytics.daily.filter(day => day.sessions > 0).length;
              return (
                <div className="op-act">
                  <div className="op-act-stats">
                    <Stat label={t("Sessions")} value={String(analytics.totalSessions)} />
                    <Stat label={t("Completed")} value={String(analytics.completedSessions)} />
                    <Stat label={t("Alerts approved")} value={String(analytics.dispatchApprovedSessions)} />
                    {analytics.averageProcessingMs !== null && <Stat label={t("Average processing time")} value={`${Math.round(analytics.averageProcessingMs)} ms`} />}
                  </div>
                  {activeDays >= 2
                    ? <><ActivityBars daily={analytics.daily} /><p className="op-sub">{t("Sessions per day, last 14 days. Synthetic data.")}</p></>
                    : <p className="op-sub">{t("A daily chart appears once there is more than one day of history. Synthetic data.")}</p>}
                </div>
              );
            })()}
          </section>
        </div>
      </div>
    </div>
  );
}
