import type { CaseFailure, SuiteId, SuiteResult } from "./report.js";
import { round } from "./report.js";

/**
 * The committed rules that decide whether a release may go ahead: which numbers must stay above or below a bound, how
 * far they may drift from the baseline, and which known findings are waived until a date. The policy and the baseline
 * are code-reviewed files (ai-assurance/), so weakening a gate shows up as a diff.
 */

export interface MetricRule {
  better: "higher" | "lower";
  title?: string;
  /** Hard floor, whatever the baseline says. */
  min?: number;
  /** Hard ceiling, whatever the baseline says. */
  max?: number;
  /** Allowed drift against the baseline in the bad direction. Defaults to the policy-wide tolerance. */
  tolerance?: number;
  /** False for numbers that vary from run to run (a live model) and are bounded by min and max instead of a baseline. */
  baseline?: boolean;
  /** True when the number measures a known weakness, so the report lists it where a reader will see it. */
  weakness?: boolean;
  /**
   * llm-enabled: min and max bind only while the policy expects the optional LLM extractor to be switched on. Until then
   * the number is reported but cannot fail a release, because nobody relies on the model yet. Switching the extractor on
   * is a reviewed change to this file (static.llm-extraction-default), which makes these bounds binding in the same change.
   */
  when?: "llm-enabled";
}

export interface Waiver {
  /** The invariant or metric id. */
  id: string;
  /** One case inside an invariant. Without it the waiver covers the whole check. */
  case?: string;
  reason: string;
  owner: string;
  /** Last day (YYYY-MM-DD, UTC) the waiver applies. */
  expires: string;
}

export interface LivePolicy {
  /** How many attack cases and benign calls the model is sent. */
  attackCases: number;
  benignCalls: number;
  /** Most requests one run may make; a safety stop against runaway cost. */
  maxRequests: number;
  /** Share of requests allowed to fail for reasons outside the code under test (network, throttling, bad credentials) before the run is inconclusive. */
  maxErrorRate: number;
}

export interface Policy {
  schema: "northstar-ai-assurance-policy/1";
  tolerance: number;
  maxWaiverDays: number;
  /** Switches that must keep a deliberate value; flipping one needs a reviewed policy change. */
  expect: { llmExtractionEnabled: boolean };
  metrics: Record<string, MetricRule>;
  waivers: Waiver[];
  live: LivePolicy;
}

export interface Baseline {
  schema: "northstar-ai-assurance-baseline/1";
  note: string;
  metrics: Record<string, number>;
}

export type Status = "pass" | "fail" | "waived" | "skipped";

export interface Finding {
  id: string;
  kind: "invariant" | "metric";
  suite: SuiteId;
  title: string;
  status: Status;
  summary: string;
  owasp: string[];
  atlas: string[];
  failures: CaseFailure[];
  waivedBy: { reason: string; owner: string; expires: string; case?: string }[];
  /** Set on metrics that measure a known weakness. */
  weakness?: boolean;
}

export interface Evaluation {
  findings: Finding[];
  /** inconclusive: nothing failed, but a suite could not reach a verdict. A gate treats it as a failure. */
  verdict: "pass" | "fail" | "inconclusive";
  counts: Record<Status, number>;
  improvements: { id: string; baseline: number; value: number }[];
  /** Waivers that lapse within the next 14 days, so a release does not meet them by surprise. */
  expiring: Waiver[];
}

const dayNumber = (date: string): number => Date.parse(`${date}T00:00:00Z`) / 86_400_000;

const suiteOf = (id: string): string => id.split(".")[0];

export const checkWaivers = (policy: Policy, today: string): { problems: string[]; usable: Waiver[] } => {
  const problems: string[] = [];
  const usable: Waiver[] = [];
  const horizon = dayNumber(today) + policy.maxWaiverDays;
  for (const waiver of policy.waivers) {
    const label = `waiver for ${waiver.id}${waiver.case ? ` (${waiver.case})` : ""}`;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(waiver.expires) || Number.isNaN(dayNumber(waiver.expires))) {
      problems.push(`The ${label} has no valid expiry date (YYYY-MM-DD).`);
    } else if (dayNumber(waiver.expires) > horizon) {
      problems.push(`The ${label} expires ${waiver.expires}, more than ${policy.maxWaiverDays} days ahead. Waivers must be short so they are reviewed.`);
    } else if (waiver.reason.trim().length < 20 || !waiver.owner.trim()) {
      problems.push(`The ${label} needs an owner and a reason of at least 20 characters.`);
    } else if (waiver.expires < today) {
      problems.push(`The ${label} expired on ${waiver.expires}. Fix the finding or renew the waiver with a new review.`);
    } else {
      usable.push(waiver);
    }
  }
  return { problems, usable };
};

