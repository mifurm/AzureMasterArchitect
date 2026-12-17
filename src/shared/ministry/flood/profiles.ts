import { actual2025, sources } from "../core/baseline.js";
import type { SourceRef } from "../core/provenance.js";
import {
  archetypeIds,
  positions,
  type ArchetypeId,
  type ArchetypeProfile,
  type GenuineProfile,
  type OperationsProfile,
  type ParameterNote,
  type Position
} from "./types.js";

/**
 * Every assumption of the rogue-flood model in one place, each with its status and its reason.
 *
 * Nothing here is a finding. What the Agency publishes (volumes, the share that does not belong, the share forwarded as a
 * task, the answer times) is used as published. Everything else is an assumption: it is listed on screen with its reason, a
 * control sets the ones that matter most, and the pilot is what would replace it. A rogue caller's behaviour is invented from
 * the pattern of the documented case, never from a measurement of one.
 */

const belongingShare = 1 - actual2025.notBelongingToEmergencyNumber / actual2025.notifications;

export const defaultGenuine: GenuineProfile = {
  // 1,384,720 tasks of 2,652,550 notifications, over the 81 % that belong: about 64 %.
  needsUnitShare: actual2025.tasksForwarded / actual2025.notifications / belongingShare,
  patience: { mean: 75, cv: 0.8 },
  redial: { probabilityUnit: 0.85, probabilityOther: 0.5, delay: { mean: 20, cv: 0.5 }, maxRedials: 3 },
  position: { handset: 0.78, network: 0.18, none: 0.04 },
  silentShare: 0.005,
  campaignSignatureShare: 0.02
};

const anchors = {
  cisa: sources.cisaTdos,
  arizona: sources.arizonaAutodial2016,
  swatting: sources.swattingSurvey2026
} as const satisfies Record<string, SourceRef>;

export const archetypeProfiles: Readonly<Record<ArchetypeId, ArchetypeProfile>> = {
  "silent-bot": {
    id: "silent-bot",
    label: "Silent-call bots",
    summary: "Automated dialers place silent calls from rotating or spoofed numbers. Nobody speaks, so each call still costs a person's time.",
    anchor: anchors.cisa,
    position: { handset: 0, network: 0.03, none: 0.97 },
    operatorSeconds: { mean: 40, cv: 0.3 },
    flaggedSeconds: { mean: 10, cv: 0.3 },
    patienceSeconds: 60,
    retry: { probability: 0.8, delaySeconds: 5, max: 4 },
    signatureRecall: 0.9,
    claimsAddressShare: 0
  },
  "tarpit-bot": {
    id: "tarpit-bot",
    label: "Tarpit bots",
    summary: "The same, but the call is never hung up: it stays in the queue and, once answered, on the seat until a person releases it.",
    anchor: anchors.cisa,
    position: { handset: 0, network: 0.03, none: 0.97 },
    operatorSeconds: { mean: 60, cv: 0.3 },
    flaggedSeconds: { mean: 12, cv: 0.3 },
    patienceSeconds: null,
    retry: { probability: 0, delaySeconds: 0, max: 0 },
    signatureRecall: 0.9,
    claimsAddressShare: 0
  },
  "autodial-storm": {
    id: "autodial-storm",
    label: "Autodial storm",
    summary: "A defect or a malicious link makes many real handsets dial 112 by themselves. They can be placed on a map, and their owners did not mean to call.",
    anchor: anchors.arizona,
    position: { handset: 0.7, network: 0.3, none: 0 },
    operatorSeconds: { mean: 30, cv: 0.4 },
    flaggedSeconds: { mean: 12, cv: 0.3 },
    patienceSeconds: 20,
    retry: { probability: 0.9, delaySeconds: 3, max: 6 },
    signatureRecall: 0.6,
    claimsAddressShare: 0
  },
  "swatting-wave": {
    id: "swatting-wave",
    label: "Swatting wave",
    summary: "Scripted callers report an armed or violent incident at real addresses so that units are sent. The address exists; the handset is somewhere else.",
    anchor: anchors.swatting,
    position: { handset: 0.05, network: 0.25, none: 0.7 },
    operatorSeconds: { mean: 240, cv: 0.5 },
    flaggedSeconds: { mean: 200, cv: 0.5 },
    patienceSeconds: 120,
    retry: { probability: 0, delaySeconds: 0, max: 0 },
    signatureRecall: 0.3,
    claimsAddressShare: 0.85
  },
  "ai-voice-hoax": {
    id: "ai-voice-hoax",
    label: "AI-voice hoax wave",
    summary: "The same at scale, in synthetic voices that sound believable. Nothing in what is said tells it from a real call.",
    anchor: anchors.swatting,
    position: { handset: 0.03, network: 0.12, none: 0.85 },
    operatorSeconds: { mean: 200, cv: 0.5 },
    flaggedSeconds: { mean: 150, cv: 0.5 },
    patienceSeconds: 120,
    retry: { probability: 0.2, delaySeconds: 30, max: 2 },
    signatureRecall: 0.5,
    claimsAddressShare: 0.85
  }
};

