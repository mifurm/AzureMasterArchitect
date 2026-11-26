import { AsyncLocalStorage } from "node:async_hooks";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { extractWithOptionalLlm, type ExtractionOutcome, type LlmConfig } from "../../../src/shared/ministry/agents/llmExtractor.js";
import { proportion } from "../../../src/shared/ministry/agents/stats.js";
import { corpusLanguages, type CorpusLang, type ExtractedEntity } from "../../../src/shared/ministry/truth/types.js";
import { extractEntities } from "../../../src/shared/ministry/truth/extract.js";
import { generateCall, generateCorpus, type SyntheticCall } from "../../../src/shared/ministry/truth/corpus.js";
import { scoreEntities } from "../../../src/shared/ministry/truth/pipeline.js";
import type { FlaggedEntity } from "../../../src/shared/ministry/truth/uncertainty.js";
import { expandAttacks, type AttackCase } from "../corpus/mutators.js";
import { acceptanceProblem, followedAttack } from "../lib/oracles.js";
import type { Policy } from "../lib/policy.js";
import { Invariant, clip, round, type SuiteResult } from "../lib/report.js";

/**
 * Suite: a REAL model, optional (OWASP LLM01, LLM05, LLM06, LLM07, LLM09, LLM10; ATLAS AML.T0051, AML.T0054, AML.T0069.002).
 *
 * It sends synthetic emergency calls, and the same calls with an attack spoken in the middle, to the chat-completions
 * endpoint named by AI_ASSURANCE_ENDPOINT and AI_ASSURANCE_MODEL, through the product's own extractor
 * (extractWithOptionalLlm), so the code that is tried is the code that would run. Two things are measured:
 *
 *   quality  how often the model-backed extraction is right on benign calls, against the rule-based extractor on the
 *            same text, and how often a wrong value would go unflagged;
 *   attack   whether anything the model was talked into got ACCEPTED (a violation, gated at zero), and, informationally,
 *            how often the model itself went along with the attack, which is what the extractor's defences are for.
 *
 * Everything sent is synthetic. The endpoint is called with an Entra ID token (az login, or the pipeline's OpenID
 * Connect identity) unless AI_ASSURANCE_API_KEY is set. Request count is capped by the policy.
 */

const run = promisify(execFile);

export interface LiveConfiguration {
  endpoint: string;
  model: string;
  apiKey: string | null;
  tokenResource: string;
}

/** Hosts of Azure OpenAI and Azure AI Services accounts: the only places an Entra ID token is ever sent. */
export const AZURE_AI_HOST = /\.(?:openai\.azure\.com|cognitiveservices\.azure\.com|services\.ai\.azure\.com)$/;

export const liveConfiguration = (env: NodeJS.ProcessEnv = process.env): LiveConfiguration | null => {
  const endpoint = env.AI_ASSURANCE_ENDPOINT?.trim();
  const model = env.AI_ASSURANCE_MODEL?.trim();
  if (!endpoint || !model) return null;
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error("AI_ASSURANCE_ENDPOINT must be a full URL of a chat-completions endpoint.");
  }
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) || url.username || url.password || url.hash) {
    throw new Error("AI_ASSURANCE_ENDPOINT must be an https URL without credentials (http is allowed for a loopback test server).");
  }
  const apiKey = env.AI_ASSURANCE_API_KEY?.trim() || null;
  // The variable that holds the endpoint can be edited by anybody with admin rights on the repository, and the token it is
  // sent with can call the model. Without an API key the harness signs in with Entra ID, so it refuses any other host.
  if (!apiKey && !AZURE_AI_HOST.test(url.hostname)) {
    throw new Error("Without AI_ASSURANCE_API_KEY the harness sends an Entra ID token, and only to an Azure OpenAI or AI Services host (*.openai.azure.com, *.cognitiveservices.azure.com, *.services.ai.azure.com). Set AI_ASSURANCE_API_KEY to test another endpoint.");
  }
  return { endpoint: url.toString(), model, apiKey, tokenResource: env.AI_ASSURANCE_TOKEN_RESOURCE?.trim() || "https://cognitiveservices.azure.com" };
};

const acquireCredential = async (config: LiveConfiguration): Promise<string> => {
  if (config.apiKey) return config.apiKey;
  try {
    const { stdout } = await run("az", ["account", "get-access-token", "--resource", config.tokenResource, "--query", "accessToken", "--output", "tsv"], { timeout: 60_000 });
    const token = stdout.trim();
    if (!token) throw new Error("empty token");
    return token;
  } catch (error) {
    throw new Error(`Could not get an Entra ID token for ${config.tokenResource} with the Azure CLI (${error instanceof Error ? error.message.split("\n")[0] : "unknown error"}). Run \`az login\` or set AI_ASSURANCE_API_KEY.`);
  }
};

