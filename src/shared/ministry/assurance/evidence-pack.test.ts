// @vitest-environment node

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { evaluationScenarios } from "../../../server/data/scenarios.js";
import { evaluateScenarios } from "../../../server/domain/evaluation.js";
import { targets } from "../core/baseline.js";
import {
  buildEvidencePack, collectCitedPaths, liveCheckDefinitions, liveFactsFrom, parseEvaluation, parseHealth, renderJson, renderMarkdown,
  type EvidencePack, type LiveCheckId, type LiveFacts
} from "./evidence-pack.js";
import { agents, articles, architectureDecisions, capabilities, regulatoryDecisions } from "./evidence-pack-content.js";

const GENERATED_AT = "2026-11-21T04:24:00.000Z";
const repoPath = (relative: string): string => path.resolve(process.cwd(), relative);

const healthBody = {
  status: "ok", service: "northstar-112-poc", version: "0.1.0", mode: "simulation", timestamp: "2026-11-21T04:24:00.000Z",
  dependencies: [
    { name: "azure-speech", state: "closed", consecutiveFailures: 0 },
    { name: "azure-maps", state: "closed", consecutiveFailures: 0 }
  ],
  liveTurnQueue: { inFlight: 0, waiting: 0 }
};

const realEvaluationBody = JSON.parse(JSON.stringify(evaluateScenarios(evaluationScenarios))) as unknown;

const goodFacts = (): LiveFacts => {
  const facts = liveFactsFrom({ health: healthBody, evaluation: realEvaluationBody }, GENERATED_AT);
  if (!facts) throw new Error("expected live facts");
  return facts;
};

const check = (pack: EvidencePack, id: LiveCheckId) =>
  pack.articles.flatMap((article) => article.liveChecks).find((entry) => entry.id === id);

