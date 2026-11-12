import { readFileSync } from "node:fs";
import { z } from "zod";
import type { Fact, Guidance, SimulationSession } from "../../shared/types.js";

const protocolSchema = z.object({
  id: z.string().trim().min(1).max(100),
  version: z.string().trim().min(1).max(100),
  approvedBy: z.string().trim().min(1).max(200),
  approvedAt: z.iso.datetime(),
  matches: z.array(z.object({
    factKey: z.string().trim().min(1).max(100),
    assertion: z.enum(["present", "absent"]).optional(),
    values: z.array(z.string().trim().min(1).max(1000)).min(1).max(100)
  }).strict()).min(1).max(30),
  questions: z.array(z.object({
    id: z.string().trim().min(1).max(100),
    question: z.string().trim().min(1).max(1000),
    rationale: z.string().trim().min(1).max(2000),
    citation: z.string().trim().min(1).max(1000),
    mandatory: z.boolean()
  }).strict()).min(1).max(30)
}).strict();

export type ApprovedProtocol = z.infer<typeof protocolSchema>;
const catalogSchema = z.array(protocolSchema).max(500).superRefine((catalog, context) => {
  const identifiers = new Set<string>();
  for (const protocol of catalog) {
    const key = `${protocol.id}:${protocol.version}`;
    if (identifiers.has(key)) context.addIssue({ code: "custom", message: `Duplicate protocol identity ${key}.` });
    identifiers.add(key);
    if (Date.parse(protocol.approvedAt) > Date.now()) {
      context.addIssue({ code: "custom", message: "Protocol approval dates cannot be in the future." });
    }
    if (new Set(protocol.questions.map(question => question.id)).size !== protocol.questions.length) {
      context.addIssue({ code: "custom", message: "Protocol question identifiers must be unique." });
    }
  }
});

export const parseProtocolCatalog = (input: unknown): ApprovedProtocol[] => catalogSchema.parse(input);

export const loadProtocolCatalog = (filename = process.env.APPROVED_PROTOCOLS_PATH): ApprovedProtocol[] => {
  if (!filename) return [];
  const data = readFileSync(filename);
  if (data.byteLength > 1_048_576) throw new Error("The protocol catalog exceeds the 1 MiB limit.");
  let input: unknown;
  try {
    input = JSON.parse(data.toString("utf8"));
  } catch {
    throw new Error("The configured protocol catalog is not valid JSON.");
  }
  return parseProtocolCatalog(input);
};

const matches = (facts: Fact[], protocol: ApprovedProtocol) => protocol.matches.every(condition =>
  facts.some(fact => fact.key === condition.factKey && fact.status === "confirmed" &&
    (fact.assertion ?? "present") === (condition.assertion ?? "present") &&
    condition.values.some(value => value.toLocaleLowerCase() === fact.value.toLocaleLowerCase())));

export const applyProtocolCatalog = (
  session: SimulationSession,
  catalog: ApprovedProtocol[]
): SimulationSession => {
  if (session.workflowMode !== "live" || session.assistanceMode === "shadow") return session;
  const selected = catalog.filter(protocol => matches(session.facts, protocol));
  const status = !catalog.length ? "not-configured" : !selected.length ? "no-match" :
    selected.length > 1 ? "conflict" : "matched";
  const explanation = status === "not-configured" ? "No owner-supplied approved protocol catalog is configured. POC clarification is not clinical guidance." :
    status === "no-match" ? "No protocol matches confirmed facts. Continue human assessment." :
    status === "conflict" ? "Multiple protocol versions match. An owner must resolve the conflict; no clinical question is selected." :
    "Guidance is selected from the configured owner-supplied catalog using confirmed source-linked facts.";
  const sourceLineIds = selected.flatMap(protocol => protocol.matches.flatMap(condition =>
    session.facts.filter(fact => fact.key === condition.factKey).map(fact => fact.sourceLineId)));
  const guidance: Guidance[] = status === "matched" && !session.manualMode ? selected[0].questions.map(question => ({
    ...question, protocolVersion: selected[0].version,
    sourceLineIds: [...new Set(sourceLineIds)],
    approval: { owner: selected[0].approvedBy, approvedAt: selected[0].approvedAt }
  })) : [];
  const withoutProtocolGap = (session.gaps ?? []).filter(gap => gap.id !== "protocol:conflict");
  return {
    ...session,
    guidance: session.manualMode ? [] : status === "not-configured" ? session.guidance.filter(item => item.citation === "POC-CALL-CONTEXT") : guidance,
    protocolEvidence: { status, protocolIds: selected.map(protocol => `${protocol.id}:${protocol.version}`), explanation },
    gaps: status === "conflict" ? [...withoutProtocolGap, {
      id: "protocol:conflict", kind: "protocol", status: "open", assessment: explanation,
      sourceLineIds: [...new Set(sourceLineIds)]
    }] : withoutProtocolGap
  };
};
