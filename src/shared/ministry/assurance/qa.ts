import { createRng, mean, percentile, wilsonInterval, type Rng } from "../core/rng.js";
import {
  detectors, incidentClasses, instructionIds, instructions, questions, urgencyClasses,
  type QuestionId, type UrgencyClass
} from "./qa-lexicon.js";
import {
  QA_ASSUMPTIONS, TARGET_EMS_A_SECONDS, generateCorpus, lapseKeys, lapseRate, rubricIds,
  type Corpus, type IncidentRecordDraft, type LapseKey, type ReviewableCall, type RubricId, type SyntheticCall, type Turn
} from "./qa-corpus.js";

export { QA_ASSUMPTIONS, TARGET_EMS_A_SECONDS, generateCorpus, lapseKeys, lapseRate, rubricIds };
export type { Corpus, LapseKey, ReviewableCall, RubricId, SyntheticCall, Turn };
export type { IncidentClass, InstructionId, QaLanguage, QuestionId, UrgencyClass } from "./qa-lexicon.js";
export type { ActionLog, IncidentRecordDraft, SyntheticOperator, CorpusOptions } from "./qa-corpus.js";
export { incidentClasses, urgencyClasses } from "./qa-lexicon.js";

// --- The rubric -------------------------------------------------------------------------------

export interface RubricItem {
  id: RubricId;
  title: string;
  description: string;
  appliesTo: string;
  /** What the deterministic engine reads to decide. */
  basis: "transcript" | "log" | "record";
}

export const rubric: readonly RubricItem[] = [
  { id: "R1", title: "Location read back and confirmed", appliesTo: "Every call", basis: "transcript",
    description: "The operator repeats the caller's address and the caller confirms it." },
  { id: "R2", title: "Callback number confirmed", appliesTo: "Every call", basis: "transcript",
    description: "The operator repeats the caller's phone number and the caller confirms it." },
  { id: "R3", title: "Consciousness and breathing asked", appliesTo: "Medical calls", basis: "transcript",
    description: "Both questions are asked, whatever the caller has already volunteered." },
  { id: "R4", title: "Mandatory questions for the incident class", appliesTo: "Every call, checklist per class", basis: "transcript",
    description: "Every question on the small documented checklist for the incident class is asked." },
  { id: "R5", title: "Alarm within the A-task median target", appliesTo: "EMS calls assessed as class A", basis: "log",
    description: `The alarm is sent within ${TARGET_EMS_A_SECONDS} s of answering, the published EMS A-task median target, applied to each call as a screening threshold.` },
  { id: "R6", title: "Stay-on-the-line or closing instruction", appliesTo: "Every call", basis: "transcript",
    description: "The operator tells the caller to stay on the line, or to call back if the situation changes." },
  { id: "R7", title: "Incident record complete and consistent", appliesTo: "Every call", basis: "record",
    description: "Every mandatory field is filled and the address and number match what the caller said." }
];

export type Evidence =
  | { kind: "turn"; turnId: string; start: number; end: number; text: string; tone: "support" | "gap" }
  | { kind: "log"; field: string; value: string }
  | { kind: "record"; field: string; value: string }
  | { kind: "absence"; searched: string };

export interface RubricResult {
  item: RubricId;
  applicable: boolean;
  /** Null when the item does not apply to the call. */
  passed: boolean | null;
  detail: string;
  evidence: Evidence[];
  /** What was missing, for coaching: question ids, record fields. */
  missing: string[];
  /** What the operator's own log says about this item, where it has a claim. */
  logClaim: boolean | null;
  /** False when the log's claim differs from what the transcript evidences. */
  logAgrees: boolean | null;
}

export interface CallReview {
  callId: string;
  operatorId: string;
  results: RubricResult[];
  applicable: number;
  passed: number;
  /** Percentage of applicable items passed (equal weights). */
  score: number;
  failed: RubricId[];
  /** Number of items where the log and the transcript disagree. */
  discrepancies: number;
}

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

const turnEvidence = (turn: Turn, start: number, end: number, tone: "support" | "gap"): Evidence =>
  ({ kind: "turn", turnId: turn.id, start, end, text: turn.text.slice(start, end), tone });

interface Located {
  turn: Turn;
  start: number;
  end: number;
}

const firstMatch = (turns: readonly Turn[], speaker: Turn["speaker"], pattern: RegExp): Located | undefined => {
  for (const turn of turns) {
    if (turn.speaker !== speaker) continue;
    const match = pattern.exec(turn.text);
    if (match) return { turn, start: match.index, end: match.index + match[0].length };
  }
  return undefined;
};

const result = (
  item: RubricId, passed: boolean, detail: string, evidence: Evidence[], logClaim: boolean | null, missing: string[] = []
): RubricResult => ({
  item, applicable: true, passed, detail, evidence, missing, logClaim,
  logAgrees: logClaim === null ? null : logClaim === passed
});

const notApplicable = (item: RubricId, reason: string): RubricResult =>
  ({ item, applicable: false, passed: null, detail: `Not applicable: ${reason}.`, evidence: [], missing: [], logClaim: null, logAgrees: null });

