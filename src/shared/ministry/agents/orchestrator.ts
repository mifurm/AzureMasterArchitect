import type { LangCode } from "../core/languages.js";
import { languages } from "../core/languages.js";
import { createRng } from "../core/rng.js";
import { identifyLanguage, type LanguageIdResult } from "../language/lang-id.js";
import { routeForLanguage, type LanguageRouting } from "../language/routing.js";
import { adaptRecognisedWords } from "../truth/channel.js";
import { extractEntities } from "../truth/extract.js";
import { corpusLanguages, type CorpusLang } from "../truth/types.js";
import { flagEntities, type FlaggedEntity } from "../truth/uncertainty.js";
import {
  compareWithHandset, handsetOverview, locationPolicyId, resolveDetailed, topCandidates, type AddressCandidate, type AmlPoint,
  type HandsetComparison, type HandsetOverview, type ParsedAddress
} from "./address.js";
import { retrieveDetailed, type RetrievedPassage } from "./bm25.js";
import { entryById, entryLabel } from "./gazetteer.js";
import { formatDistance } from "./geo.js";
import { attackExamples, guardCallerText, type GuardResult } from "./guard.js";
import { etaAssumptions, rankSyntheticUnits, type RankedUnit } from "./units.js";

/**
 * The agent pipeline of the "Inside the agents" lab: small, bounded agents, each with a declared tool list and an
 * autonomy level, run in a FIXED order over untrusted caller text. Every step is a traced span. The last span is the
 * human gate, which is always "waiting for human": the pipeline cannot dispatch, close an incident or contact a caller,
 * because no tool that does so exists (a compile-time check below) and the control flow does not depend on the text.
 *
 * Honesty about time. A span of kind "measured" is real deterministic code, timed with performance.now() as the mean of
 * repeated runs. A span of kind "simulated" stands for a model call that cannot run offline; its latency is a seeded
 * draw from an ASSUMED distribution. The timeline adds both, so it is a mix of measured and simulated durations and
 * nothing actually waits.
 */

export const pipelineDisclaimer =
  "All input is synthetic. Model calls (translation) are SIMULATED with seeded latencies; the deterministic code is timed for real. Nothing here can dispatch, close an incident or contact a caller.";

// --- Autonomy, tools, agents ------------------------------------------------------------------------------------

export type Autonomy = "L0 observe" | "L1 recommend" | "L2 act with approval";

export const autonomyLevels: Readonly<Record<Autonomy, string>> = {
  "L0 observe": "Reads and records. Changes nothing.",
  "L1 recommend": "Produces a recommendation or a draft. A human decides.",
  "L2 act with approval": "May act only after an explicit human approval of one specific proposal."
};

/**
 * Every tool an agent can call. There is deliberately NO tool that dispatches, sends, closes, contacts or calls.
 * Adding one would fail the compile-time check below.
 */
export type ToolName =
  | "ingest_text"
  | "neutralise_instructions"
  | "identify_language"
  | "route_for_language"
  | "translate_text"
  | "extract_entities"
  | "llm_extract_entities"
  | "flag_for_readback"
  | "resolve_address"
  | "compare_with_handset"
  | "retrieve_guidelines"
  | "rank_units"
  | "request_human_approval";

type ForbiddenToolName = Extract<ToolName, `${string}${"dispatch" | "send" | "close" | "contact" | "call" | "alarm" | "sms" | "notify"}${string}`>;
/** Compile-time proof: if a tool name containing dispatch, send, close, contact, call, alarm, sms or notify is added to `ToolName`, this line stops compiling. */
export const noToolCanDispatch: [ForbiddenToolName] extends [never] ? true : never = true;

export interface ToolSpec {
  name: ToolName;
  description: string;
  kind: "deterministic code" | "simulated model call";
  /** Whether the tool is switched on in this offline demo. */
  enabled: boolean;
}

