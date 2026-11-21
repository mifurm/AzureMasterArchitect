import { guidelinePassages, type GuidelinePassage } from "./guidelines.js";
import { queryLexicon, type LexiconLanguage } from "./retrieval-lexicon.js";
import { foldLatin } from "./translit.js";

/**
 * BM25 retrieval of the synthetic guideline passages, with multilingual query expansion.
 *
 * 1. The query is folded (lower case, diacritics removed) and split into words.
 * 2. The lexicon (retrieval-lexicon.ts) turns Finnish, Swedish, Ukrainian and Russian words into English concept
 *    terms. Words that the lexicon explained are not also treated as English words.
 * 3. The remaining Latin words are English; those that occur in the passages are used directly.
 * 4. BM25 (Okapi, k1 = 1.5, b = 0.75) scores every passage against the set of query terms. Each term counts once.
 * 5. The result lists the score and the terms that contributed, with where each term came from.
 *
 * Nothing here "understands" the call. A query that none of the lexicon or the passages explain returns no passage.
 */

export const bm25Params = { k1: 1.5, b: 0.75 } as const;

/**
 * Words that describe WHO the patient is rather than WHAT happened ("a child fell into the lake"). They are rare in the
 * passages, so plain BM25 over-rates them and a "child" statement lands on the missing-child passage whatever the
 * problem is. Their BM25 contribution is multiplied by `descriptorWeight`.
 */
export const descriptorWords = ["child", "children", "boy", "girl", "baby", "infant", "kid"] as const;
export const descriptorWeight = 0.25;

const stopWords = new Set([
  "a", "an", "the", "is", "are", "was", "were", "be", "been", "being", "of", "to", "in", "on", "at", "by", "for", "with",
  "and", "or", "but", "if", "it", "its", "he", "she", "they", "them", "his", "her", "their", "we", "us", "our", "you",
  "your", "i", "my", "me", "this", "that", "these", "those", "as", "from", "into", "than", "then", "so", "has", "have",
  "had", "do", "does", "did", "will", "would", "can", "could", "may", "might", "should", "must", "who", "which", "what",
  "when", "where", "while", "there", "here", "also", "any", "all", "some", "up", "out", "off", "over", "under"
]);

/** A minimal English suffix stripper (not Porter): plural, -ing, -ed, a trailing silent e. Applied to passages and queries alike. */
export const stemEnglish = (word: string): string => {
  let stem = word.toLowerCase();
  if (stem.length <= 3) return stem;
  if (stem.endsWith("ies") && stem.length > 4) stem = `${stem.slice(0, -3)}y`;
  else if (stem.endsWith("ing") && stem.length > 5) stem = stem.slice(0, -3);
  else if (stem.endsWith("ed") && stem.length > 5) stem = stem.slice(0, -2);
  else if (stem.endsWith("s") && !stem.endsWith("ss") && stem.length > 3) stem = stem.slice(0, -1);
  if (stem.endsWith("e") && stem.length > 3) stem = stem.slice(0, -1);
  if (/(.)\1$/.test(stem) && stem.length > 4 && !stem.endsWith("ll") && !stem.endsWith("ss")) stem = stem.slice(0, -1);
  return stem;
};

const englishWords = (text: string): string[] => text.toLowerCase().match(/[a-z]+/g) ?? [];

/** English tokens of a passage or of English query text: stop words removed, stemmed. */
export const analyseEnglish = (text: string): string[] =>
  englishWords(text).filter((word) => !stopWords.has(word)).map(stemEnglish);

// --- Index -------------------------------------------------------------------------------------------------------

interface IndexedPassage {
  passage: GuidelinePassage;
  length: number;
  frequencies: Map<string, number>;
}

const indexed: IndexedPassage[] = guidelinePassages.map((passage) => {
  // The title counts twice: it is the most telling line of a passage.
  const terms = analyseEnglish(`${passage.title} ${passage.title} ${passage.text}`);
  const frequencies = new Map<string, number>();
  for (const term of terms) frequencies.set(term, (frequencies.get(term) ?? 0) + 1);
  return { passage, length: terms.length, frequencies };
});

const averageLength = indexed.reduce((sum, item) => sum + item.length, 0) / indexed.length;
const documentFrequency = new Map<string, number>();
for (const item of indexed) for (const term of item.frequencies.keys()) documentFrequency.set(term, (documentFrequency.get(term) ?? 0) + 1);

const inverseDocumentFrequency = (term: string): number => {
  const df = documentFrequency.get(term) ?? 0;
  return Math.log(1 + (indexed.length - df + 0.5) / (df + 0.5));
};

export const vocabularySize = documentFrequency.size;
export const passageCount = indexed.length;

const descriptorTerms = new Set<string>(descriptorWords.map(stemEnglish));

// --- Lexicon -----------------------------------------------------------------------------------------------------

