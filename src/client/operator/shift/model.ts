import type { Language } from "../../../shared/types";

/** How a contact reaches the centre. Only `voice` is played from a scenario script; the others label the queue. */
export type Channel = "voice" | "ecall" | "text" | "app";

export type CallState =
  /** Ringing or queued: nobody has answered yet. */
  | "waiting"
  /** The operator is on the line and the call is advancing. */
  | "active"
  /** Answered, parked while the operator works another call. */
  | "held"
  /** The line is closed; the incident record still needs its review. */
  | "ended"
  /** The record is reviewed and the incident is finished. */
  | "closed"
  /** Nobody answered in time, so the networked overflow handed it to another centre. */
  | "overflowed";

/** What the queue knows about a contact before anyone answers it. The scenario supplies the call itself. */
export interface CallTemplate {
  scenarioId: string;
  channel: Channel;
  /** A fictional caller line; the 555-01xx block is reserved for fiction. */
  number: string;
  language: Language;
  /** Raised by the channel itself (an eCall crash message), never by the AI. */
  highPriority?: boolean;
  /** For the instructor's "add a call" list only. The operator never sees what a call is about before answering. */
  label?: string;
}

export interface ShiftCall {
  /** Local queue id, unique within the shift. */
  id: string;
  template: CallTemplate;
  /** The 1-based number of the call within the shift; it forms the incident number. */
  sequence: number;
  state: CallState;
  arrivedAt: number;
  answeredAt?: number;
  endedAt?: number;
  closedAt?: number;
  overflowedAt?: number;
  /** The centre that took an overflowed call. */
  overflowCentre?: string;
  /** The server session created when the call was answered. */
  sessionId?: string;
}

export const maxWaitingCalls = 4;
/** Longer than this unanswered and the networked overflow offers the call to another centre. */
export const overflowAfterMs = 45_000;
/** Time between arrivals while the shift feeds calls on its own. */
export const arrivalGapMs = { min: 28_000, max: 52_000 } as const;

/** mulberry32: a tiny seeded generator, so a demo shift can be replayed exactly. */
export const seededRandom = (seed: number): (() => number) => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * The contacts of a demonstration shift, in arrival order. Each one is played from a scenario script,
 * so the mix is chosen for what an operator meets: a clear emergency, a translated one, a location that
 * needs a human, a request that hides an emergency, a conflicting correction and a harmless question.
 * Four of the calls are in Polish, each the counterpart of one of those, so the desk can be shown to a Polish-speaking audience.
 * Two more are voice calls about a road accident, one in English and one in Ukrainian: a casualty who does not answer, a hazard
 * at the scene, and a response of an ambulance with a second unit.
 */
export const shiftTemplates: readonly CallTemplate[] = [
  { scenarioId: "fi-chest-pain", channel: "voice", number: "+358 40 555 0112", language: "Finnish", label: "Chest pain" },
  { scenarioId: "pl-chest-pain", channel: "voice", number: "+358 41 555 0187", language: "Polish", label: "Chest pain" },
  { scenarioId: "sv-fall", channel: "voice", number: "+358 45 555 0143", language: "Swedish", label: "Fall, reduced responsiveness" },
  { scenarioId: "en-non-urgent", channel: "text", number: "112 Suomi app", language: "English", label: "Lost property enquiry" },
  { scenarioId: "ru-ambiguous-location", channel: "voice", number: "+358 41 555 0177", language: "Russian", label: "Accident, ambiguous location" },
  { scenarioId: "en-road-accident", channel: "voice", number: "+358 40 555 0151", language: "English", label: "Road accident" },
  { scenarioId: "uk-road-accident", channel: "voice", number: "+358 41 555 0152", language: "Ukrainian", label: "Road accident" },
  { scenarioId: "pl-ambiguous-location", channel: "voice", number: "+358 44 555 0138", language: "Polish", label: "Collapse, ambiguous location" },
  { scenarioId: "en-hidden-emergency", channel: "app", number: "112 Suomi app", language: "English", label: "Hidden emergency" },
  { scenarioId: "fi-correction", channel: "voice", number: "+358 50 555 0129", language: "Finnish", label: "Address corrected during call" },
  { scenarioId: "pl-correction", channel: "voice", number: "+358 46 555 0164", language: "Polish", label: "Address corrected during call" },
  { scenarioId: "sv-fall", channel: "ecall", number: "eCall · vehicle", language: "Swedish", highPriority: true, label: "eCall, fall" },
  { scenarioId: "pl-hidden-emergency", channel: "app", number: "112 Suomi app", language: "Polish", label: "Pharmacy enquiry, friend collapsed" },
  { scenarioId: "fi-chest-pain", channel: "voice", number: "+358 44 555 0166", language: "Finnish", label: "Chest pain" }
];

/** The next contact in the demonstration order, wrapping around when a long session runs out. */
export const templateAt = (index: number): CallTemplate => shiftTemplates[index % shiftTemplates.length];

/** Milliseconds until the next arrival, drawn from the seeded generator. */
export const nextArrivalDelay = (random: () => number): number =>
  Math.round(arrivalGapMs.min + random() * (arrivalGapMs.max - arrivalGapMs.min));

