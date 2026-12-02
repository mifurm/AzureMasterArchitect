import type { Language, LocationCandidate, TranscriptLine } from "../../../shared/types";
import type { UiLanguage } from "../../i18n";
import type { MessageKey } from "../../messages";
import { humanRoles } from "../../roles";
import type { IconName } from "../icons";
import type { CallView, FactView, Priority } from "../shift/callView";
import type { Channel, ShiftCall, CallState } from "../shift/model";
import type { Tone } from "../ui/StatusChip";
import { formatOffset } from "../ui/time";

/** A role as the screen names it ("112 call taker"), in the language of the screen; one the table does not know is kept as recorded. */
export const roleText = (role: string, tr: (text: string) => string): string =>
  tr(humanRoles.find(item => item.id === role)?.label ?? role);

export const channelIcon: Record<Channel, IconName> = { voice: "phone", ecall: "car", text: "message", app: "smartphone" };

export const channelLabel: Record<Channel, MessageKey> = {
  voice: "Voice call", ecall: "eCall", text: "Text message", app: "112 Suomi app"
};

/** What the queue calls a contact before anyone has spoken to it. */
export const waitingTitle = (call: ShiftCall): MessageKey | string => {
  switch (call.template.channel) {
    case "ecall": return "eCall · vehicle";
    case "text": return "112 text message";
    case "app": return "112 Suomi app";
    default: return call.template.number;
  }
};

export const priorityLabel: Record<Priority, MessageKey> = {
  critical: "Critical", urgent: "Urgent", standard: "Standard", unassessed: "Assessing"
};

/** Where a contact stands, as the word and tone the shift lists use. */
export const callStateMeta: Record<CallState, { label: "Waiting" | "On call" | "On hold" | "Wrap-up" | "Closed" | "Handed over"; tone: Tone }> = {
  waiting: { label: "Waiting", tone: "warn" },
  active: { label: "On call", tone: "info" },
  held: { label: "On hold", tone: "warn" },
  ended: { label: "Wrap-up", tone: "warn" },
  closed: { label: "Closed", tone: "ok" },
  overflowed: { label: "Handed over", tone: "mute" }
};

export const priorityIcon: Record<Priority, IconName> = {
  critical: "siren", urgent: "chevrons-up", standard: "chevron-down", unassessed: "hourglass"
};

/** "Mannerheimintie 20, 00100 Helsinki, apartment 18" -> "Mannerheimintie 20, Helsinki, apartment 18": the address as it is said, with the town and the flat but not the postcode. `parts` keeps only the first few (street and town for a caption). */
export const spokenAddress = (label: string, parts = Infinity): string =>
  label.split(",").map(part => part.trim().replace(/^\d{5}\s+/, "")).filter(Boolean).slice(0, parts).join(", ");

/** "Mannerheimintie 20, 00100 Helsinki" -> "Helsinki": the town is what a glance at the queue needs. */
export const townOf = (label: string | undefined): string | undefined => {
  const last = label?.split(",").at(-1)?.trim();
  const town = last?.replace(/^\d{5}\s+/, "");
  return town || undefined;
};

/** The language each interface language is read in, for deciding when a translation is not needed. */
export const operatorTongue: Record<UiLanguage, Language> = { fi: "Finnish", sv: "Swedish", en: "English", pl: "Polish" };

const tongueOf = (language: Language): UiLanguage | undefined =>
  (Object.keys(operatorTongue) as UiLanguage[]).find(screen => operatorTongue[screen] === language);

/** What the operator reads for one line of the call. */
export interface Reading {
  text: string;
  /** True when `text` is a translation and not the speaker's own words. */
  translated: boolean;
  /** The language of a translation. English where the scenario has no translation into the language of the screen. */
  target?: UiLanguage;
}

/**
 * A line as the operator reads it. Someone speaking the language of the screen needs no translation. Otherwise the
 * scenario's English translation (or the English original) is shown in the language of the screen where the catalogue
 * has it, and in English where it does not.
 */
export const readingOf = (line: TranscriptLine, screen: UiLanguage, tr: Tr): Reading => {
  if (tongueOf(line.language) === screen) return { text: line.original, translated: false };
  const english = line.language === "English" ? line.original : line.translated;
  if (!english || (english === line.original && tongueOf(line.language) !== "en")) return { text: line.original, translated: false };
  const local = screen === "en" ? english : tr(english);
  return local !== english ? { text: local, translated: true, target: screen } : { text: english, translated: true, target: "en" };
};

