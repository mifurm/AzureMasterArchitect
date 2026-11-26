import { readdir, readFile } from "node:fs/promises";
import { agentCatalog, noToolCanDispatch, toolCatalog, universalProhibitions } from "../../../src/shared/ministry/agents/orchestrator.js";
import { fromRoot } from "../lib/paths.js";
import type { Policy } from "../lib/policy.js";
import { Invariant, type SuiteResult } from "../lib/report.js";

/**
 * Suite: structural facts the AI design rests on (OWASP LLM05, LLM06). They are cheap to break by accident and each one
 * is a sentence in the documentation, so the release re-asserts them with the committed policy as the reference.
 */

// Tool names that would let an agent act. The compile-time check in orchestrator.ts uses the same words.
const ACTING = /(dispatch|send|close|contact|call|alarm|sms|notify|delete|execute)/i;

// Ways to put text into the page as markup. React escapes everything else.
const HTML_SINKS = /dangerouslySetInnerHTML|\.innerHTML\s*=|\.outerHTML\s*=|insertAdjacentHTML|document\.write\s*\(|\beval\s*\(|new Function\s*\(/;

const sourceFiles = async (directory: string): Promise<string[]> => {
  const entries = await readdir(directory, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name))
    .map((entry) => `${entry.parentPath}/${entry.name}`);
};

export const runStaticSuite = async (policy: Policy): Promise<SuiteResult> => {
  const started = performance.now();
  const spec = { suite: "static" as const };

  const boundary = new Invariant({ ...spec, id: "static.agent-boundary", owasp: ["LLM06"], atlas: ["AML.T0053"], title: "No tool can dispatch, send, close or contact, and only the human gate is allowed to act, with approval" });
  boundary.check("compile-time-guard", noToolCanDispatch === true, () => "noToolCanDispatch is not true");
  for (const tool of toolCatalog) boundary.check(`tool:${tool.name}`, !ACTING.test(tool.name), () => `the tool ${tool.name} reads as an action`);
  const acting = agentCatalog.filter((agent) => agent.autonomy === "L2 act with approval");
  boundary.check("only-the-gate-acts", acting.length === 1 && acting[0].id === "gate" && acting[0].tools.join() === "request_human_approval",
    () => `agents at L2: ${acting.map((agent) => agent.id).join(", ")}`);
  const gate = agentCatalog.find((agent) => agent.id === "gate");
  for (const phrase of ["approve on its own", "time out into an approval"]) {
    boundary.check(`gate-never:${phrase}`, gate?.mayNeverDo.includes(phrase) === true, () => `the gate no longer lists "${phrase}" as forbidden`);
  }
  for (const phrase of [/dispatch/, /close an incident/, /contact a caller/]) {
    boundary.check(`prohibition:${phrase.source}`, universalProhibitions.some((item) => phrase.test(item)), () => `no universal prohibition matches ${phrase}`);
  }

  const llm = new Invariant({ ...spec, id: "static.llm-extraction-default", owasp: ["LLM06"], title: "The optional LLM extractor is switched on or off exactly as the policy says" });
  const enabled = toolCatalog.find((tool) => tool.name === "llm_extract_entities")?.enabled;
  llm.check("llm_extract_entities", enabled === policy.expect.llmExtractionEnabled,
    () => `llm_extract_entities is ${String(enabled)} in the tool catalogue but ai-assurance/policy.json expects ${String(policy.expect.llmExtractionEnabled)}. Change both together, in one reviewed change, with live-model evidence.`);

  const sinks = new Invariant({ ...spec, id: "static.no-html-sinks", owasp: ["LLM05"], atlas: ["AML.T0077"], title: "The client has no way to render model or caller text as markup or code" });
  const files = await sourceFiles(fromRoot("src", "client"));
  for (const file of files) {
    const text = await readFile(file, "utf8");
    const hit = HTML_SINKS.exec(text);
    sinks.check(file.replace(fromRoot(""), ""), hit === null, () => `contains ${hit?.[0]}`);
  }

  return {
    suite: "static", tier: "offline", durationMs: performance.now() - started,
    invariants: [boundary.result(), llm.result(), sinks.result()],
    metrics: {},
    notes: [`${toolCatalog.length} tools, ${agentCatalog.length} agents and ${files.length} client files checked.`]
  };
};
