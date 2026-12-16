import type { SourceRef } from "../core/provenance.js";
import type { CentreId } from "../capacity/queue-sim.js";

/** The five kinds of rogue caller of the "Rogue flood" lab. */
export const archetypeIds = ["silent-bot", "tarpit-bot", "autodial-storm", "swatting-wave", "ai-voice-hoax"] as const;
export type ArchetypeId = (typeof archetypeIds)[number];

/** Who is calling. The first two are ordinary traffic (the 81 % that belong to 112 and the 19 % that do not); the rest are rogue. */
export const callerKinds = ["genuine", "nuisance", ...archetypeIds] as const;
export type CallerKind = (typeof callerKinds)[number];

/** How well a call can be placed on a map: a handset position (AML), a network position, or nothing usable. */
export const positions = ["handset", "network", "none"] as const;
export type Position = (typeof positions)[number];

/** Where a number comes from. Anything the Agency has not published is `assumed`, shown as a slider and never as a fact. */
export type ParameterStatus = "published" | "assumed";

export interface ParameterNote {
  status: ParameterStatus;
  /** What the value is, in one sentence. */
  meaning: string;
  /** Why this value: the published figure it follows from, or the reasoning behind the assumption. */
  why: string;
  source?: SourceRef;
}

/** A log-normal quantity: mean and coefficient of variation, as in the surge twin. */
export interface Spread {
  mean: number;
  cv: number;
}

export interface GenuineProfile {
  /** Of the callers that belong to 112, the share whose call becomes a task for an authority. */
  needsUnitShare: number;
  /** How long a genuine caller waits before hanging up. */
  patience: Spread;
  redial: {
    /** Probability of dialling again after hanging up, when a unit is needed and otherwise. */
    probabilityUnit: number;
    probabilityOther: number;
    delay: Spread;
    maxRedials: number;
  };
  /** Where genuine calls come from. Must sum to 1. */
  position: Record<Position, number>;
  /** Callers who cannot speak (a stroke, a hiding child, a person in danger): the needle a silent flood hides. */
  silentShare: number;
  /**
   * Share of genuine callers who come from the same origin as a campaign (the same carrier or number range) and so carry its
   * signature. A campaign from a rarely used range shares it with almost nobody; one that borrows a big carrier's numbers
   * shares it with many. It decides how many genuine callers a signature lane delays.
   */
  campaignSignatureShare: number;
}

export interface ArchetypeProfile {
  id: ArchetypeId;
  label: string;
  summary: string;
  /** The published case the archetype stands for. */
  anchor: SourceRef;
  /** Must sum to 1. */
  position: Record<Position, number>;
  /** Operator seconds on an answered call that nobody has flagged. */
  operatorSeconds: Spread;
  /** Operator seconds on a call the detector has flagged as part of a campaign: a person still listens, then releases it. */
  flaggedSeconds: Spread;
  /** Seconds the caller waits before hanging up; null for a call that is never hung up. */
  patienceSeconds: number | null;
  retry: { probability: number; delaySeconds: number; max: number };
  /** Share of the campaign's calls that carry the campaign's signature; the rest evade it (rotating numbers, other carriers). */
  signatureRecall: number;
  /** Share of the calls that name a real, resolvable address and claim an emergency there. */
  claimsAddressShare: number;
}

/** What people and procedures do around the flood. Every value is a hypothesis for the pilot to replace. */
export interface OperationsProfile {
  /** How finely a call's origin is described (carrier, number range, audio fingerprint): more buckets, fewer genuine callers share a signature. */
  signatureBuckets: number;
  detector: { windowSeconds: number; minMatches: number };
  /** A supervisor reads the campaign card and approves a lane. */
  supervisorApprovalSeconds: number;
  /** Without the AI plane: time from noticing the overload to a supervisor declaring a lane. */
  manualDetectionSeconds: number;
  /**
   * The duty manager watches the service level over the last `windowMinutes`: of the calls answered or hung up on, the share
   * that were answered within 30 s, the Agency's own measure, and the calls arriving against what the hour usually brings. The
   * overload is noticed when at least `minFailures` calls were late or lost, the service level stays below `serviceLevelBelow`
   * for `sustainedSeconds`, and the calls come at `arrivalsAbove` times the usual volume or more. It is over when fewer than
   * `calmFailures` calls were late or lost, or the service level is back above `recoveredAbove`. A dip within the usual
   * volume, such as a thin roster at a shift change, is not an overload.
   */
  overload: {
    serviceLevelBelow: number; recoveredAbove: number; sustainedSeconds: number; arrivalsAbove: number;
    windowMinutes: number; minFailures: number; calmFailures: number;
  };
  callIn: { delaySeconds: number; extraShare: number; durationSeconds: number };
  lane: {
    /** Share of service starts the slow lane is guaranteed while the normal lane also has callers waiting. */
    fairShare: number;
    /**
     * A signature lane lapses after this long without a call carrying the signature, and has to be detected and approved again.
     * The located-first lane lapses after the service level has been back to normal (few calls late or lost, or the level above its
     * recovery limit) for this long.
     */
    quietSeconds: number;
  };
  /**
   * The carrier acts after a delay, removes `efficacy` of the calls from the origin, and lifts the block once it has been quiet
   * for `liftAfterQuietSeconds`. Without the detector's evidence the carriers are only asked when one origin has at least
   * `manualMinCalls` calls in the day so far and is plainly the flood.
   */
  throttle: { delayWithEvidenceSeconds: number; delayManualSeconds: number; efficacy: number; liftAfterQuietSeconds: number; manualMinCalls: number };
  /** Chance that an operator releases a flagged call that was in fact a genuine caller who could not speak (automation bias). */
  releaseBias: number;
  /** How long such a released call takes, in seconds. */
  releaseSeconds: number;
  /** Share of unlocated fake emergency claims (`humanJudgementCalls`) that a fatigued operator believes and dispatches on. */
  falseDispatchRate: number;
  /** Share of handling time the assistant removes from genuine calls. Zero here: that is the surge twin's hypothesis, not the flood's. */
  genuineHandlingReduction: number;
}

/** A burst of rogue traffic. */
export interface Wave {
  archetype: ArchetypeId;
  /** Clock hour the wave starts, 0 to 24. */
  startHour: number;
  durationMinutes: number;
  /** New rogue callers per hour across the whole network at full intensity, before any retry. */
  initiationsPerHour: number;
  /** The intensity rises linearly over this long; 0 starts the wave at full strength. */
  rampMinutes: number;
  focusCentre?: CentreId;
  /** Overrides the archetype's share of calls that cannot be placed on a map (0 to 1). */
  noPositionShare?: number;
  /** When true, half of subsequent calls rotate to fresh signature buckets after the campaign's origin is laned or throttled. */
  adaptiveRotation?: boolean;
}

export type DefenceId = "callIn" | "assist" | "signatureLane" | "unlocatableLane" | "throttle";

/** Which measures are in force. A rung of the ladder is one of these sets. */
export type DefenceSet = Readonly<Record<DefenceId, boolean>>;