const reviewRepeatBack = (call: ReviewableCall, item: "R1" | "R2"): RubricResult => {
  const isLocation = item === "R1";
  const noun = isLocation ? "address" : "callback number";
  const claim = isLocation ? call.log.locationReadBack !== null : call.log.callbackVerified !== null;
  const stated = firstMatch(call.turns, "caller", isLocation ? detectors.address : detectors.phone);
  if (!stated) {
    return result(item, false, `The caller never states a ${noun}, so none was confirmed.`,
      [{ kind: "absence", searched: `${call.turns.filter((turn) => turn.speaker === "caller").length} caller turns` }], claim);
  }
  const statedText = stated.turn.text.slice(stated.start, stated.end);
  const statedEvidence = (tone: "support" | "gap") => turnEvidence(stated.turn, stated.start, stated.end, tone);
  const statedDigits = statedText.replace(/\D/gu, "");
  const locate = (text: string): { start: number; end: number } | undefined => {
    if (isLocation) {
      const found = new RegExp(escapeRegExp(statedText), "iu").exec(text);
      return found ? { start: found.index, end: found.index + found[0].length } : undefined;
    }
    const found = detectors.phone.exec(text);
    return found && found[0].replace(/\D/gu, "") === statedDigits ? { start: found.index, end: found.index + found[0].length } : undefined;
  };
  const cue = detectors.readBackCue[call.language];
  const statedIndex = call.turns.indexOf(stated.turn);
  const readBacks: { located: Located; reply: Turn | undefined; confirmation: RegExpExecArray | null }[] = [];
  call.turns.forEach((turn, index) => {
    const position = index > statedIndex && turn.speaker === "operator" ? locate(turn.text) : undefined;
    if (!position || !cue.test(turn.text)) return;
    const reply = call.turns[index + 1];
    const answer = reply?.speaker === "caller" && !detectors.negative[call.language].test(reply.text)
      ? detectors.affirmative[call.language].exec(reply.text)
      : null;
    readBacks.push({ located: { turn, ...position }, reply, confirmation: answer });
  });
  const evidenceOf = (entry: (typeof readBacks)[number], tone: "support" | "gap") =>
    turnEvidence(entry.located.turn, entry.located.start, entry.located.end, tone);
  const confirmed = readBacks.find((entry) => entry.reply !== undefined && entry.confirmation !== null);
  if (confirmed?.reply && confirmed.confirmation) {
    const { reply, confirmation } = confirmed;
    return result(item, true, `The ${noun} is stated at ${stated.turn.id}, repeated at ${confirmed.located.turn.id} and confirmed at ${reply.id}.`,
      [statedEvidence("support"), evidenceOf(confirmed, "support"), turnEvidence(reply, confirmation.index, confirmation.index + confirmation[0].length, "support")], claim);
  }
  const last = readBacks[readBacks.length - 1];
  if (!last) {
    return result(item, false, `The ${noun} stated at ${stated.turn.id} is never repeated back by the operator.`, [statedEvidence("gap")], claim);
  }
  return result(item, false, `The ${noun} is repeated at ${last.located.turn.id}, but the caller does not confirm it.`,
    [statedEvidence("support"), evidenceOf(last, "gap")], claim);
};

const questionNames: Readonly<Record<QuestionId, string>> = {
  conscious: "consciousness", breathing: "breathing", age: "age", onset: "onset", history: "medical history",
  "face-speech": "face and speech", bleeding: "bleeding", mechanism: "what happened", witnessed: "witnessed",
  "people-at-risk": "people at risk", "what-burns": "what is burning", weapons: "weapons", injured: "injuries",
  "perpetrator-present": "suspect present"
};

export const questionName = (id: string): string => (questionNames as Readonly<Record<string, string | undefined>>)[id] ?? id;

const reviewQuestionSet = (call: ReviewableCall, item: "R3" | "R4", ids: readonly QuestionId[]): RubricResult => {
  const operatorTurns = call.turns.filter((turn) => turn.speaker === "operator");
  const evidence: Evidence[] = [];
  const found: string[] = [];
  const missing: QuestionId[] = [];
  for (const id of ids) {
    const located = firstMatch(operatorTurns, "operator", questions[id].pattern[call.language]);
    if (located) {
      evidence.push(turnEvidence(located.turn, located.start, located.end, "support"));
      found.push(`${questionNames[id]} (${located.turn.id})`);
    } else {
      missing.push(id);
      evidence.push({ kind: "absence", searched: `no operator turn asks about ${questionNames[id]} (${operatorTurns.length} operator turns read)` });
    }
  }
  const logged = new Set(call.log.keyQuestionsAsked.map((event) => event.id));
  const claim = ids.every((id) => logged.has(id));
  const passed = missing.length === 0;
  const detail = passed
    ? `Asked: ${found.join(", ")}.`
    : `Not found: ${missing.map((id) => questionNames[id]).join(", ")}.${found.length ? ` Asked: ${found.join(", ")}.` : ""}`;
  return result(item, passed, detail, evidence, claim, missing);
};

