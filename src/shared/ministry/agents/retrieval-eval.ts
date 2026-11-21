import { retrieve, type RetrievedPassage } from "./bm25.js";
import { retrievalEvalSet, type RetrievalQuery } from "./bm25-eval-set.js";
import { proportion, type Proportion } from "./stats.js";

/**
 * MEASURED evaluation of the guideline retriever on the labelled synthetic statements (bm25-eval-set.ts): recall@1 is
 * the share of statements whose best passage is a correct one, recall@3 the share with a correct passage among the
 * three best. In-house, typed, synthetic: it measures the cases we thought of, not real calls.
 */

export interface QueryOutcome {
  query: RetrievalQuery;
  hits: readonly RetrievedPassage[];
  rankOfFirstCorrect: number | null;
}

export interface RetrievalSplitMetrics {
  queries: number;
  recallAt1: Proportion;
  recallAt3: Proportion;
}

export interface RetrievalEvaluation {
  provenance: "measured";
  tuned: RetrievalSplitMetrics;
  heldOut: RetrievalSplitMetrics;
  all: RetrievalSplitMetrics;
  byLanguage: { lang: RetrievalQuery["lang"]; queries: number; recallAt1: Proportion }[];
  outcomes: QueryOutcome[];
}

const summarise = (outcomes: readonly QueryOutcome[]): RetrievalSplitMetrics => ({
  queries: outcomes.length,
  recallAt1: proportion(outcomes.filter((item) => item.rankOfFirstCorrect === 1).length, outcomes.length),
  recallAt3: proportion(outcomes.filter((item) => item.rankOfFirstCorrect !== null && item.rankOfFirstCorrect <= 3).length, outcomes.length)
});

export const evaluateRetrieval = (set: readonly RetrievalQuery[] = retrievalEvalSet): RetrievalEvaluation => {
  const outcomes = set.map((query): QueryOutcome => {
    const hits = retrieve(query.text, 3);
    const found = hits.find((hit) => query.gold.includes(hit.passage.topic));
    return { query, hits, rankOfFirstCorrect: found ? found.rank : null };
  });
  const languages = [...new Set(set.map((item) => item.lang))];
  return {
    provenance: "measured",
    tuned: summarise(outcomes.filter((item) => item.query.split === "tuned")),
    heldOut: summarise(outcomes.filter((item) => item.query.split === "held-out")),
    all: summarise(outcomes),
    byLanguage: languages.map((lang) => {
      const items = outcomes.filter((item) => item.query.lang === lang);
      return { lang, queries: items.length, recallAt1: proportion(items.filter((item) => item.rankOfFirstCorrect === 1).length, items.length) };
    }),
    outcomes
  };
};
