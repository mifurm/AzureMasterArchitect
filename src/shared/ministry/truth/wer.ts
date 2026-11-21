export type EditOp = "match" | "sub" | "del" | "ins";

export interface AlignedWord {
  op: EditOp;
  ref?: string;
  hyp?: string;
  refIndex?: number;
  hypIndex?: number;
}

export interface WerResult {
  /** (substitutions + deletions + insertions) / refWords. An empty reference scores 1 if anything was hypothesised, else 0. */
  wer: number;
  substitutions: number;
  deletions: number;
  insertions: number;
  refWords: number;
  hypWords: number;
}

export interface CerResult {
  cer: number;
  distance: number;
  refChars: number;
}

export interface TextToken {
  /** Lower-cased token. */
  text: string;
  /** Offsets of the token in the original string. */
  start: number;
  end: number;
}

/** Words are runs of letters, marks and digits; a '+' is kept in front of digits and apostrophes inside words. */
const wordPattern = /(?:\+(?=\p{N}))?[\p{L}\p{M}\p{N}]+(?:['’ʼ][\p{L}\p{M}\p{N}]+)*/gu;

export const tokenizeWithOffsets = (text: string): TextToken[] =>
  Array.from(text.matchAll(wordPattern), (match) => ({
    text: match[0].toLowerCase(),
    start: match.index,
    end: match.index + match[0].length
  }));

/** Unicode-aware tokenisation used for scoring: lower-case, punctuation stripped, digits and '+' kept. */
export const tokenize = (text: string): string[] => tokenizeWithOffsets(text).map((token) => token.text);

type Words = string | readonly string[];

const asTokens = (words: Words): readonly string[] => (typeof words === "string" ? tokenize(words) : words);

/** Levenshtein alignment of two word sequences. Ties prefer match/substitution, then deletion, then insertion. */
export const alignWords = (ref: Words, hyp: Words): AlignedWord[] => {
  const reference = asTokens(ref);
  const hypothesis = asTokens(hyp);
  const columns = hypothesis.length + 1;
  const cost = new Uint32Array((reference.length + 1) * columns);
  for (let i = 1; i <= reference.length; i += 1) cost[i * columns] = i;
  for (let j = 1; j <= hypothesis.length; j += 1) cost[j] = j;
  for (let i = 1; i <= reference.length; i += 1) {
    for (let j = 1; j <= hypothesis.length; j += 1) {
      const diagonal = cost[(i - 1) * columns + j - 1] + (reference[i - 1] === hypothesis[j - 1] ? 0 : 1);
      const deletion = cost[(i - 1) * columns + j] + 1;
      const insertion = cost[i * columns + j - 1] + 1;
      cost[i * columns + j] = Math.min(diagonal, deletion, insertion);
    }
  }

  const aligned: AlignedWord[] = [];
  let i = reference.length;
  let j = hypothesis.length;
  while (i > 0 || j > 0) {
    const here = cost[i * columns + j];
    if (i > 0 && j > 0) {
      const same = reference[i - 1] === hypothesis[j - 1];
      if (here === cost[(i - 1) * columns + j - 1] + (same ? 0 : 1)) {
        aligned.push({
          op: same ? "match" : "sub",
          ref: reference[i - 1], hyp: hypothesis[j - 1], refIndex: i - 1, hypIndex: j - 1
        });
        i -= 1;
        j -= 1;
        continue;
      }
    }
    if (i > 0 && here === cost[(i - 1) * columns + j] + 1) {
      aligned.push({ op: "del", ref: reference[i - 1], refIndex: i - 1 });
      i -= 1;
    } else {
      aligned.push({ op: "ins", hyp: hypothesis[j - 1], hypIndex: j - 1 });
      j -= 1;
    }
  }
  return aligned.reverse();
};

export const wordErrorRate = (ref: Words, hyp: Words): WerResult => {
  const reference = asTokens(ref);
  const hypothesis = asTokens(hyp);
  let substitutions = 0;
  let deletions = 0;
  let insertions = 0;
  for (const word of alignWords(reference, hypothesis)) {
    if (word.op === "sub") substitutions += 1;
    else if (word.op === "del") deletions += 1;
    else if (word.op === "ins") insertions += 1;
  }
  const errors = substitutions + deletions + insertions;
  const wer = reference.length > 0 ? errors / reference.length : errors > 0 ? 1 : 0;
  return { wer, substitutions, deletions, insertions, refWords: reference.length, hypWords: hypothesis.length };
};

/** Character error rate over the normalised (tokenised, single-spaced) text, counting Unicode code points. */
export const characterErrorRate = (ref: string, hyp: string): CerResult => {
  const reference = Array.from(tokenize(ref).join(" "));
  const hypothesis = Array.from(tokenize(hyp).join(" "));
  let previous = Array.from({ length: hypothesis.length + 1 }, (_unused, index) => index);
  for (let i = 1; i <= reference.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= hypothesis.length; j += 1) {
      current.push(Math.min(
        previous[j - 1] + (reference[i - 1] === hypothesis[j - 1] ? 0 : 1),
        previous[j] + 1,
        current[j - 1] + 1
      ));
    }
    previous = current;
  }
  const distance = previous[hypothesis.length];
  const cer = reference.length > 0 ? distance / reference.length : distance > 0 ? 1 : 0;
  return { cer, distance, refChars: reference.length };
};