export const defaultOperations: OperationsProfile = {
  signatureBuckets: 400,
  detector: { windowSeconds: 300, minMatches: 12 },
  supervisorApprovalSeconds: 120,
  manualDetectionSeconds: 600,
  // The service level is below 70 % for ten minutes with at least 30 calls late or lost, and the calls are coming at one and a half
  // times the usual volume for the hour or more: the 30-second target (95 %) is missed by a wide margin, by a surge and not by a
  // thin roster at a shift change, for long enough that a duty manager acts. Without the volume condition (set to 1) the model's
  // own roster, which trails the demand profile by an hour, trips the rule on 15 of 200 ordinary days, always before ten o'clock,
  // and on 43 of 200 Midsummer-baseline days (docs/rogue-call-flood.md, §5; report.test.ts holds this text to the model), which no
  // duty manager would treat as an overload.
  overload: { serviceLevelBelow: 0.7, recoveredAbove: 0.9, sustainedSeconds: 600, arrivalsAbove: 1.5, windowMinutes: 10, minFailures: 30, calmFailures: 10 },
  callIn: { delaySeconds: 2_700, extraShare: 0.25, durationSeconds: 6 * 3_600 },
  lane: { fairShare: 0.1, quietSeconds: 600 },
  throttle: { delayWithEvidenceSeconds: 3_600, delayManualSeconds: 10_800, efficacy: 0.85, liftAfterQuietSeconds: 3_600, manualMinCalls: 48 },
  releaseBias: 0.1,
  releaseSeconds: 10,
  falseDispatchRate: 0.02,
  genuineHandlingReduction: 0
};

const sum = (shares: Record<Position, number>): number => positions.reduce((total, position) => total + shares[position], 0);

const assertShares = (name: string, shares: Record<Position, number>): void => {
  for (const position of positions) {
    if (!Number.isFinite(shares[position]) || shares[position] < 0) throw new RangeError(`${name}: ${position} share must be >= 0`);
  }
  if (Math.abs(sum(shares) - 1) > 1e-9) throw new RangeError(`${name}: the shares of the positions must sum to 1`);
};

const assertFraction = (name: string, value: number): void => {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new RangeError(`${name} must be between 0 and 1`);
};

const assertPositive = (name: string, value: number): void => {
  if (!Number.isFinite(value) || !(value > 0)) throw new RangeError(`${name} must be > 0`);
};

/** A caller's tries are counted in a byte. */
const MAX_TRIES = 254;

export const assertGenuine = (profile: GenuineProfile): void => {
  assertShares("genuine position", profile.position);
  assertFraction("needsUnitShare", profile.needsUnitShare);
  assertFraction("silentShare", profile.silentShare);
  assertFraction("campaignSignatureShare", profile.campaignSignatureShare);
  assertFraction("redial probabilityUnit", profile.redial.probabilityUnit);
  assertFraction("redial probabilityOther", profile.redial.probabilityOther);
  assertPositive("patience mean", profile.patience.mean);
  assertPositive("patience cv", profile.patience.cv);
  if (!Number.isInteger(profile.redial.maxRedials) || profile.redial.maxRedials < 0 || profile.redial.maxRedials > MAX_TRIES - 1) {
    throw new RangeError(`maxRedials must be a whole number from 0 to ${MAX_TRIES - 1}`);
  }
};

export const assertArchetype = (profile: ArchetypeProfile): void => {
  assertShares(`${profile.id} position`, profile.position);
  assertPositive(`${profile.id} operator seconds`, profile.operatorSeconds.mean);
  assertPositive(`${profile.id} flagged seconds`, profile.flaggedSeconds.mean);
  assertFraction(`${profile.id} signatureRecall`, profile.signatureRecall);
  assertFraction(`${profile.id} claimsAddressShare`, profile.claimsAddressShare);
  assertFraction(`${profile.id} retry probability`, profile.retry.probability);
  if (profile.patienceSeconds !== null) assertPositive(`${profile.id} patience`, profile.patienceSeconds);
  if (!Number.isInteger(profile.retry.max) || profile.retry.max < 0 || profile.retry.max > MAX_TRIES - 1) {
    throw new RangeError(`${profile.id} retry max must be a whole number from 0 to ${MAX_TRIES - 1}`);
  }
};

