import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  canonicalDraws, canonicalSummary, emsAlarmDelayTargetSeconds, nationalCapacity, simulateCall
} from "../../../shared/ministry/core/call-model";
import { actual2025, sources } from "../../../shared/ministry/core/baseline";
import { finnishChestPainScript, ukrainianCollapseScript, type CallScript } from "../../../shared/ministry/core/scripts";
import { useI18n } from "../../i18n";
import {
  Callout, Card, LabFrame, ProvenanceBadge, Segmented, Slider, SourceList, Stat, Toggle, formatClock, formatDuration, useSimClock, useVoice
} from "../core";
import { LanePanel } from "./LanePanel";
import { Waterfall } from "./Waterfall";
import { assumptionsFromKnobs, defaultKnobs, formatDelta, type Knobs } from "./knobs";
import "./hero.css";

type ScriptKey = "fi" | "uk";
const scripts: Record<ScriptKey, CallScript> = { fi: finnishChestPainScript, uk: ukrainianCollapseScript };
const speeds = [1, 2, 4, 8] as const;

function Histogram({ samples, p10, p50, p90 }: { samples: number[]; p10: number; p50: number; p90: number }) {
  const { tr } = useI18n();
  const seconds = samples.map((value) => value / 1000);
  const low = Math.min(...seconds);
  const high = Math.max(...seconds);
  const bins = 24;
  const width = Math.max((high - low) / bins, 0.001);
  const counts = Array.from({ length: bins }, () => 0);
  for (const value of seconds) counts[Math.min(bins - 1, Math.floor((value - low) / width))] += 1;
  const peak = Math.max(...counts);
  const x = (value: number) => ((value - low) / Math.max(high - low, 0.001)) * 100;
  return (
    <figure className="hero-hist" aria-label={tr("Distribution of the alarm-time difference across assumption draws")}>
      <svg viewBox="0 0 100 40" preserveAspectRatio="none" role="img">
        {counts.map((count, index) => (
          <rect key={index} x={(index / bins) * 100} width={100 / bins - 0.4} y={40 - (count / peak) * 36} height={(count / peak) * 36} />
        ))}
        {[p10, p50, p90].map((value, index) => (
          <line key={index} x1={x(value / 1000)} x2={x(value / 1000)} y1={0} y2={40} className={index === 1 ? "median" : "edge"} />
        ))}
      </svg>
      <figcaption>
        <span>{formatDelta(low * 1000)}</span>
        <span>P10 {formatDelta(p10)} · {tr("median")} {formatDelta(p50)} · P90 {formatDelta(p90)}</span>
        <span>{formatDelta(high * 1000)}</span>
      </figcaption>
    </figure>
  );
}

const whole = (ms: number): number => Math.round(ms / 1000) * 1000;