describe("the dossier structure", () => {
  const pack = buildEvidencePack({ generatedAt: GENERATED_AT });

  it("covers Articles 9 to 15, 26 and 27, each with requirement, control, evidence, status and gaps", () => {
    expect(pack.articles.map((article) => article.article)).toEqual(["9", "10", "11", "12", "13", "14", "15", "26", "27"]);
    for (const article of pack.articles) {
      expect(article.requirement.length, article.article).toBeGreaterThan(80);
      expect(article.control.length, article.article).toBeGreaterThan(30);
      expect(article.evidence.length, article.article).toBeGreaterThan(0);
      expect(article.gaps.length, article.article).toBeGreaterThanOrEqual(3);
      expect(["implemented", "partially", "not-started"]).toContain(article.status);
    }
    expect(pack.articles.filter((article) => article.addressee === "deployer").map((article) => article.article)).toEqual(["26", "27"]);
  });

  it("states a status only as far as the evidence reaches", () => {
    for (const article of pack.articles) {
      const kinds = new Set(article.evidence.map((entry) => entry.kind));
      if (article.status === "implemented") {
        expect(kinds.has("code") && kinds.has("test"), `${article.article} needs code and test evidence`).toBe(true);
      }
      if (article.status === "partially") expect(kinds.has("code") || kinds.has("doc"), article.article).toBe(true);
      if (article.status === "not-started") {
        expect(kinds.has("code") || kinds.has("test"), `${article.article} claims nothing is started`).toBe(false);
        expect(article.liveChecks).toHaveLength(0);
      }
    }
    expect(pack.articles.find((article) => article.article === "26")?.status).toBe("not-started");
    expect(pack.articles.find((article) => article.article === "27")?.status).toBe("not-started");
    expect(pack.articles.find((article) => article.article === "12")?.status).toBe("implemented");
    expect(new Set(pack.articles.map((article) => article.status))).toEqual(new Set(["implemented", "partially", "not-started"]));
  });

  it("types its evidence honestly", () => {
    for (const cited of collectCitedPaths(pack)) expect(cited).not.toMatch(/^\/|\.\./u);
    for (const article of pack.articles) {
      for (const entry of article.evidence) {
        if (entry.kind === "test") expect(entry.path, entry.path).toMatch(/\.test\.tsx?$/u);
        else expect(entry.path, entry.path).not.toMatch(/\.test\.tsx?$/u);
        if (entry.kind === "script") expect(entry.path).toMatch(/^scripts\//u);
        expect(entry.note.length).toBeGreaterThan(10);
      }
    }
  });

  it("counts its own contents instead of stating them", () => {
    const { summary } = pack;
    expect(summary.articles.total).toBe(9);
    expect(summary.articles.implemented + summary.articles.partially + summary.articles["not-started"]).toBe(9);
    expect(summary.gaps).toBe(new Set(articles.flatMap((article) => article.gaps)).size);
    expect(summary.testFiles).toBeLessThan(summary.evidenceFiles);
    expect(summary.testFiles).toBeGreaterThan(10);
    expect(summary.capabilities.highRisk + summary.capabilities.likelyOutside + summary.capabilities.conditional).toBe(capabilities.length);
    expect(summary.effective).toEqual({ implemented: summary.articles.implemented, partially: summary.articles.partially, "not-started": summary.articles["not-started"] });
  });

  it("describes the system without claiming a provider, a deployer or an operational stage", () => {
    expect(pack.dataMode).toBe("synthetic");
    expect(pack.system.provider).toContain("DEC-01");
    expect(pack.system.deployer).toContain("DEC-01");
    expect(pack.system.stage).toContain("synthetic");
    expect(pack.system.prohibitedUses.join(" ")).toContain("Autonomous emergency dispatch");
    expect(pack.disclaimer).toContain("not legal advice");
  });

  it("rejects a generation time that is not a date", () => {
    expect(() => buildEvidencePack({ generatedAt: "yesterday" })).toThrow(RangeError);
  });
});

describe("risk classification per capability", () => {
  const pack = buildEvidencePack({ generatedAt: GENERATED_AT });
  const byId = Object.fromEntries(pack.capabilities.map((capability) => [capability.id, capability]));

  it("covers the seven capabilities and marks the classification as to be confirmed with counsel", () => {
    expect(pack.capabilities.map((capability) => capability.id)).toEqual([
      "transcription-translation", "fact-extraction", "triage-guidance", "dispatch-proposals", "non-urgent-automation", "incident-drafting", "qa-copilot"
    ]);
    expect(pack.counselNotice.toLowerCase()).toContain("to be confirmed with counsel");
    expect(pack.counselNotice).toContain("transcription");
    expect(pack.counselNotice).toContain("19 May 2026");
  });

  it("treats transcription as outside 5(d) and urgency classification and dispatch prioritisation as high-risk", () => {
    expect(byId["transcription-translation"].tier).toBe("likely-outside");
    expect(byId["triage-guidance"].tier).toBe("high-risk");
    expect(byId["dispatch-proposals"].tier).toBe("high-risk");
    expect(byId["non-urgent-automation"].tier).toBe("high-risk");
    expect(byId["dispatch-proposals"].reasoning).toContain("human pressing approve");
  });

  it("flags the worker-monitoring angle of the QA copilot", () => {
    expect(byId["qa-copilot"].tier).toBe("conditional");
    expect(byId["qa-copilot"].reasoning).toContain("4(b)");
    expect(byId["qa-copilot"].alsoCheck.join(" ")).toContain("WRK-006");
  });
});

describe("autonomy matrix", () => {
  const { autonomy } = buildEvidencePack({ generatedAt: GENERATED_AT });

  it("keeps dispatch proposals recommendation-only and bounded autonomy off the emergency path", () => {
    expect(autonomy.summary.dispatchProposalLevel).toBe(1);
    expect(autonomy.summary.highestCeilingOnEmergencyPath).toBeLessThanOrEqual(2);
    expect(autonomy.summary.boundedAgents).toEqual(["Non-Urgent Contact Agent"]);
    expect(agents.filter((agent) => agent.level === 3).every((agent) => !agent.emergencyPath)).toBe(true);
    expect(autonomy.agents.every((agent) => agent.level <= agent.ceiling)).toBe(true);
    expect(autonomy.agents.every((agent) => agent.enforcement.length > 0)).toBe(true);
    expect(autonomy.agents.find((agent) => agent.agent === "Incident Record Agent")?.level).toBe(2);
  });

  it("states the human-in-command rule and the four levels", () => {
    expect(autonomy.rule).toContain("a human decides every emergency dispatch");
    expect(autonomy.rule).toContain("silence or a timeout is never approval");
    expect(autonomy.rule).toContain("gliding autonomy");
    expect(Object.keys(autonomy.levels)).toEqual(["0", "1", "2", "3"]);
  });
});

describe("timeline and open decisions", () => {
  it("counts the days to the date the high-risk obligations apply", () => {
    const pack = buildEvidencePack({ generatedAt: GENERATED_AT });
    expect(pack.timeline.deadline).toBe(targets.aiActHighRiskApplies);
    expect(pack.timeline.daysRemaining).toBe(Math.round((Date.UTC(2027, 11, 2) - Date.UTC(2026, 10, 21)) / 86_400_000));
    expect(pack.timeline.daysRemaining).toBe(376);
    expect(pack.timeline.deadlineSource.url).toContain("europarl.europa.eu");
    const due = pack.timeline.milestones.map((milestone) => milestone.due);
    expect(due).toEqual([...due].sort());
    expect(pack.timeline.milestones.at(-1)?.due).toBe(targets.aiActHighRiskApplies);
    expect(pack.timeline.milestones.every((milestone) => milestone.state === "upcoming")).toBe(true);
    expect(pack.timeline.milestones.filter((milestone) => milestone.basis === "legal-deadline").map((milestone) => milestone.id)).toEqual(["rtt", "applies"]);
  });

  it("marks passed milestones and the date itself once it arrives", () => {
    const late = buildEvidencePack({ generatedAt: "2027-12-02T10:00:00.000Z" });
    expect(late.timeline.daysRemaining).toBe(0);
    expect(late.timeline.milestones.at(-1)?.state).toBe("applies");
    expect(late.timeline.milestones[0].state).toBe("past-due");
    expect(buildEvidencePack({ generatedAt: "2028-01-15T00:00:00Z" }).timeline.daysRemaining).toBeLessThan(0);
  });

  it("keeps the open decisions in step with the documents they are copied from", () => {
    const requirements = readFileSync(repoPath("docs/regulatory-requirements.md"), "utf8");
    for (const decision of regulatoryDecisions) {
      expect(requirements, decision.id).toContain(`| ${decision.id} | ${decision.decision} | ${decision.approvers} |`);
    }
    expect([...requirements.matchAll(/^\| (DEC-\d+) \|/gmu)].map((match) => match[1])).toEqual(regulatoryDecisions.map((decision) => decision.id));
    const architecture = readFileSync(repoPath("PPT/112.md"), "utf8");
    for (const decision of architectureDecisions) expect(architecture, decision.id).toContain(decision.decision);
    const pack = buildEvidencePack({ generatedAt: GENERATED_AT });
    expect(pack.openDecisions.regulatory).toHaveLength(12);
    expect(pack.openDecisions.architecture).toHaveLength(7);
  });
});

describe("live facts", () => {
  it("reads the real health and evaluation bodies", () => {
    expect(parseHealth(healthBody)).toEqual({
      status: "ok", service: "northstar-112-poc", version: "0.1.0", mode: "simulation", timestamp: "2026-11-21T04:24:00.000Z",
      circuits: [{ name: "azure-speech", state: "closed" }, { name: "azure-maps", state: "closed" }], queue: { inFlight: 0, waiting: 0 }
    });
    const evaluation = parseEvaluation(realEvaluationBody);
    expect(evaluation?.scenarios).toBeGreaterThanOrEqual(12);
    expect(evaluation?.dataMode).toBe("synthetic");
    expect(evaluation?.auditCoverage).toBe(100);
    expect(evaluation?.humanApprovalEnforcement).toBe(100);
    expect(evaluation?.limitations).toBeGreaterThan(0);
  });

  it("ignores anything that is not a health or evaluation response", () => {
    for (const garbage of [undefined, null, 7, "ok", [], {}, { status: 5 }]) expect(parseHealth(garbage)).toBeUndefined();
    for (const garbage of [undefined, null, [], {}, { summary: {} }, { summary: { scenarios: "14" } }]) expect(parseEvaluation(garbage)).toBeUndefined();
    expect(liveFactsFrom({ health: "<html>", evaluation: undefined }, GENERATED_AT)).toBeUndefined();
    expect(liveFactsFrom({ health: healthBody }, GENERATED_AT)?.evaluation).toBeUndefined();
    expect(parseHealth({ status: "ok", dependencies: [null, { name: "x" }, { name: "y", state: "open" }] })?.circuits).toEqual([{ name: "y", state: "open" }]);
  });

  it("runs every defined hook against live facts and passes on the healthy synthetic system", () => {
    const pack = buildEvidencePack({ generatedAt: GENERATED_AT, live: goodFacts() });
    const referenced = new Set(articles.flatMap((article) => article.liveChecks));
    expect(new Set(liveCheckDefinitions.map((definition) => definition.id))).toEqual(referenced);
    expect(pack.live.available).toBe(true);
    expect(pack.live.facts.map((fact) => fact.label)).toEqual(expect.arrayContaining(["Service", "Mode", "Evaluation scenarios", "Audit coverage"]));
    expect(check(pack, "mode-simulation")?.result).toBe("pass");
    expect(check(pack, "circuits-closed")?.observed).toBe("2 of 2 circuits closed");
    expect(check(pack, "audit-coverage")?.result).toBe("pass");
    expect(check(pack, "human-approval-enforced")?.result).toBe("pass");
    expect(check(pack, "evaluation-data-mode")?.result).toBe("pass");
    expect(check(pack, "evaluation-limitations")?.result).toBe("pass");
    expect(pack.summary.liveChecks.fail).toBe(0);
    expect(pack.summary.liveChecks.unavailable).toBe(0);
    expect(pack.summary.effective).toEqual({ implemented: pack.summary.articles.implemented, partially: pack.summary.articles.partially, "not-started": pack.summary.articles["not-started"] });
  });

  it("degrades to 'live facts unavailable' without inventing a result", () => {
    const pack = buildEvidencePack({ generatedAt: GENERATED_AT });
    expect(pack.live.available).toBe(false);
    expect(pack.live.note).toContain("Live facts unavailable");
    const checks = pack.articles.flatMap((article) => article.liveChecks);
    expect(checks.length).toBeGreaterThan(5);
    expect(checks.every((entry) => entry.result === "unavailable")).toBe(true);
    expect(pack.articles.every((article) => article.effectiveStatus === article.status)).toBe(true);
    expect(pack.summary.liveChecks.unavailable).toBe(checks.length);
    expect(buildEvidencePack({ generatedAt: GENERATED_AT, live: { health: parseHealth(healthBody) } }).articles.flatMap((article) => article.liveChecks).find((entry) => entry.id === "audit-coverage")?.result).toBe("unavailable");
  });

  it("lowers a status while a live check fails", () => {
    const facts = goodFacts();
    const failing: LiveFacts = { ...facts, evaluation: facts.evaluation ? { ...facts.evaluation, auditCoverage: 80 } : undefined };
    const pack = buildEvidencePack({ generatedAt: GENERATED_AT, live: failing });
    const article = pack.articles.find((entry) => entry.article === "12");
    expect(article?.status).toBe("implemented");
    expect(article?.effectiveStatus).toBe("partially");
    expect(article?.statusNote).toContain("audit-coverage");
    expect(check(pack, "audit-coverage")?.observed).toBe("80% audit coverage");
    expect(pack.summary.effective.implemented).toBe(pack.summary.articles.implemented - 1);

    const open: LiveFacts = { ...facts, health: facts.health ? { ...facts.health, circuits: [{ name: "azure-speech", state: "open" }, { name: "azure-maps", state: "closed" }] } : undefined };
    expect(check(buildEvidencePack({ generatedAt: GENERATED_AT, live: open }), "circuits-closed")?.observed).toContain("azure-speech (open)");
  });
});

describe("rendering", () => {
  const pack = buildEvidencePack({ generatedAt: GENERATED_AT, live: goodFacts() });
  const markdown = renderMarkdown(pack);

  it("renders a Markdown dossier with every article, the counsel notice and the gaps", () => {
    expect(markdown.startsWith(`# ${pack.title}`)).toBe(true);
    for (const article of pack.articles) {
      expect(markdown).toContain(`### Article ${article.article}: ${article.title} (${article.status})`);
      for (const gap of article.gaps) expect(markdown, gap).toContain(`- ${gap}`);
    }
    expect(markdown).toContain("To be confirmed with counsel");
    expect(markdown).toContain("Annex III 4(b)");
    expect(markdown).toContain("Days from generation to 2 December 2027: 376");
    expect(markdown).toContain("| L3 |");
    expect(markdown).toContain("**implemented**");
    expect(markdown).not.toMatch(/undefined|\[object Object\]|NaN/u);
    expect(markdown.endsWith("\n")).toBe(true);
  });

  it("is reproducible and keeps every table rectangular", () => {
    expect(renderMarkdown(buildEvidencePack({ generatedAt: GENERATED_AT, live: goodFacts() }))).toBe(markdown);
    const columns = (line: string): number => line.replace(/\\\|/gu, "").split("|").length;
    const lines = markdown.split("\n");
    lines.forEach((line, index) => {
      if (!line.startsWith("| ") || !lines[index + 1]?.startsWith("| ")) return;
      expect(columns(lines[index + 1]), line).toBe(columns(line));
    });
  });

  it("renders JSON that round-trips to the same dossier", () => {
    const json = renderJson(pack);
    expect(json.endsWith("\n")).toBe(true);
    expect(JSON.parse(json)).toEqual(pack);
    expect(JSON.parse(json).articles).toHaveLength(9);
  });

  it("says plainly when live facts are unavailable", () => {
    const offline = renderMarkdown(buildEvidencePack({ generatedAt: GENERATED_AT }));
    expect(offline).toContain("Live facts unavailable");
    expect(offline).toContain("unavailable |");
  });
});

describe("cited paths", () => {
  const pack = buildEvidencePack({ generatedAt: GENERATED_AT, live: goodFacts() });

  it("exist in the repository: every evidence, enforcement and decision-source path", () => {
    const cited = collectCitedPaths(pack);
    expect(cited.length).toBeGreaterThan(40);
    const missing = cited.filter((entry) => !existsSync(repoPath(entry)));
    expect(missing).toEqual([]);
  });

  it("exist in the repository: every file path mentioned anywhere in the rendered dossier", () => {
    const withoutUrls = renderMarkdown(pack).replace(/https?:\/\/\S+/gu, "");
    const mentioned = new Set(
      [...withoutUrls.matchAll(/(?<![\w./-])(?:(?:src|docs|scripts|deploy|infra|PPT|fabric)\/[\w./-]+|(?:README|scope|poc-scope|goldencard)\.md)/gu)]
        .map((match) => match[0].replace(/[.,;:)]+$/u, ""))
    );
    expect(mentioned.size).toBeGreaterThan(40);
    expect([...mentioned].filter((entry) => !existsSync(repoPath(entry)))).toEqual([]);
    for (const cited of collectCitedPaths(pack)) expect(mentioned.has(cited), cited).toBe(true);
  });

  it("exist in the repository: every path in the JSON dossier, found by walking it", () => {
    const found = new Set<string>();
    const walk = (value: unknown): void => {
      if (Array.isArray(value)) value.forEach(walk);
      else if (typeof value === "object" && value !== null) {
        for (const [key, entry] of Object.entries(value)) {
          if ((key === "path" || key === "source") && typeof entry === "string" && /\.(md|ts|tsx|sh|js|yaml|bicep)$/u.test(entry)) found.add(entry);
          else walk(entry);
        }
      }
    };
    walk(JSON.parse(renderJson(pack)));
    expect(found.size).toBeGreaterThan(40);
    expect([...found].filter((entry) => !existsSync(repoPath(entry)))).toEqual([]);
  });
});
