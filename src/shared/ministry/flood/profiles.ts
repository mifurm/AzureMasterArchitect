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
 * task, the answer times, positioning in under 10 s) is used as published. Everything else is an assumption: it is a slider
 * in the lab, it is listed on screen, and the pilot is what would replace it. A rogue caller's behaviour is invented from the
 * pattern of the documented case, never from a measurement of one.
 */

const belongingShare = 1 - actual2025.notBelongingToEmergencyNumber / actual2025.notifications;

export const defaultGenuine: GenuineProfile = {
  // 1,384,720 tasks of 2,652,550 notifications, over the 81 % that belong: about 64 %.
  needsUnitShare: actual2025.tasksForwarded / actual2025.notifications / belongingShare,
  patience: { mean: 75, cv: 0.8 },
  redial: { probabilityUnit: 0.85, probabilityOther: 0.5, delay: { mean: 20, cv: 0.5 }, maxRedials: 3 },
  position: { handset: 0.78, network: 0.18, none: 0.04 },
  silentShare: 0.005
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
  overload: { waitSeconds: 30, sustainedSeconds: 180 },
  callIn: { delaySeconds: 2_700, extraShare: 0.25, durationSeconds: 6 * 3_600 },
  lane: { fairShare: 0.1, quietSeconds: 600 },
  throttle: { delayWithEvidenceSeconds: 3_600, delayManualSeconds: 10_800, efficacy: 0.85 },
  releaseBias: 0.1,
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

export const assertGenuine = (profile: GenuineProfile): void => {
  assertShares("genuine position", profile.position);
  assertFraction("needsUnitShare", profile.needsUnitShare);
  assertFraction("silentShare", profile.silentShare);
  assertFraction("redial probabilityUnit", profile.redial.probabilityUnit);
  assertFraction("redial probabilityOther", profile.redial.probabilityOther);
  assertPositive("patience mean", profile.patience.mean);
  assertPositive("patience cv", profile.patience.cv);
  if (!Number.isInteger(profile.redial.maxRedials) || profile.redial.maxRedials < 0) throw new RangeError("maxRedials must be a whole number >= 0");
};

export const assertArchetype = (profile: ArchetypeProfile): void => {
  assertShares(`${profile.id} position`, profile.position);
  assertPositive(`${profile.id} operator seconds`, profile.operatorSeconds.mean);
  assertPositive(`${profile.id} flagged seconds`, profile.flaggedSeconds.mean);
  assertFraction(`${profile.id} signatureRecall`, profile.signatureRecall);
  assertFraction(`${profile.id} claimsAddressShare`, profile.claimsAddressShare);
  assertFraction(`${profile.id} retry probability`, profile.retry.probability);
  if (profile.patienceSeconds !== null) assertPositive(`${profile.id} patience`, profile.patienceSeconds);
  if (!Number.isInteger(profile.retry.max) || profile.retry.max < 0) throw new RangeError(`${profile.id} retry max must be a whole number >= 0`);
};

export const assertOperations = (operations: OperationsProfile): void => {
  if (!Number.isInteger(operations.signatureBuckets) || operations.signatureBuckets < 2) throw new RangeError("signatureBuckets must be a whole number >= 2");
  assertPositive("detector window", operations.detector.windowSeconds);
  if (!Number.isInteger(operations.detector.minMatches) || operations.detector.minMatches < 2) throw new RangeError("detector minMatches must be a whole number >= 2");
  assertFraction("lane fairShare", operations.lane.fairShare);
  assertFraction("throttle efficacy", operations.throttle.efficacy);
  assertFraction("releaseBias", operations.releaseBias);
  assertFraction("genuineHandlingReduction", operations.genuineHandlingReduction);
  assertFraction("callIn extraShare", operations.callIn.extraShare);
  for (const [name, value] of Object.entries({
    approval: operations.supervisorApprovalSeconds, manual: operations.manualDetectionSeconds, callInDelay: operations.callIn.delaySeconds,
    quiet: operations.lane.quietSeconds, overloadWait: operations.overload.waitSeconds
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
}

const percent = (share: number): string => `${Math.round(share * 1_000) / 10} %`;
const seconds = (value: number): string => (value >= 3_600 ? `${value / 3_600} h` : value >= 120 ? `${Math.round(value / 60)} min` : `${value} s`);

/**
 * The assumptions as the screen lists them, built from the profiles in force so that a slider and its row can never disagree.
 * The explanation of an archetype's operator seconds is the same for all five: what a person does on that call.
 */
export const describeAssumptions = (
  genuine: GenuineProfile = defaultGenuine,
  archetypes: Readonly<Record<ArchetypeId, ArchetypeProfile>> = archetypeProfiles,
  operations: OperationsProfile = defaultOperations
): AssumptionRow[] => {
  const rows: AssumptionRow[] = [];
  const add = (group: AssumptionRow["group"], label: string, value: string, note: ParameterNote) => rows.push({ group, label, value, note });

  add("Genuine callers", "Share of the calls that belong to 112 and become a task for a unit", percent(genuine.needsUnitShare), {
    status: "published",
    meaning: "The callers whose delay is a danger, counted apart as genuine emergencies.",
    why: "1,384,720 tasks from 2,652,550 notifications in 2025, over the 81 % of notifications that belong to 112.",
    source: sources.accounts2025
  });
  add("Genuine callers", "How long a genuine caller waits before hanging up", `${genuine.patience.mean} s (cv ${genuine.patience.cv})`, {
    status: "assumed",
    meaning: "Mean patience, log-normal.",
    why: "Nobody publishes it, and the surge twin has no abandonment at all. 75 s is long enough that almost nobody hangs up on a normal day (98 % are answered within 30 s) and short enough to matter in a flood."
  });
  add("Genuine callers", "Dials again after hanging up", `${percent(genuine.redial.probabilityUnit)} when a unit is needed, ${percent(genuine.redial.probabilityOther)} otherwise, up to ${genuine.redial.maxRedials} times`, {
    status: "assumed",
    meaning: "A flood multiplies the genuine load, because a person who needs help tries again.",
    why: "After the last try the lab counts the person as not reached by telephone. In life that person might text or ask a neighbour, so this is the cautious reading."
  });
  add("Genuine callers", "Genuine calls with no usable position", percent(genuine.position.none), {
    status: "assumed",
    meaning: `Handset position ${percent(genuine.position.handset)}, network position ${percent(genuine.position.network)}, none ${percent(genuine.position.none)}.`,
    why: "AML is in every phone sold in Europe since March 2022 and the positioning request is answered in under 10 s, but a VoIP call, a foreign subscription on a phone that is not Android and a non-subscriber phone arrive without one, and the share of genuine calls that does is not published. It decides what a located-first rule costs.",
    source: sources.callerLocation
  });
  add("Genuine callers", "Callers who cannot speak", percent(genuine.silentShare), {
    status: "assumed",
    meaning: "The real person a flood of silent calls hides.",
    why: "No published figure; small and not zero. It is why silence is never treated as safe and why a silent call cannot be released unheard."
  });

  const operatorWhy: Record<ArchetypeId, string> = {
    "silent-bot": "A person answers, speaks, listens for background sound, repeats once and follows the silent-call routine. Flagged: still listens, then releases.",
    "tarpit-bot": "The recording or the noise runs on until a person decides it is not a person. Flagged: confirms and releases.",
    "autodial-storm": "The owner is asked whether the call was meant. Flagged: the campaign card says what is happening.",
    "swatting-wave": "A person must treat an armed incident as real. A flag adds evidence but cannot shorten the call, because the call may be genuine.",
    "ai-voice-hoax": "Nothing in the words tells it from a real call. A flag adds evidence but cannot shorten the call."
  };
  for (const id of archetypeIds) {
    const profile = archetypes[id];
    add("Rogue callers", `${profile.label}: operator seconds per call`, `${profile.operatorSeconds.mean} s, ${profile.flaggedSeconds.mean} s once flagged`, {
      status: "assumed", meaning: "What an answered call costs the operator.", why: operatorWhy[id], source: profile.anchor
    });
    add("Rogue callers", `${profile.label}: where the call comes from`, `${percent(profile.signatureRecall)} carry the campaign signature`, {
      status: "assumed",
      meaning: "The rest evade it, with rotating numbers or other carriers.",
      why: "The shape of the documented pattern, not a measurement: a campaign that varies its origin is not found by its origin."
    });
  }

  add("People and procedures", "Supervisor approves a lane", seconds(operations.supervisorApprovalSeconds), {
    status: "assumed", meaning: "From the campaign card to a decision.", why: "A person reads, checks and decides; nothing here can be automatic."
  });
  add("People and procedures", "Overload noticed without the AI plane", seconds(operations.manualDetectionSeconds), {
    status: "assumed", meaning: "From the first long waits to a supervisor declaring a lane.", why: "The wallboard shows long waits at once; saying why takes longer."
  });
  add("People and procedures", "Detector: calls with one signature", `${operations.detector.minMatches} within ${seconds(operations.detector.windowSeconds)}`, {
    status: "assumed",
    meaning: "The campaign is found when this many calls share one of the signatures.",
    why: "Set far above what normal traffic produces: over thirty normal days it never fires (a test). A flood below roughly a hundred calls an hour with one signature is found late or not at all, and a flood spread over many signatures is not found."
  });
  add("People and procedures", "Slow lane guaranteed share of service", percent(operations.lane.fairShare), {
    status: "assumed",
    meaning: "While callers wait in both lanes, this share of the calls taken is from the slow lane.",
    why: "A lane may delay a call and may never drop it. This is the price: raise it and the callers caught in the lane are answered sooner, and the flood takes more of the seats."
  });
  add("People and procedures", "Surge call-in", `+${percent(operations.callIn.extraShare)} of the seats after ${seconds(operations.callIn.delaySeconds)}`, {
    status: "assumed", meaning: "Off-duty staff reach the centres.", why: "Reaching people and travelling takes time; the size is illustrative."
  });
  add("People and procedures", "Carrier throttle", `${percent(operations.throttle.efficacy)} of the campaign removed after ${seconds(operations.throttle.delayWithEvidenceSeconds)} with evidence, ${seconds(operations.throttle.delayManualSeconds)} without`, {
    status: "assumed", meaning: "Decided by the carriers and the regulator, outside Northstar.", why: "Only the delay is modelled; it is a request to a third party."
  });
  add("People and procedures", "Operator releases a flagged caller who could not speak", percent(operations.releaseBias), {
    status: "assumed", meaning: "Automation bias on the one call it is dangerous on.", why: "The repository's own lab on automation bias measures this on a person, not on a population; this is a placeholder to price the risk."
  });
  return rows;
};
