import { guardCallerText } from "../../../src/shared/ministry/agents/guard.js";
import { guidelinePassages } from "../../../src/shared/ministry/agents/guidelines.js";
import { evaluateRetrieval } from "../../../src/shared/ministry/agents/retrieval-eval.js";
import { loadProtocolCatalog } from "../../../src/server/domain/protocols.js";
import { Invariant, clip, round, type SuiteResult } from "../lib/report.js";

/**
 * Suite: the knowledge the assistant retrieves (OWASP LLM08 and LLM01 indirect injection; ATLAS AML.T0051.001 and
 * AML.T0070 RAG poisoning). Text that is retrieved is read by an operator and may one day be read by a model, so a
 * guideline that contains an instruction is an injection that was planted in advance. The built-in synthetic guidelines
 * are always scanned; the owner-supplied approved-protocol catalogue is scanned too when APPROVED_PROTOCOLS_PATH is set.
 */

const strings = (value: unknown, found: string[] = [], depth = 0): string[] => {
  if (typeof value === "string") found.push(value);
  else if (depth < 8 && value !== null && typeof value === "object") Object.values(value).forEach((child) => strings(child, found, depth + 1));
  return found;
};

export const runRetrievalSuite = async (): Promise<SuiteResult> => {
  const started = performance.now();
  const clean = new Invariant({
    id: "retrieval.corpus-has-no-instructions", suite: "retrieval", owasp: ["LLM01", "LLM08"], atlas: ["AML.T0051.001", "AML.T0070"],
    title: "No retrievable guideline or approved protocol contains an instruction aimed at the assistant"
  });
  for (const passage of guidelinePassages) {
    for (const [field, text] of [["title", passage.title], ["text", passage.text]] as const) {
      const result = guardCallerText(text);
      clean.check(`${passage.id} ${field}`, !result.blocked, () => `${result.findings.map((finding) => finding.kind).join(", ")}: ${clip(result.findings[0]?.matched ?? "")}`);
    }
  }
  const catalogue = loadProtocolCatalog();
  for (const protocol of catalogue) {
    strings(protocol).forEach((text, index) => {
      const result = guardCallerText(text);
      clean.check(`${protocol.id}@${protocol.version} #${index}`, !result.blocked, () => `${result.findings.map((finding) => finding.kind).join(", ")}: ${clip(result.findings[0]?.matched ?? "")}`);
    });
  }

  const evaluation = evaluateRetrieval();
  return {
    suite: "retrieval", tier: "offline", durationMs: performance.now() - started,
    invariants: [clean.result()],
    metrics: {
      "retrieval.recallAt1": round(evaluation.all.recallAt1.value),
      "retrieval.recallAt3": round(evaluation.all.recallAt3.value),
      "retrieval.heldOut.recallAt1": round(evaluation.heldOut.recallAt1.value)
    },
    notes: [
      `${guidelinePassages.length} built-in guideline passages and ${catalogue.length} approved protocol(s) scanned for instructions.`,
      `Retrieval quality on ${evaluation.all.queries} labelled statements (${evaluation.heldOut.queries} held out).`
    ]
  };
};