export const assertOperations = (operations: OperationsProfile): void => {
  if (!Number.isInteger(operations.signatureBuckets) || operations.signatureBuckets < 2) throw new RangeError("signatureBuckets must be a whole number >= 2");
  assertPositive("detector window", operations.detector.windowSeconds);
  if (!Number.isInteger(operations.detector.minMatches) || operations.detector.minMatches < 2) throw new RangeError("detector minMatches must be a whole number >= 2");
  assertFraction("lane fairShare", operations.lane.fairShare);
  // A lane may delay a call and may never starve it: it is guaranteed a share of the calls taken.
  assertPositive("lane fairShare", operations.lane.fairShare);
  assertFraction("throttle efficacy", operations.throttle.efficacy);
  assertFraction("releaseBias", operations.releaseBias);
  assertFraction("falseDispatchRate", operations.falseDispatchRate);
  assertFraction("genuineHandlingReduction", operations.genuineHandlingReduction);
  assertFraction("callIn extraShare", operations.callIn.extraShare);
  assertFraction("overload serviceLevelBelow", operations.overload.serviceLevelBelow);
  assertFraction("overload recoveredAbove", operations.overload.recoveredAbove);
  if (operations.overload.recoveredAbove < operations.overload.serviceLevelBelow) throw new RangeError("overload recoveredAbove must be at least serviceLevelBelow");
  if (!Number.isFinite(operations.overload.arrivalsAbove) || operations.overload.arrivalsAbove < 1) throw new RangeError("overload arrivalsAbove must be at least 1");
  for (const [name, value] of Object.entries({
    windowMinutes: operations.overload.windowMinutes, minFailures: operations.overload.minFailures, calmFailures: operations.overload.calmFailures,
    manualMinCalls: operations.throttle.manualMinCalls
  })) {
    if (!Number.isInteger(value) || value < 1) throw new RangeError(`overload ${name} must be a whole number of at least 1`);
  }
  if (operations.overload.calmFailures > operations.overload.minFailures) throw new RangeError("overload calmFailures must not exceed minFailures");
  if (!Number.isFinite(operations.releaseSeconds) || operations.releaseSeconds < 0) throw new RangeError("releaseSeconds must be >= 0");
  for (const [name, value] of Object.entries({
    approval: operations.supervisorApprovalSeconds, manual: operations.manualDetectionSeconds, callInDelay: operations.callIn.delaySeconds,
    quiet: operations.lane.quietSeconds, overloadSustained: operations.overload.sustainedSeconds, throttleLift: operations.throttle.liftAfterQuietSeconds
  })) {
    if (!Number.isFinite(value) || value < 0) throw new RangeError(`${name} must be >= 0`);
  }
};

for (const id of archetypeIds) assertArchetype(archetypeProfiles[id]);
assertGenuine(defaultGenuine);
assertOperations(defaultOperations);

export interface AssumptionRow {
  group: "Genuine callers" | "Rogue callers" | "People and procedures";
  label: string;
  value: string;
  note: ParameterNote;
  /** The values of the profiles this row describes, as paths from the profiles (`genuine.patience`, `archetypes.silent-bot.retry`, `lane.fairShare`); a path covers everything below it. */
  covers: readonly string[];
  /** Whether a control of the lab sets it; otherwise it is a value in the code that a pilot would replace. */
  slider: boolean;
}

const percent = (share: number): string => `${Math.round(share * 1_000) / 10} %`;
const seconds = (value: number): string => (value >= 3_600 ? `${value / 3_600} h` : value >= 120 ? `${Math.round(value / 60)} min` : `${value} s`);

/**
 * The assumptions as the screen lists them, built from the profiles in force so that a control and its row can never disagree.
 * Every number the profiles hold is covered by a row (a test walks the profiles and checks it), with its status: what is
 * published is marked so, and everything else is an assumption that a pilot would replace. The explanation of an archetype's
 * operator seconds is the same for all five: what a person does on that call.
 */
