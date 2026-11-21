import { Fragment, useEffect, useMemo, useState } from "react";
import {
  buildTimeline, charsTypedAt, defaultTypingCps, detectStream, rttExamples, simulateTyping, summariseAdvantage, type StreamEvent
} from "../../../shared/ministry/channels/rtt";
import { useI18n } from "../../i18n";
import { Callout, Card, ProvenanceBadge, Segmented, Slider, Stat, formatClock, useSimClock } from "../core";
import { usePrefersReducedMotion } from "./useReducedMotion";

const speeds = [1, 4, 10] as const;

interface Span {
  start: number;
  end: number;
  kind: "indicator" | "entity";
}

/** Highlight the words of the events that have fired, clipped to what has been typed. Emergency indicators win over facts. */
const spansOf = (events: readonly StreamEvent[], typed: number): Span[] => {
  const ordered = [...events].sort((a, b) => (a.kind === b.kind ? a.start - b.start : a.kind === "indicator" ? -1 : 1));
  const chosen: Span[] = [];
  for (const event of ordered) {
    const end = Math.min(event.end, typed);
    if (end <= event.start || chosen.some((span) => event.start < span.end && end > span.start)) continue;
    chosen.push({ start: event.start, end, kind: event.kind });
  }
  return chosen.sort((a, b) => a.start - b.start);
};

function TypedText({ text, typed, spans, caret }: { text: string; typed: number; spans: readonly Span[]; caret: boolean }) {
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  spans.forEach((span, index) => {
    if (span.start > cursor) parts.push(<Fragment key={`t${index}`}>{text.slice(cursor, span.start)}</Fragment>);
    parts.push(<mark key={`m${index}`} className={`chn-mark chn-mark-${span.kind === "indicator" ? "indicator" : "cue"}`}>{text.slice(span.start, span.end)}</mark>);
    cursor = span.end;
  });
  if (cursor < typed) parts.push(<Fragment key="tail">{text.slice(cursor, typed)}</Fragment>);
  return <p className="chn-rtt-text">{parts}{caret && <span className="chn-caret" aria-hidden="true" />}</p>;
}

