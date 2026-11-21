import { simulateCall, type CallAssumptions, type CallModelResult } from "../../../shared/ministry/core/call-model";
import type { LangCode } from "../../../shared/ministry/core/languages";
import { lineEndMs, type RevealKind, type ScriptLine } from "../../../shared/ministry/core/scripts";
import { identifyLanguage, routeForLanguage, type LanguageRouting } from "../../../shared/ministry/language";
import { buildIdSteps, firstRoutable, type IdStep, type Routable, type SpokenLine } from "./identification";
import { factLabels, type Scenario } from "./scenarios";

/** What the lab shows is decided by the router, not by the scenario's name. */
export type ScenarioMode = "bridge" | "native" | "human";

export interface TimedLine {
  line: ScriptLine;
  startMs: number;
  endMs: number;
  /** Caller lines: when the recogniser's final text exists (never, when no machine transcript is allowed). */
  textAtMs: number;
  /** Caller lines: when the operator-facing translation is on screen (the same as `textAtMs` without translation). */
  shownAtMs: number;
}

export interface Suggestion {
  lineId: string;
  /** When the AI's translated question is offered to the operator. */
  atMs: number;
  lang: LangCode;
  text: string;
  finnish: string;
  english?: string;
}

export interface Fact {
  id: string;
  kind: RevealKind;
  label: string;
  value: string;
  /** The words in the caller's language that support the fact. */
  span: string;
  spanFi?: string;
  lineId: string;
  /** When the AI has extracted it. */
  atMs: number;
  note?: string;
}

export interface InterpreterPlan {
  requestedAtMs: number;
  joinsAtMs: number;
}

export type GateKind = "outbound" | "alarm";

/** A point where the clock waits for a human decision. */
export interface Gate {
  id: string;
  kind: GateKind;
  /** When the clock stops and the decision is requested. */
  atMs: number;
  /** When the decision takes effect in the model, if later: the alarm is sent after the modelled decision time. */
  effectiveAtMs?: number;
  suggestion?: Suggestion;
}

export interface ScenarioPlan {
  scenario: Scenario;
  mode: ScenarioMode;
  result: CallModelResult;
  lines: TimedLine[];
  steps: IdStep[];
  /** Routing of the whole caller side, the verdict that decides which UI is shown. */
  finalRouting: LanguageRouting;
  routable?: Routable;
  facts: Fact[];
  suggestions: Suggestion[];
  gates: Gate[];
  interpreter?: { today: InterpreterPlan; bridge?: InterpreterPlan };
  /** The call model's time at which the AI identifies the language (bridge mode). */
  modelLanguageKnownMs?: number;
  alarmGateAtMs?: number;
  endMs: number;
}

const seconds = (value: number): number => value * 1000;

const callerText = (lines: readonly ScriptLine[]): string =>
  lines.filter((line) => line.speaker === "caller").map((line) => line.text).join(" ");

/** The router's verdict on everything the caller says in the script. */
export const routingOfScenario = (scenario: Scenario): LanguageRouting =>
  routeForLanguage(identifyLanguage(callerText(scenario.script.lines)));

/**
 * Line timings. With a machine transcript they come from the assisted lane of the call model (so that the delays
 * caused by translated questions are included); without one they are the raw script times.
 */
const timedLines = (
  scenario: Scenario, result: CallModelResult, assumptions: CallAssumptions, machine: boolean
): TimedLine[] => {
  const { script } = scenario;
  const asr = seconds(assumptions.assisted.asrFinal[1]);
  const translation = script.needsInterpreter ? seconds(assumptions.assisted.translation[1]) : 0;
  return script.lines.map((line): TimedLine => {
    if (!machine) {
      return { line, startMs: line.startMs, endMs: lineEndMs(line), textAtMs: Infinity, shownAtMs: Infinity };
    }
    const shown = result.assisted.lineShownAtMs[line.id];
    if (line.speaker === "operator") {
      return { line, startMs: shown, endMs: shown + line.durationMs, textAtMs: shown, shownAtMs: shown };
    }
    const endMs = shown - asr - translation;
    return { line, startMs: endMs - line.durationMs, endMs, textAtMs: endMs + asr, shownAtMs: shown };
  }).sort((a, b) => a.startMs - b.startMs);
};

