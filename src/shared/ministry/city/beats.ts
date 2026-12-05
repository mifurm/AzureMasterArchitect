import type { AuditEvent, SimulationSession, TranscriptLine } from "../../types.js";
import type { CityAgentId } from "./agents.js";
import { approvedUnitOf, flowOf, proposedUnits } from "./observe.js";

/**
 * The moves of the city: what the session gained since the last snapshot, as things that travel between buildings.
 * Beats are derived from state the product recorded (new transcript lines, facts, guidance, ranked units, the record, audit
 * events). They carry no verdicts and no levels of their own: a ruling is shown only as the text of a Safety Policy event.
 */
export type NodeId = "caller" | "operator" | "assist" | "triage" | "nonurgent" | "dispatch" | "record" | "incident";

export type BeatKind =
  /** Someone speaks on the line: the caller, or the operator to the caller. */
  | "voice"
  /** Call Assist hands the operator a transcript line. */
  | "words"
  | "fact"
  | "pin"
  | "question"
  | "proposal"
  | "draft"
  /** The non-urgent agent speaks its approved script to the caller. */
  | "script"
  /** The non-urgent agent stops and the call goes to the operator. */
  | "alert"
  /** A person decides. */
  | "stamp"
  /** An approved unit leaves for the incident. */
  | "unit"
  /** The Safety Policy engine rules on something. */
  | "ruling"
  /** A short caption at one building. */
  | "note";

export type Tone = "voice" | "recommend" | "draft" | "act" | "human" | "stop" | "policy";

export interface Beat {
  id: string;
  kind: BeatKind;
  tone: Tone;
  from: NodeId;
  to: NodeId;
  /** Start offset from the moment the batch it belongs to arrives. */
  delayMs: number;
  durationMs: number;
  /** What the viewer reads beside the traveller. With `values` it is a template with {placeholders}; the screen translates the template and fills it in. */
  label: string;
  values?: Readonly<Record<string, string | number>>;
  /** A fact the call established, label and value apart, so that the screen can translate each as the catalogue knows it. `label` holds both. */
  fact?: { label: string; value: string };
  agent?: CityAgentId;
  /** The evidence id the product recorded for the event behind it, when there is one. */
  evidence?: string;
}

/** The English reading of a beat: its template with the values filled in. */
export const describeBeat = (beat: Pick<Beat, "label" | "values">): string =>
  beat.label.replace(/\{(\w+)\}/g, (_placeholder, name: string) => String(beat.values?.[name] ?? ""));

const duration: Record<BeatKind, number> = {
  voice: 1100, words: 1300, fact: 1300, pin: 1200, question: 1500, proposal: 1600, draft: 1600, script: 1300,
  alert: 1500, stamp: 1100, unit: 2800, ruling: 1700, note: 1500
};

/** `after` is the id of a beat that has to arrive before this one starts (the unit leaves only once the approval has arrived). */
type Draft = Omit<Beat, "delayMs" | "durationMs"> & { after?: string };

const humanEvent = (event: AuditEvent): boolean => event.actor === "Operator" || event.actor === "Dispatcher" || event.actor === "Supervisor";

/**
 * The beats of one batch, in the order the call produced them. `previous` is the snapshot before; without it everything is new.
 * Spacing is applied last so that a batch always plays out inside `windowMs`, however many items it holds.
 * Text is carried whole: the screen shortens what it shows, after it has been translated.
 */