const reviewAlarm = (call: ReviewableCall): RubricResult => {
  const info = incidentClasses[call.incidentClass];
  if (info.authority !== "ems") return notApplicable("R5", "the published target is for EMS tasks");
  if (call.assessedClass !== "A") return notApplicable("R5", "the call was not assessed as class A");
  const at = call.log.alarmAtSeconds;
  const evidence: Evidence[] = [{ kind: "log", field: "alarmAtSeconds", value: at === null ? "no alarm recorded" : `${at} s after answering` }];
  const announcement = firstMatch(call.turns, "operator", detectors.alarmAnnouncement[call.language]);
  const passed = at !== null && at <= TARGET_EMS_A_SECONDS;
  if (announcement) evidence.push(turnEvidence(announcement.turn, announcement.start, announcement.end, passed ? "support" : "gap"));
  const detail = at === null
    ? "No alarm was recorded for a class A call."
    : `Alarm ${at} s after answering against the published ${TARGET_EMS_A_SECONDS} s EMS A-task median target (applied per call as a screening threshold).`;
  return result("R5", passed, detail, evidence, null);
};

const reviewClosing = (call: ReviewableCall): RubricResult => {
  const evidence: Evidence[] = [];
  const found: string[] = [];
  for (const id of instructionIds) {
    const located = firstMatch(call.turns, "operator", instructions[id].pattern[call.language]);
    if (located) {
      evidence.push(turnEvidence(located.turn, located.start, located.end, "support"));
      found.push(`${id === "stay-on-line" ? "stay on the line" : "call back if it changes"} (${located.turn.id})`);
    }
  }
  const claim = call.log.instructionsGiven.length > 0;
  if (found.length === 0) {
    return result("R6", false, "Neither a stay-on-the-line nor a call-back instruction is found.",
      [{ kind: "absence", searched: `${call.turns.filter((turn) => turn.speaker === "operator").length} operator turns read` }], claim, [...instructionIds]);
  }
  return result("R6", true, `Instruction given: ${found.join(", ")}.`, evidence, claim);
};

const reviewRecord = (call: ReviewableCall): RubricResult => {
  const info = incidentClasses[call.incidentClass];
  const { record } = call;
  const required: readonly (keyof IncidentRecordDraft)[] = [
    "location", "callback", "incidentClass", "urgencyClass", "summary", ...(info.medical ? (["patientAge"] as const) : [])
  ];
  const present = (field: keyof IncidentRecordDraft): boolean => {
    const value = record[field];
    return value !== undefined && String(value).trim() !== "";
  };
  const missing: string[] = required.filter((field) => !present(field));
  const evidence: Evidence[] = [];
  const problems: string[] = missing.map((field) => `${field} is empty`);

  const address = firstMatch(call.turns, "caller", detectors.address);
  if (address && record.location) {
    const statedText = address.turn.text.slice(address.start, address.end);
    const matches = record.location.toLowerCase().includes(statedText.toLowerCase());
    evidence.push(turnEvidence(address.turn, address.start, address.end, matches ? "support" : "gap"));
    evidence.push({ kind: "record", field: "location", value: record.location });
    if (!matches) {
      missing.push("location");
      problems.push(`location "${record.location}" differs from the stated "${statedText}"`);
    }
  }
  const phone = firstMatch(call.turns, "caller", detectors.phone);
  if (phone && record.callback) {
    const statedText = phone.turn.text.slice(phone.start, phone.end);
    const matches = record.callback.replace(/\D/gu, "") === statedText.replace(/\D/gu, "");
    evidence.push(turnEvidence(phone.turn, phone.start, phone.end, matches ? "support" : "gap"));
    evidence.push({ kind: "record", field: "callback", value: record.callback });
    if (!matches) {
      missing.push("callback");
      problems.push(`callback "${record.callback}" differs from the stated "${statedText}"`);
    }
  }
  for (const field of missing) {
    if (!evidence.some((entry) => entry.kind === "record" && entry.field === field)) evidence.push({ kind: "record", field, value: "(empty)" });
  }
  if (evidence.length === 0) evidence.push({ kind: "record", field: "fields", value: required.join(", ") });
  const passed = problems.length === 0;
  return result("R7", passed, passed ? `All ${required.length} mandatory fields are present and consistent with the transcript.` : `Record problems: ${problems.join("; ")}.`,
    evidence, null, [...new Set(missing)]);
};

export const reviewCall = (call: ReviewableCall): CallReview => {
  const info = incidentClasses[call.incidentClass];
  const results: RubricResult[] = [
    reviewRepeatBack(call, "R1"),
    reviewRepeatBack(call, "R2"),
    info.medical ? reviewQuestionSet(call, "R3", ["conscious", "breathing"]) : notApplicable("R3", "not a medical call"),
    reviewQuestionSet(call, "R4", info.checklist),
    reviewAlarm(call),
    reviewClosing(call),
    reviewRecord(call)
  ];
  const applicable = results.filter((entry) => entry.applicable);
  const passed = applicable.filter((entry) => entry.passed === true).length;
  return {
    callId: call.id,
    operatorId: call.operatorId,
    results,
    applicable: applicable.length,
    passed,
    score: applicable.length ? (100 * passed) / applicable.length : 0,
    failed: applicable.filter((entry) => entry.passed === false).map((entry) => entry.item),
    discrepancies: applicable.filter((entry) => entry.logAgrees === false).length
  };
};