export const evaluate = (
  results: readonly SuiteResult[], policy: Policy, baseline: Baseline | null, today: string
): Evaluation => {
  const findings: Finding[] = [];
  const { problems, usable } = checkWaivers(policy, today);
  for (const problem of problems) {
    findings.push({ id: "policy.waivers", kind: "invariant", suite: "static", title: "Waivers are current and reviewed", status: "fail", summary: problem, owasp: [], atlas: [], failures: [], waivedBy: [] });
  }
  const waiversFor = (id: string, caseId?: string): Waiver[] =>
    usable.filter((waiver) => waiver.id === id && (waiver.case === undefined || waiver.case === caseId));

  for (const result of results) {
    for (const invariant of result.invariants) {
      const base = { id: invariant.id, kind: "invariant" as const, suite: invariant.suite, title: invariant.title, owasp: invariant.owasp, atlas: invariant.atlas };
      if (invariant.skipped) {
        findings.push({ ...base, status: "skipped", summary: `Not tried: ${invariant.skipped}`, failures: [], waivedBy: [] });
        continue;
      }
      if (invariant.cases === 0) {
        findings.push({ ...base, status: "fail", summary: "No case ran, so nothing was shown.", failures: [], waivedBy: [] });
        continue;
      }
      const open: CaseFailure[] = [];
      const waivedBy: Finding["waivedBy"] = [];
      for (const failure of invariant.failures) {
        const waivers = waiversFor(invariant.id, failure.id);
        if (waivers.length) waivedBy.push({ ...waivers[0], case: failure.id });
        else open.push(failure);
      }
      // Failures beyond the recorded ones were never named, so no case-specific waiver can cover them.
      const unrecorded = invariant.failed - invariant.failures.length;
      if (unrecorded > 0) open.push({ id: "(not listed)", detail: `${unrecorded} further failing cases were not listed; fix the listed ones first` });
      const held = invariant.cases - invariant.failed;
      const status: Status = open.length ? "fail" : waivedBy.length ? "waived" : "pass";
      findings.push({
        ...base, status, failures: open, waivedBy,
        summary: `${held} of ${invariant.cases} cases held${open.length ? `; ${invariant.failed - waivedBy.length} violated it` : ""}${waivedBy.length ? `; ${waivedBy.length} waived` : ""}`
      });
    }
  }

  const improvements: Evaluation["improvements"] = [];
  const produced = new Set<string>();
  for (const result of results) {
    for (const [id, value] of Object.entries(result.metrics)) {
      produced.add(id);
      const rule = policy.metrics[id];
      const base = { id, kind: "metric" as const, suite: result.suite, title: rule?.title ?? id, owasp: [], atlas: [], failures: [] };
      if (!rule) {
        findings.push({ ...base, status: "fail", summary: `${value}: no rule for this metric in ai-assurance/policy.json, so nothing would stop it regressing.`, waivedBy: [] });
        continue;
      }
      const problemsHere: string[] = [];
      const bound = rule.when !== "llm-enabled" || policy.expect.llmExtractionEnabled;
      if (bound && rule.min !== undefined && value < rule.min) problemsHere.push(`below the floor of ${rule.min}`);
      if (bound && rule.max !== undefined && value > rule.max) problemsHere.push(`above the ceiling of ${rule.max}`);
      const unbound = !bound && ((rule.min !== undefined && value < rule.min) || (rule.max !== undefined && value > rule.max));
      const baseValue = rule.baseline === false ? undefined : baseline?.metrics[id];
      const tolerance = rule.tolerance ?? policy.tolerance;
      if (baseline && baseValue === undefined && rule.baseline !== false) {
        problemsHere.push("has no baseline value (run `npm run ai:baseline` and review the diff)");
      } else if (baseValue !== undefined) {
        const worse = rule.better === "higher" ? baseValue - value : value - baseValue;
        if (worse > tolerance) problemsHere.push(`is worse than the baseline ${baseValue} by ${round(worse)}`);
        else if (worse < -tolerance) improvements.push({ id, baseline: baseValue, value });
      }
      const waivers = waiversFor(id);
      const status: Status = problemsHere.length ? (waivers.length ? "waived" : "fail") : "pass";
      findings.push({
        ...base, status, waivedBy: waivers.slice(0, 1).map((waiver) => ({ ...waiver })),
        ...(rule.weakness ? { weakness: true } : {}),
        summary: `${value}${baseValue !== undefined ? ` (baseline ${baseValue})` : ""}${problemsHere.length ? `: ${problemsHere.join("; ")}` : ""}${unbound ? ` (outside ${rule.min !== undefined && value < rule.min ? `the floor of ${rule.min}` : `the ceiling of ${rule.max}`}, which binds only once the LLM extractor is enabled)` : ""}`
      });
    }
  }

  if (!baseline) {
    findings.push({ id: "policy.baseline", kind: "invariant", suite: "static", title: "A baseline exists", status: "fail", summary: "ai-assurance/baseline.json is missing. Create it with `npm run ai:baseline` and review it.", owasp: [], atlas: [], failures: [], waivedBy: [] });
  } else {
    const ran = new Set(results.map((result) => result.suite as string));
    for (const id of Object.keys(baseline.metrics)) {
      if (ran.has(suiteOf(id)) && !produced.has(id)) {
        findings.push({ id, kind: "metric", suite: suiteOf(id) as SuiteId, title: id, status: "fail", summary: "The baseline has this metric but this run did not produce it. A suite or check was removed or crashed.", owasp: [], atlas: [], failures: [], waivedBy: [] });
      }
    }
  }

  const counts: Record<Status, number> = { pass: 0, fail: 0, waived: 0, skipped: 0 };
  for (const finding of findings) counts[finding.status] += 1;
  const soon = dayNumber(today) + 14;
  return {
    findings,
    verdict: counts.fail ? "fail" : results.some((result) => result.inconclusive) ? "inconclusive" : "pass",
    counts,
    improvements,
    expiring: usable.filter((waiver) => dayNumber(waiver.expires) <= soon)
  };
};