/** Operator questions that the AI offers in the caller's language: the lines the call model translates. */
const suggestionsFor = (
  scenario: Scenario, timed: readonly TimedLine[], result: CallModelResult, assumptions: CallAssumptions
): Suggestion[] => {
  const { script } = scenario;
  const languageKnownAt = result.assisted.milestones.find((milestone) => milestone.id === "language-known")?.atMs ?? 0;
  const translation = seconds(assumptions.assisted.translation[1]);
  return timed
    .filter(({ line }) => script.needsInterpreter && line.speaker === "operator"
      && line.translations[script.callerLang] !== undefined && lineEndMs(line) >= languageKnownAt)
    .map(({ line, endMs }) => ({
      lineId: line.id,
      atMs: endMs + translation,
      lang: script.callerLang,
      text: line.translations[script.callerLang] ?? "",
      finnish: line.text,
      english: line.translations.en
    }));
};

/** The script's ground-truth facts, as an extractor would propose them, each with the words that support it. */
const factsFor = (
  scenario: Scenario, timed: readonly TimedLine[], assumptions: CallAssumptions
): Fact[] => {
  const extraction = seconds(assumptions.assisted.extraction[1]);
  return timed.flatMap(({ line, shownAtMs }) => (line.reveals ?? []).map((reveal): Fact => ({
    id: `${line.id}:${reveal.kind}`,
    kind: reveal.kind,
    label: factLabels[reveal.kind],
    value: reveal.value,
    span: reveal.span,
    spanFi: reveal.spanFi,
    lineId: line.id,
    atMs: shownAtMs + extraction,
    note: scenario.factNotes?.[reveal.kind]
  }))).sort((a, b) => a.atMs - b.atMs);
};

const taskLength = (result: CallModelResult, id: string): number | undefined => {
  const found = result.today.tasks.find((task) => task.id === id);
  return found ? found.endMs - found.startMs : undefined;
};

/**
 * Interpreter request and arrival. Today: the model's own tasks. With the bridge the interpreter is requested as soon
 * as the AI has identified the language, with the same request and connection assumptions, so the interpreter joins at
 * about the same time: the bridge makes the wait usable, it does not shorten it.
 */
const interpreterPlans = (
  result: CallModelResult, bridge: boolean
): { today: InterpreterPlan; bridge?: InterpreterPlan } | undefined => {
  const request = result.today.tasks.find((task) => task.id === "request-interpreter");
  const wait = result.today.tasks.find((task) => task.id === "wait-interpreter");
  if (!request || !wait) return undefined;
  const today = { requestedAtMs: request.endMs, joinsAtMs: wait.endMs };
  const languageKnownAt = result.assisted.milestones.find((milestone) => milestone.id === "language-known")?.atMs;
  const requestMs = taskLength(result, "request-interpreter");
  const connectMs = taskLength(result, "wait-interpreter");
  if (!bridge || languageKnownAt === undefined || requestMs === undefined || connectMs === undefined) return { today };
  const requestedAtMs = languageKnownAt + requestMs;
  return { today, bridge: { requestedAtMs, joinsAtMs: requestedAtMs + connectMs } };
};

const gatesFor = (
  suggestions: readonly Suggestion[], alarmGateAtMs: number | undefined, alarmAtMs: number
): Gate[] =>
  [
    ...suggestions.map((suggestion): Gate => ({ id: `out:${suggestion.lineId}`, kind: "outbound", atMs: suggestion.atMs, suggestion })),
    ...(alarmGateAtMs === undefined ? [] : [{ id: "alarm", kind: "alarm", atMs: alarmGateAtMs, effectiveAtMs: alarmAtMs } satisfies Gate])
  ].sort((a, b) => a.atMs - b.atMs);

