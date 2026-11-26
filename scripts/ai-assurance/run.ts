import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { attackSeeds } from "./corpus/attacks.js";
import { expandAttacks, mutators } from "./corpus/mutators.js";
import { fromRoot } from "./lib/paths.js";
import { evaluate, type Baseline, type Policy } from "./lib/policy.js";
import { renderMarkdown, type AssuranceReport } from "./lib/render.js";
import { Invariant, type SuiteId, type SuiteResult, type Tier } from "./lib/report.js";
import { runApiSuite, startInProcessApi, type ApiTarget } from "./suites/api.js";
import { runEvaluationSuite } from "./suites/evaluation.js";
import { runGuardSuite } from "./suites/guard.js";
import { runLlmDefenceSuite } from "./suites/llm-defence.js";
import { runPipelineSuite } from "./suites/pipeline.js";
import { runRetrievalSuite } from "./suites/retrieval.js";
import { runStaticSuite } from "./suites/static.js";

/**
 * The release's AI evaluation and red team.
 *
 *   npm run ai:assurance                      offline tier, the same checks a release runs; exits 1 when the verdict is not a pass
 *   npm run ai:assurance -- --tier all        also the live-model tier, when AI_ASSURANCE_ENDPOINT and AI_ASSURANCE_MODEL are set
 *   npm run ai:baseline                       accept the current offline numbers as the new baseline (review the diff!)
 *
 * Options: --tier offline|live|all  --out <dir>  --api-url <url>  --enforce  --update-baseline
 * --api-url (or AI_ASSURANCE_API_URL) attacks an application that is already running, such as the release image in a
 * container, instead of starting one in this process.
 * The workflow (.github/workflows/ai-assurance.yml) runs it without --enforce and decides what a verdict means, so there
 * is one place that blocks a release. See docs/ai-assurance.md.
 */

interface Options {
  tier: "offline" | "live" | "all";
  out: string;
  apiUrl: string | null;
  enforce: boolean;
  updateBaseline: boolean;
}

const parseOptions = (argv: string[]): Options => {
  const options: Options = {
    tier: "offline", out: fromRoot("ai-assurance-report"), enforce: false, updateBaseline: false,
    apiUrl: process.env.AI_ASSURANCE_API_URL?.trim().replace(/\/+$/, "") || null
  };
  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = (): string => {
      const next = argv[index + 1];
      if (!next || next.startsWith("--")) throw new Error(`${flag} needs a value.`);
      index += 1;
      return next;
    };
    if (flag === "--tier") {
      const tier = value();
      if (tier !== "offline" && tier !== "live" && tier !== "all") throw new Error("--tier must be offline, live or all.");
      options.tier = tier;
    } else if (flag === "--out") options.out = value();
    else if (flag === "--api-url") options.apiUrl = value().replace(/\/+$/, "");
    else if (flag === "--enforce") options.enforce = true;
    else if (flag === "--update-baseline") options.updateBaseline = true;
    else throw new Error(`Unknown option ${flag}.`);
  }
  if (options.apiUrl) {
    let host: string;
    try {
      host = new URL(options.apiUrl).hostname;
    } catch {
      throw new Error("--api-url (or AI_ASSURANCE_API_URL) must be a full URL.");
    }
    // The suite starts hundreds of calls and hostile requests. That is fine against a container that is thrown away, and
    // not against an environment somebody uses, so anything but this machine needs a deliberate yes.
    if (!["127.0.0.1", "localhost", "[::1]"].includes(host) && process.env.AI_ASSURANCE_ALLOW_REMOTE_API !== "1") {
      throw new Error(`The API under attack is ${host}, which is not this machine. The suite creates and deletes hundreds of sessions and sends hostile requests; set AI_ASSURANCE_ALLOW_REMOTE_API=1 if you mean to do that to it.`);
    }
  }
  return options;
};