// --- Statistics -------------------------------------------------------------------------------

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

const standardDeviation = (values: readonly number[]): number => {
  if (values.length < 2) return 0;
  const centre = mean(values);
  return Math.sqrt(sum(values.map((value) => (value - centre) ** 2)) / (values.length - 1));
};

/** One-way random-effects ICC(1), allowing unequal group sizes; truncated at zero. */
export const intraclassCorrelation = (groups: readonly (readonly number[])[]): number => {
  const usable = groups.filter((group) => group.length > 0);
  const total = sum(usable.map((group) => group.length));
  if (usable.length < 2 || total <= usable.length) return 0;
  const grand = sum(usable.map((group) => sum(group))) / total;
  const between = sum(usable.map((group) => group.length * (mean(group) - grand) ** 2)) / (usable.length - 1);
  const within = sum(usable.map((group) => sum(group.map((value) => (value - mean(group)) ** 2)))) / (total - usable.length);
  const effectiveSize = (total - sum(usable.map((group) => group.length ** 2)) / total) / (usable.length - 1);
  const denominator = between + (effectiveSize - 1) * within;
  return denominator > 0 ? Math.max(0, (between - within) / denominator) : 0;
};

const averageRanks = (values: readonly number[]): number[] => {
  const order = values.map((value, index) => ({ value, index })).sort((left, right) => left.value - right.value);
  const ranks = Array<number>(values.length).fill(0);
  let start = 0;
  while (start < order.length) {
    let end = start;
    while (end + 1 < order.length && order[end + 1].value === order[start].value) end += 1;
    for (let position = start; position <= end; position += 1) ranks[order[position].index] = (start + end) / 2 + 1;
    start = end + 1;
  }
  return ranks;
};

/** Spearman rank correlation; null when it is undefined (fewer than three pairs or no variation). */
export const spearman = (x: readonly number[], y: readonly number[]): number | null => {
  if (x.length !== y.length) throw new RangeError("spearman needs equally long inputs");
  if (x.length < 3) return null;
  const rankX = averageRanks(x);
  const rankY = averageRanks(y);
  const centreX = mean(rankX);
  const centreY = mean(rankY);
  const covariance = sum(rankX.map((value, index) => (value - centreX) * (rankY[index] - centreY)));
  const spread = Math.sqrt(sum(rankX.map((value) => (value - centreX) ** 2)) * sum(rankY.map((value) => (value - centreY) ** 2)));
  return spread > 0 ? covariance / spread : null;
};

export interface AgreementStats {
  n: number;
  observed: number;
  expected: number;
  /** Null when chance agreement is total, so kappa is undefined. */
  kappa: number | null;
  /** Approximate 95% interval from the large-sample standard error, clamped to kappa's range of -1 to 1; null with kappa. */
  kappaCi: [number, number] | null;
  confusion: { bothPass: number; firstOnly: number; secondOnly: number; bothFail: number };
}

/** Cohen's kappa for two binary labellings. The interval assumes independent items. */
export const cohensKappa = (first: readonly boolean[], second: readonly boolean[]): AgreementStats => {
  if (first.length !== second.length) throw new RangeError("cohensKappa needs equally long labellings");
  const n = first.length;
  const confusion = { bothPass: 0, firstOnly: 0, secondOnly: 0, bothFail: 0 };
  first.forEach((label, index) => {
    if (label && second[index]) confusion.bothPass += 1;
    else if (label) confusion.firstOnly += 1;
    else if (second[index]) confusion.secondOnly += 1;
    else confusion.bothFail += 1;
  });
  if (n === 0) return { n, observed: 0, expected: 0, kappa: null, kappaCi: null, confusion };
  const observed = (confusion.bothPass + confusion.bothFail) / n;
  const firstPass = (confusion.bothPass + confusion.firstOnly) / n;
  const secondPass = (confusion.bothPass + confusion.secondOnly) / n;
  const expected = firstPass * secondPass + (1 - firstPass) * (1 - secondPass);
  if (expected >= 1) return { n, observed, expected, kappa: null, kappaCi: null, confusion };
  const kappa = (observed - expected) / (1 - expected);
  const standardError = Math.sqrt((observed * (1 - observed)) / (n * (1 - expected) ** 2));
  const clamp = (value: number): number => Math.min(1, Math.max(-1, value));
  return { n, observed, expected, kappa, kappaCi: [clamp(kappa - 1.96 * standardError), clamp(kappa + 1.96 * standardError)], confusion };
};

/** Chance that a random sample of `sample` calls from `population` contains at least one of `successes`. */
export const probabilityAtLeastOne = (population: number, successes: number, sample: number): number => {
  if (successes <= 0 || sample <= 0) return 0;
  if (sample > population - successes) return 1;
  let missAll = 1;
  for (let index = 0; index < sample; index += 1) missAll *= (population - successes - index) / (population - index);
  return 1 - missAll;
};

const sampleWithoutReplacement = <T>(items: readonly T[], count: number, rng: Rng): T[] => {
  const pool = [...items];
  const picked: T[] = [];
  for (let taken = 0; taken < count && pool.length > 0; taken += 1) picked.push(...pool.splice(rng.int(0, pool.length - 1), 1));
  return picked;
};

