import { useEffect, useMemo } from "react";
import { DAY_SECONDS, type DayResult } from "../../../shared/ministry/capacity/queue-sim";
import { useI18n } from "../../i18n";
import { Segmented, useSimClock } from "../core";
import { createFormat } from "./format";
import { NetworkMap } from "./NetworkMap";
import { frameAt, prepareFrames } from "./playback";
import { QueueChart } from "./QueueChart";
import "./capacity.css";

/** The simulated day plays in 20 seconds at 1x. */
export const PLAYBACK_MS = 20_000;
const SCRUB_STEP_SECONDS = 300;

const speeds = [
  { value: "1", label: "1×" },
  { value: "2", label: "2×" },
  { value: "4", label: "4×" }
] as const;

const toPlaybackMs = (secondsOfDay: number): number => (secondsOfDay / DAY_SECONDS) * PLAYBACK_MS;

interface TwinStageProps {
  baseline: DayResult;
  assisted: DayResult;
  /** Changes whenever a new run replaces the days, which rewinds the clock. */
  runId: number;
  /** Start playing as soon as a new run arrives. */
  autoPlay: boolean;
  /** Where the clock rests when a run arrives without autoplay: a representative moment of the day. */
  restingSecond: number;
}

/** The two days side by side, driven by one simulation clock: transport, scrubber, maps and the queue chart. */
export function TwinStage({ baseline, assisted, runId, autoPlay, restingSecond }: TwinStageProps) {
  const { tr, locale } = useI18n();
  const fmt = useMemo(() => createFormat(locale), [locale]);
  const clock = useSimClock({ endMs: PLAYBACK_MS });
  const { nowMs, running, speed, reset, seek, start, pause, setSpeed } = clock;
  const baselineFrames = useMemo(() => prepareFrames(baseline), [baseline]);
  const assistedFrames = useMemo(() => prepareFrames(assisted), [assisted]);
  const secondsOfDay = (nowMs / PLAYBACK_MS) * DAY_SECONDS;
  const busiestSecond = baseline.peakQueue > 0 ? baseline.peakQueueAtSecond : restingSecond;

  useEffect(() => {
    reset();
    if (autoPlay) start();
    else seek(toPlaybackMs(restingSecond));
  }, [runId, autoPlay, restingSecond, reset, seek, start]);

  const togglePlay = () => {
    if (running) {
      pause();
      return;
    }
    if (nowMs >= PLAYBACK_MS) reset();
    start();
  };

  return (
    <div className="cap-stage">
      <div className="cap-transport" role="group" aria-label={tr("Playback")}>
        <button type="button" className="cap-btn" onClick={togglePlay}>
          <span aria-hidden="true">{running ? "⏸" : "▶"}</span> {tr(running ? "Pause" : "Play")}
        </button>
        <button type="button" className="cap-btn" onClick={() => { reset(); start(); }}>
          <span aria-hidden="true">↺</span> {tr("Restart")}
        </button>
        <button type="button" className="cap-btn" onClick={() => { pause(); seek(toPlaybackMs(busiestSecond)); }}>
          {tr("Jump to the busiest moment")}
        </button>
        <Segmented label="Playback speed" options={speeds} value={String(speed) as (typeof speeds)[number]["value"]} onChange={(value) => setSpeed(Number(value))} />
        <label className="cap-scrub">
          <span className="cap-scrub-top">
            {tr("Time of day")} <span className="cap-clock">{fmt.time(secondsOfDay)}</span>
          </span>
          <input
            type="range"
            min={0}
            max={DAY_SECONDS}
            step={SCRUB_STEP_SECONDS}
            value={Math.round(secondsOfDay / SCRUB_STEP_SECONDS) * SCRUB_STEP_SECONDS}
            aria-valuetext={fmt.time(secondsOfDay)}
            onChange={(event) => seek(toPlaybackMs(Number(event.target.value)))}
          />
        </label>
      </div>
      <div className="cap-panels">
        <NetworkMap
          title="Without AI"
          tone="baseline"
          frame={frameAt(baselineFrames, secondsOfDay)}
          secondsOfDay={secondsOfDay}
          peak={{ queue: baseline.peakQueue, atSecond: baseline.peakQueueAtSecond }}
          fmt={fmt}
        />
        <NetworkMap
          title="With AI"
          tone="assisted"
          frame={frameAt(assistedFrames, secondsOfDay)}
          secondsOfDay={secondsOfDay}
          peak={{ queue: assisted.peakQueue, atSecond: assisted.peakQueueAtSecond }}
          fmt={fmt}
        />
      </div>
      <QueueChart baseline={baselineFrames} assisted={assistedFrames} secondsOfDay={secondsOfDay} fmt={fmt} />
    </div>
  );
}