export const beatsBetween = (previous: SimulationSession | undefined, next: SimulationSession, windowMs = 3000): Beat[] => {
  const before = previous && previous.id === next.id ? previous : undefined;
  const knownLines = new Set(before?.transcript.map((line) => line.id));
  const knownGuidance = new Set(before?.guidance.map((item) => item.id));
  const knownEvents = new Set(before?.audit.map((event) => event.id));
  const knownFacts = new Map(before?.facts.map((fact) => [fact.key, `${fact.value}|${fact.status}`]));
  const flow = flowOf(next);
  const drafts: Draft[] = [];
  const push = (draft: Draft) => drafts.push(draft);

  // What the operator typed (a confirmed fact, a verified location, a note) is not said to the caller: the audit events draw it.
  const lines: TranscriptLine[] = next.transcript.filter((line) => !knownLines.has(line.id) && line.source !== "manual");
  for (const line of lines) {
    if (line.speaker === "Caller") {
      push({ id: `${line.id}:voice`, kind: "voice", tone: "voice", from: "caller", to: flow === "non-urgent" ? "nonurgent" : "assist", label: line.original });
      if (flow !== "non-urgent") {
        push({
          id: `${line.id}:words`, kind: "words", tone: "recommend", from: "assist", to: "operator", agent: "assist",
          label: line.translated && line.translated !== line.original ? line.translated : line.original
        });
      }
    } else if (line.speaker === "Operator") {
      push({ id: `${line.id}:voice`, kind: "voice", tone: "voice", from: "operator", to: "caller", label: line.original });
    } else {
      push({ id: `${line.id}:script`, kind: "script", tone: "act", from: "nonurgent", to: "caller", agent: "nonurgent", label: line.original });
    }
  }

  for (const fact of next.facts) {
    if (knownFacts.get(fact.key) === `${fact.value}|${fact.status}`) continue;
    const label = `${fact.label}: ${fact.value}`;
    const parts = { label: fact.label, value: fact.value };
    if (flow === "non-urgent") {
      // The non-urgent agent's own reading of the contact stays with it, until it hands the call over: then it travels as context.
      const handedOver = next.status === "escalated";
      push({ id: `fact:${fact.key}:${fact.value}`, kind: handedOver ? "fact" : "note", tone: handedOver ? "recommend" : "act", from: "nonurgent", to: handedOver ? "operator" : "nonurgent", agent: "nonurgent", label, fact: parts });
    } else {
      push({ id: `fact:${fact.key}:${fact.value}`, kind: "fact", tone: "recommend", from: "assist", to: "operator", agent: "assist", label, fact: parts });
    }
  }

  for (const item of next.guidance) {
    if (knownGuidance.has(item.id)) continue;
    push({ id: `guidance:${item.id}`, kind: "question", tone: "recommend", from: "triage", to: "operator", agent: "triage", label: item.question, evidence: item.citation.split(" — ")[0] });
  }

  const events = next.audit.filter((event) => !knownEvents.has(event.id));
  for (const event of events) {
    if (event.actor === "Location Verification Agent") {
      push({ id: `audit:${event.id}`, kind: "pin", tone: "recommend", from: "assist", to: "operator", agent: "assist", label: event.action, evidence: event.evidence });
    } else if (event.actor === "Non-Urgent Contact Agent") {
      const stops = event.level === "warning" || event.level === "blocked";
      push(stops
        ? { id: `audit:${event.id}`, kind: "alert", tone: "stop", from: "nonurgent", to: "operator", agent: "nonurgent", label: event.action, evidence: event.evidence }
        : { id: `audit:${event.id}`, kind: "note", tone: "act", from: "nonurgent", to: "nonurgent", agent: "nonurgent", label: event.action, evidence: event.evidence });
    } else if (event.actor === "Safety Policy") {
      push({
        id: `audit:${event.id}`, kind: "ruling", tone: event.level === "blocked" ? "stop" : event.level === "warning" ? "human" : "policy",
        from: "operator", to: "operator", label: event.action, evidence: event.evidence
      });
    } else if (humanEvent(event) && ["Fact explicitly confirmed", "Location explicitly verified"].includes(event.action)) {
      push({ id: `audit:${event.id}`, kind: "note", tone: "human", from: "operator", to: "operator", label: event.action, evidence: event.evidence });
    }
  }

  const units = proposedUnits(next);
  if (units.length > 0 && (before ? proposedUnits(before).length : 0) === 0) {
    const first = units.find((unit) => unit.recommended);
    push({
      id: "proposal", kind: "proposal", tone: "recommend", from: "dispatch", to: "operator", agent: "dispatch",
      ...(first
        ? { label: "Units ranked {count} · {unit} first", values: { count: units.length, unit: first.label } }
        : { label: "Units ranked {count}", values: { count: units.length } })
    });
  }

  if (next.record && !before?.record) {
    push({ id: "draft", kind: "draft", tone: "draft", from: "record", to: "operator", agent: "record", label: "Draft {percent}% complete", values: { percent: next.record.completeness } });
  }

  if (next.dispatchApproved && !before?.dispatchApproved) {
    const unit = approvedUnitOf(next);
    push({
      id: "approved", kind: "stamp", tone: "human", from: "operator", to: "dispatch", evidence: "human-approval-event",
      ...(unit ? { label: "Approved by a person: {unit}", values: { unit } } : { label: "Approved by a person" })
    });
    push({
      id: "unit", kind: "unit", tone: "act", from: "dispatch", to: "incident", evidence: "human-approval-event", after: "approved",
      label: "{unit} · simulated, nobody is alerted", values: { unit: unit ?? "Unit" }
    });
  }
  if (next.dispatchRejected && !before?.dispatchRejected) {
    push({ id: "rejected", kind: "stamp", tone: "human", from: "operator", to: "dispatch", label: "Rejected by a person" });
  }
  if (next.record?.status === "approved" && before?.record?.status !== "approved") {
    push({ id: "accepted", kind: "stamp", tone: "human", from: "operator", to: "record", label: "Record accepted by a person", evidence: "record-approval-event" });
  }

  const capped = drafts.slice(0, 14);
  const hidden = drafts.length - capped.length;
  if (hidden > 0) capped.push({ id: "more", kind: "note", tone: "policy", from: "operator", to: "operator", label: "+{count} more", values: { count: hidden } });

  const spacing = capped.length > 1 ? Math.min(420, Math.max(150, (windowMs - 1200) / (capped.length - 1))) : 0;
  const placed: Beat[] = [];
  capped.forEach(({ after, ...draft }, index) => {
    const dependency = placed.find((beat) => beat.id === after);
    const earliest = dependency ? dependency.delayMs + dependency.durationMs : 0;
    placed.push({ ...draft, delayMs: Math.max(Math.round(index * spacing), earliest), durationMs: duration[draft.kind] });
  });
  return placed;
};
