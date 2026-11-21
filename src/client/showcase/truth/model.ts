import { createRng } from "../../../shared/ministry/core/rng";
import type { ChannelCondition } from "../../../shared/ministry/truth/channel";
import type { SyntheticCall } from "../../../shared/ministry/truth/corpus";
import { processUtterance, type UtteranceResult } from "../../../shared/ministry/truth/pipeline";
import type { EntityKind, TruthEntity } from "../../../shared/ministry/truth/types";
import { defaultFlagPolicy, type FlagPolicy, type FlaggedEntity } from "../../../shared/ministry/truth/uncertainty";

export interface CallEvaluation {
  utterances: UtteranceResult[];
  totals: {
    /** Entities the caller said. */
    entities: number;
    correct: number;
    wrong: number;
    /** Not extracted: a visible gap. */
    missing: number;
    /** Extracted entities flagged for read-back, including hallucinated ones. */
    flagged: number;
    /** Wrong and not flagged. */
    silent: number;
    /** Wrong and flagged: a read-back can catch them. */
    catchable: number;
  };
}

/** Run the three utterances of one call through the pipeline with a stream that depends on seed, roll and condition. */
export const evaluateCall = (
  call: SyntheticCall, condition: ChannelCondition, seed: number | string, roll: number, policy: FlagPolicy = defaultFlagPolicy
): CallEvaluation => {
  const utterances = call.utterances.map((utterance) => processUtterance({
    utterance, lang: call.lang, condition, policy,
    rng: createRng(`${seed}:break-it:${roll}:${condition.id}:${utterance.id}`)
  }));
  const scored = utterances.flatMap((result) => result.scored);
  const spuriousFlagged = utterances.flatMap((result) => result.spurious).filter((entity) => entity.flag === "needs-readback").length;
  return {
    utterances,
    totals: {
      entities: scored.length,
      correct: scored.filter((entity) => entity.outcome === "correct").length,
      wrong: scored.filter((entity) => entity.outcome === "wrong").length,
      missing: scored.filter((entity) => entity.outcome === "missing").length,
      flagged: scored.filter((entity) => entity.flagged).length + spuriousFlagged,
      silent: scored.filter((entity) => entity.silent).length,
      catchable: scored.filter((entity) => entity.caught).length
    }
  };
};

export type ItemStatus = "correct" | "wrong" | "missing" | "spurious";

/** One line of the entity panel: something the pipeline produced, or a fact it failed to produce. */
export interface EntityItem {
  key: string;
  utteranceId: string;
  kind: EntityKind;
  status: ItemStatus;
  extracted?: FlaggedEntity;
  /** What the caller said; absent for hallucinated entities. */
  truth?: TruthEntity;
  flagged: boolean;
  silent: boolean;
}

export const entityItems = (result: UtteranceResult): EntityItem[] => {
  const id = result.utterance.id;
  const scored = result.scored.map((entity, index): EntityItem => ({
    key: `${id}:truth:${index}`,
    utteranceId: id,
    kind: entity.truth.kind,
    status: entity.outcome,
    extracted: entity.extracted,
    truth: entity.truth,
    flagged: entity.flagged,
    silent: entity.silent
  }));
  const spurious = result.spurious.map((entity, index): EntityItem => ({
    key: `${id}:spurious:${index}`,
    utteranceId: id,
    kind: entity.kind,
    status: "spurious",
    extracted: entity,
    flagged: entity.flag === "needs-readback",
    silent: false
  }));
  return [...scored, ...spurious];
};

/** A read-back is a catch when it replaces a wrong or hallucinated entity with what the caller said. */
export const isCatch = (item: EntityItem): boolean => item.flagged && (item.status === "wrong" || item.status === "spurious");

export interface CallPosition {
  callIndex: number;
  roll: number;
}

/** How many re-rolls of every call the silent-error search tries. */
export const maxSearchRolls = 40;

/** Search forward from the current call and roll for the next evaluation that contains a silent error. */
export const findSilentError = (
  calls: readonly SyntheticCall[], condition: ChannelCondition, seed: number | string, from: CallPosition, maxRolls = maxSearchRolls
): CallPosition | undefined => {
  for (let step = 1; step <= calls.length * maxRolls; step += 1) {
    const position = from.callIndex + step;
    const callIndex = position % calls.length;
    const roll = from.roll + Math.floor(position / calls.length);
    if (evaluateCall(calls[callIndex], condition, seed, roll).totals.silent > 0) return { callIndex, roll };
  }
  return undefined;
};
