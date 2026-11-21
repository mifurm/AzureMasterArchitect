import { targets } from "../core/baseline.js";
import { createRng, type Rng } from "../core/rng.js";
import {
  alarmAnnouncements, bilingualAddresses, complaints, fill, incidentClasses, incidentClassList, instructions,
  questions, script, spokenDigits, splitCompound, syntheticAddresses, urgencyClasses,
  type IncidentClass, type InstructionId, type QaLanguage, type QuestionId, type SyntheticAddress, type UrgencyClass
} from "./qa-lexicon.js";

/** Published EMS A-task median alarm-delay target (seconds), used per call as a screening threshold. */
export const TARGET_EMS_A_SECONDS: number = targets.alarmDelayMedianSeconds.emsATasks;

export type RubricId = "R1" | "R2" | "R3" | "R4" | "R5" | "R6" | "R7";
export const rubricIds: readonly RubricId[] = ["R1", "R2", "R3", "R4", "R5", "R6", "R7"];

export interface Turn {
  id: string;
  speaker: "caller" | "operator";
  /** Seconds after the call was answered at which the turn starts. */
  atSeconds: number;
  text: string;
}

export interface LoggedEvent<T extends string> {
  id: T;
  atSeconds: number;
}

/** What the operator's own tooling recorded. It can disagree with the transcript. */
export interface ActionLog {
  locationReadBack: { atSeconds: number } | null;
  callbackVerified: { atSeconds: number } | null;
  keyQuestionsAsked: LoggedEvent<QuestionId>[];
  instructionsGiven: LoggedEvent<InstructionId>[];
  /** Seconds after answering at which a unit was alarmed; null when no alarm was sent. */
  alarmAtSeconds: number | null;
}

export interface IncidentRecordDraft {
  location?: string;
  callback?: string;
  incidentClass: IncidentClass;
  urgencyClass: UrgencyClass;
  patientAge?: number;
  summary?: string;
}

export interface SyntheticOperator {
  /** Anonymous identifier such as OP-03. */
  id: string;
  /** Generator input. A real review never knows this; the copilot never reads it. */
  latentSkill: number;
  /** Persistent personal habits: multipliers on each lapse rate (above 1 means the operator skips it more often). */
  habits: Record<LapseKey, number>;
}

/** The part of a call the copilot is allowed to read. */
export interface ReviewableCall {
  id: string;
  operatorId: string;
  language: QaLanguage;
  incidentClass: IncidentClass;
  answeredAt: string;
  turns: readonly Turn[];
  log: ActionLog;
  record: IncidentRecordDraft;
  /** The operator's risk-assessment urgency class. */
  assessedClass: UrgencyClass;
}

export interface SyntheticCall extends ReviewableCall {
  durationSeconds: number;
  /** Urgency class the patient's final condition warranted (EMS calls only). Synthetic outcome label. */
  outcomeClass?: UrgencyClass;
  /** What the operator really did. Known only because the call is synthetic. */
  truth: Partial<Record<RubricId, boolean>>;
  /** Acts the operator performed in wording the copilot's lexicon does not list. */
  gapActs: string[];
}