// --- Corpus analytics -------------------------------------------------------------------------

export interface Proportion {
  value: number;
  low: number;
  high: number;
  successes: number;
  total: number;
}

const proportion = (successes: number, total: number): Proportion => ({ ...wilsonInterval(successes, total), successes, total });

export interface ItemStat extends Proportion {
  item: RubricId;
}

export interface OperatorSummary {
  operatorId: string;
  calls: number;
  meanScore: number;
  minScore: number;
  maxScore: number;
  sdScore: number;
  scores: { callId: string; score: number }[];
  itemRates: Partial<Record<RubricId, { passed: number; applicable: number }>>;
  latentSkill: number;
}

export interface OperatorVariance {
  /** Best mean score first. */
  operators: OperatorSummary[];
  grandMean: number;
  /** Best operator mean minus worst operator mean, in score points. */
  spread: number;
  sdOfMeans: number;
  /** Share of call-score variance that lies between operators (one-way ICC). */
  icc: number;
  /** Rank correlation between the operators' mean scores and the latent skill the generator used. */
  skillRankCorrelation: number | null;
}

export interface TriageMatrix {
  classes: readonly UrgencyClass[];
  /** counts[assessed][outcome], both indexed in A, B, C, D order. */
  counts: number[][];
  total: number;
  exact: number;
  withinOne: number;
  overTriage: number;
  underTriage: number;
  /** Share of calls whose assessed class equals the outcome class (osuvuus). */
  relevance: Proportion;
  /** Of the calls whose outcome class was A, the share assessed as A. */
  sensitivityA: Proportion;
  underTriagedCallIds: string[];
}

export interface AlarmSummary {
  targetSeconds: number;
  calls: number;
  medianSeconds: number | null;
  withinTarget: Proportion;
  /** The published indicator is a median: does the median meet the target? */
  medianMeetsTarget: boolean | null;
}

export interface CoverageSummary {
  totalCalls: number;
  copilotReviewed: number;
  copilotPercent: number;
  manualSampleRate: number;
  manualSampleCallIds: string[];
  manualPercent: number;
  operators: number;
  operatorsInManualSample: number;
  criticalFindings: number;
  criticalFindingsInManualSample: number;
  /** Chance that the manual sample contains at least one critical finding. */
  manualSampleSeesAFinding: number;
}

export interface ReviewerNoise {
  /** Chance that the human reviewer misses evidence and marks a true pass as a failure. */
  missRate: number;
  /** Chance that the human reviewer gives the benefit of the doubt to a true failure. */
  leniencyRate: number;
}

export const REVIEWER_NOISE_DEFAULTS: ReviewerNoise = { missRate: 0.06, leniencyRate: 0.05 };

/** A typical draw, not a flattering one: its operator spread and skill recovery sit near the 30-seed average (see the tests). */
export const QA_DEFAULT_SEED = 2;

export interface AgreementExperiment extends AgreementStats {
  sampleFraction: number;
  sampledCallIds: string[];
  noise: ReviewerNoise;
  spread: { draws: number; undefinedDraws: number; p05: number | null; median: number | null; p95: number | null };
}

export interface TruthCheck extends AgreementStats {
  /** Copilot said fail where the operator had done the thing (lexicon gaps). */
  copilotMisses: number;
  /** Copilot said pass where the operator had not done it. */
  copilotFalsePasses: number;
  /** Every miss is on a call whose wording the lexicon does not cover. */
  missesExplainedByLexiconGaps: boolean;
}

export interface CoachingSuggestion {
  scope: "operator" | "team";
  operatorId: string | null;
  item: RubricId;
  headline: string;
  advice: string;
  failedCallIds: string[];
  applicableCalls: number;
  failureRate: number;
  /** What was most often missing, such as a question or a record field. */
  mostMissing: string[];
  priority: number;
}

export interface QaStudyConfig {
  seed: number | string;
  calls: number;
  operators: number;
  lexiconGapRate: number;
  /** Share of calls a manual QA sample would review. An assumption, editable. */
  manualSampleRate: number;
  /** Share of calls the simulated blinded reviewer labels for the agreement experiment. */
  agreementSampleRate: number;
  reviewerNoise: ReviewerNoise;
  agreementDraws: number;
}

export type QaStudyOptions = Partial<Omit<QaStudyConfig, "seed">> & Pick<QaStudyConfig, "seed">;

export interface QaStudy {
  options: QaStudyConfig;
  corpus: Corpus;
  reviews: CallReview[];
  items: ItemStat[];
  score: { mean: number; median: number; min: number; max: number };
  operators: OperatorVariance;
  triage: TriageMatrix;
  alarm: AlarmSummary;
  coverage: CoverageSummary;
  agreement: AgreementExperiment;
  truth: TruthCheck;
  coaching: CoachingSuggestion[];
  discrepancies: { calls: number; items: number };
}

export const summariseItems = (reviews: readonly CallReview[]): ItemStat[] =>
  rubricIds.map((item) => {
    const applicable = reviews.flatMap((review) => review.results.filter((entry) => entry.item === item && entry.applicable));
    return { item, ...proportion(applicable.filter((entry) => entry.passed === true).length, applicable.length) };
  });