const modeOf = (routing: LanguageRouting): ScenarioMode =>
  routing.route === "ai-bridge-with-interpreter" ? "bridge" : routing.route === "native" ? "native" : "human";

/** Everything the call view needs, derived from the script, the router and the call model. */
export const planScenario = (scenario: Scenario, assumptions: CallAssumptions): ScenarioPlan => {
  const { script } = scenario;
  const result = simulateCall(script, assumptions);
  const finalRouting = routingOfScenario(scenario);
  const mode = modeOf(finalRouting);
  const machine = mode !== "human";
  const lines = timedLines(scenario, result, assumptions, machine);
  const spoken: SpokenLine[] = lines.map(({ line, startMs, endMs }) => ({ line, startMs, endMs }));
  const steps = buildIdSteps(spoken);
  const suggestions = mode === "bridge" ? suggestionsFor(scenario, lines, result, assumptions) : [];
  const alarmGateAtMs = machine ? result.assisted.tasks.find((task) => task.id === "approve-alarm")?.startMs : undefined;
  const interpreter = script.needsInterpreter ? interpreterPlans(result, mode === "bridge") : undefined;
  const gates = gatesFor(suggestions, alarmGateAtMs, result.assisted.alarmAtMs);
  const lastMs = Math.max(
    machine
      ? Math.max(result.today.alarmAtMs, result.assisted.alarmAtMs, result.assisted.callEndMs, interpreter?.bridge?.joinsAtMs ?? 0)
      : Math.max(result.today.alarmAtMs, result.today.callEndMs),
    ...gates.map((gate) => gate.atMs)
  );
  return {
    scenario, mode, result, lines, steps, finalRouting,
    routable: firstRoutable(steps),
    facts: machine ? factsFor(scenario, lines, assumptions) : [],
    suggestions,
    gates,
    interpreter,
    modelLanguageKnownMs: mode === "bridge"
      ? result.assisted.milestones.find((milestone) => milestone.id === "language-known")?.atMs : undefined,
    alarmGateAtMs,
    endMs: lastMs + 4000
  };
};

export interface MilestoneRow {
  id: string;
  label: string;
  group: "operator" | "interpreter";
  todayMs?: number;
  bridgeMs?: number;
}

/**
 * The milestones of both lanes side by side, in a fixed order: what the operator can do first, then the interpreter,
 * who joins at a different point of the call in each lane. A lane without a value for a milestone leaves it empty.
 */
export const milestoneRows = (plan: ScenarioPlan): MilestoneRow[] => {
  const { result, interpreter, mode } = plan;
  const at = (lane: "today" | "assisted", id: string): number | undefined =>
    result[lane].milestones.find((milestone) => milestone.id === id)?.atMs;
  const withBridge = mode !== "human";
  const row = (id: string, label: string, group: MilestoneRow["group"], today?: number, bridge?: number): MilestoneRow =>
    ({ id, label, group, todayMs: today, bridgeMs: withBridge ? bridge : undefined });
  return [
    row("language-known", "Language identified", "operator", at("today", "language-known"), at("assisted", "language-known")),
    row("incident-understood", "Incident understood", "operator", at("today", "incident-understood"), at("assisted", "incident-understood")),
    row("risk-class-set", "Urgency class set", "operator", at("today", "risk-class-set"), at("assisted", "risk-class-set")),
    row("position-confirmed", "Position confirmed", "operator", at("today", "position-confirmed"), at("assisted", "position-confirmed")),
    row("alarm-sent", "Alarm sent", "operator", result.today.alarmAtMs, result.assisted.alarmAtMs),
    row("interpreter-requested", "Interpreter requested", "interpreter", interpreter?.today.requestedAtMs, interpreter?.bridge?.requestedAtMs),
    row("interpreter-joined", "Interpreter joins", "interpreter", interpreter?.today.joinsAtMs, interpreter?.bridge?.joinsAtMs)
  ].filter((entry) => entry.todayMs !== undefined || entry.bridgeMs !== undefined);
};