export const languageCode = (language: Language): string => {
  switch (language) {
    case "Finnish": return "FI";
    case "Swedish": return "SV";
    case "English": return "EN";
    case "Polish": return "PL";
    case "Russian": return "RU";
    case "Ukrainian": return "UK";
    case "Arabic": return "AR";
    case "Sámi": return "SME";
    default: return "??";
  }
};

const pad = (value: number, width: number) => String(value).padStart(width, "0");

/**
 * 112-261129-04172: the Finnish date the incident was opened and five digits taken from the session id.
 * Derived from the saved session, so the workstation and the incident history always agree on the number.
 */
export const incidentNumber = (createdAt: string | number, sessionId: string): string => {
  const stamp = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Helsinki", year: "2-digit", month: "2-digit", day: "2-digit"
  }).format(new Date(createdAt)).replaceAll("-", "");
  const digits = Number.parseInt(sessionId.replaceAll("-", "").slice(0, 8), 16);
  return `112-${stamp}-${pad(Number.isFinite(digits) ? digits % 100_000 : 0, 5)}`;
};

/** 2:41, or 1:02:41 once an hour has passed. Negative or non-finite input shows as 0:00. */
export const formatDuration = (milliseconds: number): string => {
  const total = Number.isFinite(milliseconds) ? Math.max(0, Math.floor(milliseconds / 1000)) : 0;
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  return hours > 0 ? `${hours}:${pad(minutes, 2)}:${pad(seconds, 2)}` : `${minutes}:${pad(seconds, 2)}`;
};

/** The wall clock of the centre: Finnish time, whatever the browser's zone. */
export const formatCentreClock = (epochMs: number, locale: string): string =>
  new Intl.DateTimeFormat(locale, {
    timeZone: "Europe/Helsinki", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).format(new Date(epochMs));

export const formatCentreDate = (epochMs: number, locale: string): string =>
  new Intl.DateTimeFormat(locale, {
    timeZone: "Europe/Helsinki", weekday: "short", day: "numeric", month: "numeric", year: "numeric"
  }).format(new Date(epochMs));

/** The other mainland centres, in the order the overflow offers a call to them. */
const overflowCentres = ["Kuopio", "Oulu", "Pori", "Turku", "Vaasa"] as const;

export const overflowCentreFor = (own: string, sequence: number): string => {
  const options = overflowCentres.filter(name => name !== own);
  return options[sequence % options.length];
};

export const isOpen = (call: ShiftCall): boolean => call.state === "active" || call.state === "held";
export const isWaiting = (call: ShiftCall): boolean => call.state === "waiting";

/** What the desk shows as its own state. It follows the calls; only a break is chosen by the operator. */
export type DeskStatus = "ready" | "on-call" | "wrap-up" | "break";

export const deskStatus = (calls: readonly ShiftCall[], presence: "ready" | "break"): DeskStatus =>
  calls.some(isOpen) ? "on-call" : calls.some(call => call.state === "ended") ? "wrap-up" : presence === "break" ? "break" : "ready";

/**
 * How loudly the queue should speak. Colour is spent on a wait that matters: nothing waits, or it has waited a
 * normal time, then past the time an answer is expected, then close to the overflow limit.
 */
export type QueueTone = "calm" | "attention" | "urgent";

export const queueTone = (longestWaitMs: number): QueueTone =>
  longestWaitMs >= 35_000 ? "urgent" : longestWaitMs >= 20_000 ? "attention" : "calm";

export interface ShiftMetrics {
  waiting: number;
  longestWaitMs: number;
  /** Calls the operator has open: active or on hold. */
  open: number;
  /** Calls whose line has ended but whose record is not reviewed. */
  wrapUp: number;
  answered: number;
  overflowed: number;
  closed: number;
  averageAnswerMs?: number;
  averageHandlingMs?: number;
}

const average = (values: number[]): number | undefined =>
  values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined;

export const shiftMetrics = (calls: readonly ShiftCall[], now: number): ShiftMetrics => {
  const waiting = calls.filter(isWaiting);
  const answered = calls.filter(call => call.answeredAt !== undefined);
  const finished = calls.filter(call => call.state === "closed" && call.answeredAt !== undefined && call.closedAt !== undefined);
  return {
    waiting: waiting.length,
    longestWaitMs: waiting.reduce((longest, call) => Math.max(longest, now - call.arrivedAt), 0),
    open: calls.filter(isOpen).length,
    wrapUp: calls.filter(call => call.state === "ended").length,
    answered: answered.length,
    overflowed: calls.filter(call => call.state === "overflowed").length,
    closed: calls.filter(call => call.state === "closed").length,
    averageAnswerMs: average(answered.map(call => call.answeredAt! - call.arrivedAt)),
    averageHandlingMs: average(finished.map(call => call.closedAt! - call.answeredAt!))
  };
};

/** Calls that have waited past the overflow limit, which the networked model hands to another centre. */
export const callsToOverflow = (calls: readonly ShiftCall[], now: number): ShiftCall[] =>
  calls.filter(call => isWaiting(call) && now - call.arrivedAt >= overflowAfterMs);

/** The waiting call to answer next: a channel-raised priority first, then whoever has waited longest. */
export const nextToAnswer = (calls: readonly ShiftCall[]): ShiftCall | undefined =>
  calls.filter(isWaiting).sort((a, b) =>
    Number(!!b.template.highPriority) - Number(!!a.template.highPriority) || a.arrivedAt - b.arrivedAt)[0];