/** Lower case, diacritics removed, apostrophes dropped, split into letter/digit words. */
export const foldWords = (text: string): string[] =>
  foldLatin(text.replace(/['’ʼ`]/g, "")).match(/[\p{L}\p{N}]+/gu) ?? [];

interface CompiledEntry {
  language: LexiconLanguage;
  trigger: string;
  words: { value: string; prefix: boolean }[];
  english: string;
}

const compiledLexicon: CompiledEntry[] = (Object.entries(queryLexicon) as [LexiconLanguage, (typeof queryLexicon)[LexiconLanguage]][])
  .flatMap(([language, entries]) => entries.map(([trigger, english]): CompiledEntry => ({
    language,
    trigger,
    english,
    words: trigger.split(" ").map((word) => {
      const prefix = word.endsWith("*");
      return { value: foldWords(prefix ? word.slice(0, -1) : word).join(""), prefix };
    })
  })));

export const lexiconSize = (): Record<LexiconLanguage, number> =>
  Object.fromEntries((Object.keys(queryLexicon) as LexiconLanguage[]).map((language) => [language, queryLexicon[language].length])) as Record<LexiconLanguage, number>;

export interface LexiconHit {
  language: LexiconLanguage;
  trigger: string;
  /** The words of the query that matched, as written. */
  heard: string;
  english: string;
}

export interface TermSource {
  kind: "query" | "lexicon";
  /** The query words the term came from. */
  from: string;
  language?: LexiconLanguage;
  trigger?: string;
}

export interface QueryTerm {
  /** Stemmed term, as indexed. */
  term: string;
  /** The English word as written in the lexicon or the query. */
  display: string;
  sources: TermSource[];
}

export interface MatchedTerm {
  term: string;
  display: string;
  tf: number;
  /** Share of the passage score this term produced. */
  contribution: number;
  sources: TermSource[];
}

export interface RetrievedPassage {
  rank: number;
  passage: GuidelinePassage;
  score: number;
  matched: MatchedTerm[];
}

export interface RetrievalResult {
  query: string;
  expansions: LexiconHit[];
  terms: QueryTerm[];
  hits: RetrievedPassage[];
}

const matchesWord = (queryWord: string, entry: { value: string; prefix: boolean }): boolean =>
  entry.prefix ? queryWord.startsWith(entry.value) : queryWord === entry.value;

/** Retrieve the best passages for a caller statement in any of the supported languages. */
export const retrieveDetailed = (query: string, k = 3): RetrievalResult => {
  const words = foldWords(query);
  const covered = new Set<number>();
  const expansions: LexiconHit[] = [];
  const terms = new Map<string, QueryTerm>();

  const addTerm = (english: string, source: TermSource) => {
    for (const word of englishWords(english)) {
      if (stopWords.has(word)) continue;
      const term = stemEnglish(word);
      const known = terms.get(term);
      if (known) {
        if (!known.sources.some((item) => item.kind === source.kind && item.from === source.from && item.trigger === source.trigger)) known.sources.push(source);
      } else {
        terms.set(term, { term, display: word, sources: [source] });
      }
    }
  };

  for (const entry of compiledLexicon) {
    for (let start = 0; start + entry.words.length <= words.length; start += 1) {
      if (!entry.words.every((word, offset) => matchesWord(words[start + offset], word))) continue;
      const heard = words.slice(start, start + entry.words.length).join(" ");
      for (let offset = 0; offset < entry.words.length; offset += 1) covered.add(start + offset);
      expansions.push({ language: entry.language, trigger: entry.trigger, heard, english: entry.english });
      addTerm(entry.english, { kind: "lexicon", from: heard, language: entry.language, trigger: entry.trigger });
    }
  }
  words.forEach((word, index) => {
    if (covered.has(index) || !/^[a-z]+$/.test(word) || stopWords.has(word)) return;
    const term = stemEnglish(word);
    if (documentFrequency.has(term)) addTerm(word, { kind: "query", from: word });
  });

  const queryTerms = [...terms.values()].filter((item) => documentFrequency.has(item.term));
  const scored = indexed.map((item): RetrievedPassage => {
    const matched: MatchedTerm[] = [];
    let score = 0;
    for (const queryTerm of queryTerms) {
      const tf = item.frequencies.get(queryTerm.term) ?? 0;
      if (!tf) continue;
      const norm = 1 - bm25Params.b + bm25Params.b * (item.length / averageLength);
      const contribution = (descriptorTerms.has(queryTerm.term) ? descriptorWeight : 1)
        * inverseDocumentFrequency(queryTerm.term) * ((tf * (bm25Params.k1 + 1)) / (tf + bm25Params.k1 * norm));
      score += contribution;
      matched.push({ term: queryTerm.term, display: queryTerm.display, tf, contribution, sources: queryTerm.sources });
    }
    matched.sort((a, b) => b.contribution - a.contribution);
    return { rank: 0, passage: item.passage, score, matched };
  });
  const hits = scored
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.passage.id.localeCompare(b.passage.id, "en", { numeric: true }))
    .slice(0, k)
    .map((item, index) => ({ ...item, rank: index + 1 }));
  return { query, expansions, terms: [...terms.values()], hits };
};

export const retrieve = (query: string, k = 3): RetrievedPassage[] => retrieveDetailed(query, k).hits;
