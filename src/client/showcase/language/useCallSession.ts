import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { languages, type LangCode } from "../../../shared/ministry/core/languages";
import { routeForLanguage, type LanguageIdResult, type LanguageRouting } from "../../../shared/ministry/language";
import { useSimClock, type SimClock, type useVoice } from "../core";
import { stepAt, type IdStep } from "./identification";
import type { Gate, ScenarioPlan } from "./timeline";

type Voice = ReturnType<typeof useVoice>;

export type Outcome = "approved" | "skipped";

export interface Decision {
  outcome: Outcome;
  atMs: number;
}

/** Decisions by gate id; a gate without an entry is still waiting for the operator. */
export type Decisions = Partial<Record<string, Decision>>;

export type AuditKind = "outbound-approved" | "outbound-skipped" | "alarm-approved" | "language-confirmed";

/** One human decision, in the order it was taken. Nothing happens to the caller or the incident without one. */
export interface AuditEntry {
  id: string;
  atMs: number;
  kind: AuditKind;
  text?: string;
  lang?: LangCode;
}

interface Confirmed {
  lang: LangCode;
  atMs: number;
  routing: LanguageRouting;
}

export interface CallSession {
  clock: SimClock;
  decisions: Decisions;
  audit: AuditEntry[];
  /** The human decision the clock is waiting for, if any. */
  pending?: Gate;
  step?: IdStep;
  /** The routing in force at the current time: the identifier's, or the operator's confirmation. */
  routing?: LanguageRouting;
  routingAt(ms: number): LanguageRouting | undefined;
  confirmed?: LangCode;
  /** What the operator tried to confirm when it is not what the scripted caller speaks. */
  mismatch?: LangCode | "other";
  toggle(): void;
  restart(): void;
  scrub(ms: number): void;
  decide(gate: Gate, outcome: Outcome): void;
  confirmLanguage(choice: LangCode | "other"): void;
}

const canSpeak = (lang: LangCode): boolean => languages[lang].webSpeechLang !== undefined;

/**
 * The clock, the human decision gates, the audit log and the voice of one call. The clock waits at every gate until
 * the operator decides, and the scrub bar cannot move past a decision that has not been taken.
 */
export function useCallSession(plan: ScenarioPlan, voice: Voice, initialSpeed: number): CallSession {
  const { endMs, gates, steps, scenario } = plan;
  const clock = useSimClock({ endMs, initialSpeed });
  const { nowMs, running, speed, start, pause, reset, seek } = clock;
  const [decisions, setDecisions] = useState<Decisions>({});
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [confirmed, setConfirmed] = useState<Confirmed>();
  const [mismatch, setMismatch] = useState<LangCode | "other">();
  const spoken = useRef(new Set<string>());
  const { speak, cancel, enabled } = voice;

  const restart = useCallback(() => {
    reset();
    setDecisions({});
    setAudit([]);
    setConfirmed(undefined);
    setMismatch(undefined);
    spoken.current.clear();
    cancel();
  }, [reset, cancel]);

  // New assumptions mean a new call.
  useEffect(() => { restart(); }, [plan, restart]);
  // Leaving the call (another scenario, the sentence tester) silences it.
  useEffect(() => cancel, [cancel]);

  const pending = useMemo(() => gates.find((gate) => !decisions[gate.id] && nowMs >= gate.atMs), [gates, decisions, nowMs]);
  const nextGate = useMemo(() => gates.find((gate) => !decisions[gate.id]), [gates, decisions]);

  // The clock waits at the decision point: the AI proposes, a human decides.
  useEffect(() => {
    if (running && pending) {
      seek(pending.atMs);
      pause();
      cancel();
    }
  }, [running, pending, seek, pause, cancel]);

  const decide = useCallback((gate: Gate, outcome: Outcome) => {
    const atMs = gate.effectiveAtMs ?? gate.atMs;
    setDecisions((current) => ({ ...current, [gate.id]: { outcome, atMs } }));
    setAudit((current) => [...current, {
      id: gate.id,
      atMs,
      kind: gate.kind === "alarm" ? "alarm-approved" : outcome === "approved" ? "outbound-approved" : "outbound-skipped",
      text: gate.suggestion?.text,
      lang: gate.suggestion?.lang
    }]);
    if (gate.kind === "outbound" && outcome === "approved" && gate.suggestion) {
      void speak(gate.suggestion.text, gate.suggestion.lang, { role: "operator" });
    }
    start();
  }, [speak, start]);

  const confirmLanguage = useCallback((choice: LangCode | "other") => {
    // The scripted caller speaks one language: only that answer is what she would say.
    if (choice !== scenario.script.callerLang) {
      setMismatch(choice);
      return;
    }
    setMismatch(undefined);
    const probabilities: LanguageIdResult["probabilities"] | undefined = stepAt(steps, nowMs)?.result.probabilities;
    setConfirmed({
      lang: choice,
      atMs: nowMs,
      routing: routeForLanguage({ top: choice, confidence: 1, needsMoreSpeech: false, probabilities })
    });
    setAudit((current) => [...current, { id: "language", atMs: nowMs, kind: "language-confirmed", lang: choice }]);
  }, [scenario.script.callerLang, steps, nowMs]);

  const routingAt = useCallback((ms: number): LanguageRouting | undefined =>
    confirmed && ms >= confirmed.atMs ? confirmed.routing : stepAt(steps, ms)?.routing, [confirmed, steps]);

  // Voice: every line is spoken once, at its start, at 1× only; lines that start while the voice is off are not replayed later.
  useEffect(() => { if (nowMs === 0) spoken.current.clear(); }, [nowMs]);
  useEffect(() => {
    if (!running) return;
    for (const row of plan.lines) {
      if (nowMs < row.startMs || spoken.current.has(row.line.id)) continue;
      spoken.current.add(row.line.id);
      if (speed === 1 && enabled && canSpeak(row.line.lang)) void speak(row.line.text, row.line.lang, { role: row.line.speaker });
    }
  }, [nowMs, running, speed, enabled, speak, plan.lines]);

  const toggle = useCallback(() => {
    if (nowMs >= endMs) {
      restart();
      start();
    } else if (running) {
      pause();
      cancel();
    } else if (!pending) {
      start();
    }
  }, [nowMs, endMs, running, pending, restart, start, pause, cancel]);

  const scrub = useCallback((ms: number) => {
    const bounded = Math.min(ms, nextGate ? nextGate.atMs : Infinity);
    spoken.current = new Set(plan.lines.filter((row) => row.startMs <= bounded).map((row) => row.line.id));
    cancel();
    seek(bounded);
  }, [nextGate, plan.lines, cancel, seek]);

  const step = stepAt(steps, nowMs);
  return {
    clock, decisions, audit, pending, step, routing: routingAt(nowMs), routingAt,
    confirmed: confirmed?.lang, mismatch, toggle, restart, scrub, decide, confirmLanguage
  };
}
