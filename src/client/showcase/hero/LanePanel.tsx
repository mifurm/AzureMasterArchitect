import type { ReactNode } from "react";
import type { LaneResult, TimelineTask } from "../../../shared/ministry/core/call-model";
import type { CallScript, RevealKind, ScriptLine } from "../../../shared/ministry/core/scripts";
import { formatClock, formatDuration } from "../core/clock";
import { useI18n } from "../../i18n";

type FieldId = "incident" | "position" | "urgency" | "units" | "alarm";

interface Field {
  id: FieldId;
  label: string;
  value?: string;
  /** Time at which the field first appears. */
  appearsAt?: number;
  /** Time at which it is complete (operator-confirmed, or typed). */
  readyAt?: number;
  evidence?: string;
}

const taskById = (lane: LaneResult, id: string): TimelineTask | undefined => lane.tasks.find((task) => task.id === id);

const firstReveal = (script: CallScript, kind: RevealKind): { line: ScriptLine; span: string; spanFi?: string; value: string } | undefined => {
  for (const line of script.lines) {
    const reveal = line.reveals?.find((entry) => entry.kind === kind);
    if (reveal) return { line, span: reveal.span, spanFi: reveal.spanFi, value: reveal.value };
  }
  return undefined;
};

const fieldsFor = (lane: LaneResult, script: CallScript): Field[] => {
  const incident = firstReveal(script, "incident");
  const location = firstReveal(script, "location");
  const alarm = lane.alarmAtMs;
  if (lane.lane === "today") {
    return [
      { id: "incident", label: "Incident", value: incident?.value, readyAt: taskById(lane, "type-incident")?.endMs },
      { id: "position", label: "Position", value: script.truth.location, readyAt: taskById(lane, "confirm-position")?.endMs },
      { id: "urgency", label: "Urgency class", value: "Set by the operator", readyAt: taskById(lane, "risk-assessment")?.endMs },
      { id: "units", label: "Units", value: "Selected from ERICA's suggestions", readyAt: taskById(lane, "select-units")?.endMs },
      { id: "alarm", label: "Alarm", value: "Sent", readyAt: alarm }
    ];
  }
  const confirmIncident = taskById(lane, "confirm-incident");
  const confirmPosition = taskById(lane, "confirm-position");
  const confirmRisk = taskById(lane, "confirm-risk");
  const proposal = taskById(lane, "propose-units");
  return [
    {
      id: "incident", label: "Incident", value: incident?.value, appearsAt: confirmIncident?.startMs, readyAt: confirmIncident?.endMs,
      evidence: incident ? `“${incident.span}” · ${incident.line.id}` : undefined
    },
    {
      id: "position", label: "Position", value: script.truth.location, appearsAt: confirmPosition?.startMs, readyAt: confirmPosition?.endMs,
      evidence: location ? `AML ${script.aml.accuracyMeters} m ⇄ “${location.span}”` : `AML ${script.aml.accuracyMeters} m`
    },
    { id: "urgency", label: "Urgency class", value: "AI-proposed, operator-confirmed", appearsAt: confirmRisk?.startMs, readyAt: confirmRisk?.endMs },
    { id: "units", label: "Units", value: "Eligible units proposed with reasons", appearsAt: proposal?.startMs, readyAt: proposal?.endMs },
    { id: "alarm", label: "Alarm", value: "Approved by the operator", readyAt: alarm }
  ];
};

const status = (field: Field, nowMs: number): "waiting" | "suggested" | "ready" => {
  if (field.readyAt !== undefined && nowMs >= field.readyAt) return "ready";
  if (field.appearsAt !== undefined && nowMs >= field.appearsAt) return "suggested";
  return "waiting";
};