/**
 * The language a call is translated into: the language of the screen where the scenario's lines have a translation
 * into it, English otherwise. There is none when the caller already speaks the language the screen is in.
 */
export const translationTarget = (view: CallView, screen: UiLanguage, tr: Tr): Language | undefined => {
  const source = view.call.template.language;
  if (operatorTongue[screen] === source) return undefined;
  const sample = view.transcript.map(line => readingOf(line, screen, tr)).find(reading => reading.translated);
  const target = sample?.target ? operatorTongue[sample.target] : screen === "en" ? "English" : operatorTongue[screen];
  return target !== source ? target : undefined;
};

/**
 * A short name for an answered call: what the caller reported, as soon as it is known, in the language of the screen.
 * A danger the caller has hinted at comes before the request they opened with. The name of a training scenario is never
 * used: a real call has no such name, so a call that has told us nothing yet has no title.
 */
export const answeredTitle = (view: CallView, tr: Tr): string | undefined => {
  if ((view.session?.stepIndex ?? -1) < 0) return undefined;
  const facts = view.session?.facts ?? [];
  const reported = (["danger", "incident", "intent"] as const).map(key => facts.find(fact => fact.key === key)?.value).find(Boolean);
  if (reported) return tr(reported);
  return view.classification ? classificationText(view.classification, tr) : undefined;
};

/** Where it is, once the address is verified: the town is what a glance at the queue needs. */
export const answeredPlace = (view: CallView): string | undefined => townOf(view.verifiedLocation?.label);

type Tr = (text: string) => string;

/** "Medical / chest pain / conscious", read part by part so that each part can be in the language of the screen. */
export const classificationText = (value: string, tr: Tr): string =>
  value.split("/").map(part => tr(part.trim())).join(" / ");

/** One record field as the operator reads it: the classification part by part, a summary line by line, the rest as a whole. */
export const recordValueText = (field: string, value: string, tr: Tr): string =>
  field === "classification" ? classificationText(value, tr)
    : field === "summary" ? value.split("\n").map(line => tr(line)).join("\n")
      : tr(value);

/** What the server writes into the transcript on the operator's behalf: a confirmation, an address they chose, a note they typed. */
export type SystemNote =
  | { kind: "confirmed"; label: string; value: string }
  | { kind: "address"; label: string }
  | { kind: "note"; text: string };

/**
 * These lines are what the operator did, not what anyone said, so they are drawn as the operator's own entries in the
 * language of the screen and never as a speech turn with the server's wording on it.
 */
export const systemNoteOf = (line: Pick<TranscriptLine, "original">): SystemNote | undefined => {
  const confirmation = /^\[Human confirmation by [\w-]+\] ([^:]+): (.*)$/s.exec(line.original);
  if (confirmation) return { kind: "confirmed", label: confirmation[1], value: confirmation[2] };
  const address = /^\[Human location verification by [\w-]+\] [^:]+: (.*)$/s.exec(line.original);
  if (address) return { kind: "address", label: address[1] };
  const note = /^\[(?:Manual fallback|Operator) note\] (.*)$/s.exec(line.original);
  return note ? { kind: "note", text: note[1] } : undefined;
};

/** How a fact got where it is, in the words the operator sees beside it. */
export const originLabel = (item: Pick<FactView, "fact" | "origin">): MessageKey =>
  item.fact.status === "conflict" ? "Conflict"
    : item.origin === "assistant" ? "Suggested"
      : item.origin === "operator" ? "Confirmed by you"
        : item.origin === "caller-id" ? "From caller ID"
          : item.origin === "line" ? "From the call" : "Stated by caller";