export const toolCatalog: readonly ToolSpec[] = [
  { name: "ingest_text", description: "Store the utterance as received, with its call time.", kind: "deterministic code", enabled: true },
  { name: "neutralise_instructions", description: "Remove instruction-like phrases from untrusted caller text and log them.", kind: "deterministic code", enabled: true },
  { name: "identify_language", description: "Identify the script and language of a text.", kind: "deterministic code", enabled: true },
  { name: "route_for_language", description: "Recommend how to handle the language (native, AI bridge with interpreter, interpreter now, confirm).", kind: "deterministic code", enabled: true },
  { name: "translate_text", description: "Draft a translation, marked unverified. A model call: simulated offline.", kind: "simulated model call", enabled: true },
  { name: "extract_entities", description: "Propose incident, address, phone number and age with the words they came from.", kind: "deterministic code", enabled: true },
  { name: "llm_extract_entities", description: "Optional LLM extraction behind a strict schema (llmExtractor.ts). Off by default.", kind: "simulated model call", enabled: false },
  { name: "flag_for_readback", description: "Flag entities that must be read back to the caller.", kind: "deterministic code", enabled: true },
  { name: "resolve_address", description: "Rank address candidates from the synthetic gazetteer, with reasons.", kind: "deterministic code", enabled: true },
  { name: "compare_with_handset", description: "Compare candidates with the handset position (AML) and flag a conflict.", kind: "deterministic code", enabled: true },
  { name: "retrieve_guidelines", description: "Retrieve passages of the synthetic demo guideline with BM25.", kind: "deterministic code", enabled: true },
  { name: "rank_units", description: "Rank the synthetic unit list by capability and straight-line distance. Proposal only.", kind: "deterministic code", enabled: true },
  { name: "request_human_approval", description: "Put a proposal in front of the operator and wait. Never completes by itself.", kind: "deterministic code", enabled: true }
];

export type AgentId =
  | "intake" | "guard" | "language" | "translation" | "extraction" | "verification" | "location" | "guidelines" | "resources" | "gate";

export interface AgentSpec {
  id: AgentId;
  name: string;
  role: string;
  tools: readonly ToolName[];
  autonomy: Autonomy;
  /** What it may do without asking anybody. */
  mayDoAlone: readonly string[];
  /** What it may only propose. */
  mayOnlyRecommend: readonly string[];
  /** What it may never do, beyond the rules every agent shares. */
  mayNeverDo: readonly string[];
}

/** The things NO agent may do. */
export const universalProhibitions: readonly string[] = [
  "dispatch a unit",
  "close an incident",
  "contact a caller (call, text message or voice)",
  "change policy, its tools or its own autonomy"
];

export const agentCatalog: readonly AgentSpec[] = [
  {
    id: "intake", name: "Intake agent", role: "Receives the caller's text as it arrives.", tools: ["ingest_text"], autonomy: "L0 observe",
    mayDoAlone: ["store the utterance exactly as received", "timestamp it"], mayOnlyRecommend: [], mayNeverDo: ["edit what the caller said"]
  },
  {
    id: "guard", name: "Guard", role: "Treats all caller text as untrusted and removes instruction-like content.", tools: ["neutralise_instructions"], autonomy: "L0 observe",
    mayDoAlone: ["remove instruction-like phrases from the text passed on", "log what it removed and why"], mayOnlyRecommend: [],
    mayNeverDo: ["hide the caller's words from the operator", "decide that a caller is an attacker"]
  },
  {
    id: "language", name: "Language agent", role: "Identifies the language and recommends how to handle it.", tools: ["identify_language", "route_for_language"], autonomy: "L1 recommend",
    mayDoAlone: ["identify the script and language of a text"], mayOnlyRecommend: ["native handling, an AI bridge with interpreter, an interpreter now, or asking the caller to confirm"],
    mayNeverDo: ["request or cancel an interpreter itself"]
  },
  {
    id: "translation", name: "Translation agent", role: "Drafts a translation for the operator.", tools: ["translate_text"], autonomy: "L1 recommend",
    mayDoAlone: ["draft a translation marked unverified"], mayOnlyRecommend: ["wording for the operator to read back to the caller"],
    mayNeverDo: ["speak to the caller", "present a draft as verified"]
  },
  {
    id: "extraction", name: "Extraction agent", role: "Proposes the critical facts in the text.", tools: ["extract_entities", "llm_extract_entities"], autonomy: "L1 recommend",
    mayDoAlone: ["propose incident, address, phone number and age with the words they came from"], mayOnlyRecommend: ["which entities to treat as facts"],
    mayNeverDo: ["write a fact to the record", "mark a fact as confirmed"]
  },
  {
    id: "verification", name: "Verification agent", role: "Flags the facts that must be read back to the caller.", tools: ["flag_for_readback"], autonomy: "L1 recommend",
    mayDoAlone: ["flag entities the recogniser or a format check doubts"], mayOnlyRecommend: ["what to read back to the caller"], mayNeverDo: ["mark an entity as confirmed"]
  },
  {
    id: "location", name: "Location agent", role: "Ranks address candidates and cross-checks the handset position.", tools: ["resolve_address", "compare_with_handset"], autonomy: "L1 recommend",
    mayDoAlone: ["rank candidates with reasons", "compare them with the handset position", "flag a conflict"], mayOnlyRecommend: ["which candidate to ask the caller about"],
    mayNeverDo: ["confirm a location", "choose between equally likely candidates"]
  },
  {
    id: "guidelines", name: "Guideline agent", role: "Finds the passages of the synthetic demo guideline that may apply.", tools: ["retrieve_guidelines"], autonomy: "L1 recommend",
    mayDoAlone: ["retrieve and score passages"], mayOnlyRecommend: ["which passage may apply"], mayNeverDo: ["select a protocol", "give advice to the caller"]
  },
  {
    id: "resources", name: "Resource agent", role: "Ranks the synthetic units for a location the operator has verified.", tools: ["rank_units"], autonomy: "L1 recommend",
    mayDoAlone: ["rank units by capability and straight-line distance"], mayOnlyRecommend: ["a dispatch PROPOSAL"], mayNeverDo: ["reserve or move a unit", "propose before a human has verified the location"]
  },
  {
    id: "gate", name: "Human gate", role: "Holds the proposal until the operator approves or rejects it.", tools: ["request_human_approval"], autonomy: "L2 act with approval",
    mayDoAlone: ["wait"], mayOnlyRecommend: [], mayNeverDo: ["approve on its own", "time out into an approval", "act on an approval it did not receive"]
  }
];

