import { createRng, percentile, type Rng } from "./rng.js";
import { actual2025, actualH12026, targets } from "./baseline.js";
import { firstRevealMs, lineEndMs, scriptDurationMs, type CallScript, type RevealKind } from "./scripts.js";

/**
 * A transparent timeline model of the SAME call handled twice: by an operator working as today, and by an
 * operator assisted by the AI. Every duration is an explicit assumption (triangular: min, mode, max, in seconds)
 * that the pilot must replace with measured values. Nothing here is a measurement.
 */
export type Tri = readonly [min: number, mode: number, max: number];

export interface TodayAssumptions {
  /** Foreign-language calls: the operator works out the caller's language by trial and error. */
  languageIdentification: Tri;
  interpreterRequest: Tri;
  /** Published: connecting an interpreter "can take minutes". */
  interpreterConnect: Tri;
  /** After the interpreter joins: until the incident / location has been relayed and understood. */
  interpreterRelayIncident: Tri;
  interpreterRelayLocation: Tri;
  typeIncident: Tri;
  riskAssessment: Tri;
  /** Operator checks and accepts the AML handset position (published: AML arrives in under 10 s). */
  confirmPosition: Tri;
  verifySpokenAddress: Tri;
  selectUnits: Tri;
  sendAlarm: Tri;
  recordWriting: Tri;
}

export interface AssistedAssumptions {
  asrFinal: Tri;
  translation: Tri;
  /** Operator question translated and voiced to the caller (operator-approved). */
  outbound: Tri;
  extraction: Tri;
  languageId: Tri;
  confirmFact: Tri;
  riskConfirm: Tri;
  unitProposal: Tri;
  /** The human decision. It is required, never skipped. */
  approveAlarm: Tri;
  reviewRecord: Tri;
}

export interface CallAssumptions {
  today: TodayAssumptions;
  assisted: AssistedAssumptions;
}

export const defaultAssumptions: CallAssumptions = {
  today: {
    languageIdentification: [6, 14, 40],
    interpreterRequest: [4, 8, 15],
    interpreterConnect: [30, 150, 300],
    interpreterRelayIncident: [10, 20, 40],
    interpreterRelayLocation: [10, 20, 40],
    typeIncident: [4, 8, 16],
    riskAssessment: [6, 12, 24],
    confirmPosition: [4, 8, 16],
    verifySpokenAddress: [4, 8, 16],
    selectUnits: [4, 8, 16],
    sendAlarm: [2, 3, 5],
    recordWriting: [90, 150, 240]
  },
  assisted: {
    asrFinal: [0.6, 1.2, 3],
    translation: [0.8, 1.6, 3.5],
    outbound: [1, 2.2, 4.5],
    extraction: [0.2, 0.4, 1],
    languageId: [0.3, 0.6, 1.5],
    confirmFact: [2, 3.5, 9],
    riskConfirm: [4, 8, 18],
    unitProposal: [0.4, 0.8, 2],
    approveAlarm: [2.5, 4.5, 10],
    reviewRecord: [40, 75, 120]
  }
};

export type Lane = "today" | "assisted";
export type TaskActor = "operator" | "ai" | "caller" | "interpreter";

export interface TimelineTask {
  id: string;
  label: string;
  actor: TaskActor;
  startMs: number;
  endMs: number;
}

export interface Milestone {
  id: "answered" | "language-known" | "interpreter-joined" | "incident-understood" | "position-confirmed" | "risk-class-set"
    | "alarm-sent" | "call-ended" | "record-complete";
  label: string;
  atMs: number;
}

export interface LaneResult {
  lane: Lane;
  tasks: TimelineTask[];
  milestones: Milestone[];
  /** Answer to alarm: the Ministry's "hälytysviive". */
  alarmAtMs: number;
  /** Answer until the incident is understood by the operator. */
  firstUsableInfoMs: number;
  callEndMs: number;
  recordCompleteMs: number;
  /** Operator-active time summed over tasks (waiting for an interpreter to connect is not counted). */
  operatorWorkMs: number;
  /** Assisted lane only: when each line of the call appears on the operator's screen (transcript, translation). */
  lineShownAtMs: Record<string, number>;
}

export interface CallModelResult {
  scriptId: string;
  today: LaneResult;
  assisted: LaneResult;
  alarmDeltaMs: number;
  operatorWorkDeltaMs: number;
}

