import type { Rng } from "../core/rng.js";
import {
  assumedChannelRecogniser, type ChannelCondition, type Recognised, type Recogniser
} from "./channel.js";
import type { SyntheticUtterance } from "./corpus.js";
import { extractEntities } from "./extract.js";
import { defaultFlagPolicy, flagEntities, type FlagPolicy, type FlaggedEntity } from "./uncertainty.js";
import { tokenize, wordErrorRate, type WerResult } from "./wer.js";
import type { CorpusLang, TruthEntity } from "./types.js";

export type Outcome = "correct" | "wrong" | "missing";

/** How the pipeline fared on one entity the caller really said. */
export interface ScoredEntity {
  truth: TruthEntity;
  outcome: Outcome;
  /** The matching extracted entity, or (for a wrong outcome) the first entity of the same kind. */
  extracted?: FlaggedEntity;
  flagged: boolean;
  /** Wrong and not flagged: the failure the design must drive to zero. */
  silent: boolean;
  /** Wrong and flagged: a read-back to the caller will catch it. */
  caught: boolean;
}

export interface ScoredUtterance {
  scored: ScoredEntity[];
  /** Extracted entities that correspond to no entity the caller said (hallucinated facts). */
  spurious: FlaggedEntity[];
}

/** Extraction plus flagging: the pipeline stage whose compute time the benchmark measures. */
export const analyse = (recognised: Recognised, lang: CorpusLang, policy: FlagPolicy = defaultFlagPolicy): FlaggedEntity[] =>
  flagEntities(extractEntities(recognised.text, lang), recognised.tokens, policy);

/** Compare extracted entities with the facts the caller said. Missing entities are visible gaps, never silent errors. */
export const scoreEntities = (truth: readonly TruthEntity[], extracted: readonly FlaggedEntity[]): ScoredUtterance => {
  const used = new Set<FlaggedEntity>();
  const scored = truth.map((entity): ScoredEntity => {
    const candidates = extracted.filter((candidate) => candidate.kind === entity.kind && !used.has(candidate));
    const match = candidates.find((candidate) => candidate.value === entity.value);
    const chosen = match ?? candidates[0];
    if (chosen) used.add(chosen);
    const outcome: Outcome = match ? "correct" : chosen ? "wrong" : "missing";
    const flagged = chosen?.flag === "needs-readback";
    return {
      truth: entity,
      outcome,
      ...(chosen ? { extracted: chosen } : {}),
      flagged,
      silent: outcome === "wrong" && !flagged,
      caught: outcome === "wrong" && flagged
    };
  });
  return { scored, spurious: extracted.filter((candidate) => !used.has(candidate)) };
};

export interface UtteranceResult extends ScoredUtterance {
  utterance: SyntheticUtterance;
  recognised: Recognised;
  entities: FlaggedEntity[];
  wer: WerResult;
}

export interface ProcessOptions {
  utterance: SyntheticUtterance;
  lang: CorpusLang;
  condition: ChannelCondition;
  rng: Rng;
  policy?: FlagPolicy;
  recogniser?: Recogniser;
}

/** Run one utterance through recogniser, entity extraction, uncertainty flagging and scoring. */
export const processUtterance = ({
  utterance, lang, condition, rng, policy = defaultFlagPolicy, recogniser = assumedChannelRecogniser
}: ProcessOptions): UtteranceResult => {
  const recognised = recogniser({ utterance, lang, condition, rng });
  const entities = analyse(recognised, lang, policy);
  return {
    utterance,
    recognised,
    entities,
    ...scoreEntities(utterance.entities, entities),
    wer: wordErrorRate(tokenize(utterance.reference), recognised.tokens.map((token) => token.text))
  };
};