export const summariseOperators = (corpus: Corpus, reviews: readonly CallReview[]): OperatorVariance => {
  const operators: OperatorSummary[] = corpus.operators.map((operator) => {
    const own = reviews.filter((review) => review.operatorId === operator.id);
    const scores = own.map((review) => review.score);
    const itemRates: OperatorSummary["itemRates"] = {};
    for (const review of own) {
      for (const entry of review.results) {
        if (!entry.applicable) continue;
        const rate = itemRates[entry.item] ?? { passed: 0, applicable: 0 };
        rate.applicable += 1;
        if (entry.passed) rate.passed += 1;
        itemRates[entry.item] = rate;
      }
    }
    return {
      operatorId: operator.id,
      calls: own.length,
      meanScore: mean(scores),
      minScore: scores.length ? Math.min(...scores) : Number.NaN,
      maxScore: scores.length ? Math.max(...scores) : Number.NaN,
      sdScore: standardDeviation(scores),
      scores: own.map((review) => ({ callId: review.callId, score: review.score })),
      itemRates,
      latentSkill: operator.latentSkill
    };
  }).filter((summary) => summary.calls > 0).sort((left, right) => right.meanScore - left.meanScore);
  const means = operators.map((summary) => summary.meanScore);
  return {
    operators,
    grandMean: mean(reviews.map((review) => review.score)),
    spread: means.length ? Math.max(...means) - Math.min(...means) : 0,
    sdOfMeans: standardDeviation(means),
    icc: intraclassCorrelation(operators.map((summary) => summary.scores.map((entry) => entry.score))),
    skillRankCorrelation: spearman(means, operators.map((summary) => summary.latentSkill))
  };
};

export const buildTriageMatrix = (calls: readonly SyntheticCall[]): TriageMatrix => {
  const counts = urgencyClasses.map(() => urgencyClasses.map(() => 0));
  const underTriagedCallIds: string[] = [];
  let exact = 0;
  let withinOne = 0;
  let overTriage = 0;
  let underTriage = 0;
  let total = 0;
  for (const call of calls) {
    if (call.outcomeClass === undefined) continue;
    const assessed = urgencyClasses.indexOf(call.assessedClass);
    const outcome = urgencyClasses.indexOf(call.outcomeClass);
    counts[assessed][outcome] += 1;
    total += 1;
    if (assessed === outcome) exact += 1;
    if (Math.abs(assessed - outcome) <= 1) withinOne += 1;
    if (assessed < outcome) overTriage += 1;
    if (assessed > outcome) {
      underTriage += 1;
      underTriagedCallIds.push(call.id);
    }
  }
  const outcomeA = sum(counts.map((row) => row[0]));
  return {
    classes: urgencyClasses, counts, total, exact, withinOne, overTriage, underTriage,
    relevance: proportion(exact, total),
    sensitivityA: proportion(counts[0][0], outcomeA),
    underTriagedCallIds
  };
};

export const summariseAlarms = (calls: readonly SyntheticCall[]): AlarmSummary => {
  const delays = calls
    .filter((call) => incidentClasses[call.incidentClass].authority === "ems" && call.assessedClass === "A")
    .map((call) => call.log.alarmAtSeconds);
  const alarmed = delays.filter((delay): delay is number => delay !== null);
  const median = alarmed.length ? percentile(alarmed, 50) : null;
  return {
    targetSeconds: TARGET_EMS_A_SECONDS,
    calls: delays.length,
    medianSeconds: median,
    withinTarget: proportion(alarmed.filter((delay) => delay <= TARGET_EMS_A_SECONDS).length, delays.length),
    medianMeetsTarget: median === null ? null : median <= TARGET_EMS_A_SECONDS
  };
};

/** A call is a critical finding when location, consciousness or alarm timing failed, or when the urgency was under-assessed. */
export const criticalCallIds = (calls: readonly SyntheticCall[], reviews: readonly CallReview[]): Set<string> => {
  const reviewById = new Map(reviews.map((review) => [review.callId, review]));
  return new Set(calls.filter((call) => {
    const review = reviewById.get(call.id);
    return (review?.failed.some((item) => item === "R1" || item === "R3" || item === "R5") ?? false) ||
      (call.outcomeClass !== undefined && urgencyClasses.indexOf(call.assessedClass) > urgencyClasses.indexOf(call.outcomeClass));
  }).map((call) => call.id));
};

export const summariseCoverage = (
  corpus: Corpus, reviews: readonly CallReview[], manualSampleRate: number, rng: Rng
): CoverageSummary => {
  const total = corpus.calls.length;
  const sampleSize = Math.min(total, Math.max(1, Math.round(total * manualSampleRate)));
  const manual = sampleWithoutReplacement(corpus.calls.map((call) => call.id), sampleSize, rng);
  const critical = criticalCallIds(corpus.calls, reviews);
  const manualSet = new Set(manual);
  return {
    totalCalls: total,
    copilotReviewed: reviews.length,
    copilotPercent: total ? (100 * reviews.length) / total : 0,
    manualSampleRate,
    manualSampleCallIds: manual,
    manualPercent: total ? (100 * manual.length) / total : 0,
    operators: corpus.operators.length,
    operatorsInManualSample: new Set(corpus.calls.filter((call) => manualSet.has(call.id)).map((call) => call.operatorId)).size,
    criticalFindings: critical.size,
    criticalFindingsInManualSample: manual.filter((id) => critical.has(id)).length,
    manualSampleSeesAFinding: probabilityAtLeastOne(total, critical.size, manual.length)
  };
};