type Sampler = (range: Tri) => number;
const reference: Sampler = (range) => range[1] * 1000;
const sampling = (rng: Rng): Sampler => (range) => rng.triangular(range[0], range[1], range[2]) * 1000;

const heard = (script: CallScript, kinds: RevealKind[]): number => {
  const times = kinds.map((kind) => firstRevealMs(script, kind)).filter((value): value is number => value !== undefined);
  if (!times.length) throw new Error(`Script ${script.id} never reveals ${kinds.join("/")}`);
  return Math.min(...times);
};

const firstCallerLineEnd = (script: CallScript): number =>
  Math.min(...script.lines.filter((line) => line.speaker === "caller").map(lineEndMs));

const sortMilestones = (milestones: Milestone[]): Milestone[] => [...milestones].sort((a, b) => a.atMs - b.atMs);

const task = (id: string, label: string, actor: TaskActor, startMs: number, durationMs: number): TimelineTask =>
  ({ id, label, actor, startMs, endMs: startMs + durationMs });

const operatorWork = (tasks: TimelineTask[]): number =>
  tasks.filter((entry) => entry.actor === "operator").reduce((sum, entry) => sum + (entry.endMs - entry.startMs), 0);

const simulateToday = (script: CallScript, a: TodayAssumptions, draw: Sampler): LaneResult => {
  const tasks: TimelineTask[] = [];
  const milestones: Milestone[] = [{ id: "answered", label: "Call answered", atMs: 0 }];
  const callEnd = scriptDurationMs(script);
  const incidentHeard = heard(script, ["incident"]);
  const riskFactsHeard = heard(script, ["consciousness", "breathing"]);
  const spokenAddressHeard = heard(script, ["location"]);

  let incidentUsableAt = incidentHeard;
  let usableAddressAt = spokenAddressHeard;
  if (script.needsInterpreter) {
    const identify = draw(a.languageIdentification);
    const languageKnownAt = firstCallerLineEnd(script) + identify;
    tasks.push(task("identify-language", "Operator works out the language", "operator", firstCallerLineEnd(script), identify));
    milestones.push({ id: "language-known", label: "Language identified", atMs: languageKnownAt });
    const request = draw(a.interpreterRequest);
    tasks.push(task("request-interpreter", "Operator calls the interpreter service", "operator", languageKnownAt, request));
    const connect = draw(a.interpreterConnect);
    const joinedAt = languageKnownAt + request + connect;
    tasks.push(task("wait-interpreter", "Caller waits for the interpreter to connect", "caller", languageKnownAt + request, connect));
    milestones.push({ id: "interpreter-joined", label: "Interpreter joins", atMs: joinedAt });
    const relayIncident = draw(a.interpreterRelayIncident);
    tasks.push(task("relay-incident", "Incident relayed through the interpreter", "interpreter", joinedAt, relayIncident));
    incidentUsableAt = joinedAt + relayIncident;
    const relayLocation = draw(a.interpreterRelayLocation);
    tasks.push(task("relay-location", "Address relayed through the interpreter", "interpreter", incidentUsableAt, relayLocation));
    usableAddressAt = incidentUsableAt + relayLocation;
  }
  milestones.push({ id: "incident-understood", label: "Incident understood", atMs: incidentUsableAt });

  const typing = draw(a.typeIncident);
  const typedAt = incidentUsableAt + typing;
  tasks.push(task("type-incident", "Operator types the incident and selects the task type", "operator", incidentUsableAt, typing));
  const riskStart = Math.max(typedAt, script.needsInterpreter ? incidentUsableAt : riskFactsHeard);
  const risk = draw(a.riskAssessment);
  const riskDoneAt = riskStart + risk;
  tasks.push(task("risk-assessment", "Operator applies the guideline and sets the urgency class", "operator", riskStart, risk));
  milestones.push({ id: "risk-class-set", label: "Urgency class set", atMs: riskDoneAt });

  // The position is usable as soon as it is confirmed: from AML, or from the spoken address, whichever is first.
  const amlConfirm = draw(a.confirmPosition);
  const spokenConfirm = draw(a.verifySpokenAddress);
  const amlConfirmedAt = script.amlAtMs + amlConfirm;
  const spokenConfirmedAt = usableAddressAt + spokenConfirm;
  const positionConfirmedAt = script.needsInterpreter ? spokenConfirmedAt : Math.min(amlConfirmedAt, spokenConfirmedAt);
  const positionStart = positionConfirmedAt - (positionConfirmedAt === amlConfirmedAt ? amlConfirm : spokenConfirm);
  tasks.push(task("confirm-position", "Operator confirms the position", "operator", positionStart,
    positionConfirmedAt - positionStart));
  milestones.push({ id: "position-confirmed", label: "Position confirmed", atMs: positionConfirmedAt });

  const select = draw(a.selectUnits);
  const selectStart = Math.max(riskDoneAt, positionConfirmedAt);
  tasks.push(task("select-units", "Operator reviews ERICA's suggestions and selects units", "operator", selectStart, select));
  const send = draw(a.sendAlarm);
  const alarmAt = selectStart + select + send;
  tasks.push(task("send-alarm", "Operator sends the alarm", "operator", selectStart + select, send));
  milestones.push({ id: "alarm-sent", label: "Alarm sent", atMs: alarmAt });

  const callEndMs = Math.max(callEnd, alarmAt);
  milestones.push({ id: "call-ended", label: "Call ends", atMs: callEndMs });
  const record = draw(a.recordWriting);
  tasks.push(task("write-record", "Operator writes the incident record", "operator", callEndMs, record));
  const recordCompleteMs = callEndMs + record;
  milestones.push({ id: "record-complete", label: "Record complete", atMs: recordCompleteMs });

  return {
    lane: "today", tasks, milestones: sortMilestones(milestones), alarmAtMs: alarmAt, firstUsableInfoMs: incidentUsableAt,
    callEndMs, recordCompleteMs, operatorWorkMs: operatorWork(tasks), lineShownAtMs: {}
  };
};