const highlight = (text: string, spans: string[]): ReactNode => {
  const found = spans.filter((span) => text.includes(span));
  if (!found.length) return text;
  const pattern = new RegExp(`(${found.map((span) => span.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "g");
  return text.split(pattern).map((part, index) => found.includes(part) ? <mark key={index}>{part}</mark> : part);
};

function Transcript({ lane, script, nowMs }: { lane: LaneResult; script: CallScript; nowMs: number }) {
  const { tr } = useI18n();
  const shown = script.lines.filter((line) => (lane.lineShownAtMs[line.id] ?? Infinity) <= nowMs);
  if (!shown.length) return <p className="hero-muted">{tr("Waiting for the first words…")}</p>;
  const foreign = script.needsInterpreter;
  return (
    <ol className="hero-transcript" aria-label={tr("Live transcript with translation")}>
      {shown.map((line) => {
        const spans = (line.reveals ?? []).flatMap((reveal) => [reveal.span]);
        const spansFi = (line.reveals ?? []).flatMap((reveal) => reveal.spanFi ? [reveal.spanFi] : []);
        return (
          <li key={line.id} className={`hero-line hero-line-${line.speaker}`}>
            <span className="hero-line-who">{tr(line.speaker === "caller" ? "Caller" : "Operator")}</span>
            <span className="hero-line-text" lang={line.lang} dir={line.lang === "ar" ? "rtl" : undefined}>
              {highlight(line.text, spans)}
            </span>
            {line.speaker === "caller" && foreign && line.translations.fi && (
              <span className="hero-line-fi" lang="fi">{highlight(line.translations.fi, spansFi)}</span>
            )}
            {line.speaker === "operator" && foreign && line.translations[script.callerLang] && (
              <span className="hero-line-out" lang={script.callerLang}>→ {line.translations[script.callerLang]}</span>
            )}
            {line.translations.en && <span className="hero-line-en" lang="en">{line.translations.en}</span>}
          </li>
        );
      })}
    </ol>
  );
}

export interface GateState {
  open: boolean;
  approved: boolean;
  onApprove(): void;
}

export function LanePanel({ lane, script, nowMs, gate }: {
  lane: LaneResult;
  script: CallScript;
  nowMs: number;
  gate?: GateState;
}) {
  const { tr } = useI18n();
  const assisted = lane.lane === "assisted";
  const fields = fieldsFor(lane, script);
  const alarmed = nowMs >= lane.alarmAtMs;
  const watch = Math.min(nowMs, lane.alarmAtMs);
  const active = lane.tasks.filter((task) => task.startMs <= nowMs && nowMs < task.endMs && task.actor !== "caller");
  const waiting = lane.tasks.find((task) => task.id === "wait-interpreter" && task.startMs <= nowMs && nowMs < task.endMs);
  const afterCall = nowMs >= lane.callEndMs;
  const recordTask = lane.tasks.find((task) => task.id === "write-record" || task.id === "review-record");
  const recordProgress = recordTask && afterCall
    ? Math.min(100, ((nowMs - recordTask.startMs) / (recordTask.endMs - recordTask.startMs)) * 100) : 0;

  return (
    <section className={`hero-lane hero-lane-${lane.lane} ${alarmed ? "alarmed" : ""}`} aria-label={tr(assisted ? "With AI assist" : "Today")}>
      <header className="hero-lane-head">
        <div>
          <span className="eyebrow">{tr(assisted ? "Operator + AI assist" : "Operator as today")}</span>
          <h3>{tr(assisted ? "With AI assist" : "Today")}</h3>
        </div>
        <div className="hero-watch" role="timer" aria-label={tr("Elapsed time since the call was answered")}>
          <strong>{formatClock(watch, true)}</strong>
          <span className={alarmed ? "hero-alarm-chip on" : "hero-alarm-chip"}>
            {alarmed ? `${tr("ALARM SENT")} ${formatDuration(lane.alarmAtMs)}` : tr("alarm pending")}
          </span>
        </div>
      </header>

      {waiting && (
        <div className="hero-waiting" role="status">
          <b>{formatClock(nowMs - waiting.startMs)}</b> {tr("The caller is waiting for an interpreter to connect. No usable information yet.")}
        </div>
      )}

      <ol className="hero-fields">
        {fields.map((field) => {
          const state = status(field, nowMs);
          return (
            <li key={field.id} className={`hero-field hero-field-${state}`}>
              <span className="hero-field-mark" aria-hidden="true">{state === "ready" ? "✓" : state === "suggested" ? "…" : "○"}</span>
              <span className="hero-field-body">
                <b>{tr(field.label)}</b>
                <span>
                  {state === "waiting" ? tr(assisted ? "AI is listening" : "Operator is working") :
                    <>{tr(field.value ?? "")}{state === "suggested" && <em> · {tr("awaiting your confirmation")}</em>}</>}
                </span>
                {assisted && state !== "waiting" && field.evidence && <small>{field.evidence}</small>}
              </span>
              <time>{field.readyAt !== undefined && state === "ready" ? formatClock(field.readyAt, true) : ""}</time>
            </li>
          );
        })}
      </ol>

      {assisted && gate?.open && !gate.approved && (
        <div className="hero-gate" role="group" aria-label={tr("Human decision required")}>
          <div>
            <strong>{tr("A human decides.")}</strong>
            <p>{tr("The AI has prepared the incident, position, urgency class and eligible units. It cannot send the alarm.")}</p>
          </div>
          <button type="button" className="primary-button" onClick={gate.onApprove} autoFocus>{tr("Approve alarm (operator)")}</button>
        </div>
      )}

      <div className="hero-activity" aria-live="off">
        <span className="hero-activity-title">{tr("Right now")}</span>
        {active.length === 0 && <span className="hero-muted">{tr(alarmed ? "Alarm sent — completing the record" : "Listening")}</span>}
        {active.map((task) => (
          <span key={task.id} className={`hero-activity-item hero-task-${task.actor}`}>{tr(task.label)}</span>
        ))}
      </div>

      {assisted ? <Transcript lane={lane} script={script} nowMs={nowMs} /> : (
        <p className="hero-muted hero-no-transcript">
          {tr(script.needsInterpreter
            ? "No transcript. Nobody on shift understands the caller; the operator must find the language and wait for an interpreter."
            : "No transcript. The operator listens, types notes and applies the guideline from memory and ERICA.")}
        </p>
      )}

      {afterCall && recordTask && (
        <div className="hero-record">
          <span>{tr(assisted ? "Operator reviews the AI-drafted incident record" : "Operator writes the incident record")}</span>
          <span className="hero-record-bar"><i style={{ width: `${recordProgress}%` }} /></span>
          <b>{formatClock(Math.min(nowMs, lane.recordCompleteMs) - lane.callEndMs)} / {formatClock(recordTask.endMs - recordTask.startMs)}</b>
        </div>
      )}
    </section>
  );
}