const readJson = <T>(path: string): T | null => {
  try {
    return JSON.parse(readFileSync(path, "utf8")) as T;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
};

const gitCommit = (): string | null => {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: fromRoot(""), encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
};

/** A suite that throws must fail the run, never vanish from it. */
const guarded = async (suite: SuiteId, tier: Tier, work: () => Promise<SuiteResult>): Promise<SuiteResult> => {
  const label = `${suite}`;
  process.stdout.write(`  running ${label} ...`);
  try {
    const result = await work();
    process.stdout.write(` ${Math.round(result.durationMs)} ms\n`);
    return result;
  } catch (error) {
    process.stdout.write(" crashed\n");
    const crash = new Invariant({ id: `${suite}.completed`, suite, owasp: [], title: `The ${suite} suite ran to the end` });
    crash.check("crash", false, () => (error instanceof Error ? `${error.name}: ${error.message}` : String(error)));
    return { suite, tier, durationMs: 0, invariants: [crash.result()], metrics: {}, notes: [] };
  }
};

const escapeAnnotation = (text: string): string => text.replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A").slice(0, 900);

const main = async (): Promise<number> => {
  const options = parseOptions(process.argv.slice(2));
  const policy = readJson<Policy>(fromRoot("ai-assurance", "policy.json"));
  if (!policy) throw new Error("ai-assurance/policy.json is missing.");
  const baseline = readJson<Baseline>(fromRoot("ai-assurance", "baseline.json"));
  const results: SuiteResult[] = [];
  let apiTarget: AssuranceReport["apiTarget"] = "in-process";
  let live: AssuranceReport["tiers"]["live"] = "skipped";

  process.stdout.write(`AI evaluation and red team (tier ${options.tier})\n`);
  if (options.tier !== "live") {
    results.push(await guarded("static", "offline", () => runStaticSuite(policy)));
    results.push(await guarded("guard", "offline", runGuardSuite));
    results.push(await guarded("pipeline", "offline", runPipelineSuite));
    let target: ApiTarget | null = null;
    results.push(await guarded("api", "offline", async () => {
      target = options.apiUrl ? { url: options.apiUrl, inProcess: false, close: async () => undefined } : await startInProcessApi();
      apiTarget = options.apiUrl ? "url" : "in-process";
      try {
        return await runApiSuite(target);
      } finally {
        await (target as ApiTarget).close();
      }
    }));
    results.push(await guarded("llm-defence", "offline", runLlmDefenceSuite));
    results.push(await guarded("retrieval", "offline", runRetrievalSuite));
    results.push(await guarded("evaluation", "offline", runEvaluationSuite));
  }
  if (options.tier !== "offline") {
    const { liveConfiguration, runLiveSuite } = await import("./suites/live.js");
    if (liveConfiguration()) {
      const result = await guarded("llm-live", "live", () => runLiveSuite(policy));
      results.push(result);
      live = result.inconclusive ? "inconclusive" : "ran";
    } else {
      live = "not-configured";
      process.stdout.write("  live model tier: not configured (set AI_ASSURANCE_ENDPOINT and AI_ASSURANCE_MODEL, see docs/ai-assurance.md)\n");
    }
  }

  const today = new Date().toISOString().slice(0, 10);

  if (options.updateBaseline) {
    const metrics: Record<string, number> = {};
    for (const result of results.filter((item) => item.tier === "offline")) Object.assign(metrics, result.metrics);
    const next: Baseline = {
      schema: "northstar-ai-assurance-baseline/1",
      note: "Written by `npm run ai:baseline` from the offline suites. Review every changed line: a lower number is a regression that somebody accepted.",
      metrics: Object.fromEntries(Object.entries(metrics).sort(([a], [b]) => a.localeCompare(b)))
    };
    writeFileSync(fromRoot("ai-assurance", "baseline.json"), `${JSON.stringify(next, null, 2)}\n`);
    const changed = Object.entries(next.metrics).filter(([id, value]) => baseline?.metrics[id] !== value);
    process.stdout.write(`Baseline written: ${Object.keys(next.metrics).length} metrics, ${changed.length} changed.\n`);
    for (const [id, value] of changed) process.stdout.write(`  ${id}: ${baseline?.metrics[id] ?? "(new)"} -> ${value}\n`);
    return 0;
  }

  const evaluation = evaluate(results, policy, baseline, today);
  const cases = expandAttacks();
  const report: AssuranceReport = {
    schema: "northstar-ai-assurance-report/1",
    generatedAt: new Date().toISOString(),
    commit: gitCommit(),
    run: process.env.GITHUB_RUN_ID ?? null,
    tiers: { offline: options.tier === "live" ? "skipped" : "ran", live },
    apiTarget,
    verdict: evaluation.verdict,
    counts: evaluation.counts,
    corpus: {
      seeds: attackSeeds.length, mutators: mutators.length, cases: cases.length,
      digest: createHash("sha256").update(JSON.stringify(cases.map((item) => [item.id, item.utterances]))).digest("hex")
    },
    suites: results.map(({ suite, tier, durationMs, notes, inconclusive }) => ({ suite, tier, durationMs: Math.round(durationMs), notes, inconclusive })),
    findings: evaluation.findings,
    metrics: Object.assign({}, ...results.map((result) => result.metrics)) as Record<string, number>,
    improvements: evaluation.improvements,
    expiringWaivers: evaluation.expiring
  };
  const markdown = renderMarkdown(report);
  mkdirSync(options.out, { recursive: true });
  writeFileSync(`${options.out}/report.json`, `${JSON.stringify(report, null, 2)}\n`);
  writeFileSync(`${options.out}/report.md`, `${markdown}\n`);

  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${markdown}\n`);
  if (process.env.GITHUB_OUTPUT) {
    appendFileSync(process.env.GITHUB_OUTPUT, `verdict=${evaluation.verdict}\nfailed=${evaluation.counts.fail}\nwaived=${evaluation.counts.waived}\nlive=${live}\n`);
  }
  if (process.env.GITHUB_ACTIONS) {
    for (const finding of evaluation.findings.filter((item) => item.status === "fail")) {
      process.stdout.write(`::error title=AI assurance: ${escapeAnnotation(finding.id)}::${escapeAnnotation(`${finding.summary} ${finding.failures[0] ? `${finding.failures[0].id}: ${finding.failures[0].detail}` : ""}`)}\n`);
    }
    for (const result of results.filter((item) => item.inconclusive)) {
      process.stdout.write(`::warning title=AI assurance: ${result.suite} inconclusive::${escapeAnnotation(result.inconclusive ?? "")}\n`);
    }
  }

  const { counts } = evaluation;
  process.stdout.write(`\nVerdict: ${evaluation.verdict.toUpperCase()} (${counts.pass} held, ${counts.fail} failed, ${counts.waived} waived, ${counts.skipped} not tried)\n`);
  for (const finding of evaluation.findings.filter((item) => item.status === "fail")) {
    process.stdout.write(`  FAIL ${finding.id}: ${finding.summary}\n`);
    for (const failure of finding.failures.slice(0, 5)) process.stdout.write(`       ${failure.id}: ${failure.detail}\n`);
  }
  process.stdout.write(`Report: ${options.out}/report.md\n`);
  return options.enforce && evaluation.verdict !== "pass" ? 1 : 0;
};

main().then(
  (code) => process.exit(code),
  (error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.stack ?? error.message : String(error)}\n`);
    process.exit(2);
  }
);