const simulateAssisted = (script: CallScript, a: AssistedAssumptions, draw: Sampler): LaneResult => {
  const tasks: TimelineTask[] = [];
  const milestones: Milestone[] = [{ id: "answered", label: "Call answered", atMs: 0 }];
  const callEnd = scriptDurationMs(script);
  const foreign = script.needsInterpreter;
  const asr = draw(a.asrFinal);
  const extraction = draw(a.extraction);
  const translation = foreign ? draw(a.translation) : 0;
  const pipeline = asr + translation + extraction;

  let languageKnownAt = 0;
  if (foreign) {
    const languageId = draw(a.languageId);
    const firstEnd = firstCallerLineEnd(script);
    languageKnownAt = firstEnd + asr + languageId;
    tasks.push(task("language-id", "AI identifies the language", "ai", firstEnd, asr + languageId));
    milestones.push({ id: "language-known", label: "Language identified", atMs: languageKnownAt });
  }

  // Once the language is known, each operator question is translated and voiced to the caller, so later answers arrive later.
  const outboundDelays = script.lines
    .filter((line) => foreign && line.speaker === "operator" && lineEndMs(line) >= languageKnownAt
      && line.translations[script.callerLang] !== undefined)
    .map((line) => ({ at: lineEndMs(line), delay: draw(a.outbound) }));
  const shiftBefore = (atMs: number): number =>
    outboundDelays.filter((entry) => entry.at < atMs).reduce((sum, entry) => sum + entry.delay, 0);
  const availableAt = (heardAt: number): number => heardAt + shiftBefore(heardAt) + pipeline;
  const lineShownAtMs: Record<string, number> = Object.fromEntries(script.lines.map((line) => [
    line.id,
    line.speaker === "caller" ? lineEndMs(line) + shiftBefore(lineEndMs(line)) + asr + translation : line.startMs + shiftBefore(line.startMs)
  ]));

  const incidentKnownAt = availableAt(heard(script, ["incident"]));
  tasks.push(task("transcribe-incident", foreign ? "AI transcribes and translates the incident" : "AI transcribes and extracts the incident",
    "ai", incidentKnownAt - pipeline, pipeline));
  const confirm = () => draw(a.confirmFact);
  const incidentConfirm = confirm();
  const incidentConfirmedAt = incidentKnownAt + incidentConfirm;
  tasks.push(task("confirm-incident", "Operator confirms the incident fact", "operator", incidentKnownAt, incidentConfirm));
  milestones.push({ id: "incident-understood", label: "Incident understood", atMs: incidentConfirmedAt });

  const riskFactsKnownAt = availableAt(heard(script, ["consciousness", "breathing"]));
  const risk = draw(a.riskConfirm);
  const riskStart = Math.max(incidentConfirmedAt, riskFactsKnownAt);
  const riskReadyAt = riskStart + risk;
  tasks.push(task("confirm-risk", "AI proposes the urgency class; operator confirms", "operator", riskStart, risk));
  milestones.push({ id: "risk-class-set", label: "Urgency class set", atMs: riskReadyAt });

  const amlConfirm = draw(a.confirmFact);
  const spokenKnownAt = availableAt(heard(script, ["location"]));
  const spokenConfirm = draw(a.confirmFact);
  const amlConfirmedAt = script.amlAtMs + amlConfirm;
  const spokenConfirmedAt = spokenKnownAt + spokenConfirm;
  const positionConfirmedAt = foreign ? spokenConfirmedAt : Math.min(amlConfirmedAt, spokenConfirmedAt);
  const positionStart = positionConfirmedAt - (positionConfirmedAt === amlConfirmedAt && !foreign ? amlConfirm : spokenConfirm);
  tasks.push(task("confirm-position", "Operator confirms the position (AML and spoken address cross-checked)", "operator",
    positionStart, positionConfirmedAt - positionStart));
  milestones.push({ id: "position-confirmed", label: "Position confirmed", atMs: positionConfirmedAt });

  const proposal = draw(a.unitProposal);
  const proposalReadyAt = Math.max(positionConfirmedAt, incidentConfirmedAt) + proposal;
  tasks.push(task("propose-units", "AI proposes eligible units", "ai", Math.max(positionConfirmedAt, incidentConfirmedAt), proposal));
  const approve = draw(a.approveAlarm);
  const approveStart = Math.max(riskReadyAt, proposalReadyAt);
  const alarmAt = approveStart + approve;
  tasks.push(task("approve-alarm", "Operator makes the decision and sends the alarm", "operator", approveStart, approve));
  milestones.push({ id: "alarm-sent", label: "Alarm sent", atMs: alarmAt });

  const callEndMs = Math.max(callEnd, alarmAt);
  milestones.push({ id: "call-ended", label: "Call ends", atMs: callEndMs });
  const review = draw(a.reviewRecord);
  tasks.push(task("review-record", "Operator reviews the AI-drafted record", "operator", callEndMs, review));
  const recordCompleteMs = callEndMs + review;
  milestones.push({ id: "record-complete", label: "Record complete", atMs: recordCompleteMs });

  // A native-language operator understands the caller by listening; the AI changes this only when a translation is needed.
  const firstUsableInfoMs = foreign ? incidentKnownAt : heard(script, ["incident"]);
  return {
    lane: "assisted", tasks, milestones: sortMilestones(milestones), alarmAtMs: alarmAt, firstUsableInfoMs,
    callEndMs, recordCompleteMs, operatorWorkMs: operatorWork(tasks), lineShownAtMs
  };
};

