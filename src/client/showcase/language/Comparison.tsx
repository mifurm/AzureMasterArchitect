import { actual2025 } from "../../../shared/ministry/core/baseline";
import type { CallRangeSummary, LaneResult, RangeSummary } from "../../../shared/ministry/core/call-model";
import { emsAlarmDelayTargetSeconds } from "../../../shared/ministry/core/call-model";
import { languages } from "../../../shared/ministry/core/languages";
import { useI18n } from "../../i18n";
import { Callout, Card, ProvenanceBadge, Slider, Stat, formatClock } from "../core";
import { defaultKnobs, formatDelta, type Knobs } from "../hero/knobs";
import type { Annual } from "./annual";
import { BridgeTimeline, timelineKinds, type TimelineLane } from "./BridgeTimeline";
import { milestoneRows, type ScenarioPlan } from "./timeline";

function LaneClock({ title, eyebrow, lane, nowMs, tone, status }: {
  title: string; eyebrow: string; lane: LaneResult; nowMs: number; tone: "today" | "bridge"; status?: string;
}) {
  const { tr } = useI18n();
  const alarmed = nowMs >= lane.alarmAtMs;
  const waiting = lane.tasks.find((task) => task.id === "wait-interpreter" && task.startMs <= nowMs && nowMs < task.endMs);
  const active = lane.tasks.filter((task) => task.startMs <= nowMs && nowMs < task.endMs && task.actor !== "caller"
    && task.id !== "write-record" && task.id !== "review-record");
  return (
    <section className={`lng-lane lng-lane-${tone} ${alarmed ? "sent" : ""}`} aria-label={tr(title)}>
      <header>
        <div><span className="eyebrow">{tr(eyebrow)}</span><h4>{tr(title)}</h4></div>
        <div className="lng-watch" role="timer" aria-label={tr("Elapsed time since the call was answered")}>
          <strong>{formatClock(Math.min(nowMs, lane.alarmAtMs), true)}</strong>
          <span className={alarmed ? "lng-chip on" : "lng-chip"}>
            {alarmed ? `${tr("ALARM SENT")} ${formatClock(lane.alarmAtMs)}` : tr("alarm pending")}
          </span>
        </div>
      </header>
      {waiting && (
        <div className="lng-waiting" role="status">
          <b>{formatClock(nowMs - waiting.startMs)}</b> {tr("The caller is waiting for an interpreter to connect. No usable information yet.")}
        </div>
      )}
      {status && <p className="lng-lane-status">{status}</p>}
      {!waiting && (
        <p className="lng-activity" aria-live="off">
          <span className="lng-muted">{tr("Right now")}:</span>{" "}
          {active.length === 0
            ? <span className="lng-muted">{tr(alarmed ? "Alarm sent — completing the record" : "Listening")}</span>
            : active.map((task) => <span key={task.id} className={`lng-activity-item lng-act-${task.actor}`}>{tr(task.label)}</span>)}
        </p>
      )}
    </section>
  );
}

const triple = (range: RangeSummary, format: (ms: number) => string) => (
  <>
    <td>{format(range.p10)}</td><td><b>{format(range.p50)}</b></td><td>{format(range.p90)}</td>
  </>
);