export function SameCallTwice({ defaultScript = "fi", draws = canonicalDraws }: { defaultScript?: ScriptKey; draws?: number }) {
  const { tr } = useI18n();
  const [scriptKey, setScriptKey] = useState<ScriptKey>(defaultScript);
  const [knobs, setKnobs] = useState<Knobs>(defaultKnobs);
  const [autopilot, setAutopilot] = useState(false);
  const [approved, setApproved] = useState(false);
  const voice = useVoice(true);

  const script = scripts[scriptKey];
  const assumptions = useMemo(() => assumptionsFromKnobs(knobs), [knobs]);
  const result = useMemo(() => simulateCall(script, assumptions), [script, assumptions]);
  const range = useMemo(() => canonicalSummary(script, assumptions, draws), [script, assumptions, draws]);
  // Operator time returned is driven by calls that become tasks, which are overwhelmingly native-language calls.
  const capacity = useMemo(
    () => nationalCapacity(canonicalSummary(finnishChestPainScript, assumptions, draws)),
    [assumptions, draws]
  );

  const endMs = Math.max(result.today.alarmAtMs, result.assisted.alarmAtMs, result.assisted.callEndMs) + 4000;
  const clock = useSimClock({ endMs, initialSpeed: scriptKey === "uk" ? 4 : 1 });
  const { nowMs, running, speed, start, pause, reset, seek, setSpeed } = clock;

  const gateAtMs = result.assisted.tasks.find((task) => task.id === "approve-alarm")?.startMs ?? Infinity;
  const gateOpen = !approved && nowMs >= gateAtMs;

  const { cancel: cancelVoice, speak, enabled: voiceEnabled } = voice;

  useEffect(() => {
    reset();
    setApproved(false);
    cancelVoice();
  }, [result, reset, cancelVoice]);

  // The clock waits at the decision point: the AI prepares, a human decides.
  useEffect(() => {
    if (!approved && running && nowMs >= gateAtMs) {
      seek(gateAtMs);
      pause();
    }
  }, [approved, running, nowMs, gateAtMs, seek, pause]);

  const approve = useCallback(() => { setApproved(true); start(); }, [start]);
  useEffect(() => {
    if (!autopilot || !gateOpen) return undefined;
    const timer = setTimeout(approve, 900);
    return () => clearTimeout(timer);
  }, [autopilot, gateOpen, approve]);

  const spoken = useRef(new Set<string>());
  useEffect(() => { if (nowMs === 0) spoken.current.clear(); }, [nowMs]);
  useEffect(() => {
    if (!running) return;
    for (const line of script.lines) {
      if (nowMs >= line.startMs && !spoken.current.has(line.id)) {
        // Lines passed at another speed or with the voice off are skipped, not queued for later.
        spoken.current.add(line.id);
        if (speed === 1 && voiceEnabled) void speak(line.text, line.lang, { role: line.speaker });
      }
    }
  }, [nowMs, running, speed, voiceEnabled, speak, script]);

  const togglePlay = () => {
    if (nowMs >= endMs) { reset(); setApproved(false); start(); return; }
    if (running) { pause(); cancelVoice(); } else start();
  };

  const alarmDelta = result.alarmDeltaMs;
  const workToday = result.today.operatorWorkMs;
  const workAssisted = result.assisted.operatorWorkMs;
  const forwardedPerSecond = capacity.forwardedPerDay / 86_400;
  const returnedMinutes = (nowMs / 1000) * forwardedPerSecond * capacity.secondsSavedPerCall.p50 / 60;
  const noVoice = voice.enabled && !voice.hasVoiceFor(script.callerLang);
  const fteRange = `${capacity.fte.p10.toFixed(0)}–${capacity.fte.p90.toFixed(0)}`;

  return (
    <LabFrame
      className="hero"
      eyebrow="The same call, twice"
      title="Every operator-minute back. In every language. Every decision human."
      subtitle="One synthetic emergency call, handled by an operator as today and by an operator assisted by the AI. The timings are a transparent model with editable assumptions: the training-room pilot replaces each of them with a measurement."
    >
      <div className="hero-root" data-lab="same-call">
        <div className="hero-controls">
          <Segmented label="Caller" value={scriptKey}
            options={[{ value: "fi", label: "Finnish caller · chest pain" }, { value: "uk", label: "Ukrainian caller · father collapsed" }]}
            onChange={(value) => { setScriptKey(value); setSpeed(value === "uk" ? 4 : 1); }} />
          <Segmented label="Playback speed" value={String(speed)}
            options={speeds.map((value) => ({ value: String(value), label: `${value}×` }))}
            onChange={(value) => setSpeed(Number(value))} />
          <button type="button" className="primary-button hero-play" onClick={togglePlay}>
            {nowMs >= endMs ? tr("▶ Replay") : running ? tr("❚❚ Pause") : nowMs > 0 ? tr("▶ Resume") : tr("▶ Play the call")}
          </button>
          <button type="button" className="ghost-button" onClick={() => { reset(); setApproved(false); cancelVoice(); }}>{tr("Reset")}</button>
          <Toggle label="Speak the call" checked={voice.enabled} onChange={voice.setEnabled}
            hint={speed !== 1 ? "Voice plays at 1× only" : noVoice ? "No system voice for this language on this device: the call plays silently" : undefined} />
          <Toggle label="Autopilot approval" checked={autopilot} onChange={setAutopilot}
            hint="Approves after a short pause. Off: the presenter presses the button." />
        </div>

        <div className="hero-clockbar">
          <input type="range" min={0} max={endMs} step={100} value={nowMs} aria-label={tr("Scrub the call timeline")}
            onChange={(event) => {
              const value = Number(event.target.value);
              // The scrubber can never skip the human decision: until the operator approves, it stops at the gate.
              const target = approved ? value : Math.min(value, gateAtMs);
              if (approved && value < gateAtMs) setApproved(false);
              spoken.current = new Set(script.lines.filter((line) => line.startMs <= target).map((line) => line.id));
              cancelVoice();
              seek(target);
            }} />
          <span>{formatClock(nowMs, true)} / {formatClock(endMs)}</span>
        </div>

        <div className="hero-stage">
          <LanePanel lane={result.today} script={script} nowMs={nowMs} />
          <LanePanel lane={result.assisted} script={script} nowMs={nowMs}
            gate={{ open: gateOpen, approved, onApprove: approve }} />
        </div>

        <Waterfall today={result.today} assisted={result.assisted} nowMs={nowMs} targetMs={emsAlarmDelayTargetSeconds * 1000} />

        <div className="k-grid stats hero-tiles">
          <Stat label="Answer → alarm (hälytysviive)" tone={alarmDelta < 0 ? "good" : "warn"}
            value={`${formatDelta(whole(result.assisted.alarmAtMs) - whole(result.today.alarmAtMs))}`}
            sub={`${formatDuration(result.today.alarmAtMs)} → ${formatDuration(result.assisted.alarmAtMs)} · P10–P90 ${formatDelta(range.alarmDelta.p10)} to ${formatDelta(range.alarmDelta.p90)}`}
            provenance="modelled" />
          <Stat label="Until the operator understands the caller" tone={scriptKey === "uk" ? "good" : "plain"}
            value={scriptKey === "uk" ? `${formatDuration(result.today.firstUsableInfoMs)} → ${formatDuration(result.assisted.firstUsableInfoMs)}` : "no change"}
            sub={scriptKey === "uk"
              ? "The caller is not left without help while the interpreter connects. The interpreter is still requested."
              : "A native-language operator understands the caller by listening. The AI helps downstream, not here."}
            provenance="modelled" />
          <Stat label="Operator work per call" tone="accent"
            value={formatDelta(whole(workAssisted) - whole(workToday))}
            sub={`${formatDuration(workToday)} → ${formatDuration(workAssisted)} · P10–P90 ${formatDelta(range.operatorWorkDelta.p10)} to ${formatDelta(range.operatorWorkDelta.p90)}`}
            provenance="modelled" />
          <Stat label="Operator time returned, nationally" tone="accent"
            value={`${Math.round(capacity.operatorHoursPerDay.p50).toLocaleString()} h/day`}
            sub={`≈ ${capacity.fte.p50.toFixed(0)} FTE (P10–P90 ${fteRange}) · ${Math.round(capacity.forwardedPerDay).toLocaleString()} forwarded tasks a day × ${Math.round(capacity.secondsSavedPerCall.p50)} s`}
            provenance="modelled" />
          <Stat label="Returned since this call was answered" tone="good"
            value={`${returnedMinutes.toFixed(1)} min`}
            sub="at national volume, while the clock above runs" provenance="modelled" />
        </div>

        <div className="k-grid two">
          <Card title="Range of outcomes" aside={`${range.draws} ${tr("assumption draws")}`}>
            <Histogram samples={range.samples.alarmDeltaMs} p10={range.alarmDelta.p10} p50={range.alarmDelta.p50} p90={range.alarmDelta.p90} />
            <p className="hero-muted">
              {tr("Share of draws in which the assisted lane alarms earlier")}: <b>{Math.round(range.probabilityEarlier * 100)}%</b>.{" "}
              {tr("Every task duration is drawn from a triangular range, so this is the spread of the modelled assumptions, not statistical evidence about real operators.")}
            </p>
          </Card>
          <Card title="Assumptions you can change" aside={<ProvenanceBadge kind="modelled" />}>
            <Slider label="Unassisted operator speed (typing, risk assessment, unit selection, record)" value={knobs.operatorSpeed} min={0.5} max={1.5} step={0.05}
              format={(value) => `×${value.toFixed(2)}`} hint="Below 1 = a faster operator, which shrinks the gain."
              onChange={(value) => setKnobs({ ...knobs, operatorSpeed: value })} />
            <Slider label="AI pipeline latency (speech, translation, extraction)" value={knobs.aiLatency} min={0.5} max={4} step={0.1}
              format={(value) => `×${value.toFixed(1)}`} hint="Above 1 = a slower AI. Replace with measured p50/p95 from the pilot."
              onChange={(value) => setKnobs({ ...knobs, aiLatency: value })} />
            <Slider label="Operator verification effort (confirm facts, risk class, alarm, record review)" value={knobs.verification} min={0.5} max={3} step={0.1}
              format={(value) => `×${value.toFixed(1)}`} hint="Careful verification is the defence against automation bias, and it costs time."
              onChange={(value) => setKnobs({ ...knobs, verification: value })} />
            <Slider label="Interpreter connection time (mode)" value={knobs.interpreterConnectSeconds} min={30} max={300} step={10}
              format={(value) => formatClock(value * 1000)} hint="Published: connecting an interpreter 'can take minutes'. Only affects the Ukrainian call."
              onChange={(value) => setKnobs({ ...knobs, interpreterConnectSeconds: value })} />
            <button type="button" className="ghost-button" onClick={() => setKnobs(defaultKnobs)}>{tr("Restore default assumptions")}</button>
          </Card>
        </div>

        <Callout tone="warn" title="What this model does not prove">
          {tr("The durations are assumptions, not measurements: nobody has timed 112 operators with and without AI. The AML handset position (published: under 10 s) is used in both lanes, so location is not counted as an AI gain. The Finnish pilot's training-room phase measures every one of these numbers.")}
        </Callout>

        <div className="hero-anchors">
          <h4>{tr("Published anchors used")}</h4>
          <ul>
            <li><ProvenanceBadge kind="published" /> {Math.round(actual2025.tasksForwarded / 365).toLocaleString()} {tr("forwarded tasks a day")} (1,384,720 in 2025)</li>
            <li><ProvenanceBadge kind="target" /> {tr("EMS A-task alarm-delay median target")}: {formatClock(emsAlarmDelayTargetSeconds * 1000)}</li>
            <li><ProvenanceBadge kind="published" /> {tr("Interpreters: connecting 'can take minutes'; callers hang up before the interpreter is reached")}</li>
          </ul>
          <SourceList sources={[sources.accounts2025, sources.languageService, sources.performanceAgreement]} />
        </div>
      </div>
    </LabFrame>
  );
}
