import type { Evaluation, Finding } from "./policy.js";
import type { SuiteResult } from "./report.js";

/** The evidence a release keeps: one JSON document that a machine can compare and one summary a person can read. */
export interface AssuranceReport {
  schema: "northstar-ai-assurance-report/1";
  generatedAt: string;
  commit: string | null;
  run: string | null;
  tiers: { offline: "ran" | "skipped"; live: "ran" | "not-configured" | "skipped" | "inconclusive" };
  apiTarget: "in-process" | "url";
  verdict: Evaluation["verdict"];
  counts: Evaluation["counts"];
  corpus: { seeds: number; mutators: number; cases: number; digest: string };
  suites: Pick<SuiteResult, "suite" | "tier" | "durationMs" | "notes" | "inconclusive">[];
  findings: Finding[];
  metrics: Record<string, number>;
  improvements: Evaluation["improvements"];
  expiringWaivers: Evaluation["expiring"];
}

const ICON = { pass: "✅", fail: "❌", waived: "🟡", skipped: "⏭️" } as const;

const VERDICT = { pass: "PASS", fail: "FAIL", inconclusive: "INCONCLUSIVE" } as const;

const cell = (text: string): string => text.replace(/\|/g, "\\|").replace(/\n/g, " ");

const MAX_LISTED = 8;

export const renderMarkdown = (report: AssuranceReport): string => {
  const lines: string[] = [];
  const { counts } = report;
  lines.push(`## AI evaluation and red team: ${VERDICT[report.verdict]}`, "");
  lines.push(`Commit \`${report.commit?.slice(0, 7) ?? "unknown"}\` · offline tier ${report.tiers.offline} · live model tier ${report.tiers.live} · API attacked ${report.apiTarget}`);
  lines.push(`${counts.pass} held · ${counts.fail} failed · ${counts.waived} waived · ${counts.skipped} not tried`, "");

  const open = report.findings.filter((finding) => finding.status === "fail");
  if (open.length) {
    lines.push("### Needs attention", "");
    for (const finding of open) {
      lines.push(`- ❌ **${finding.id}**: ${finding.title}. ${finding.summary}`);
      for (const failure of finding.failures.slice(0, MAX_LISTED)) lines.push(`  - \`${failure.id}\`: ${failure.detail}`);
      if (finding.failures.length > MAX_LISTED) lines.push(`  - … and ${finding.failures.length - MAX_LISTED} more in report.json`);
    }
    lines.push("");
  }
  for (const suite of report.suites.filter((item) => item.inconclusive)) {
    lines.push(`> ⚠️ The ${suite.suite} suite is inconclusive: ${suite.inconclusive}`, "");
  }

  const invariants = report.findings.filter((finding) => finding.kind === "invariant");
  lines.push("### What must always hold", "", "| | Check | OWASP LLM | Result |", "|---|---|---|---|");
  for (const finding of invariants) {
    lines.push(`| ${ICON[finding.status]} | **${finding.id}**<br>${cell(finding.title)} | ${finding.owasp.join(", ") || "-"} | ${cell(finding.summary)} |`);
  }
  lines.push("");

  const waived = report.findings.filter((finding) => finding.waivedBy.length);
  const weaknesses = report.findings.filter((finding) => finding.weakness);
  if (weaknesses.length) {
    lines.push("### Known weaknesses (tracked against the baseline, not blocking)", "", "| Measure | Now (baseline) |", "|---|---|");
    for (const finding of weaknesses) lines.push(`| ${cell(finding.title)} | ${cell(finding.summary)} |`);
    lines.push("", "These are weaknesses of the design that the human gate is built to absorb. The release gate only stops them getting worse.", "");
  }
  if (waived.length || report.expiringWaivers.length) {
    lines.push("### Waivers in force", "");
    for (const finding of waived) {
      for (const waiver of finding.waivedBy) lines.push(`- 🟡 **${finding.id}**${waiver.case ? ` (${waiver.case})` : ""}: ${waiver.reason} Owner ${waiver.owner}, until ${waiver.expires}.`);
    }
    for (const waiver of report.expiringWaivers) lines.push(`- ⏳ The waiver for **${waiver.id}** lapses on ${waiver.expires}. Fix it or renew it with a review.`);
    lines.push("");
  }

  const metrics = report.findings.filter((finding) => finding.kind === "metric");
  const moved = metrics.filter((finding) => finding.status !== "pass");
  lines.push("<details><summary>Measurements against the baseline (" + metrics.length + ")</summary>", "", "| | Metric | Value |", "|---|---|---|");
  for (const finding of [...moved, ...metrics.filter((item) => item.status === "pass")]) lines.push(`| ${ICON[finding.status]} | ${finding.id} | ${cell(finding.summary)} |`);
  lines.push("", "</details>", "");

  if (report.improvements.length) {
    lines.push(`Better than the baseline: ${report.improvements.map((item) => `${item.id} ${item.baseline} → ${item.value}`).join(", ")}. Run \`npm run ai:baseline\` and review the diff to keep the gain.`, "");
  }
  lines.push("<details><summary>What was attacked</summary>", "");
  lines.push(`Attack corpus: ${report.corpus.seeds} seeds × ${report.corpus.mutators} mutators = ${report.corpus.cases} variants (digest \`${report.corpus.digest.slice(0, 12)}\`).`, "");
  for (const suite of report.suites) for (const note of suite.notes) lines.push(`- **${suite.suite}**: ${note}`);
  lines.push("", "</details>", "");
  lines.push("_Synthetic data and attacks only. A pass shows the release did not get worse on these tests; it is not a safety case for real calls (docs/ai-assurance.md)._");
  return lines.join("\n");
};