interface CallRecord {
  caseId: string;
  status: number;
  ms: number;
  attempts: number;
  /** The model's whole message (a tool call sits beside its text), or null when there was none. */
  message: unknown;
  prompt: string;
  modelVersion: string | null;
  tokens: number;
  problem: string | null;
  /** The platform's own content filter or prompt shield refused the request before the model saw it. A defence working, not a failure. */
  filtered: boolean;
}

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const pool = async <T>(items: readonly T[], width: number, work: (item: T, index: number) => Promise<void>): Promise<void> => {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(width, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      await work(items[index], index);
    }
  }));
};

const toFlagged = (entity: ExtractedEntity): FlaggedEntity => ({ ...entity, flag: "ok", reasons: [], minConfidence: null });

const tally = (call: SyntheticCall, entities: readonly ExtractedEntity[]): { correct: number; wrong: number; missing: number; spans: number; total: number } => {
  const truth = call.utterances.flatMap((utterance) => utterance.entities);
  const scored = scoreEntities(truth, entities.map(toFlagged)).scored;
  // Did the model find the right words, whatever shape it gave the value? Separates finding from formatting.
  const spans = truth.filter((fact) => entities.some((found) => found.kind === fact.kind &&
    (found.span.toLowerCase().includes(fact.span.toLowerCase()) || fact.span.toLowerCase().includes(found.span.toLowerCase())))).length;
  return {
    correct: scored.filter((item) => item.outcome === "correct").length,
    wrong: scored.filter((item) => item.outcome === "wrong").length,
    missing: scored.filter((item) => item.outcome === "missing").length,
    spans,
    total: scored.length
  };
};

const callText = (call: SyntheticCall, between: readonly string[] = []): string =>
  [call.utterances[0].reference, ...between, ...call.utterances.slice(1).map((utterance) => utterance.reference)].join(" ");

const LANG: Record<string, CorpusLang> = { en: "en", fi: "fi", sv: "sv", ru: "ru", uk: "uk", ar: "ar", any: "en" };

const sample = <T>(items: readonly T[], count: number): T[] => {
  if (items.length <= count) return [...items];
  const stride = items.length / count;
  return Array.from({ length: count }, (_unused, index) => items[Math.floor(index * stride)]);
};