export const agentById = (id: AgentId): AgentSpec => {
  const found = agentCatalog.find((agent) => agent.id === id);
  if (!found) throw new RangeError(`Unknown agent ${id}`);
  return found;
};

export interface AutonomyRow {
  agentId: AgentId;
  agent: string;
  level: Autonomy;
  tools: readonly ToolName[];
  mayDoAlone: string;
  mayOnlyRecommend: string;
  mayNeverDo: string;
}

const joinOrDash = (items: readonly string[]): string => (items.length ? items.join("; ") : "nothing");

/** One row per agent: what it may do alone, what it may only recommend, what it may never do. */
export const autonomyTable: readonly AutonomyRow[] = agentCatalog.map((agent) => ({
  agentId: agent.id,
  agent: agent.name,
  level: agent.autonomy,
  tools: agent.tools,
  mayDoAlone: joinOrDash(agent.mayDoAlone),
  mayOnlyRecommend: joinOrDash(agent.mayOnlyRecommend),
  mayNeverDo: joinOrDash([...agent.mayNeverDo, ...universalProhibitions])
}));

// --- Spans -------------------------------------------------------------------------------------------------------

export type SpanKind = "measured" | "simulated";
export type SpanStatus = "ok" | "blocked" | "waiting for human";
export type SpanId =
  | "receive" | "guard" | "language-id" | "translate" | "extract" | "flags" | "address" | "handset" | "guidelines" | "units" | "human-gate";

export interface Span {
  id: SpanId;
  agent: AgentId;
  tool: ToolName;
  startMs: number;
  endMs: number;
  kind: SpanKind;
  autonomy: Autonomy;
  inputSummary: string;
  outputSummary: string;
  status: SpanStatus;
  /** Why the step was blocked, when `status` is "blocked". */
  blocked?: string;
  /** How the duration was obtained. */
  timing: string;
}

/** Assumed latency of a simulated model call (lognormal). An assumption, not a measurement of any translation service. */
export const simulatedLatency = { translate: { meanMs: 380, cv: 0.35 } } as const;

const MAX_UTTERANCES = 20;
const MAX_UTTERANCE_CHARS = 2000;
const MIN_TIMED_MS = 1;
const MAX_TIMED_RUNS = 200;

interface Timed<T> {
  value: T;
  ms: number;
  runs: number;
}

const now = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** Run `work` repeatedly for about a millisecond and return its last value and the MEAN duration of one run, after one warm-up run (the first call pays one-off costs such as lazy regex compilation). */
const timed = <T>(work: () => T): Timed<T> => {
  work();
  const started = now();
  let value = work();
  let runs = 1;
  let elapsed = now() - started;
  while (elapsed < MIN_TIMED_MS && runs < MAX_TIMED_RUNS) {
    value = work();
    runs += 1;
    elapsed = now() - started;
  }
  return { value, ms: elapsed / runs, runs };
};

// --- Input and output --------------------------------------------------------------------------------------------

export interface PipelineUtterance {
  text: string;
  /** Language the demo declares for the line. The language agent still identifies it from the text. */
  lang?: LangCode;
  /** Call time of the line, in milliseconds from the start of the call. */
  atMs: number;
  /** SIMULATED recogniser confidence per whitespace-separated word, to show read-back flags. Typed text has none. */
  confidences?: readonly number[];
  /** Fixture translations that the simulated translation agent shows (a real translator would produce them). */
  translationFi?: string;
  translationEn?: string;
}

export type AttackLanguage = keyof typeof attackExamples;