export interface Corpus {
  seed: number | string;
  operators: SyntheticOperator[];
  calls: SyntheticCall[];
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const pad = (value: number, width: number): string => String(value).padStart(width, "0");
const round1 = (value: number): number => Math.round(value * 10) / 10;

/** A lapse rate that grows as skill falls: base + slope × (1 − skill). */
export interface LapseModel {
  base: number;
  slope: number;
}

/** Every behavioural assumption of the synthetic month. All MODELLED; none is an observation. */
export const QA_ASSUMPTIONS = {
  calls: 48,
  operators: 8,
  languageShare: { fi: 0.7, sv: 0.16, en: 0.14 },
  /** Latent skill is spread evenly between these bounds across operators. */
  skill: { min: 0.45, max: 0.98 },
  /** Chance that an operator skips a behaviour: base + slope × (1 − skill) × personal habit, shifted by call pressure (sd 0.03). */
  lapses: {
    readBack: { base: 0.01, slope: 0.25 },
    skipsConfirmation: { base: 0.01, slope: 0.15 },
    callbackAsked: { base: 0.01, slope: 0.1 },
    callbackVerified: { base: 0.02, slope: 0.4 },
    consciousAsked: { base: 0.005, slope: 0.1 },
    breathingAsked: { base: 0.005, slope: 0.1 },
    checklistQuestion: { base: 0.01, slope: 0.17 },
    stayOnLine: { base: 0.02, slope: 0.25 },
    callAgain: { base: 0.4, slope: 0.6 }
  } satisfies Record<string, LapseModel>,
  /** Spread (cv) of the personal habit multipliers, so that operators skip different things. */
  habitCv: 0.6,
  /** Share of performed acts worded outside the copilot's lexicon (paraphrase or recogniser artefact). */
  lexiconGapRate: 0.04,
  /** Chance that the operator's log claims an act that never happened, or omits one that did. */
  logOverclaimRate: 0.06,
  logUnderclaimRate: 0.03,
  /** Record omission and typo rates per field. */
  recordOmission: { base: 0.01, slope: 0.2 } satisfies LapseModel,
  recordTypo: { base: 0.005, slope: 0.08 } satisfies LapseModel,
  triage: { exactBase: 0.45, exactPerSkill: 0.45, overTriageBias: 0.6, twoClassShare: 0.15 },
  /** Silent thinking time before an alarm: mean = base + slope × (best skill − skill) seconds, with this cv. */
  alarmHesitation: { base: 10, slope: 160, cv: 0.6, nonAClassFactor: 0.4 },
  secondsPerWord: 0.33
} as const;

export type LapseKey = keyof typeof QA_ASSUMPTIONS.lapses;
export const lapseKeys = Object.keys(QA_ASSUMPTIONS.lapses) as LapseKey[];

export const lapseRate = (model: LapseModel, skill: number): number => clamp(model.base + model.slope * (1 - skill), 0, 0.95);

export interface CorpusOptions {
  seed: number | string;
  calls?: number;
  operators?: number;
  lexiconGapRate?: number;
}

const shuffle = <T>(items: readonly T[], rng: Rng): T[] => {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = rng.int(0, index);
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
};

/** Largest-remainder allocation of `total` items over weighted keys. */
const allocate = <K extends string>(total: number, weights: Readonly<Record<K, number>>): K[] => {
  const keys = Object.keys(weights) as K[];
  const sum = keys.reduce((accumulator, key) => accumulator + weights[key], 0);
  const shares = keys.map((key) => {
    const exact = (weights[key] / sum) * total;
    return { key, count: Math.floor(exact), remainder: exact - Math.floor(exact) };
  });
  let missing = total - shares.reduce((accumulator, share) => accumulator + share.count, 0);
  for (const share of [...shares].sort((left, right) => right.remainder - left.remainder)) {
    if (missing <= 0) break;
    share.count += 1;
    missing -= 1;
  }
  return shares.flatMap((share) => Array<K>(share.count).fill(share.key));
};

const weighted = <K extends string>(weights: Readonly<Record<K, number>>, rng: Rng): K => {
  const keys = Object.keys(weights) as K[];
  const point = rng.next() * keys.reduce((accumulator, key) => accumulator + weights[key], 0);
  let cumulative = 0;
  for (const key of keys) {
    cumulative += weights[key];
    if (point < cumulative) return key;
  }
  return keys[keys.length - 1];
};

const formatAddress = (address: SyntheticAddress, language: QaLanguage): string => {
  const useSwedish = language === "sv" && address.street.sv !== undefined;
  const street = useSwedish ? address.street.sv : address.street.fi;
  const city = useSwedish ? address.city.sv : address.city.fi;
  return `${street} ${address.number}, ${city}`;
};

interface Step {
  speaker: Turn["speaker"];
  text: string;
  mark?: string;
  pause?: number;
}

const assessUrgency = (outcome: UrgencyClass, skill: number, rng: Rng): UrgencyClass => {
  const { exactBase, exactPerSkill, overTriageBias, twoClassShare } = QA_ASSUMPTIONS.triage;
  if (rng.chance(clamp(exactBase + exactPerSkill * skill, 0, 1))) return outcome;
  const index = urgencyClasses.indexOf(outcome);
  const towardsA = index > 0 && (index === urgencyClasses.length - 1 || rng.chance(overTriageBias));
  const distance = rng.chance(twoClassShare) ? 2 : 1;
  return urgencyClasses[clamp(index + (towardsA ? -distance : distance), 0, urgencyClasses.length - 1)];
};

interface Performed {
  done: boolean;
  gap: boolean;
}

const buildCall = (
  index: number,
  operator: SyntheticOperator,
  language: QaLanguage,
  incidentClass: IncidentClass,
  rng: Rng,
  gapRate: number
): SyntheticCall => {
  const info = incidentClasses[incidentClass];
  const skill = operator.latentSkill;
  const pressure = rng.normal() * 0.03;
  const skips = (key: LapseKey): boolean =>
    rng.chance(clamp(lapseRate(QA_ASSUMPTIONS.lapses[key], skill) * operator.habits[key] + pressure, 0, 0.95));
  const perform = (key: LapseKey): Performed => {
    const done = !skips(key);
    return { done, gap: done && rng.chance(gapRate) };
  };
  const text = (templates: readonly string[], values: Readonly<Record<string, string | number>> = {}): string =>
    fill(rng.pick(templates), values);

  const address = rng.pick(language === "sv" ? bilingualAddresses : syntheticAddresses);
  const addressText = formatAddress(address, language);
  const phone = `040 555 01${pad(rng.int(10, 99), 2)}`;
  const patientAge = rng.int(4, 92);
  const minutes = rng.pick([5, 10, 15, 20, 30, 45]);

  const outcomeClass = info.medical ? weighted(info.prior, rng) : undefined;
  const assessedClass = outcomeClass ? assessUrgency(outcomeClass, skill, rng) : weighted(info.prior, rng);

  const readBack = perform("readBack");
  const readBackConfirmed = readBack.done && !skips("skipsConfirmation");
  const callbackAsked = !skips("callbackAsked");
  const callbackVerified = callbackAsked ? perform("callbackVerified") : { done: false, gap: false };
  const callbackConfirmed = callbackVerified.done && !skips("skipsConfirmation");

  const askedQuestions: QuestionId[] = [...(info.medical ? (["conscious", "breathing"] as const) : []), ...info.checklist];
  const asked = new Map<QuestionId, Performed>();
  for (const id of askedQuestions) {
    asked.set(id, perform(id === "conscious" ? "consciousAsked" : id === "breathing" ? "breathingAsked" : "checklistQuestion"));
  }
  const stayOnLine = perform("stayOnLine");
  const callAgain = perform("callAgain");

  const severe = incidentClass === "collapse";
  const severeBreathing = severe || incidentClass === "breathing";
  const gapActs: string[] = [];

  const wording = (act: string, performed: Performed, covered: readonly string[], gaps: readonly string[], values: Readonly<Record<string, string | number>> = {}): string => {
    if (performed.gap) gapActs.push(act);
    return text(performed.gap ? gaps : covered, values);
  };

  const questionSteps = (id: QuestionId): Step[] => {
    const performed = asked.get(id);
    if (!performed?.done) return [];
    const definition = questions[id];
    const useSevere = definition.severeAnswers !== undefined && (id === "conscious" ? severe : severeBreathing);
    const answers = useSevere && definition.severeAnswers ? definition.severeAnswers[language] : definition.answers[language];
    return [
      { speaker: "operator", text: wording(`question:${id}`, performed, definition.covered[language], definition.gaps[language]), mark: `question:${id}` },
      { speaker: "caller", text: text(answers, { age: patientAge, minutes }) }
    ];
  };

  const confirmStep = (): Step => ({ speaker: "caller", text: text(script.confirm[language]) });

  const readBackSteps = (): Step[] => {
    if (!readBack.done) return [];
    if (readBack.gap) gapActs.push("readBack");
    const spoken = readBack.gap ? splitCompound(addressText) : addressText;
    return [
      { speaker: "operator", text: text(script.readBack[language], { address: spoken }), mark: "readBack" },
      ...(readBackConfirmed ? [confirmStep()] : [])
    ];
  };

  const callbackSteps = (): Step[] => {
    if (!callbackAsked) return [];
    const steps: Step[] = [
      { speaker: "operator", text: text(script.askCallback[language]) },
      { speaker: "caller", text: text(script.giveCallback[language], { phone }) }
    ];
    if (callbackVerified.done) {
      if (callbackVerified.gap) gapActs.push("callbackVerified");
      const spoken = callbackVerified.gap ? spokenDigits(phone, language) : phone;
      steps.push({ speaker: "operator", text: text(script.callbackReadBack[language], { phone: spoken }), mark: "callbackVerified" });
      if (callbackConfirmed) steps.push(confirmStep());
    }
    return steps;
  };

  const instructionStep = (id: InstructionId, performed: Performed): Step[] =>
    performed.done
      ? [{ speaker: "operator", text: wording(`instruction:${id}`, performed, instructions[id].covered[language], instructions[id].gaps[language]), mark: `instruction:${id}` }]
      : [];

  const { alarmHesitation } = QA_ASSUMPTIONS;
  const hesitationMean = alarmHesitation.base + alarmHesitation.slope * (QA_ASSUMPTIONS.skill.max - skill);
  const hesitation = rng.lognormal(hesitationMean, alarmHesitation.cv) * (assessedClass === "A" ? 1 : alarmHesitation.nonAClassFactor);
  const alarmStep = (): Step[] => [{
    speaker: "operator",
    text: text(alarmAnnouncements[info.authority][language], { address: addressText }),
    mark: "alarm",
    pause: hesitation
  }];
  const adviceStep = (): Step[] => [{ speaker: "operator", text: text(script.advice[language]) }];

  const vitals = info.medical ? (["conscious", "breathing"] as const).flatMap(questionSteps) : [];
  const checklist = info.checklist.flatMap(questionSteps);
  const stay = instructionStep("stay-on-line", stayOnLine);
  const closing = instructionStep("call-again", callAgain);

  const steps: Step[] = [
    { speaker: "operator", text: text(script.open[language]) },
    { speaker: "caller", text: text(complaints[incidentClass][language]) },
    { speaker: "operator", text: text(script.askLocation[language]) },
    { speaker: "caller", text: text(script.giveLocation[language], { address: addressText }) },
    ...readBackSteps()
  ];
  if (assessedClass === "A") steps.push(...vitals, ...alarmStep(), ...stay, ...callbackSteps(), ...checklist);
  else if (assessedClass === "D") steps.push(...callbackSteps(), ...vitals, ...checklist, ...adviceStep(), ...stay);
  else steps.push(...callbackSteps(), ...vitals, ...checklist, ...alarmStep(), ...stay);
  steps.push(...closing, { speaker: "caller", text: text(script.thanks[language]) });

  const turns: Turn[] = [];
  const marks = new Map<string, number>();
  let clock = 0;
  steps.forEach((step, stepIndex) => {
    const previous = steps[stepIndex - 1];
    const reaction = previous === undefined ? 0
      : previous.speaker === step.speaker ? 0.6
      : step.speaker === "operator" ? rng.triangular(0.8, 1.5, 3) * (1.45 - skill * 0.6)
      : rng.triangular(0.5, 1, 2.2);
    const atSeconds = round1(clock + reaction + (step.pause ?? 0));
    const words = step.text.split(/\s+/u).length;
    turns.push({ id: `T${pad(stepIndex + 1, 2)}`, speaker: step.speaker, atSeconds, text: step.text });
    if (step.mark) marks.set(step.mark, atSeconds);
    clock = atSeconds + 0.8 + words * QA_ASSUMPTIONS.secondsPerWord;
  });
  const durationSeconds = round1(clock);

  const claim = (done: boolean, at: number): number | null => {
    const claimed = done ? !rng.chance(QA_ASSUMPTIONS.logUnderclaimRate) : rng.chance(QA_ASSUMPTIONS.logOverclaimRate);
    return claimed ? round1(done ? at : rng.next() * durationSeconds) : null;
  };
  const readBackClaim = claim(readBack.done, marks.get("readBack") ?? 0);
  const callbackClaim = claim(callbackVerified.done, marks.get("callbackVerified") ?? 0);
  const keyQuestionsAsked: LoggedEvent<QuestionId>[] = [];
  for (const id of askedQuestions) {
    const at = claim(asked.get(id)?.done ?? false, marks.get(`question:${id}`) ?? 0);
    if (at !== null) keyQuestionsAsked.push({ id, atSeconds: at });
  }
  const instructionsGiven: LoggedEvent<InstructionId>[] = [];
  for (const [id, performed] of [["stay-on-line", stayOnLine], ["call-again", callAgain]] as const) {
    const at = claim(performed.done, marks.get(`instruction:${id}`) ?? 0);
    if (at !== null) instructionsGiven.push({ id, atSeconds: at });
  }
  const alarmAtSeconds = marks.get("alarm") ?? null;

  const omissionRate = lapseRate(QA_ASSUMPTIONS.recordOmission, skill);
  const typoRate = lapseRate(QA_ASSUMPTIONS.recordTypo, skill);
  const recordLocation = rng.chance(omissionRate)
    ? undefined
    : rng.chance(typoRate) ? formatAddress({ ...address, number: address.number + 1 }, language) : addressText;
  const recordCallback = !callbackAsked || rng.chance(omissionRate)
    ? undefined
    : rng.chance(typoRate) ? `${phone.slice(0, -2)}${phone.slice(-1)}${phone.slice(-2, -1)}` : phone;
  const recordAge = info.medical && asked.get("age")?.done && !rng.chance(omissionRate) ? patientAge : undefined;
  const record: IncidentRecordDraft = {
    location: recordLocation,
    callback: recordCallback,
    incidentClass,
    urgencyClass: assessedClass,
    patientAge: recordAge,
    summary: rng.chance(omissionRate) ? undefined : `${info.label}, urgency class ${assessedClass}`
  };
  const recordComplete = record.location === addressText && record.callback === phone && record.summary !== undefined &&
    (!info.medical || record.patientAge !== undefined);

  const truth: Partial<Record<RubricId, boolean>> = {
    R1: readBackConfirmed,
    R2: callbackConfirmed,
    R4: info.checklist.every((id) => asked.get(id)?.done),
    R6: stayOnLine.done || callAgain.done,
    R7: recordComplete
  };
  if (info.medical) truth.R3 = asked.get("conscious")?.done === true && asked.get("breathing")?.done === true;
  if (info.authority === "ems" && assessedClass === "A") {
    truth.R5 = alarmAtSeconds !== null && alarmAtSeconds <= TARGET_EMS_A_SECONDS;
  }

  const answeredAt = new Date(Date.UTC(2026, 9, 5, 5, 0, 0) + index * 3_300_000 + rng.int(0, 1_800_000)).toISOString();
  return {
    id: `QA-${pad(index + 1, 3)}`,
    operatorId: operator.id,
    language,
    incidentClass,
    answeredAt,
    turns,
    log: {
      locationReadBack: readBackClaim === null ? null : { atSeconds: readBackClaim },
      callbackVerified: callbackClaim === null ? null : { atSeconds: callbackClaim },
      keyQuestionsAsked,
      instructionsGiven,
      alarmAtSeconds
    },
    record,
    assessedClass,
    outcomeClass,
    durationSeconds,
    truth,
    gapActs
  };
};

export const generateCorpus = (options: CorpusOptions): Corpus => {
  const callCount = options.calls ?? QA_ASSUMPTIONS.calls;
  const operatorCount = options.operators ?? QA_ASSUMPTIONS.operators;
  const gapRate = options.lexiconGapRate ?? QA_ASSUMPTIONS.lexiconGapRate;
  if (!Number.isInteger(operatorCount) || operatorCount < 1) throw new RangeError("operators must be a positive integer");
  if (!Number.isInteger(callCount) || callCount < operatorCount) throw new RangeError("calls must be an integer of at least one per operator");
  if (!(gapRate >= 0 && gapRate <= 1)) throw new RangeError("lexiconGapRate must be within [0, 1]");

  const root = createRng(options.seed);
  const skillRng = root.fork("skills");
  const { min, max } = QA_ASSUMPTIONS.skill;
  const skills = shuffle(
    Array.from({ length: operatorCount }, (_, index) => min + ((max - min) * (index + 0.2 + skillRng.next() * 0.6)) / operatorCount),
    skillRng
  );
  const habitRng = root.fork("habits");
  const operators: SyntheticOperator[] = skills.map((latentSkill, index) => ({
    id: `OP-${pad(index + 1, 2)}`,
    latentSkill,
    habits: Object.fromEntries(lapseKeys.map((key) => [key, habitRng.lognormal(1, QA_ASSUMPTIONS.habitCv)])) as Record<LapseKey, number>
  }));

  const mixRng = root.fork("mix");
  const languages = shuffle(allocate(callCount, QA_ASSUMPTIONS.languageShare), mixRng);
  const classWeights = Object.fromEntries(incidentClassList.map((info) => [info.id, info.weight])) as Record<IncidentClass, number>;
  const classes = shuffle(allocate(callCount, classWeights), mixRng);
  const order = shuffle(Array.from({ length: callCount }, (_, index) => index), mixRng);

  const calls = Array.from({ length: callCount }, (_, index) =>
    buildCall(index, operators[order[index] % operatorCount], languages[index], classes[index], root.fork(`call-${index}`), gapRate));
  return { seed: options.seed, operators, calls };
};