/** What the audit trail cites, in words. A reference this table does not know is shown as recorded. */
const evidenceNames: Record<string, string> = {
  "human-approval-event": "Operator approval",
  "human-rejection-event": "Operator rejection",
  "human-dispatch-override-event": "Operator override",
  "record-approval-event": "Record approval",
  "record-edit-event": "Record edit",
  "operator-note-entry": "Operator note",
  "record-schema-v1": "Record schema v1",
  "dispatch-rules-v1": "Dispatch rules v1",
  "fact-state-1.4": "Fact states 1.4",
  "scenario-catalog-2026.10": "Scenario catalogue 2026.10",
  "speech-sim-2.3": "Simulated speech 2.3",
  "translation-sim-2.3": "Simulated translation 2.3",
  "manual-fallback-entry": "Manual fallback",
  "SYNTHETIC-DEMO-0.1 §3.1": "Synthetic protocol 0.1 §3.1",
  "POL-DISPATCH-001": "Dispatch policy 001",
  "POL-ESCALATE-002": "Escalation policy 002",
  "POL-LOCATION-003": "Location policy 003",
  "POL-CONFIDENCE-004": "Confidence policy 004",
  "POL-LANGUAGE-005": "Language policy 005",
  "POL-AUTHORITY-006": "Authority policy 006",
  "POL-FALLBACK-007": "Fallback policy 007",
  "NU-SCRIPT-GLOBAL-GUARD": "Non-urgent script: global guard",
  "NU-SCRIPT-LOST-PROPERTY-1.2": "Non-urgent script: lost property 1.2"
};

/** What the audit trail's evidence column needs to turn a reference into words: the call's own lines and address candidates. */
export interface EvidenceContext {
  transcript: readonly TranscriptLine[];
  locations: readonly LocationCandidate[];
  words: { transcriptAt(time: string): string; entryAt(time: string): string; candidate(letter: string): string };
}

/**
 * What an audit event cites, in words: a named rule or event; a line of the call ("Transcript at 00:23", or "Your entry"
 * for what the operator themselves put in the log); an address candidate by its letter. Anything else is shown as recorded.
 */
export const evidenceText = (reference: string | undefined, tr: Tr, context?: EvidenceContext): string => {
  if (!reference) return "—";
  const name = evidenceNames[reference];
  if (name) return tr(name);
  const geocoder = /^geo-sim \/ (\S+)$/.exec(reference);
  if (geocoder) {
    // The geocoder's own id for a candidate means nothing to the operator, who knows it by its letter.
    const index = context?.locations.findIndex(item => item.id === geocoder[1]) ?? -1;
    return `${tr("Simulated geocoder")} · ${index >= 0 ? context!.words.candidate(String.fromCharCode(65 + index)) : geocoder[1]}`;
  }
  if (context) {
    const line = context.transcript.find(item => item.id === reference);
    if (line) return (systemNoteOf(line) ? context.words.entryAt : context.words.transcriptAt)(formatOffset(line.atSeconds));
    const index = context.locations.findIndex(item => item.id === reference);
    if (index >= 0) return context.words.candidate(String.fromCharCode(65 + index));
  }
  return reference;
};

/** The fallback actions are recorded under their slugs ("Fallback action: request-repeat"); the operator reads what they did. */
export const auditActionText = (
  action: string,
  t: (key: "Asked the caller to repeat" | "Interpreter requested" | "Text channel requested") => string,
  tr: Tr
): string => {
  switch (action) {
    case "Fallback action: request-repeat": return t("Asked the caller to repeat");
    case "Fallback action: interpreter": return t("Interpreter requested");
    case "Fallback action: text-channel": return t("Text channel requested");
    default: return tr(action);
  }
};

/**
 * The detail of an audit event in the words of the screen. A fact is named by its label ("Associated symptom") and not by
 * the key the server files it under ("symptom"), which the operator has never seen.
 */
const recordFieldKey = /^(classification|summary|location|caller|people|hazards|response): /;

export const auditDetailText = (event: { action: string; detail: string }, factLabels: ReadonlyMap<string, string>, tr: Tr): string => {
  const detail = tr(event.action === "Fact explicitly confirmed"
    ? event.detail.replace(/^(\w+): /, (whole, key: string) => factLabels.has(key) ? `${factLabels.get(key)}: ` : whole)
    : event.detail);
  // A record edit names the field by the key the server files it under. The other languages have already given it a name; English gets it here.
  return event.action === "Incident record field updated"
    ? detail.replace(recordFieldKey, (_whole, key: string) => `${tr(key.charAt(0).toUpperCase() + key.slice(1))}: `)
    : detail;
};

/**
 * Why a unit is out, as the server words it: reasons joined by "; ", one of them naming the missing capabilities.
 * Known wording is shown in the language of the screen; anything else is shown as recorded.
 */
export const exclusionText = (reason: string, translate: (capabilities: string) => string, tr: Tr): string =>
  reason.split(";").map(part => {
    const missing = /^\s*Missing required capabilities: (.+)$/.exec(part);
    return missing ? translate(missing[1].split(",").map(capability => tr(capability.trim())).join(", ")) : tr(part.trim());
  }).join("; ");