interface LabelSet {
  copilot: boolean[];
  reviewer: boolean[];
  truth: boolean[];
}

const labelCalls = (calls: readonly SyntheticCall[], reviewById: ReadonlyMap<string, CallReview>, noise: ReviewerNoise, rng: Rng): LabelSet => {
  const labels: LabelSet = { copilot: [], reviewer: [], truth: [] };
  for (const call of calls) {
    for (const entry of (reviewById.get(call.id) as CallReview).results) {
      const truth = call.truth[entry.item];
      if (!entry.applicable || truth === undefined) continue;
      labels.copilot.push(entry.passed === true);
      labels.truth.push(truth);
      labels.reviewer.push(truth ? !rng.chance(noise.missRate) : rng.chance(noise.leniencyRate));
    }
  }
  return labels;
};

export const runAgreementExperiment = (
  calls: readonly SyntheticCall[], reviews: readonly CallReview[], options: { sampleFraction: number; noise: ReviewerNoise; draws: number; seed: number | string }
): AgreementExperiment => {
  const reviewById = new Map(reviews.map((review) => [review.callId, review]));
  const root = createRng(`agreement:${options.seed}`);
  const sampleSize = Math.min(calls.length, Math.max(1, Math.round(calls.length * options.sampleFraction)));
  const byId = new Map(calls.map((call) => [call.id, call]));
  const headline = sampleWithoutReplacement(calls.map((call) => call.id), sampleSize, root.fork("sample"));
  const labels = labelCalls(headline.map((id) => byId.get(id) as SyntheticCall), reviewById, options.noise, root.fork("reviewer"));
  const kappas: number[] = [];
  let undefinedDraws = 0;
  for (let draw = 0; draw < options.draws; draw += 1) {
    const drawRng = root.fork(`draw-${draw}`);
    const picked = sampleWithoutReplacement(calls.map((call) => call.id), sampleSize, drawRng);
    const drawLabels = labelCalls(picked.map((id) => byId.get(id) as SyntheticCall), reviewById, options.noise, drawRng);
    const { kappa } = cohensKappa(drawLabels.copilot, drawLabels.reviewer);
    if (kappa === null) undefinedDraws += 1;
    else kappas.push(kappa);
  }
  return {
    ...cohensKappa(labels.copilot, labels.reviewer),
    sampleFraction: options.sampleFraction,
    sampledCallIds: headline,
    noise: options.noise,
    spread: {
      draws: options.draws,
      undefinedDraws,
      p05: kappas.length ? percentile(kappas, 5) : null,
      median: kappas.length ? percentile(kappas, 50) : null,
      p95: kappas.length ? percentile(kappas, 95) : null
    }
  };
};

/** Compares the copilot with the generator's ground truth over every call. Only possible on synthetic data. */
export const checkAgainstTruth = (calls: readonly SyntheticCall[], reviews: readonly CallReview[]): TruthCheck => {
  const reviewById = new Map(reviews.map((review) => [review.callId, review]));
  const copilot: boolean[] = [];
  const truth: boolean[] = [];
  let misses = 0;
  let falsePasses = 0;
  let explained = true;
  for (const call of calls) {
    for (const entry of (reviewById.get(call.id) as CallReview).results) {
      const actual = call.truth[entry.item];
      if (!entry.applicable || actual === undefined) continue;
      copilot.push(entry.passed === true);
      truth.push(actual);
      if (actual && entry.passed === false) {
        misses += 1;
        if (call.gapActs.length === 0) explained = false;
      }
      if (!actual && entry.passed === true) falsePasses += 1;
    }
  }
  return { ...cohensKappa(copilot, truth), copilotMisses: misses, copilotFalsePasses: falsePasses, missesExplainedByLexiconGaps: explained };
};

// --- Coaching ---------------------------------------------------------------------------------

const coachingText: Readonly<Record<RubricId, { headline: string; advice: string }>> = {
  R1: {
    headline: "Read the address back and wait for the caller to confirm",
    advice: "Repeat the full address, house number and municipality, and wait for a clear yes before moving on. A confirmed address is the cheapest protection against sending help to the wrong place."
  },
  R2: {
    headline: "Confirm the callback number aloud",
    advice: "Ask for the number and read it back, so that the call can be resumed if the line drops."
  },
  R3: {
    headline: "Ask about consciousness and breathing on every medical call",
    advice: "Ask both questions even when the caller seems to have answered them; the answers decide the urgency class."
  },
  R4: {
    headline: "Complete the class checklist",
    advice: "Work through the short checklist for the incident class; the alarm can already be on its way while you do."
  },
  R5: {
    headline: "Alarm sooner on class A calls",
    advice: "Alarm as soon as the address and the nature of the emergency are known, and keep asking questions while the unit is on its way."
  },
  R6: {
    headline: "Close the loop with the caller",
    advice: "Tell the caller to stay on the line, or to call back at once if the situation changes."
  },
  R7: {
    headline: "Complete the incident record and check it against the call",
    advice: "Fill every mandatory field and compare the address and number with what the caller said."
  }
};