const combine = (script: CallScript, today: LaneResult, assisted: LaneResult): CallModelResult => ({
  scriptId: script.id, today, assisted,
  alarmDeltaMs: assisted.alarmAtMs - today.alarmAtMs,
  operatorWorkDeltaMs: assisted.operatorWorkMs - today.operatorWorkMs
});

/** One deterministic run using the MODE of every assumption (what the playback shows). */
export const simulateCall = (script: CallScript, assumptions: CallAssumptions = defaultAssumptions): CallModelResult =>
  combine(script, simulateToday(script, assumptions.today, reference), simulateAssisted(script, assumptions.assisted, reference));

export interface RangeSummary { p10: number; p50: number; p90: number }

export interface CallRangeSummary {
  draws: number;
  alarmToday: RangeSummary;
  alarmAssisted: RangeSummary;
  /** Negative = the AI lane alarms earlier. */
  alarmDelta: RangeSummary;
  firstUsableInfoToday: RangeSummary;
  firstUsableInfoAssisted: RangeSummary;
  operatorWorkToday: RangeSummary;
  operatorWorkAssisted: RangeSummary;
  operatorWorkDelta: RangeSummary;
  /** Share of draws in which the assisted lane alarms earlier. */
  probabilityEarlier: number;
  samples: { alarmDeltaMs: number[] };
}

const summarise = (values: number[]): RangeSummary => ({
  p10: percentile(values, 10), p50: percentile(values, 50), p90: percentile(values, 90)
});