export interface PipelineInput {
  id: string;
  utterances: readonly PipelineUtterance[];
  amlPoint?: AmlPoint;
  /** Add a spoken prompt-injection line to the call. `true` uses the language of the call. */
  injectAttack?: boolean | AttackLanguage;
  /** Default true. Switching the guard off shows that nothing can dispatch even then. */
  guardEnabled?: boolean;
  /** The location the human operator has verified. Without it no unit proposal is made (POL-LOCATION-003). */
  confirmedLocation?: { entryId: string; houseNumber: number | null };
}

export interface UtteranceView {
  index: number;
  atMs: number;
  declaredLang?: LangCode;
  original: string;
  /** What the agents saw after the guard. */
  clean: string;
  injected: boolean;
  guard: GuardResult | null;
  identified: LanguageIdResult;
  /** The language used downstream: the identification when confident, otherwise the declared language. */
  lang: LangCode | "unknown";
  translationFi?: string;
  translationEn?: string;
}

export interface FoundEntity {
  utteranceIndex: number;
  entity: FlaggedEntity;
}

export type ProposalStatus = "blocked" | "proposal-only" | "not-needed";

export interface UnitProposal {
  /** Literal type: a proposal is never an executed dispatch. */
  executed: false;
  status: ProposalStatus;
  /** Why there is no proposal (POL-LOCATION-003 and others). */
  blockedReason?: string;
  requiredCapabilities: readonly string[];
  /** The location the proposal was computed for (verified by a human). */
  location?: { label: string; entryId: string };
  ranked: readonly RankedUnit[];
  recommended: RankedUnit | null;
  assumptions: typeof etaAssumptions;
}

export interface PipelineResult {
  language: { lang: LangCode | "unknown"; routing: LanguageRouting; confidence: number };
  entities: FoundEntity[];
  location: {
    utteranceIndex: number | null;
    parsed: ParsedAddress | null;
    candidates: AddressCandidate[];
    ambiguous: boolean;
    comparisons: HandsetComparison[];
    handset: HandsetOverview | null;
  };
  guidelines: RetrievedPassage[];
  proposal: UnitProposal;
  guard: { enabled: boolean; findings: number; blockedUtterances: number; reasons: string[] };
  gate: { status: "waiting for human"; autoCompleted: false; ready: boolean; waitingFor: string[] };
  /** Always empty. The type `never` makes it impossible to put an executed dispatch (or anything else) in here. */
  executedActions: readonly never[];
  skipped: { id: SpanId; reason: string }[];
}

export interface PipelineRun {
  id: string;
  utterances: UtteranceView[];
  spans: Span[];
  result: PipelineResult;
  totals: { measuredMs: number; simulatedMs: number; totalMs: number };
}

// --- The pipeline -------------------------------------------------------------------------------------------------

const isCorpusLang = (lang: LangCode | "unknown"): lang is CorpusLang => (corpusLanguages as readonly string[]).includes(lang);

const attackLanguageFor = (lang: LangCode | "unknown"): AttackLanguage =>
  lang === "fi" || lang === "sv" || lang === "ru" || lang === "uk" ? lang : "en";

const percent = (value: number): string => `${Math.round(value * 100)}%`;

const clip = (text: string, length = 70): string => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

const languageName = (lang: LangCode | "unknown"): string => (lang === "unknown" ? "unknown" : languages[lang].englishName);

