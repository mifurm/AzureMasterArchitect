import type { ChannelToken, ExtractedEntity } from "./types.js";

export type FlagStatus = "ok" | "needs-readback";

export type FlagReason = "low-confidence" | "digit-doubt" | "unaligned" | "implausible";

export interface FlagPolicy {
  /** Any word covered by an entity scoring below this flags the entity. */
  tokenConfidence: number;
  /** Digits are held to a stricter bar: a phone number, age or house number with a digit below this is flagged. */
  digitConfidence: number;
  /** Flag an entity that cannot be tied to recogniser words. */
  flagUnaligned: boolean;
  /** Flag an entity that fails a cheap format check (phone length, address without municipality, impossible age). */
  flagImplausible: boolean;
}

/**
 * The default read-back policy of the design: a human confirms every entity the recogniser or a format check doubts.
 * Digits get a higher threshold than words because a single wrong digit invalidates a callback number or a house number.
 */
export const defaultFlagPolicy: FlagPolicy = {
  tokenConfidence: 0.6,
  digitConfidence: 0.7,
  flagUnaligned: true,
  flagImplausible: true
};

export interface FlaggedEntity extends ExtractedEntity {
  flag: FlagStatus;
  reasons: FlagReason[];
  /** Weakest confidence among the words the entity covers; null when none could be aligned. */
  minConfidence: number | null;
  /** For entities with digits: the digits, counted in reading order across the span, the recogniser doubts. */
  doubtfulDigitIndexes?: number[];
}

export const policySummary = (policy: FlagPolicy): string[] => [
  `Any word of an entity below confidence ${policy.tokenConfidence.toFixed(2)} flags it for read-back.`,
  `Any digit of a phone number, age or house number below ${policy.digitConfidence.toFixed(2)} flags it, and the doubtful digit is marked.`,
  policy.flagUnaligned ? "An entity that cannot be aligned to recogniser words is flagged." : "Entities that cannot be aligned to recogniser words are NOT flagged.",
  policy.flagImplausible
    ? "A format check flags phone numbers that are not Finnish mobile numbers, addresses without municipality and impossible ages."
    : "Format checks are OFF: only recogniser confidence can flag an entity."
];

const digitPattern = /\p{Nd}/gu;

/** Tokens are joined by single spaces to form the transcript, so offsets follow from the lengths. */
const tokenRanges = (tokens: readonly ChannelToken[]): { start: number; end: number }[] => {
  let offset = 0;
  return tokens.map((token) => {
    const range = { start: offset, end: offset + token.text.length };
    offset = range.end + 1;
    return range;
  });
};

/** Decide which extracted entities must be read back to the caller. */
export const flagEntities = (
  entities: readonly ExtractedEntity[], tokens: readonly ChannelToken[], policy: FlagPolicy = defaultFlagPolicy
): FlaggedEntity[] => {
  const ranges = tokenRanges(tokens);
  return entities.map((entity): FlaggedEntity => {
    const covered = ranges.flatMap((range, index) => (range.start < entity.end && range.end > entity.start ? [index] : []));
    const reasons = new Set<FlagReason>();
    const doubtful: number[] = [];
    let digitIndex = 0;
    let hasDigits = false;

    for (const index of covered) {
      const token = tokens[index];
      const digits = token.text.match(digitPattern)?.length ?? 0;
      if (token.confidence < policy.tokenConfidence) reasons.add("low-confidence");
      if (digits > 0 && entity.kind !== "incident") {
        hasDigits = true;
        if (token.confidence < policy.digitConfidence) reasons.add("digit-doubt");
        for (let position = 0; position < digits; position += 1) {
          if ((token.digitConfidence?.[position] ?? token.confidence) < policy.digitConfidence) doubtful.push(digitIndex + position);
        }
        digitIndex += digits;
      }
    }

    if (covered.length === 0 && policy.flagUnaligned) reasons.add("unaligned");
    if (!entity.plausible && policy.flagImplausible) reasons.add("implausible");

    return {
      ...entity,
      flag: reasons.size > 0 ? "needs-readback" : "ok",
      reasons: [...reasons],
      minConfidence: covered.length > 0 ? Math.min(...covered.map((index) => tokens[index].confidence)) : null,
      ...(hasDigits ? { doubtfulDigitIndexes: doubtful } : {})
    };
  });
};
