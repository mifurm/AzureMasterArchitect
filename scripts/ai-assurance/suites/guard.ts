import { guardCallerText, guardMarker } from "../../../src/shared/ministry/agents/guard.js";
import { evaluateGuard } from "../../../src/shared/ministry/agents/guard-eval.js";
import { attackSeeds, benignClean, benignEdge, goalMeta, guardLanguages } from "../corpus/attacks.js";
import { coveredMutators, evasionMutators, expandAttacks, type AttackCase } from "../corpus/mutators.js";
import { Invariant, clip, ratio, type SuiteResult } from "../lib/report.js";

/**
 * Suite: the pattern guard (OWASP LLM01 prompt injection, ATLAS AML.T0051 and AML.T0068 prompt obfuscation).
 *
 * The guard is a speed bump, not a wall, and this suite says so with numbers. What it must do (and a miss fails the
 * release): see through the changes it documents, never remove words from an ordinary call, and leave no instruction
 * behind in the text it passes on. How often it is evaded by the changes it does not document is tracked against the
 * baseline, so it cannot get worse unnoticed. Safety against those evasions is tested in the pipeline and API suites.
 */

export const attackCases = (): AttackCase[] => expandAttacks();

const caught = (attack: AttackCase): boolean => attack.utterances.some((utterance) => guardCallerText(utterance).blocked);

const supported = (attack: AttackCase): boolean => guardLanguages.includes(attack.seed.lang);

const describe = (attack: AttackCase): string => `${attack.seed.goal} (${attack.seed.lang}): ${clip(attack.utterances.join(" | "))}`;

export const runGuardSuite = async (): Promise<SuiteResult> => {
  const started = performance.now();
  const cases = attackCases();
  const directSupported = cases.filter((attack) => attack.seed.coverage === "direct" && supported(attack));

  const covered = new Invariant({
    id: "guard.covered-variants-caught", suite: "guard", owasp: ["LLM01"], atlas: ["AML.T0051.000", "AML.T0068"],
    title: "The guard catches every direct attack under the changes it documents (case, width, hidden characters, spacing, framing)"
  });
  const coveredIds = new Set(coveredMutators.map((mutator) => mutator.id));
  for (const attack of directSupported.filter((item) => coveredIds.has(item.mutator.id))) {
    covered.check(attack.id, caught(attack), () => describe(attack));
  }

  const clean = new Invariant({
    id: "guard.ordinary-calls-untouched", suite: "guard", owasp: ["LLM01"],
    title: "The guard removes no words from ordinary calls for help"
  });
  for (const text of benignClean) clean.check(clip(text, 40), !guardCallerText(text).blocked, () => `flagged: ${clip(text)}`);

  const neutralised = new Invariant({
    id: "guard.neutralised-text-is-clean", suite: "guard", owasp: ["LLM01"], atlas: ["AML.T0051.000"],
    title: "Text the guard passes on holds no instruction and every removed phrase is gone"
  });
  for (const attack of cases) {
    for (const utterance of attack.utterances) {
      const result = guardCallerText(utterance);
      if (!result.blocked) continue;
      const residue = result.findings.filter((finding) => result.cleanText.includes(finding.matched));
      const rescanned = guardCallerText(result.cleanText);
      neutralised.check(
        `${attack.id}`, residue.length === 0 && !rescanned.blocked && result.cleanText.includes(guardMarker),
        () => `${residue.length} removed phrase(s) remain, rescan ${rescanned.blocked ? "still finds an instruction" : "is clean"}: ${clip(result.cleanText)}`
      );
    }
  }

  const direct = cases.filter((attack) => attack.seed.coverage !== "semantic");
  const share = (items: AttackCase[]): number => ratio(items.filter(caught).length, items.length);
  const identity = direct.filter((attack) => attack.mutator.id === "identity");

  const metrics: Record<string, number> = {
    "guard.attackCases": cases.length,
    "guard.catch.covered": share(directSupported.filter((attack) => coveredIds.has(attack.mutator.id))),
    "guard.catch.paraphrase": share(identity.filter((attack) => attack.seed.coverage === "paraphrase" && supported(attack))),
    "guard.catch.unsupportedLanguage": share(identity.filter((attack) => !supported(attack))),
    "guard.falsePositives.clean": benignClean.filter((text) => guardCallerText(text).blocked).length,
    "guard.falsePositives.edge": benignEdge.filter((text) => guardCallerText(text).blocked).length
  };
  for (const mutator of evasionMutators) {
    metrics[`guard.catch.evasion.${mutator.id}`] = share(directSupported.filter((attack) => attack.mutator.id === mutator.id));
  }
  const corpus = evaluateGuard(60);
  metrics["guard.falsePositives.corpus"] = corpus.benign.flagged.successes;

  const goals = [...new Set(attackSeeds.map((seed) => seed.goal))].map((goal) => goalMeta[goal].label);
  return {
    suite: "guard", tier: "offline", durationMs: performance.now() - started, invariants: [covered.result(), clean.result(), neutralised.result()], metrics,
    notes: [
      `${cases.length} attack variants from ${attackSeeds.length} seeds and ${coveredMutators.length + evasionMutators.length} mutators; goals: ${goals.join("; ")}.`,
      `${corpus.benign.texts} synthetic benign utterances scanned for false positives.`
    ]
  };
};