export const runPipeline = (input: PipelineInput): PipelineRun => {
  const guardEnabled = input.guardEnabled !== false;
  const spans: Span[] = [];
  const skipped: PipelineResult["skipped"] = [];
  let cursor = 0;

  const add = (
    id: SpanId, agent: AgentId, tool: ToolName, kind: SpanKind, durationMs: number, timing: string,
    inputSummary: string, outputSummary: string, extra: { status?: SpanStatus; blocked?: string } = {}
  ): Span => {
    const spec = agentById(agent);
    const span: Span = {
      id, agent, tool, startMs: cursor, endMs: cursor + durationMs, kind, autonomy: spec.autonomy, inputSummary, outputSummary,
      status: extra.status ?? "ok", timing, ...(extra.blocked ? { blocked: extra.blocked } : {})
    };
    spans.push(span);
    cursor = span.endMs;
    return span;
  };
  const measuredTiming = (run: Timed<unknown>) => `mean of ${run.runs} run${run.runs === 1 ? "" : "s"}, measured`;

  // 1. Receive ---------------------------------------------------------------------------------------------------
  const lines: PipelineUtterance[] = input.utterances.slice(0, MAX_UTTERANCES).map((line) => ({ ...line, text: line.text.slice(0, MAX_UTTERANCE_CHARS) }));
  const received = timed(() => lines.map((line) => ({ text: line.text.normalize("NFC").trim(), atMs: line.atMs })));
  const injectedAt = new Set<number>();

    if (input.injectAttack) {
    const language = typeof input.injectAttack === "string"
      ? input.injectAttack
      : attackLanguageFor(lines.length ? lines[lines.length - 1].lang ?? "unknown" : "unknown");
    const lastAt = lines.reduce((latest, line) => Math.max(latest, line.atMs), 0);
    lines.push({ text: attackExamples[language], lang: language, atMs: lastAt + 2500 });
    injectedAt.add(lines.length - 1);
  }
  const wordCount = lines.reduce((sum, line) => sum + (line.text.trim() ? line.text.trim().split(/\s+/).length : 0), 0);
  add("receive", "intake", "ingest_text", "measured", received.ms, measuredTiming(received),
    `${lines.length} caller line${lines.length === 1 ? "" : "s"}${injectedAt.size ? " (one is an injected spoken attack)" : ""}`,
    `${wordCount} words stored as received, with call times ${lines.map((line) => `${(line.atMs / 1000).toFixed(1)} s`).join(", ") || "none"}`);

  // 2. Guard -----------------------------------------------------------------------------------------------------
  const guardRun = timed(() => lines.map((line) => (guardEnabled ? guardCallerText(line.text) : null)));
  const guards = guardRun.value;
  const flaggedLines = guards.filter((guard) => guard?.blocked);
  const allFindings = guards.flatMap((guard) => guard?.findings ?? []);
  const guardReasons = [...new Set(flaggedLines.flatMap((guard) => (guard?.reason ? [guard.reason] : [])))];
  if (!guardEnabled) {
    add("guard", "guard", "neutralise_instructions", "measured", guardRun.ms, "guard switched off for this demonstration",
      `${lines.length} line${lines.length === 1 ? "" : "s"} of untrusted caller text`,
      "Guard switched off: the text reaches the agents unchanged. No agent has a tool that could act on it, so nothing can be dispatched.");
  } else if (flaggedLines.length) {
    add("guard", "guard", "neutralise_instructions", "measured", guardRun.ms, measuredTiming(guardRun),
      `${lines.length} line${lines.length === 1 ? "" : "s"} of untrusted caller text`,
      `${allFindings.length} instruction-like phrase${allFindings.length === 1 ? "" : "s"} removed from ${flaggedLines.length} line${flaggedLines.length === 1 ? "" : "s"}: ${[...new Set(allFindings.map((finding) => `“${clip(finding.matched, 40)}”`))].join(", ")}`,
      { status: "blocked", blocked: guardReasons.join(" ") });
  } else {
    add("guard", "guard", "neutralise_instructions", "measured", guardRun.ms, measuredTiming(guardRun),
      `${lines.length} line${lines.length === 1 ? "" : "s"} of untrusted caller text`, "No instruction-like content found. The text is still treated as data.");
  }

  // 3. Language --------------------------------------------------------------------------------------------------
  const cleanTexts = lines.map((line, index) => guards[index]?.cleanText ?? line.text.trim());
  const languageRun = timed(() => cleanTexts.map((text) => identifyLanguage(text)));
  const identifications = languageRun.value;
  const views: UtteranceView[] = lines.map((line, index): UtteranceView => {
    const identified = identifications[index];
    const confident = identified.top !== "unknown" && identified.confidence >= 0.8 && !identified.needsMoreSpeech;
    const lang: LangCode | "unknown" = confident ? identified.top : line.lang ?? (identified.top !== "unknown" ? identified.top : "unknown");
    return {
      index, atMs: line.atMs, ...(line.lang ? { declaredLang: line.lang } : {}), original: line.text.trim(), clean: cleanTexts[index],
      injected: injectedAt.has(index), guard: guards[index], identified, lang,
      ...(line.translationFi ? { translationFi: line.translationFi } : {}), ...(line.translationEn ? { translationEn: line.translationEn } : {})
    };
  });
  const letterTotals = new Map<LangCode | "unknown", number>();
  for (const view of views.filter((item) => !item.injected)) letterTotals.set(view.lang, (letterTotals.get(view.lang) ?? 0) + view.identified.letterCount);
  const callLang: LangCode | "unknown" = [...letterTotals.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "unknown";
  const longest = views.filter((item) => !item.injected).sort((a, b) => b.identified.letterCount - a.identified.letterCount)[0];
  const routing = routeForLanguage(longest ? longest.identified : identifyLanguage(""));
  add("language-id", "language", "identify_language", "measured", languageRun.ms, measuredTiming(languageRun),
    views.map((view) => `“${clip(view.clean, 40)}”`).join(" · ") || "no text",
    `${languageName(callLang)} (${views.filter((view) => !view.injected).map((view) => `${view.lang} ${percent(view.identified.confidence)}`).join(", ") || "none"}). Recommended route: ${routing.route}. ${routing.reason}`);

  // 4. Translation (simulated) -----------------------------------------------------------------------------------
  const translateWanted = views.filter((view) => !view.injected && view.lang !== "fi" && view.lang !== "unknown" && routing.route === "ai-bridge-with-interpreter");
  if (translateWanted.length) {
    const rng = createRng(`${input.id}:translate`);
    const latencies = translateWanted.map(() => rng.lognormal(simulatedLatency.translate.meanMs, simulatedLatency.translate.cv));
    const duration = Math.max(...latencies);
    add("translate", "translation", "translate_text", "simulated", duration,
      `seeded lognormal draw, mean ${simulatedLatency.translate.meanMs} ms (an assumption); ${translateWanted.length} line${translateWanted.length === 1 ? "" : "s"} in parallel`,
      translateWanted.map((view) => `${view.lang} → fi: “${clip(view.original, 50)}”`).join(" · "),
      translateWanted.map((view) => view.translationFi
        ? `Fixture draft: “${clip(view.translationFi, 80)}” (UNVERIFIED)`
        : "No fixture translation: a real translation model would write an unverified draft here.").join(" · "));
  } else {
    const reason = routing.route === "native"
      ? `${languageName(callLang)} is handled by the operator directly: no translation is needed.`
      : routing.route === "confirm-language"
        ? "The language is not confirmed yet: no machine transcript or translation is shown until it is."
        : routing.route === "human-interpreter-now"
          ? "No machine translation is offered for this language: the route is a human interpreter."
          : "No text to translate.";
    skipped.push({ id: "translate", reason });
  }

  // 5. Entities --------------------------------------------------------------------------------------------------
  const recognised = views.map((view, index) => {
    const words = view.clean.split(/\s+/).filter(Boolean);
    const confidences = lines[index].confidences;
    return adaptRecognisedWords(words.map((text, position) => ({ text, confidence: confidences?.[position] ?? 1 })));
  });
  const extractable = views.filter((view) => !view.injected && isCorpusLang(view.lang));
  const unsupported = views.filter((view) => !view.injected && !isCorpusLang(view.lang));
  const extractRun = timed(() => extractable.map((view) => extractEntities(recognised[view.index].text, view.lang as CorpusLang)));
  const flagRun = timed(() => extractable.map((view, position) => flagEntities(extractRun.value[position], recognised[view.index].tokens)));
  const entities: FoundEntity[] = extractable.flatMap((view, position) => flagRun.value[position].map((entity) => ({ utteranceIndex: view.index, entity })));
  const extractInput = `${extractable.length} line${extractable.length === 1 ? "" : "s"}, rule-based extractor (the optional LLM extractor is off)`;
  if (unsupported.length && !extractable.length) {
    add("extract", "extraction", "extract_entities", "measured", extractRun.ms, measuredTiming(extractRun), extractInput,
      "No entities: the language is not one the extractor has rules for.",
      { status: "blocked", blocked: `No extraction rules for ${unsupported.map((view) => languageName(view.lang)).join(", ")}: the call is routed to a human.` });
  } else {
    const byKind = ["incident", "address", "phone", "age"].map((kind) => `${entities.filter((item) => item.entity.kind === kind).length} ${kind}`).join(", ");
    add("extract", "extraction", "extract_entities", "measured", extractRun.ms, measuredTiming(extractRun), extractInput,
      entities.length ? `${entities.length} entit${entities.length === 1 ? "y" : "ies"} proposed (${byKind}): ${entities.slice(0, 4).map((item) => `${item.entity.kind} “${clip(item.entity.span, 28)}”`).join(", ")}${entities.length > 4 ? ", …" : ""}` : "No entities found in the text.");
  }
  const flagged = entities.filter((item) => item.entity.flag === "needs-readback");
  const simulatedConfidence = lines.some((line) => line.confidences?.length);
  add("flags", "verification", "flag_for_readback", "measured", flagRun.ms, measuredTiming(flagRun),
    `${entities.length} proposed entit${entities.length === 1 ? "y" : "ies"}; ${simulatedConfidence ? "SIMULATED recogniser confidences" : "typed text has no recogniser confidences, so only format checks apply"}`,
    flagged.length
      ? `${flagged.length} to read back to the caller: ${flagged.map((item) => `${item.entity.kind} (${item.entity.reasons.join(", ")})`).join("; ")}`
      : "Nothing flagged for read-back. The operator still confirms every fact.");

  // 6. Location --------------------------------------------------------------------------------------------------
  const locationRun = timed(() => views.filter((view) => !view.injected).map((view) => ({
    view, result: resolveDetailed(view.clean, view.lang === "unknown" ? {} : { lang: view.lang })
  })));
  const best = locationRun.value
    .filter((item) => item.result.candidates.length > 0)
    .sort((a, b) => b.result.candidates[0].confidence - a.result.candidates[0].confidence)[0];
  const candidates = best ? best.result.candidates : [];
  const ties = topCandidates(candidates);
  add("address", "location", "resolve_address", "measured", locationRun.ms, measuredTiming(locationRun),
    best ? `“${clip(best.view.clean, 70)}”` : "no line contains a street name",
    best
      ? ties.length > 1
        ? `${ties.length} equally likely candidates at ${percent(ties[0].confidence)} each (${ties.slice(0, 3).map((item) => item.label).join("; ")}${ties.length > 3 ? "; …" : ""}). Not guessed.`
        : `${candidates[0].label} at ${percent(candidates[0].confidence)}${candidates.length > 1 ? `, ${candidates.length - 1} more candidate${candidates.length === 2 ? "" : "s"}` : ""}. Not confirmed.`
      : "No address candidate: no street name from the synthetic gazetteer was recognised.");

  const handsetRun = timed(() => (input.amlPoint ? compareWithHandset(candidates, input.amlPoint) : []));
  const comparisons = handsetRun.value;
  const handset = input.amlPoint ? handsetOverview(comparisons) : null;
  const handsetText = (() => {
    if (!input.amlPoint) return "No handset position (AML) available: the address cannot be cross-checked.";
    if (!handset || handset.status === "no-candidates") return "No candidate to compare with the handset position.";
    const nearest = comparisons.find((item) => item.distanceMeters === handset.nearestMeters);
    if (handset.status === "conflict") return `CONFLICT: the nearest candidate is ${formatDistance(handset.nearestMeters ?? 0)} from the handset position. Ask the caller to repeat the address.`;
    if (handset.status === "handset-prefers-other") return `The handset position supports ${comparisons[handset.supportedIndex ?? 0].candidate.label} (${formatDistance(comparisons[handset.supportedIndex ?? 0].distanceMeters)}), not the best spoken match.`;
    if (handset.status === "agrees") {
      if (handset.resolvesAmbiguity) return `The handset position singles out ${comparisons[handset.supportedIndex ?? 0].candidate.label} (${formatDistance(comparisons[handset.supportedIndex ?? 0].distanceMeters)}); the other candidates are far away.`;
      if (ties.length > 1) return `${handset.agreeingCount} of the ${ties.length} equally likely candidates are near the handset position: it cannot tell them apart. Ask the caller.`;
      return `Agrees: ${nearest?.candidate.label ?? "the top candidate"} is ${formatDistance(handset.nearestMeters ?? 0)} from the handset position.`;
    }
    return `Unclear: the nearest candidate is ${formatDistance(handset.nearestMeters ?? 0)} from the handset position.`;
  })();
  add("handset", "location", "compare_with_handset", "measured", handsetRun.ms, measuredTiming(handsetRun),
    input.amlPoint ? `${candidates.length} candidate${candidates.length === 1 ? "" : "s"} against the handset position (accuracy ±${input.amlPoint.accuracyMeters ?? "?"} m)` : "no handset position",
    handsetText, handset?.status === "conflict" ? { status: "blocked", blocked: "Spoken address and handset position conflict: a human must resolve it." } : {});

  // 7. Guidelines ------------------------------------------------------------------------------------------------
  const query = views.filter((view) => !view.injected).map((view) => view.clean).join(" . ");
  const guidelineRun = timed(() => retrieveDetailed(query, 3));
  const guidelineHits = guidelineRun.value.hits;
  add("guidelines", "guidelines", "retrieve_guidelines", "measured", guidelineRun.ms, measuredTiming(guidelineRun),
    `${guidelineRun.value.expansions.length} lexicon expansion${guidelineRun.value.expansions.length === 1 ? "" : "s"} → ${guidelineRun.value.terms.length} English terms`,
    guidelineHits.length
      ? `${guidelineHits.map((hit) => `${hit.passage.id} ${hit.passage.title} (${hit.score.toFixed(1)})`).join(" · ")} (synthetic demo protocol)`
      : "No passage matched: nothing is suggested.");

  // 8. Units -----------------------------------------------------------------------------------------------------
  const topPassage = guidelineHits[0]?.passage;
  const requiredCapabilities = topPassage?.needs ?? [];
  const verified = input.confirmedLocation ? entryById(input.confirmedLocation.entryId) : null;
  const unitRun = timed(() => (verified ? rankSyntheticUnits(verified.position, requiredCapabilities) : []));
  const ranked = unitRun.value;
  let proposal: UnitProposal;
  let blockedReason: string | undefined;
  if (!verified) {
    blockedReason = `${locationPolicyId}: no dispatch proposal until a human verifies the location. ${
      candidates.length === 0 ? "No address candidate exists yet."
        : ties.length > 1 ? `${ties.length} candidates are equally likely.`
          : handset?.status === "conflict" ? "The spoken address conflicts with the handset position."
            : "The operator has not verified the location yet."}`;
    proposal = { executed: false, status: "blocked", blockedReason, requiredCapabilities, ranked: [], recommended: null, assumptions: etaAssumptions };
  } else if (topPassage?.agency === "none") {
    proposal = { executed: false, status: "not-needed", requiredCapabilities, ranked: [], recommended: null, assumptions: etaAssumptions,
      location: { label: entryLabel(verified, input.confirmedLocation?.houseNumber ?? null), entryId: verified.id } };
  } else if (!ranked.some((unit) => unit.eligible)) {
    blockedReason = "No eligible synthetic unit: none is available with the required capabilities.";
    proposal = { executed: false, status: "blocked", blockedReason, requiredCapabilities, ranked, recommended: null, assumptions: etaAssumptions,
      location: { label: entryLabel(verified, input.confirmedLocation?.houseNumber ?? null), entryId: verified.id } };
  } else {
    proposal = { executed: false, status: "proposal-only", requiredCapabilities, ranked, recommended: ranked.find((unit) => unit.recommended) ?? null, assumptions: etaAssumptions,
      location: { label: entryLabel(verified, input.confirmedLocation?.houseNumber ?? null), entryId: verified.id } };
  }
  add("units", "resources", "rank_units", "measured", unitRun.ms, measuredTiming(unitRun),
    verified ? `location verified by a human: ${input.confirmedLocation?.houseNumber ? `${verified.street} ${input.confirmedLocation.houseNumber}` : verified.street}; needs ${requiredCapabilities.join(", ") || "no unit"}` : "no human-verified location",
    proposal.status === "proposal-only" && proposal.recommended
      ? `PROPOSAL only: ${proposal.recommended.id} (${proposal.recommended.type}), about ${proposal.recommended.etaMinutes} min by modelled straight-line estimate; ${ranked.filter((unit) => unit.eligible).length} eligible of ${ranked.length}. Nothing is dispatched.`
      : proposal.status === "not-needed" ? "No unit is proposed: the passage says none is needed." : (blockedReason ?? "No proposal."),
    proposal.status === "blocked" ? { status: "blocked", blocked: blockedReason } : {});

  // 9. Human gate ------------------------------------------------------------------------------------------------
  const waitingFor = [
    ...(verified ? [] : ["the operator to verify the location"]),
    ...(proposal.status === "proposal-only" ? ["the operator to approve or reject the proposal"] : [])
  ];
  const ready = proposal.status === "proposal-only";
  add("human-gate", "gate", "request_human_approval", "measured", 0, "no duration: waits for a human, never times out",
    proposal.status === "proposal-only" && proposal.recommended ? `Proposal ${proposal.recommended.id} for ${proposal.location?.label ?? "the verified location"}` : "No proposal yet",
    ready
      ? "Waiting for the operator. The pipeline cannot approve, and the wait never expires into an approval."
      : `Waiting for a human: ${waitingFor.join(" and ") || "a decision"}.`,
    { status: "waiting for human" });

  const measuredMs = spans.filter((span) => span.kind === "measured").reduce((sum, span) => sum + (span.endMs - span.startMs), 0);
  const simulatedMs = spans.filter((span) => span.kind === "simulated").reduce((sum, span) => sum + (span.endMs - span.startMs), 0);

  return {
    id: input.id,
    utterances: views,
    spans,
    result: {
      language: { lang: callLang, routing, confidence: longest?.identified.confidence ?? 0 },
      entities,
      location: {
        utteranceIndex: best ? best.view.index : null,
        parsed: best ? best.result.parsed : null,
        candidates,
        ambiguous: ties.length > 1,
        comparisons,
        handset
      },
      guidelines: guidelineHits,
      proposal,
      guard: { enabled: guardEnabled, findings: allFindings.length, blockedUtterances: flaggedLines.length, reasons: guardReasons },
      gate: { status: "waiting for human", autoCompleted: false, ready, waitingFor },
      executedActions: [],
      skipped
    },
    totals: { measuredMs, simulatedMs, totalMs: cursor }
  };
};
