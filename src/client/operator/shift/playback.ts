import type { Scenario, TranscriptLine } from "../../../shared/types";
import type { AudioTimeline } from "./audioPort";

/** How long the assistant takes to read a finished step: its facts appear this long after the last word. */
export const assistLatencySeconds = 1.2;

export interface ScriptStep {
  index: number;
  lines: TranscriptLine[];
  /** Script time, in seconds, at which the step's facts, guidance and proposals reach the operator. */
  commitAt: number;
}

/**
 * A scenario as a timetable: its lines are spoken at their recorded seconds, each step is committed just after.
 * With a voice, a line appears when its voice begins and the step is committed after the last voice has finished.
 */
export const planScript = (scenario: Pick<Scenario, "steps">, timeline?: AudioTimeline): ScriptStep[] => {
  const spoken = new Map(timeline?.lines.map(line => [line.id, line]));
  return scenario.steps.map((step, index) => ({
    index,
    lines: step.transcript.map(line => {
      const voice = spoken.get(line.id);
      return voice ? { ...line, atSeconds: voice.startSec } : line;
    }),
    commitAt: Math.max(0, ...step.transcript.map(line => spoken.get(line.id)?.endSec ?? line.atSeconds)) + assistLatencySeconds
  }));
};

/** Every line the script has spoken by this time, in script order. */
export const spokenLines = (steps: readonly ScriptStep[], clockSeconds: number): TranscriptLine[] =>
  steps.flatMap(step => step.lines).filter(line => line.atSeconds <= clockSeconds);

/** The step the server should advance to now, or nothing while the next one is not yet due. */
export const dueStep = (steps: readonly ScriptStep[], stepIndex: number, clockSeconds: number): number | undefined => {
  const next = steps[stepIndex + 1];
  return next && clockSeconds >= next.commitAt ? next.index : undefined;
};

/** The time at which the script has nothing left to say. */
export const scriptEndSeconds = (steps: readonly ScriptStep[]): number =>
  steps.reduce((end, step) => Math.max(end, step.commitAt), 0);

/**
 * What the transcript shows: the lines the server has committed, then any line already spoken whose step is
 * still waiting to be committed. A spoken line the server already holds is never shown twice.
 */
export const visibleTranscript = (committed: readonly TranscriptLine[], spoken: readonly TranscriptLine[]): TranscriptLine[] => {
  const known = new Set(committed.map(line => line.id));
  return [...committed, ...spoken.filter(line => !known.has(line.id))];
};