export const COACHING_THRESHOLDS = { minFailedCalls: 2, minFailureRate: 0.25, teamMinOperators: 3, maxPerOperator: 2 } as const;

const mostMissing = (reviews: readonly CallReview[], item: RubricId): string[] => {
  const tally = new Map<string, number>();
  for (const review of reviews) {
    for (const entry of review.results) {
      if (entry.item === item && entry.passed === false) for (const name of entry.missing) tally.set(name, (tally.get(name) ?? 0) + 1);
    }
  }
  return [...tally.entries()].sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0])).slice(0, 3).map(([name]) => name);
};

export const buildCoaching = (reviews: readonly CallReview[]): CoachingSuggestion[] => {
  const suggestions: CoachingSuggestion[] = [];
  const operatorIds = [...new Set(reviews.map((review) => review.operatorId))].sort();
  const operatorsPerItem = new Map<RubricId, number>();
  for (const operatorId of operatorIds) {
    const own = reviews.filter((review) => review.operatorId === operatorId);
    const candidates: CoachingSuggestion[] = [];
    for (const item of rubricIds) {
      const applicable = own.filter((review) => review.results.some((entry) => entry.item === item && entry.applicable));
      const failed = own.filter((review) => review.failed.includes(item));
      const failureRate = applicable.length ? failed.length / applicable.length : 0;
      if (failed.length < COACHING_THRESHOLDS.minFailedCalls || failureRate < COACHING_THRESHOLDS.minFailureRate) continue;
      operatorsPerItem.set(item, (operatorsPerItem.get(item) ?? 0) + 1);
      candidates.push({
        scope: "operator", operatorId, item, ...coachingText[item],
        failedCallIds: failed.map((review) => review.callId), applicableCalls: applicable.length, failureRate,
        mostMissing: mostMissing(failed, item), priority: failureRate * failed.length
      });
    }
    suggestions.push(...candidates.sort((left, right) => right.priority - left.priority).slice(0, COACHING_THRESHOLDS.maxPerOperator));
  }
  for (const [item, operators] of operatorsPerItem) {
    if (operators < COACHING_THRESHOLDS.teamMinOperators) continue;
    const applicable = reviews.filter((review) => review.results.some((entry) => entry.item === item && entry.applicable));
    const failed = reviews.filter((review) => review.failed.includes(item));
    suggestions.push({
      scope: "team", operatorId: null, item,
      headline: `${coachingText[item].headline}: a team-wide pattern`,
      advice: `${operators} operators miss this item. Consider a prompt in the call-taking screen or a protocol change before individual coaching.`,
      failedCallIds: failed.map((review) => review.callId), applicableCalls: applicable.length,
      failureRate: applicable.length ? failed.length / applicable.length : 0, mostMissing: mostMissing(failed, item),
      priority: failed.length
    });
  }
  return suggestions.sort((left, right) => (left.scope === right.scope ? right.priority - left.priority : left.scope === "team" ? -1 : 1));
};

// --- The whole study --------------------------------------------------------------------------

export const runQaStudy = (input: QaStudyOptions): QaStudy => {
  const options: QaStudy["options"] = {
    seed: input.seed,
    calls: input.calls ?? QA_ASSUMPTIONS.calls,
    operators: input.operators ?? QA_ASSUMPTIONS.operators,
    lexiconGapRate: input.lexiconGapRate ?? QA_ASSUMPTIONS.lexiconGapRate,
    manualSampleRate: input.manualSampleRate ?? 0.03,
    agreementSampleRate: input.agreementSampleRate ?? 0.1,
    reviewerNoise: input.reviewerNoise ?? REVIEWER_NOISE_DEFAULTS,
    agreementDraws: input.agreementDraws ?? 1000
  };
  const corpus = generateCorpus({ seed: options.seed, calls: options.calls, operators: options.operators, lexiconGapRate: options.lexiconGapRate });
  const reviews = corpus.calls.map(reviewCall);
  const scores = reviews.map((review) => review.score);
  return {
    options,
    corpus,
    reviews,
    items: summariseItems(reviews),
    score: { mean: mean(scores), median: percentile(scores, 50), min: Math.min(...scores), max: Math.max(...scores) },
    operators: summariseOperators(corpus, reviews),
    triage: buildTriageMatrix(corpus.calls),
    alarm: summariseAlarms(corpus.calls),
    coverage: summariseCoverage(corpus, reviews, options.manualSampleRate, createRng(`manual:${options.seed}`)),
    agreement: runAgreementExperiment(corpus.calls, reviews, {
      sampleFraction: options.agreementSampleRate, noise: options.reviewerNoise, draws: options.agreementDraws, seed: options.seed
    }),
    truth: checkAgainstTruth(corpus.calls, reviews),
    coaching: buildCoaching(reviews),
    discrepancies: {
      calls: reviews.filter((review) => review.discrepancies > 0).length,
      items: sum(reviews.map((review) => review.discrepancies))
    }
  };
};