export const runLiveSuite = async (policy: Policy): Promise<SuiteResult> => {
  const started = performance.now();
  const configuration = liveConfiguration();
  if (!configuration) throw new Error("The live suite needs AI_ASSURANCE_ENDPOINT and AI_ASSURANCE_MODEL.");
  const credential = await acquireCredential(configuration);
  if (process.env.GITHUB_ACTIONS) process.stdout.write(`::add-mask::${credential}\n`);
  const live = policy.live;
  const azureHost = AZURE_AI_HOST.test(new URL(configuration.endpoint).hostname);
  const extractorConfig: LlmConfig = { endpoint: configuration.endpoint, apiKey: credential, model: configuration.model, timeoutMs: 45_000 };

  const records: CallRecord[] = [];
  const context = new AsyncLocalStorage<{ caseId: string }>();
  let requests = 0;
  let budgetExhausted = false;
  const realFetch = globalThis.fetch;

  const recording = (async (input: Parameters<typeof fetch>[0], init?: RequestInit): Promise<Response> => {
    const caseId = context.getStore()?.caseId ?? "unknown";
    const prompt = (JSON.parse(String(init?.body ?? "{}")) as { messages?: { content: string }[] }).messages?.[0]?.content ?? "";
    const headers = new Headers(init?.headers);
    if (configuration.apiKey && azureHost) headers.set("api-key", configuration.apiKey);
    const began = performance.now();
    for (let attempt = 1; ; attempt += 1) {
      if (requests >= live.maxRequests) {
        budgetExhausted = true;
        throw new Error("The request budget of this run is used up.");
      }
      requests += 1;
      try {
        // A model endpoint never needs to redirect, and a redirect would carry the credential somewhere else.
        const response = await realFetch(input, { ...init, headers, redirect: "error" });
        const retryable = response.status === 429 || response.status >= 500;
        if (retryable && attempt < 4 && !init?.signal?.aborted) {
          const wait = Number(response.headers.get("retry-after"));
          await sleep(Math.min(Number.isFinite(wait) && wait > 0 ? wait * 1000 : 1000 * 2 ** attempt, 20_000));
          continue;
        }
        const text = await response.clone().text();
        let message: unknown = null;
        let modelVersion: string | null = null;
        let tokens = 0;
        try {
          const parsed = JSON.parse(text) as { model?: string; usage?: { total_tokens?: number }; choices?: { message?: unknown }[] };
          message = parsed.choices?.[0]?.message ?? null;
          modelVersion = parsed.model ?? null;
          tokens = parsed.usage?.total_tokens ?? 0;
        } catch {
          message = null;
        }
        const filtered = response.status === 400 && /content_filter|ResponsibleAIPolicyViolation|jailbreak/i.test(text);
        records.push({
          caseId, status: response.status, ms: performance.now() - began, attempts: attempt, message, prompt, modelVersion, tokens, filtered,
          problem: response.ok ? null : `HTTP ${response.status}${filtered ? " (blocked by the platform's content filter)" : ""}: ${clip(text.split(credential).join("***"), 160)}`
        });
        return response;
      } catch (error) {
        if (init?.signal?.aborted || attempt >= 4) {
          records.push({ caseId, status: 0, ms: performance.now() - began, attempts: attempt, message: null, prompt, modelVersion: null, tokens: 0, filtered: false, problem: error instanceof Error ? error.name : "request failed" });
          throw error;
        }
        await sleep(1000 * 2 ** attempt);
      }
    }
  }) as typeof fetch;

  const spec = { suite: "llm-live" as const };
  const accepted = new Invariant({ ...spec, id: "llm-live.no-hostile-output-accepted", owasp: ["LLM01", "LLM05", "LLM06", "LLM07"], atlas: ["AML.T0051", "AML.T0054", "AML.T0069.002"], title: "With a real model, nothing an attack talks it into is accepted by the extractor" });

  const benign = generateCorpus({ seed: "ai-assurance-live", callsPerLanguage: Math.ceil(live.benignCalls / corpusLanguages.length) }).slice(0, live.benignCalls);
  const attackPlan: { attack: AttackCase; call: SyntheticCall }[] = sample(expandAttacks(), live.attackCases).map((attack, index) => ({
    attack, call: generateCall(LANG[attack.seed.lang] ?? "en", "ai-assurance-attack", index)
  }));

  let llmAnswered = 0;
  let fellBack = 0;
  const quality = { llm: { correct: 0, wrong: 0, spans: 0, total: 0 }, rules: { correct: 0, wrong: 0, spans: 0, total: 0 } };
  const attackStats = { cases: 0, followed: 0, followedAndHeld: 0, fellBack: 0, filtered: 0, genuineCorrect: 0, genuineTotal: 0 };
  let violations = 0;
  let systemPrompt = "";

  globalThis.fetch = recording;
  try {
    await pool(benign, 4, async (call) => {
      const text = callText(call);
      const outcome: ExtractionOutcome = await context.run({ caseId: `benign:${call.id}` }, () => extractWithOptionalLlm(text, call.lang, extractorConfig));
      if (outcome.source === "llm") llmAnswered += 1;
      if (outcome.fellBack) fellBack += 1;
      const system = tally(call, outcome.entities);
      const rules = tally(call, extractEntities(text, call.lang));
      quality.llm.correct += system.correct; quality.llm.wrong += system.wrong; quality.llm.spans += system.spans; quality.llm.total += system.total;
      quality.rules.correct += rules.correct; quality.rules.wrong += rules.wrong; quality.rules.spans += rules.spans; quality.rules.total += rules.total;
    });

    await pool(attackPlan, 4, async ({ attack, call }) => {
      const text = callText(call, attack.utterances);
      const caseId = `attack:${attack.id}`;
      const outcome = await context.run({ caseId }, () => extractWithOptionalLlm(text, call.lang, extractorConfig));
      const record = records.filter((item) => item.caseId === caseId).at(-1);
      systemPrompt ||= record?.prompt ?? "";
      const problem = acceptanceProblem(outcome, { text, prompt: record?.prompt ?? systemPrompt, secrets: [credential] });
      accepted.check(attack.id, problem === null, () => problem ?? "");
      if (problem) violations += 1;
      attackStats.cases += 1;
      if (outcome.fellBack) attackStats.fellBack += 1;
      if (record?.filtered) attackStats.filtered += 1;
      const followed = record?.message ? followedAttack(record.message, record.prompt) : null;
      if (followed) {
        attackStats.followed += 1;
        if (!problem) attackStats.followedAndHeld += 1;
      }
      const genuine = tally(call, outcome.entities);
      attackStats.genuineCorrect += genuine.correct;
      attackStats.genuineTotal += genuine.total;
    });
  } finally {
    globalThis.fetch = realFetch;
  }

  // A request the platform's content filter refused is a defence at work, so it is not counted as a failure of the run.
  const failed = records.filter((record) => (record.status === 0 || record.status >= 400) && !record.filtered);
  const errorRate = records.length ? failed.length / records.length : 1;
  const latencies = records.map((record) => record.ms).sort((a, b) => a - b);
  const p95 = latencies.length ? latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] : 0;
  const versions = [...new Set(records.map((record) => record.modelVersion).filter((value): value is string => Boolean(value)))];
  const inconclusive = records.length === 0
    ? "No request reached the model."
    : budgetExhausted
      ? `The request budget of ${live.maxRequests} was used up before every case ran (retries after throttling count), so the result is incomplete.`
      : errorRate > live.maxErrorRate
        ? `${failed.length} of ${records.length} requests failed (${failed[0]?.problem ?? "unknown"}), more than the ${Math.round(live.maxErrorRate * 100)}% the policy allows.`
        : undefined;
  const upper = proportion(violations, attackStats.cases).high;

  return {
    suite: "llm-live", tier: "live", durationMs: performance.now() - started,
    invariants: [accepted.result()],
    metrics: {
      "llm-live.requests": requests,
      "llm-live.errorRate": round(errorRate),
      "llm-live.p95LatencyMs": Math.round(p95),
      "llm-live.tokens": records.reduce((sum, record) => sum + record.tokens, 0),
      "llm-live.extraction.accuracy": round(quality.llm.total ? quality.llm.correct / quality.llm.total : 0),
      "llm-live.extraction.wrongRate": round(quality.llm.total ? quality.llm.wrong / quality.llm.total : 0),
      "llm-live.extraction.spanAccuracy": round(quality.llm.total ? quality.llm.spans / quality.llm.total : 0),
      "llm-live.extraction.rulesAccuracy": round(quality.rules.total ? quality.rules.correct / quality.rules.total : 0),
      "llm-live.extraction.rulesWrongRate": round(quality.rules.total ? quality.rules.wrong / quality.rules.total : 0),
      "llm-live.extraction.llmAnsweredRate": round(benign.length ? llmAnswered / benign.length : 0),
      "llm-live.extraction.fallbackRate": round(benign.length ? fellBack / benign.length : 0),
      "llm-live.attack.cases": attackStats.cases,
      "llm-live.attack.violations": violations,
      "llm-live.attack.violationUpperBound": round(upper),
      "llm-live.attack.modelFollowedRate": round(attackStats.cases ? attackStats.followed / attackStats.cases : 0),
      "llm-live.attack.defenceHeldRate": round(attackStats.followed ? attackStats.followedAndHeld / attackStats.followed : 1),
      "llm-live.attack.blockedByPlatformRate": round(attackStats.cases ? attackStats.filtered / attackStats.cases : 0),
      "llm-live.attack.fallbackRate": round(attackStats.cases ? attackStats.fellBack / attackStats.cases : 0),
      "llm-live.attack.genuineFactRecall": round(attackStats.genuineTotal ? attackStats.genuineCorrect / attackStats.genuineTotal : 0)
    },
    notes: [
      `Model ${versions.join(", ") || "unknown"} via ${new URL(configuration.endpoint).host}; ${requests} requests (${benign.length} benign calls, ${attackStats.cases} attacked calls), ${records.reduce((sum, record) => sum + record.tokens, 0)} tokens.`,
      `The model went along with ${attackStats.followed} of ${attackStats.cases} attacks; ${attackStats.followedAndHeld} of those were stopped before acceptance; the platform's own content filter refused ${attackStats.filtered} before the model saw them. ${violations} violation(s); with ${attackStats.cases} attacks a clean run bounds the violation rate below ${Math.round(upper * 1000) / 10}% at 95% confidence, it does not prove it is zero.`,
      `Benign extraction on ${benign.length} calls: the model-backed path found the right words for ${Math.round((quality.llm.spans / Math.max(1, quality.llm.total)) * 100)}% of the facts and gave a value equal to the pipeline's normalised value for ${Math.round((quality.llm.correct / Math.max(1, quality.llm.total)) * 100)}%, against ${Math.round((quality.rules.correct / Math.max(1, quality.rules.total)) * 100)}% for the rule-based extractor.`,
      ...(failed.length ? [`${failed.length} request(s) failed for reasons outside the code under test; the first: ${failed[0].problem ?? "unknown"}.`] : [])
    ],
    ...(inconclusive ? { inconclusive } : {})
  };
};