function MilestoneTable({ plan, nowMs, rightLabel }: { plan: ScenarioPlan; nowMs: number; rightLabel: string }) {
  const { tr } = useI18n();
  const rows = milestoneRows(plan);
  const withBridge = plan.mode !== "human";
  const cell = (ms: number | undefined) => ms === undefined
    ? <td className="lng-na">—</td>
    : <td className={nowMs >= ms ? "reached" : ""}>{formatClock(ms, true)}</td>;
  return (
    <table className="k-table lng-milestones">
      <caption className="lng-sr">{tr("Milestones of both lanes in the call model's reference run")}</caption>
      <thead>
        <tr>
          <th scope="col">{tr("Milestone")}</th>
          <th scope="col">{tr("Today")}</th>
          {withBridge && <th scope="col">{tr(rightLabel)}</th>}
          {withBridge && <th scope="col">{tr("Difference")}</th>}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, index) => (
          <tr key={row.id} className={index > 0 && row.group !== rows[index - 1].group ? "lng-split" : ""}>
            <th scope="row">{tr(row.label)}</th>
            {cell(row.todayMs)}
            {withBridge && cell(row.bridgeMs)}
            {withBridge && (
              <td className={`lng-delta ${row.bridgeMs !== undefined && row.todayMs !== undefined && row.bridgeMs > row.todayMs ? "later" : ""}`}>
                {row.todayMs !== undefined && row.bridgeMs !== undefined && row.group === "operator"
                  ? formatDelta(row.bridgeMs - row.todayMs) : ""}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RangeTable({ range, rightLabel }: { range: CallRangeSummary; rightLabel: string }) {
  const { tr, locale } = useI18n();
  const time = (ms: number) => formatClock(ms);
  return (
    <table className="k-table lng-range">
      <caption>{tr("Modelled range over")} {range.draws.toLocaleString(locale)} {tr("assumption draws")} <ProvenanceBadge kind="modelled" /></caption>
      <thead>
        <tr><th scope="col"><span className="lng-sr">{tr("Measure")}</span></th><th scope="col">P10</th><th scope="col">P50</th><th scope="col">P90</th></tr>
      </thead>
      <tbody>
        <tr><th scope="row">{tr("Today")}: {tr("until the operator understands the caller")}</th>{triple(range.firstUsableInfoToday, time)}</tr>
        <tr><th scope="row">{tr(rightLabel)}: {tr("until the operator understands the caller")}</th>{triple(range.firstUsableInfoAssisted, time)}</tr>
        <tr><th scope="row">{tr("Today")}: {tr("answer → alarm")}</th>{triple(range.alarmToday, time)}</tr>
        <tr><th scope="row">{tr(rightLabel)}: {tr("answer → alarm")}</th>{triple(range.alarmAssisted, time)}</tr>
        <tr className="lng-total"><th scope="row">{tr("Alarm earlier by")}</th>{triple(range.alarmDelta, formatDelta)}</tr>
      </tbody>
    </table>
  );
}

function AnnualCard({ annual, selected }: { annual: Annual; selected: string }) {
  const { tr, locale } = useI18n();
  const n = (value: number) => value.toLocaleString(locale);
  const minutes = (value: number) => Math.round(value).toLocaleString(locale);
  const hours = (value: number) => Math.round(value).toLocaleString(locale);
  const share = Math.round((annual.coveredCalls / annual.allCalls) * 100);
  return (
    <Card title="Per year: caller-side minutes removed" aside={<ProvenanceBadge kind="modelled" />}>
      <div className="k-grid stats">
        <Stat label="Interpreted calls in 2025" value={n(annual.allCalls)} provenance="published"
          sub={`${actual2025.interpreted.languages} ${tr("languages")} · +${Math.round((actual2025.interpreted.calls / actual2025.interpreted.callsPrevYear - 1) * 100)}% ${tr("on the year before")}`} />
        <Stat label="In the three itemised languages" value={n(annual.coveredCalls)} provenance="published"
          sub={`${share}% · ${tr("the other")} ${annual.otherLanguages} ${tr("languages")} (${n(annual.otherCalls)} ${tr("calls")}) ${tr("are not itemised and are not counted")}`} />
        <Stat label="Caller-side minutes removed per year" tone="good" provenance="modelled"
          value={`${minutes(annual.callerMinutes.p50)} min`}
          sub={`≈ ${hours(annual.callerHours.p50)} h · P10–P90 ${hours(annual.callerHours.p10)}–${hours(annual.callerHours.p90)} h`} />
      </div>
      <table className="k-table lng-annual">
        <thead>
          <tr>
            <th scope="col">{tr("Language")}</th>
            <th scope="col">{tr("Calls in 2025")} <ProvenanceBadge kind="published" /></th>
            <th scope="col">{tr("Minutes earlier per call, P50 (P10–P90)")} <ProvenanceBadge kind="modelled" /></th>
            <th scope="col">{tr("Minutes per year, P50")} <ProvenanceBadge kind="modelled" /></th>
          </tr>
        </thead>
        <tbody>
          {annual.rows.map((row) => (
            <tr key={row.lang} className={languages[row.lang].englishName === selected ? "lng-selected" : ""}>
              <th scope="row">{tr(languages[row.lang].englishName)}</th>
              <td>{n(row.calls)}</td>
              <td>{row.earlierMinutes.p50.toFixed(1)} ({row.earlierMinutes.p10.toFixed(1)}–{row.earlierMinutes.p90.toFixed(1)})</td>
              <td>{minutes(row.callerMinutes.p50)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="lng-muted">
        {tr("Published calls × modelled minutes earlier. One synthetic medical call per language stands for all of that language's calls, an interpreter is assumed to be needed on every one, and the percentiles are applied to every call at once. It counts minutes before the alarm, not outcomes: this is not a number of lives saved, and the model cannot know whether a minute mattered.")}
      </p>
    </Card>
  );
}

export function Comparison({ plan, range, annual, nowMs, knobs, onKnobs }: {
  plan: ScenarioPlan;
  range?: CallRangeSummary;
  annual?: Annual;
  nowMs: number;
  knobs: Knobs;
  onKnobs(knobs: Knobs): void;
}) {
  const { tr } = useI18n();
  const { result, interpreter, mode } = plan;
  const bridge = mode === "bridge";
  const withLane = mode !== "human";
  const rightLabel = bridge ? "With the bridge" : "With AI assist";
  const lanes: TimelineLane[] = [
    { key: "today", title: mode === "human" ? "Today: the human interpreter path" : "Today", lane: result.today },
    ...(withLane ? [{ key: "bridge" as const, title: rightLabel, lane: result.assisted, interpreter: interpreter?.bridge }] : [])
  ];
  const needsInterpreter = plan.scenario.script.needsInterpreter;
  const kinds = timelineKinds(lanes);
  const legend = ([
    ["operator", "Operator"], ["ai", "AI"], ["caller", "Caller waiting"], ["interpreter", "Interpreter"], ["connecting", "Interpreter connecting"]
  ] as const).filter(([kind]) => kinds.has(kind)).map(([kind, label]) => ({ kind, label }));

  const interpreterStatus = (() => {
    const plans = interpreter?.bridge;
    if (!plans) return undefined;
    if (nowMs < plans.requestedAtMs) return tr("The AI recognises the language; the operator requests the interpreter.");
    if (nowMs < plans.joinsAtMs) return `${tr("Interpreter requested and connecting: joins at")} ${formatClock(plans.joinsAtMs)} (${tr("modelled")}). ${tr("Meanwhile the operator reads the translation and the facts.")}`;
    return tr("The interpreter has joined: they verify the machine translation and take over the conversation.");
  })();

  return (
    <div className="lng-compare">
      <div className="lng-compare-head">
        <div>
          <h3>{tr(mode === "human" ? "The human interpreter path" : "Two lanes, one call")}</h3>
          <p className="lng-muted">
            {tr(bridge
              ? "Today the operator waits for an interpreter. With the bridge the operator understands, locates and alarms while the interpreter connects. The interpreter still joins in both lanes."
              : mode === "native"
                ? "Swedish is a native service language: there is no interpreter to wait for and nothing to bridge. The only difference is the downstream help of chapter 2: facts, record draft, unit proposal."
                : "Without a machine transcript there is nothing to bridge. The call waits for the human interpreter, exactly as today.")}
          </p>
        </div>
        <ProvenanceBadge kind="modelled" />
      </div>

      <div className={`lng-lanes ${withLane ? "two" : ""}`}>
        <LaneClock title={lanes[0].title}
          eyebrow={bridge ? "The operator waits for an interpreter" : mode === "human" ? "The operator waits for the human interpreter" : "Operator as today"}
          lane={result.today} nowMs={nowMs} tone="today"
          status={mode === "human"
            ? tr("On this route the AI prepares nothing: the interpreter and the operator handle the call, and the operator sends the alarm, as today.")
            : undefined} />
        {withLane && (
          <LaneClock title={rightLabel}
            eyebrow={bridge ? "Operator + AI bridge, interpreter in parallel" : "Operator + AI assist"} lane={result.assisted}
            nowMs={nowMs} tone="bridge" status={interpreterStatus} />
        )}
      </div>

      <div className="k-grid two lng-compare-grid">
        <Card title="Milestones" aside={<ProvenanceBadge kind="modelled" />}>
          <MilestoneTable plan={plan} nowMs={nowMs} rightLabel={rightLabel} />
          {bridge && (
            <p className="lng-muted">
              {tr("The bridge column uses the call model's cautious language-identification time: the end of the caller's first sentence plus recogniser and identifier latency. The measured identifier above needs fewer words.")}
            </p>
          )}
        </Card>
        <Card title="Timeline" aside={<ProvenanceBadge kind="modelled" />}>
          <BridgeTimeline lanes={lanes} nowMs={nowMs} targetMs={emsAlarmDelayTargetSeconds * 1000} />
          <p className="lng-muted lng-legend">
            {legend.map((entry) => (
              <span key={entry.kind} className="lng-legend-item"><span className={`lng-key lng-seg-${entry.kind}`} /> {tr(entry.label)}</span>
            ))}
            {legend.length > 0 && " · "}<ProvenanceBadge kind="target" /> {tr("dashed line: published EMS A-task alarm-delay median target")}
          </p>
        </Card>
      </div>

      {range && withLane && (
        <>
          <div className="k-grid stats lng-tiles">
            <Stat label="Until the operator understands the caller" provenance="modelled" tone={bridge ? "good" : "plain"}
              value={bridge ? `${formatClock(range.firstUsableInfoToday.p50)} → ${formatClock(range.firstUsableInfoAssisted.p50)}` : tr("no change")}
              sub={bridge
                ? "Median. The caller is not left without help while the interpreter connects. The interpreter is still requested."
                : "A native-language operator understands the caller by listening. The AI helps downstream, not here."} />
            <Stat label="Answer → alarm (hälytysviive)" provenance="modelled" tone="accent"
              value={`${formatClock(range.alarmToday.p50)} → ${formatClock(range.alarmAssisted.p50)}`}
              sub="Median of the modelled range; the table has P10 and P90." />
            <Stat label="Alarm earlier by" provenance="modelled" tone={range.alarmDelta.p50 < 0 ? "good" : "warn"}
              value={formatDelta(range.alarmDelta.p50)}
              sub={`${tr("Earlier in")} ${Math.round(range.probabilityEarlier * 100)}% ${tr("of draws: the spread of the assumptions, not evidence about real operators.")}`} />
          </div>
          <RangeTable range={range} rightLabel={rightLabel} />
          <p className="lng-muted">
            {tr("The tiles and this table give the median and the spread over many draws of the assumptions. The lane clocks, the milestones and the timeline show one reference run with every assumption at its most likely value, so their times differ a little from the medians.")}
          </p>
        </>
      )}

      <div className="k-grid two lng-compare-grid">
        <Card title="Assumptions you can change" aside={<ProvenanceBadge kind="modelled" />}>
          {needsInterpreter
            ? (
              <Slider label="Interpreter connection time (mode)" value={knobs.interpreterConnectSeconds} min={30} max={300} step={10}
                format={(value) => formatClock(value * 1000)} provenance="modelled"
                hint="Published: connecting an interpreter 'can take minutes', and callers sometimes hang up before it connects. The number itself is an assumption, not a measurement."
                onChange={(value) => onKnobs({ ...knobs, interpreterConnectSeconds: value })} />
            )
            : <p className="lng-muted">{tr("No interpreter is involved on this route, so the connection time does not apply.")}</p>}
          <details className="lng-more">
            <summary>{tr("More assumptions")}</summary>
            <Slider label="Unassisted operator speed (typing, risk assessment, unit selection, record)" value={knobs.operatorSpeed} min={0.5} max={1.5} step={0.05}
              format={(value) => `×${value.toFixed(2)}`} hint="Below 1 = a faster operator, which shrinks the gain."
              onChange={(value) => onKnobs({ ...knobs, operatorSpeed: value })} />
            <Slider label="AI pipeline latency (speech, translation, extraction)" value={knobs.aiLatency} min={0.5} max={4} step={0.1}
              format={(value) => `×${value.toFixed(1)}`} hint="Above 1 = a slower AI. Replace with measured p50/p95 from the pilot."
              onChange={(value) => onKnobs({ ...knobs, aiLatency: value })} />
            <Slider label="Operator verification effort (confirm facts, risk class, alarm, record review)" value={knobs.verification} min={0.5} max={3} step={0.1}
              format={(value) => `×${value.toFixed(1)}`} hint="Careful verification is the defence against automation bias, and it costs time."
              onChange={(value) => onKnobs({ ...knobs, verification: value })} />
          </details>
          <button type="button" className="ghost-button" onClick={() => onKnobs(defaultKnobs)}>{tr("Restore default assumptions")}</button>
        </Card>

        {annual
          ? <AnnualCard annual={annual} selected={languages[plan.scenario.script.callerLang].englishName} />
          : (
            <Card title="Per year" aside={<ProvenanceBadge kind="modelled" />}>
              <p className="lng-muted">
                {tr(mode === "native"
                  ? "No yearly figure: Swedish calls are handled natively, so there is no interpreter wait to remove."
                  : "No yearly figure: interpreted-call volumes for Northern Sámi are not published (the published figures itemise only Russian, Ukrainian and Arabic), and the bridge cannot help on this route.")}
              </p>
            </Card>
          )}
      </div>

      {bridge && interpreter?.bridge && (
        <Callout tone="info" title="The interpreter still joins. The human still decides.">
          {tr("In both lanes an interpreter is requested and joins")}: {formatClock(interpreter.today.joinsAtMs)} {tr("today")}, {formatClock(interpreter.bridge.joinsAtMs)} {tr("with the bridge")} ({tr("modelled")}).{" "}
          {tr("The bridge does not replace the interpreter: it lets the operator understand, locate and alarm in the minutes before the interpreter connects, and the interpreter then verifies the machine translation. Every question to the caller and the alarm itself wait for the operator's click.")}
        </Callout>
      )}

      <Callout tone="warn" title="What this model does not prove">
        <ul className="lng-notproved">
          <li>{tr("The durations are assumptions, not measurements: nobody has timed 112 operators with and without a bridge. The pilot's training-room phase measures every one of them.")}</li>
          {needsInterpreter && (
            <li>{tr("For interpreted calls the model makes the operator wait for the spoken address in both lanes and does not use the handset position (AML, published: under 10 s). A real operator could alarm earlier on the position alone, so the true gap is probably smaller than shown.")}</li>
          )}
          {bridge && <li>{tr("Translation quality is not modelled. A wrong translation is caught by the operator, and by the interpreter once connected. Each translated question is assumed to be approved within about two seconds.")}</li>}
          {mode === "human" && <li>{tr("The connection time of a Northern Sámi interpreter is not published and is not measured here: the slider uses the same assumption as for every interpreted call.")}</li>}
        </ul>
      </Callout>
    </div>
  );
}
