const wordsOf = (text: string): string[] =>
  text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").filter(Boolean);

const editDistance = (a: readonly string[], b: readonly string[]): number => {
  let previous = Array.from({ length: b.length + 1 }, (_unused, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) {
      row[j] = Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previous = row;
  }
  return previous[b.length];
};

/**
 * How much of a line's words a recogniser wrote down, in order, from 0 to 1 (one minus the word error rate).
 * Case and punctuation do not count. Words it added count against it like words it dropped.
 */
export const agreementOf = (reference: string, heard: string): number => {
  const expected = wordsOf(reference);
  const written = wordsOf(heard);
  if (!expected.length) return written.length ? 0 : 1;
  return Math.max(0, 1 - editDistance(expected, written) / expected.length);
};
