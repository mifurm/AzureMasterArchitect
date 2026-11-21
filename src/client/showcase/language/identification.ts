import type { ScriptLine } from "../../../shared/ministry/core/scripts";
import {
  identifyLanguage, routeForLanguage, type LanguageIdResult, type LanguageRoute, type LanguageRouting
} from "../../../shared/ministry/language";

export interface SpokenLine {
  line: ScriptLine;
  startMs: number;
  endMs: number;
}

export const wordsOf = (text: string): string[] => text.split(/\s+/).filter(Boolean);

/**
 * When each word of a line has been spoken. The scripts carry line timings, not word timings, so the words are
 * spread across the line in proportion to their length.
 */
export const wordEndTimes = (text: string, startMs: number, endMs: number): number[] => {
  const weights = wordsOf(text).map((word) => Math.max(1, [...word].length));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let cumulative = 0;
  return weights.map((weight) => {
    cumulative += weight;
    return startMs + ((endMs - startMs) * cumulative) / total;
  });
};

/** One run of the identifier on all the caller words heard up to `atMs`. */
export interface IdStep {
  atMs: number;
  lineId: string;
  /** Words of the current line heard so far. */
  wordsInLine: number;
  result: LanguageIdResult;
  routing: LanguageRouting;
}

/** Runs the real identifier and router on the growing caller text, one word at a time. */
export const buildIdSteps = (spoken: readonly SpokenLine[]): IdStep[] => {
  const steps: IdStep[] = [];
  let before = "";
  for (const { line, startMs, endMs } of [...spoken].sort((a, b) => a.startMs - b.startMs)) {
    if (line.speaker !== "caller") continue;
    const words = wordsOf(line.text);
    const times = wordEndTimes(line.text, startMs, endMs);
    words.forEach((_, index) => {
      const result = identifyLanguage(`${before} ${words.slice(0, index + 1).join(" ")}`.trim());
      steps.push({ atMs: times[index], lineId: line.id, wordsInLine: index + 1, result, routing: routeForLanguage(result) });
    });
    before = `${before} ${line.text}`.trim();
  }
  return steps;
};

/** The latest step at or before `nowMs`, or undefined when nothing has been heard yet. */
export const stepAt = (steps: readonly IdStep[], nowMs: number): IdStep | undefined => {
  let found: IdStep | undefined;
  for (const step of steps) {
    if (step.atMs > nowMs) break;
    found = step;
  }
  return found;
};

export interface Routable {
  step: IdStep;
  /** Words and letters heard when the identifier first reached the routing threshold. */
  words: number;
  letters: number;
  /** True when every later step keeps the same route. */
  stable: boolean;
}

/** The first moment the identifier is confident enough to leave "confirm the language". */
export const firstRoutable = (steps: readonly IdStep[]): Routable | undefined => {
  const index = steps.findIndex((step) => step.routing.route !== "confirm-language");
  if (index < 0) return undefined;
  const step = steps[index];
  return {
    step,
    words: step.result.wordCount,
    letters: step.result.letterCount,
    stable: steps.slice(index).every((later) => later.routing.route === step.routing.route)
  };
};

export interface RouteSpan {
  route: LanguageRoute;
  fromMs: number;
}

/** The sequence of routes the call has been through up to `nowMs`, for the history strip. */
export const routeHistory = (steps: readonly IdStep[], nowMs: number): RouteSpan[] => {
  const spans: RouteSpan[] = [];
  for (const step of steps) {
    if (step.atMs > nowMs) break;
    if (spans[spans.length - 1]?.route !== step.routing.route) spans.push({ route: step.routing.route, fromMs: step.atMs });
  }
  return spans;
};