export function RttSimulator() {
  const { tr } = useI18n();
  const reduced = usePrefersReducedMotion();
  const [exampleId, setExampleId] = useState(rttExamples[0].id);
  const [cps, setCps] = useState(defaultTypingCps);
  const [seed, setSeed] = useState(1);
  const example = rttExamples.find((entry) => entry.id === exampleId) ?? rttExamples[0];

  const detections = useMemo(() => detectStream(example.text, example.lang), [example]);
  const cadence = useMemo(() => simulateTyping(example.text, { cps, seed }), [example, cps, seed]);
  const result = useMemo(() => buildTimeline(detections, cadence), [detections, cadence]);
  const spread = useMemo(() => summariseAdvantage(detections, example.text, { cps, runs: 100, seed }), [detections, example, cps, seed]);
  const endMs = Math.ceil(cadence.totalMs + 600);

  const clock = useSimClock({ endMs, initialSpeed: 4 });
  const { nowMs, running, speed, start, pause, reset, seek, setSpeed } = clock;

  // A new message, speed or typist starts over. With reduced motion the finished timeline is shown instead of animating it.
  useEffect(() => {
    reset();
    if (reduced) seek(endMs);
  }, [example, cps, seed, reduced, endMs, reset, seek]);

  const typed = charsTypedAt(cadence, nowMs);
  const visible = result.events.filter((event) => event.atMs <= nowMs);
  const ended = nowMs >= endMs;
  const emergency = result.emergency;
  const fact = result.firstFact;
  const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

  const togglePlay = () => {
    if (ended) { reset(); start(); return; }
    if (running) pause(); else start();
  };

  return (
    <Card title="Real-time text: the AI reads while it is typed" aside={<ProvenanceBadge kind="modelled" />} className="chn-rtt">
      <p className="chn-lead">
        {tr("Real-time text shows the operator every character as it is typed. The AI can read along: extract the facts, and flag an emergency word before the sender has finished. It never answers, completes or corrects the text.")}
      </p>

      <div className="chn-rtt-controls">
        <label className="chn-field">
          <span>{tr("Message")}</span>
          <select value={exampleId} onChange={(event) => setExampleId(event.target.value)}>
            {rttExamples.map((entry) => <option key={entry.id} value={entry.id}>{tr(entry.label)}</option>)}
          </select>
        </label>
        <Slider label="Typing speed (simulated)" value={cps} min={1.5} max={8} step={0.5} format={(value) => `${value} ${tr("characters per second")}`}
          provenance="modelled" hint="About 3.5 is a phone keyboard at roughly 40 words a minute. An assumption: there is no real typist."
          onChange={setCps} />
        <div className="chn-rtt-buttons">
          <Segmented label="Playback speed" value={String(speed)} options={speeds.map((value) => ({ value: String(value), label: `${value}×` }))}
            onChange={(value) => setSpeed(Number(value))} />
          <button type="button" className="primary-button" onClick={togglePlay} disabled={reduced}>
            {ended ? tr("▶ Replay") : running ? tr("❚❚ Pause") : nowMs > 0 ? tr("▶ Resume") : tr("▶ Type the message")}
          </button>
          <button type="button" className="ghost-button" onClick={() => { reset(); if (reduced) seek(endMs); }} disabled={reduced}>{tr("Reset")}</button>
          <button type="button" className="ghost-button" onClick={() => setSeed((value) => value + 1)}>{tr("Another typist")}</button>
        </div>
      </div>
      {reduced && <small className="chn-muted">{tr("Reduced motion is on: the finished timeline is shown and the typing is not animated.")}</small>}

      <div className="chn-rtt-stage">
        <div>
          <div className="chn-rtt-head">
            <span className="chn-chip chn-chip-sim">{tr("SIMULATED typing")}</span>
            <span className="chn-mono">{formatClock(Math.min(nowMs, cadence.totalMs), true)} / {formatClock(cadence.totalMs)}</span>
            <span className="chn-muted">{typed} / {example.text.length} {tr("characters")}</span>
          </div>
          <TypedText text={example.text} typed={typed} spans={spansOf(visible, typed)} caret={!reduced && !ended} />
          <input type="range" className="chn-scrub" min={0} max={endMs} step={100} value={Math.min(nowMs, endMs)} aria-label={tr("Scrub the typing")}
            onChange={(event) => seek(Number(event.target.value))} />
          <small className="chn-muted">{tr(example.note)}</small>
        </div>

        <ol className="chn-timeline" aria-label={tr("What the AI detected, and when")} aria-live="off">
          {visible.length === 0 && <li className="chn-muted">{result.events.length === 0 && ended ? tr("Nothing to detect in this message: no emergency indicator and no usable fact. The AI does not invent one.") : tr("Nothing detected yet.")}</li>}
          {visible.map((event) => (
            <li key={`${event.kind}-${event.start}-${event.chars}`} className={`chn-event chn-event-${event.kind}`}>
              <time>{formatClock(event.atMs, true)}</time>
              <span>
                <b>{event.kind === "indicator" ? tr("Emergency indicator") : tr(event.label)}</b> “{event.value}”
                {event.kind === "indicator" && <small> · {tr(event.label)}</small>}
              </span>
              <small>{Math.round(event.typedShare * 100)}% {tr("typed")}</small>
            </li>
          ))}
        </ol>
      </div>

      <div className="k-grid stats chn-rtt-tiles">
        <Stat label="Emergency detectable" tone={emergency ? "good" : "plain"}
          value={emergency ? seconds(emergency.atMs) : "–"}
          sub={emergency
            ? <>{Math.round(emergency.typedShare * 100)}% {tr("of the message typed")} <ProvenanceBadge kind="measured" /> · {tr("whole message")} {seconds(result.endOfMessageMs)}</>
            : "No emergency indicator and no incident fact in this message."}
          provenance="modelled" />
        <Stat label="Earlier than the whole message" tone={emergency ? "accent" : "plain"}
          value={result.advantage.emergencyMs === null ? "–" : `−${seconds(result.advantage.emergencyMs)}`}
          sub={spread.emergencyMs
            ? `${tr("Over")} ${spread.runs} ${tr("simulated typists")}: ${tr("median")} ${seconds(spread.emergencyMs.p50)} (P10–P90 ${seconds(spread.emergencyMs.p10)}–${seconds(spread.emergencyMs.p90)})`
            : "Nothing to save when there is nothing to find."}
          provenance="modelled" />
        <Stat label="First usable fact" tone={fact ? "good" : "plain"}
          value={fact ? seconds(fact.atMs) : "–"}
          sub={fact
            ? <>{tr(fact.label)}: “{fact.value}” · {Math.round(fact.typedShare * 100)}% {tr("typed")} <ProvenanceBadge kind="measured" /></>
            : "No fact yet."}
          provenance="modelled" />
        <Stat label="All facts in" tone="plain" value={result.allFactsMs === null ? "–" : seconds(result.allFactsMs)}
          sub={result.advantage.allFactsMs === null ? "No facts." : `${tr("the last fact arrives")} ${seconds(result.advantage.allFactsMs)} ${tr("before the end")}`}
          provenance="modelled" />
      </div>

      <Callout tone="warn" title="Simulated typing, measured detection">
        {tr("The cadence is a seeded model, not a real typist: real senders correct, pause and abbreviate. What is measured is the detection: the extractor and the emergency scan run on every prefix of the message, and the character position at which a fact first appears and stays is the same at any typing speed. Seconds are that position times the simulated cadence, so they are modelled. The end of the message is the last typed character: sending and network time are not added.")}
      </Callout>
    </Card>
  );
}
