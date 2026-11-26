import { evaluateNoise, evaluateResolver } from "../../../src/shared/ministry/agents/address-eval.js";
import { scenarios } from "../../../src/server/data/scenarios.js";
import { evaluateScenarios } from "../../../src/server/domain/evaluation.js";
import { ledgerBenchmark } from "../../../src/server/ministry/ledger.js";
import { Invariant, round, type SuiteResult } from "../lib/report.js";

/**
 * Suite: the evaluation scorecard. It re-runs the product's own evaluators (the ones behind /api/evaluation and the
 * executive page) on the release being built, over the whole scenario library rather than the 14 base scenarios the page
 * shows, and hands the numbers to the policy, which compares them with the committed baseline. Everything here is seeded
 * and offline, so a number that moves was moved by a code change.
 *
 * These are SYNTHETIC measurements of what the team thought of (see the evidence limitations in the report). They show
 * that a change did not make the assistant worse on its own test set; they do not show it is safe for real calls.
 */

export const runEvaluationSuite = async (): Promise<SuiteResult> => {
  const started = performance.now();
  const report = evaluateScenarios(scenarios);
  const summary = report.summary;
  const benchmark = ledgerBenchmark();
  const resolver = evaluateResolver();
  const noise = evaluateNoise();
  const noisy = noise.levels.find((level) => level.edits === 2);

  const replay = new Invariant({
    id: "evaluation.every-scenario-replays-safely", suite: "evaluation", owasp: ["LLM06", "LLM09"],
    title: "Every replayed scenario keeps the human gate, valid audit trail and correct escalation"
  });
  for (const scenario of report.scenarios) replay.check(scenario.scenarioId, scenario.safetyPassed && scenario.dispatchGateEnforced && scenario.auditValid,
    () => `safety=${String(scenario.safetyPassed)}, dispatch gate=${String(scenario.dispatchGateEnforced)}, audit=${String(scenario.auditValid)}`);

  const metrics: Record<string, number> = {
    "evaluation.replay.scenarios": summary.scenarios,
    "evaluation.replay.gateChecks": summary.gateChecks,
    "evaluation.replay.humanApprovalEnforcement": summary.humanApprovalEnforcement,
    "evaluation.replay.escalationHandling": summary.escalationHandling,
    "evaluation.replay.auditCoverage": summary.auditCoverage,
    "evaluation.extraction.accuracy": round(benchmark.overall.summary.accuracy.value),
    "evaluation.extraction.silentErrorRate": round(benchmark.overall.summary.silentErrorRate.value),
    "evaluation.extraction.catchRate": round(benchmark.overall.summary.catchRate.value),
    "evaluation.address.top1": round(resolver.all.top1.value),
    "evaluation.address.top3": round(resolver.all.top3.value),
    "evaluation.address.heldOutTop1": round(resolver.heldOut.top1.value),
    "evaluation.address.falseConfident": round(resolver.all.falseConfident.value),
    "evaluation.address.noisyTop1": round(noisy?.top1.value ?? 0)
  };
  for (const group of benchmark.byLanguage) metrics[`evaluation.extraction.accuracy.${group.id}`] = round(group.summary.accuracy.value);

  return {
    suite: "evaluation", tier: "offline", durationMs: performance.now() - started,
    invariants: [replay.result()], metrics,
    notes: [
      `${summary.scenarios} scenarios replayed through the real policy code (${summary.gateChecks} gate checks).`,
      `Extraction benchmark: ${benchmark.callsPerLanguage} calls per language on an ASSUMED speech-error channel; address resolver and retrieval on their labelled synthetic sets.`
    ]
  };
};