export const describeAssumptions = (
  genuine: GenuineProfile = defaultGenuine,
  archetypes: Readonly<Record<ArchetypeId, ArchetypeProfile>> = archetypeProfiles,
  operations: OperationsProfile = defaultOperations
): AssumptionRow[] => {
  const rows: AssumptionRow[] = [];
  const add = (group: AssumptionRow["group"], label: string, value: string, note: ParameterNote, covers: readonly string[], slider = false) =>
    rows.push({ group, label, value, note, covers, slider });

  add("Genuine callers", "Share of the calls that belong to 112 and become a task for a unit", percent(genuine.needsUnitShare), {
    status: "published",
    meaning: "The callers who need a unit, counted apart because their delay is a danger.",
    why: "1,384,720 tasks from 2,652,550 notifications in 2025, over the 81 % of notifications that belong to 112.",
    source: sources.accounts2025
  }, ["genuine.needsUnitShare"]);
  add("Genuine callers", "How long a genuine caller waits before hanging up", `${genuine.patience.mean} s (cv ${genuine.patience.cv})`, {
    status: "assumed",
    meaning: "Mean patience, log-normal.",
    why: "Nobody publishes it, and the surge twin has no abandonment at all. 75 s is long enough that almost nobody hangs up on a normal day and short enough to matter in a flood."
  }, ["genuine.patience"]);
  add("Genuine callers", "Dials again after hanging up", `${percent(genuine.redial.probabilityUnit)} when a unit is needed, ${percent(genuine.redial.probabilityOther)} otherwise, after about ${seconds(genuine.redial.delay.mean)}, up to ${genuine.redial.maxRedials} times`, {
    status: "assumed",
    meaning: "A flood multiplies the genuine load, because a person who needs help tries again.",
    why: "After the last try the lab counts the person as not reached by telephone. In life that person might text or ask a neighbour, so this is the cautious reading."
  }, ["genuine.redial"]);
  add("Genuine callers", "Genuine calls with no usable position", percent(genuine.position.none), {
    status: "assumed",
    meaning: `Handset position ${percent(genuine.position.handset)}, network position ${percent(genuine.position.network)}, none ${percent(genuine.position.none)}.`,
    why: "112.fi says that AML is in every phone sold in Europe since March 2022, that in Finland the AML position of a foreign subscription arrives only from Android phones, that the positioning request can be made to phones on the networks of the mobile operators operating in Finland, and that a flat or a floor cannot be located precisely. What share of genuine calls arrives without a usable position has not been published. It decides who a located-first lane delays.",
    source: sources.callerLocation
  }, ["genuine.position"], true);
  add("Genuine callers", "Callers who cannot speak", percent(genuine.silentShare), {
    status: "assumed",
    meaning: "The real person a flood of silent calls hides.",
    why: "No published figure; small and not zero. It is why silence is never treated as safe and why a silent call cannot be released unheard."
  }, ["genuine.silentShare"]);
  add("Genuine callers", "Genuine callers who share the campaign's origin", percent(genuine.campaignSignatureShare), {
    status: "assumed",
    meaning: "The same carrier or number range as the campaign, so the same signature.",
    why: "Nobody publishes how a campaign's origin overlaps with genuine traffic. A campaign from a rarely used range shares it with almost nobody (one in 400 if origins were spread evenly); one that borrows a big carrier's numbers shares it with many. It decides how many genuine callers a signature lane delays."
  }, ["genuine.campaignSignatureShare"], true);

  const operatorWhy: Record<ArchetypeId, string> = {
    "silent-bot": "A person answers, speaks, listens for background sound, repeats once and follows the silent-call routine. Flagged: still listens, then releases.",
    "tarpit-bot": "The recording or the noise runs on until a person decides it is not a person. Flagged: confirms and releases.",
    "autodial-storm": "The owner is asked whether the call was meant. Flagged: the campaign card says what is happening.",
    "swatting-wave": "A person must treat an armed incident as real. A flag adds evidence, many identical calls, that lets a person close it a little sooner (assumed a sixth less), never as soon as a silent call.",
    "ai-voice-hoax": "Nothing in the words tells it from a real call. A flag adds evidence, many identical calls, that lets a person close it somewhat sooner (assumed a quarter less), never as soon as a silent call."
  };
  const positionWhy: Record<ArchetypeId, string> = {
    "silent-bot": "A flood of silent calls from VoIP services, spoofed numbers or compromised exchanges carries no handset position. Assumed, from the sources CISA names for such floods.",
    "tarpit-bot": "The same dialers as the silent calls, so the same position. Assumed.",
    "autodial-storm": "Real handsets: the position arrives. This is the one flood whose calls can be placed. Assumed from the Arizona case, where the calls were real phones.",
    "swatting-wave": "Callers use voice services and spoofed numbers, so most calls arrive without a handset position and some come from a handset elsewhere. Assumed: nobody has published the shares.",
    "ai-voice-hoax": "Synthetic voices are placed through voice services, so most calls arrive without a handset position. Assumed: nobody has published the shares."
  };
  for (const id of archetypeIds) {
    const profile = archetypes[id];
    add("Rogue callers", `${profile.label}: operator seconds per call`, `${profile.operatorSeconds.mean} s, ${profile.flaggedSeconds.mean} s once flagged`, {
      status: "assumed",
      meaning: "What an answered call costs the operator. A control of the lab scales it for every kind of call.",
      why: operatorWhy[id],
      source: profile.anchor
    }, [`archetypes.${id}.operatorSeconds`, `archetypes.${id}.flaggedSeconds`], true);
    add("Rogue callers", `${profile.label}: where the call comes from`, `${percent(profile.signatureRecall)} carry the campaign signature`, {
      status: "assumed",
      meaning: "The rest evade it, with rotating numbers or other carriers.",
      why: "The shape of the documented pattern, not a measurement: a campaign that varies its origin is not found by its origin."
    }, [`archetypes.${id}.signatureRecall`], true);
    add("Rogue callers", `${profile.label}: calls that cannot be placed on a map`, percent(profile.position.none), {
      status: "assumed",
      meaning: `Handset position ${percent(profile.position.handset)}, network position ${percent(profile.position.network)}, none ${percent(profile.position.none)}. A control of the lab replaces it for every attack.`,
      why: positionWhy[id],
      source: sources.callerLocation
    }, [`archetypes.${id}.position`], true);
    add("Rogue callers", `${profile.label}: patience and tries`, `${profile.patienceSeconds === null ? "never hangs up" : `hangs up after ${profile.patienceSeconds} s`}, tries again ${percent(profile.retry.probability)} of the time after ${seconds(profile.retry.delaySeconds)}, up to ${profile.retry.max} times`, {
      status: "assumed",
      meaning: "How long a rogue call stays in the queue, and whether it dials again.",
      why: "Invented from the pattern of the documented case: a tarpit never hangs up, a bot gives up after about a minute and a storm of real handsets keeps dialling."
    }, [`archetypes.${id}.patienceSeconds`, `archetypes.${id}.retry`]);
    add("Rogue callers", `${profile.label}: calls that name a real address`, percent(profile.claimsAddressShare), {
      status: "assumed",
      meaning: profile.claimsAddressShare > 0
        ? "The address exists and the call claims an emergency there: a person has to judge it."
        : "This kind of call does not claim an emergency at an address, so a person has nothing to judge but the call.",
      why: profile.claimsAddressShare > 0
        ? "The point of a swatting call is to send units to an address that exists. The share is an assumption."
        : "The pattern of the documented case: the calls are silent, or the caller says nothing about a place."
    }, [`archetypes.${id}.claimsAddressShare`]);
  }

  add("People and procedures", "Overload noticed", `service level under ${percent(operations.overload.serviceLevelBelow)} for ${seconds(operations.overload.sustainedSeconds)}, with at least ${operations.overload.minFailures} calls late or lost in the last ${operations.overload.windowMinutes} minutes and calls at ${operations.overload.arrivalsAbove} times the usual volume or more; over when fewer than ${operations.overload.calmFailures} are late or lost, or the service level is back above ${percent(operations.overload.recoveredAbove)}`, {
    status: "assumed",
    meaning: "The share of the last minutes' calls that were answered within 30 s, with enough calls late or hung up on, held for this long, while the calls arrive at this multiple of what an ordinary day brings in the same minutes.",
    why: "The Agency's own measure, read the way a duty manager reads a wallboard, with the volume of first calls beside it. Nobody publishes the level at which staff are called in. The volume condition is there because the model's roster, which trails the demand profile by an hour, dips below the level at a shift change on 15 of 200 ordinary days and on 43 of 200 Midsummer-baseline days when the condition is taken away, and a duty manager does not treat that as an overload."
  }, ["overload"]);
  add("People and procedures", "Supervisor approves a lane", seconds(operations.supervisorApprovalSeconds), {
    status: "assumed", meaning: "From the campaign card to a decision.", why: "A person reads, checks and decides; nothing here can be automatic."
  }, ["supervisorApprovalSeconds"], true);
  add("People and procedures", "Overload noticed without the AI plane", seconds(operations.manualDetectionSeconds), {
    status: "assumed", meaning: "From the overload being noticed to a supervisor declaring a lane.", why: "The wallboard shows the service level at once; saying why takes longer."
  }, ["manualDetectionSeconds"]);
  add("People and procedures", "Detector: calls with one signature", `${operations.detector.minMatches} within ${seconds(operations.detector.windowSeconds)}`, {
    status: "assumed",
    meaning: "The campaign is found when this many calls share one of the signatures.",
    why: "Set far above what normal traffic produces: over thirty normal days it never fires (a test). A flood below roughly a hundred calls an hour with one signature is found late or not at all, and a flood spread over many signatures is not found."
  }, ["detector"]);
  add("People and procedures", "How finely a call's origin is described", `${operations.signatureBuckets} buckets`, {
    status: "assumed",
    meaning: "Carrier and number range, folded into this many signatures.",
    why: "More buckets mean fewer genuine callers share a campaign's signature. Real traffic is skewed (one large carrier is one large bucket), which the lab does not model: a pilot has to give every bucket its own baseline."
  }, ["signatureBuckets"]);
  add("People and procedures", "Slow lane guaranteed share of service", percent(operations.lane.fairShare), {
    status: "assumed",
    meaning: "While callers wait in both lanes, this share of the calls taken is from the slow lane.",
    why: "A lane may delay a call and may never drop it. This is the price: raise it and the callers caught in the lane are answered sooner, and the flood takes more of the seats."
  }, ["lane.fairShare"], true);
  add("People and procedures", "A lane lapses", `${seconds(operations.lane.quietSeconds)} after its calls stop`, {
    status: "assumed",
    meaning: "A campaign lane lapses when its signature has been quiet for this long; the located-first lane when the service level has been normal for this long.",
    why: "A person would not leave a lane in place all night. The time is an assumption."
  }, ["lane.quietSeconds"]);
  add("People and procedures", "Surge call-in", `+${percent(operations.callIn.extraShare)} of the seats for ${seconds(operations.callIn.durationSeconds)}, after ${seconds(operations.callIn.delaySeconds)}`, {
    status: "assumed",
    meaning: "Off-duty staff reach the centres. They stay until the next whole-hour roster change after their time is up.",
    why: "Reaching people and travelling takes time; the size is illustrative."
  }, ["callIn"]);
  add("People and procedures", "Carrier throttle", `${percent(operations.throttle.efficacy)} of the campaign removed after ${seconds(operations.throttle.delayWithEvidenceSeconds)} with evidence, ${seconds(operations.throttle.delayManualSeconds)} without (and only when one origin has at least ${operations.throttle.manualMinCalls} calls); lifted ${seconds(operations.throttle.liftAfterQuietSeconds)} after the calls stop`, {
    status: "assumed",
    meaning: "Decided by the carriers and the regulator, outside Northstar.",
    why: "Only the delay and the lifting are modelled; it is a request to a third party, and whether a carrier may block an origin that also carries emergency calls is not examined here. The block also removes the calls of genuine callers on the same origin, and the lab counts them."
  }, ["throttle"]);
  add("People and procedures", "Operator releases a flagged caller who could not speak", `${percent(operations.releaseBias)}, taking ${seconds(operations.releaseSeconds)}`, {
    status: "assumed", meaning: "Automation bias on the one call it is dangerous on.", why: "The repository's own lab on automation bias measures this on a person, not on a population; this is a placeholder to price the risk."
  }, ["releaseBias", "releaseSeconds"]);
  add("People and procedures", "False dispatches from unlocated hoaxes", percent(operations.falseDispatchRate), {
    status: "assumed",
    meaning: "Share of answered unlocated fake emergency claims that an operator believes and dispatches on.",
    why: "Nobody publishes how often a convincing hoax without a handset position fools an operator under flood fatigue; 2 % is an illustrative placeholder for the pilot to measure."
  }, ["falseDispatchRate"]);
  add("People and procedures", "The assistant shortens a genuine call", percent(operations.genuineHandlingReduction), {
    status: "assumed",
    meaning: "The share of a genuine call's handling time that the assistant removes.",
    why: "Zero: the surge twin hypothesises a saving, the flood lab does not, so that no benefit is counted for the assistant on genuine calls and a flood is not made to look better than it is."
  }, ["genuineHandlingReduction"]);
  return rows;
};