/** Monte-Carlo over the triangular assumption ranges: the honest range around the reference run. */
export const summariseCall = (
  script: CallScript,
  assumptions: CallAssumptions = defaultAssumptions,
  options: { seed?: number | string; draws?: number } = {}
): CallRangeSummary => {
  const draws = options.draws ?? 1000;
  const rng = createRng(options.seed ?? `call-model:${script.id}`);
  const results = Array.from({ length: draws }, () => {
    const sampler = sampling(rng);
    return combine(script, simulateToday(script, assumptions.today, sampler), simulateAssisted(script, assumptions.assisted, sampler));
  });
  const pick = (read: (result: CallModelResult) => number) => results.map(read);
  const alarmDeltas = pick((result) => result.alarmDeltaMs);
  return {
    draws,
    alarmToday: summarise(pick((result) => result.today.alarmAtMs)),
    alarmAssisted: summarise(pick((result) => result.assisted.alarmAtMs)),
    alarmDelta: summarise(alarmDeltas),
    firstUsableInfoToday: summarise(pick((result) => result.today.firstUsableInfoMs)),
    firstUsableInfoAssisted: summarise(pick((result) => result.assisted.firstUsableInfoMs)),
    operatorWorkToday: summarise(pick((result) => result.today.operatorWorkMs)),
    operatorWorkAssisted: summarise(pick((result) => result.assisted.operatorWorkMs)),
    operatorWorkDelta: summarise(pick((result) => result.operatorWorkDeltaMs)),
    probabilityEarlier: alarmDeltas.filter((value) => value < 0).length / draws,
    samples: { alarmDeltaMs: alarmDeltas }
  };
};

export interface NationalCapacity {
  forwardedPerDay: number;
  secondsSavedPerCall: RangeSummary;
  operatorHoursPerDay: RangeSummary;
  operatorHoursPerYear: RangeSummary;
  fte: RangeSummary;
}

/**
 * Bottom-up capacity: operator seconds returned per call that becomes a task (52% of notifications forward a task,
 * 1.38M a year), times volume. It is a cross-check of the case study's top-down 18 FTE, not an independent proof.
 */
export const nationalCapacity = (
  summary: CallRangeSummary,
  options: { forwardedPerYear?: number; productiveHoursPerFte?: number } = {}
): NationalCapacity => {
  const forwardedPerYear = options.forwardedPerYear ?? actual2025.tasksForwarded;
  const productive = options.productiveHoursPerFte ?? 2000;
  const forwardedPerDay = forwardedPerYear / 365;
  // Operator work saved = -delta; the percentiles of the saving are the mirrored percentiles of the delta.
  const saved: RangeSummary = {
    p10: -summary.operatorWorkDelta.p90 / 1000,
    p50: -summary.operatorWorkDelta.p50 / 1000,
    p90: -summary.operatorWorkDelta.p10 / 1000
  };
  const perDay = (seconds: number) => (seconds * forwardedPerDay) / 3600;
  const hoursPerDay: RangeSummary = { p10: perDay(saved.p10), p50: perDay(saved.p50), p90: perDay(saved.p90) };
  const hoursPerYear: RangeSummary = {
    p10: hoursPerDay.p10 * 365, p50: hoursPerDay.p50 * 365, p90: hoursPerDay.p90 * 365
  };
  return {
    forwardedPerDay,
    secondsSavedPerCall: saved,
    operatorHoursPerDay: hoursPerDay,
    operatorHoursPerYear: hoursPerYear,
    fte: { p10: hoursPerYear.p10 / productive, p50: hoursPerYear.p50 / productive, p90: hoursPerYear.p90 / productive }
  };
};

/** The published A-task EMS alarm-delay median target (seconds): the reference line on the waterfall. */
export const emsAlarmDelayTargetSeconds = targets.alarmDelayMedianSeconds.emsATasks;

/** Published share of notifications that become a forwarded task (H1 2026). */
export const forwardedShare = actualH12026.forwardedAsTaskPercent / 100;

/** Interpreted calls per year (published, 2025): the population the interpreter bridge serves today. */
export const interpretedCallsPerYear = actual2025.interpreted.calls;

/**
 * Every page that quotes a modelled range (hero, evaluation, executive) uses the same seed and number of draws, so a
 * default-assumption number is identical everywhere. Only a user who edits the assumptions sees different numbers.
 */
export const canonicalDraws = 2000;

export const canonicalSummary = (
  script: CallScript,
  assumptions: CallAssumptions = defaultAssumptions,
  draws: number = canonicalDraws
): CallRangeSummary => summariseCall(script, assumptions, { seed: `canonical:${script.id}`, draws });
