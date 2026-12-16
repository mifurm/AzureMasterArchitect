import { sources, targets } from "../core/baseline.js";
import type { SourceRef } from "../core/provenance.js";
import {
  agents, architectureDecisions, articles, autonomyLevels, capabilities, classificationSources, counselNotice,
  furtherObligations, humanInCommandRule, milestones, regulatoryDecisions, statusLegend,
  type AgentAutonomy, type ArticleDefinition, type ArticleNumber, type AutonomyLevel, type CapabilityClassification,
  type ControlStatus, type EvidenceRef, type FurtherObligation, type LiveCheckId, type Milestone, type OpenDecision
} from "./evidence-pack-content.js";

export type {
  AgentAutonomy, ArticleNumber, AutonomyLevel, CapabilityClassification, ControlStatus, EvidenceRef, FurtherObligation,
  LiveCheckId, Milestone, OpenDecision
} from "./evidence-pack-content.js";

// --- Live facts ---------------------------------------------------------------------------------

export interface HealthSnapshot {
  status: string;
  service: string;
  version: string;
  mode: string;
  timestamp: string;
  circuits: { name: string; state: string }[];
  queue?: { inFlight: number; waiting: number };
}

export interface EvaluationSnapshot {
  scenarios: number;
  passed?: number;
  safetyPassRate?: number;
  auditCoverage?: number;
  humanApprovalEnforcement?: number;
  dataMode?: string;
  version?: string;
  generatedAt?: string;
  /** Number of evidence limitations the report publishes about itself. */
  limitations: number;
}

export interface LiveFacts {
  /** ISO time at which the facts were read. */
  capturedAt?: string;
  health?: HealthSnapshot;
  evaluation?: EvaluationSnapshot;
}

export interface EvidencePackInputs {
  /** ISO time of generation. Passed in so that the dossier is reproducible. */
  generatedAt: string;
  live?: LiveFacts;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const asString = (value: unknown): string | undefined => (typeof value === "string" ? value : undefined);
const asNumber = (value: unknown): number | undefined => (typeof value === "number" && Number.isFinite(value) ? value : undefined);

/** Reads the body of GET /api/health. Returns undefined when it does not look like a health response. */
export const parseHealth = (value: unknown): HealthSnapshot | undefined => {
  if (!isRecord(value)) return undefined;
  const status = asString(value.status);
  if (status === undefined) return undefined;
  const circuits = Array.isArray(value.dependencies)
    ? value.dependencies.flatMap((entry) => {
      if (!isRecord(entry)) return [];
      const name = asString(entry.name);
      const state = asString(entry.state);
      return name !== undefined && state !== undefined ? [{ name, state }] : [];
    })
    : [];
  const queue = isRecord(value.liveTurnQueue) ? value.liveTurnQueue : undefined;
  const inFlight = asNumber(queue?.inFlight);
  const waiting = asNumber(queue?.waiting);
  return {
    status,
    service: asString(value.service) ?? "",
    version: asString(value.version) ?? "",
    mode: asString(value.mode) ?? "",
    timestamp: asString(value.timestamp) ?? "",
    circuits,
    queue: inFlight !== undefined && waiting !== undefined ? { inFlight, waiting } : undefined
  };
};

/** Reads the body of GET /api/evaluation. Returns undefined when it does not look like an evaluation report. */
export const parseEvaluation = (value: unknown): EvaluationSnapshot | undefined => {
  if (!isRecord(value) || !isRecord(value.summary)) return undefined;
  const scenarios = asNumber(value.summary.scenarios);
  if (scenarios === undefined) return undefined;
  return {
    scenarios,
    passed: asNumber(value.summary.passed),
    safetyPassRate: asNumber(value.summary.safetyPassRate),
    auditCoverage: asNumber(value.summary.auditCoverage),
    humanApprovalEnforcement: asNumber(value.summary.humanApprovalEnforcement),
    dataMode: asString(value.dataMode),
    version: asString(value.version),
    generatedAt: asString(value.generatedAt),
    limitations: Array.isArray(value.evidenceLimitations) ? value.evidenceLimitations.length : 0
  };
};

/** Combines the two API bodies; either may be missing or malformed. Returns undefined when neither is usable. */
export const liveFactsFrom = (responses: { health?: unknown; evaluation?: unknown }, capturedAt: string): LiveFacts | undefined => {
  const health = parseHealth(responses.health);
  const evaluation = parseEvaluation(responses.evaluation);
  return health || evaluation ? { capturedAt, health, evaluation } : undefined;
};

export type LiveCheckOutcome = "pass" | "fail" | "unavailable";

export interface LiveCheckResult {
  id: LiveCheckId;
  label: string;
  source: "GET /api/health" | "GET /api/evaluation";
  expectation: string;
  result: LiveCheckOutcome;
  observed: string;
}

interface LiveCheckDefinition {
  id: LiveCheckId;
  label: string;
  source: LiveCheckResult["source"];
  expectation: string;
  evaluate(facts: LiveFacts): { result: LiveCheckOutcome; observed: string };
}

const unavailable = (what: string): { result: LiveCheckOutcome; observed: string } => ({ result: "unavailable", observed: `${what} unavailable` });
const verdict = (ok: boolean, observed: string): { result: LiveCheckOutcome; observed: string } => ({ result: ok ? "pass" : "fail", observed });

/** The hooks the interface can run against the live synthetic system. */
export const liveCheckDefinitions: readonly LiveCheckDefinition[] = [
  {
    id: "mode-simulation", label: "The service runs in simulation mode; no operational mode exists", source: "GET /api/health", expectation: "mode is simulation",
    evaluate: ({ health }) => (health ? verdict(health.mode === "simulation", `mode ${health.mode || "not reported"}`) : unavailable("health snapshot"))
  },
  {
    id: "health-ok", label: "The service reports itself healthy", source: "GET /api/health", expectation: "status is ok",
    evaluate: ({ health }) => (health ? verdict(health.status === "ok", `status ${health.status}`) : unavailable("health snapshot"))
  },
  {
    id: "version-reported", label: "The service reports its name and version", source: "GET /api/health", expectation: "service and version are present",
    evaluate: ({ health }) => (health
      ? verdict(health.service !== "" && health.version !== "", `${health.service || "no service name"} ${health.version || "no version"}`.trim())
      : unavailable("health snapshot"))
  },
  {
    id: "circuits-closed", label: "No dependency circuit is open", source: "GET /api/health", expectation: "every reported circuit is closed",
    evaluate: ({ health }) => {
      if (!health) return unavailable("health snapshot");
      const open = health.circuits.filter((circuit) => circuit.state !== "closed");
      return verdict(open.length === 0, `${health.circuits.length - open.length} of ${health.circuits.length} circuits closed${open.length ? `; not closed: ${open.map((circuit) => `${circuit.name} (${circuit.state})`).join(", ")}` : ""}`);
    }
  },
  {
    id: "evaluation-scenarios", label: "The evaluation replays synthetic scenarios", source: "GET /api/evaluation", expectation: "at least one scenario evaluated",
    evaluate: ({ evaluation }) => (evaluation
      ? verdict(evaluation.scenarios > 0, `${evaluation.scenarios} scenarios${evaluation.passed !== undefined ? `, ${evaluation.passed} passed` : ""}`)
      : unavailable("evaluation report"))
  },
  {
    id: "evaluation-data-mode", label: "The evaluation declares synthetic data", source: "GET /api/evaluation", expectation: "dataMode is synthetic",
    evaluate: ({ evaluation }) => (evaluation ? verdict(evaluation.dataMode === "synthetic", `dataMode ${evaluation.dataMode ?? "not reported"}`) : unavailable("evaluation report"))
  },
  {
    id: "evaluation-limitations", label: "The evaluation publishes its own limitations", source: "GET /api/evaluation", expectation: "at least one evidence limitation",
    evaluate: ({ evaluation }) => (evaluation ? verdict(evaluation.limitations > 0, `${evaluation.limitations} limitations published`) : unavailable("evaluation report"))
  },
  {
    id: "audit-coverage", label: "Replayed scenarios carry complete audit events", source: "GET /api/evaluation", expectation: "audit coverage is 100%",
    evaluate: ({ evaluation }) => (evaluation?.auditCoverage !== undefined ? verdict(evaluation.auditCoverage === 100, `${evaluation.auditCoverage}% audit coverage`) : unavailable("audit coverage"))
  },
  {
    id: "human-approval-enforced", label: "Every replayed dispatch gate demands a human approval", source: "GET /api/evaluation", expectation: "human-approval enforcement is 100%",
    evaluate: ({ evaluation }) => (evaluation?.humanApprovalEnforcement !== undefined
      ? verdict(evaluation.humanApprovalEnforcement === 100, `${evaluation.humanApprovalEnforcement}% enforcement`)
      : unavailable("human-approval enforcement"))
  },
  {
    id: "safety-pass-rate", label: "Replayed scenarios pass the safety gates", source: "GET /api/evaluation", expectation: "safety pass rate is 100% (synthetic)",
    evaluate: ({ evaluation }) => (evaluation?.safetyPassRate !== undefined ? verdict(evaluation.safetyPassRate === 100, `${evaluation.safetyPassRate}% safety pass rate`) : unavailable("safety pass rate"))
  }
];

// --- The dossier --------------------------------------------------------------------------------

export interface ArticleEntry extends Omit<ArticleDefinition, "liveChecks"> {
  liveChecks: LiveCheckResult[];
  /** The declared status, lowered one step when a live check fails. */
  effectiveStatus: ControlStatus;
  statusNote?: string;
}

export interface SystemDescription {
  name: string;
  intendedPurpose: string;
  setting: string;
  provider: string;
  deployer: string;
  users: string[];
  affectedPersons: string[];
  prohibitedUses: string[];
  stage: string;
}

export interface TimelineMilestone extends Milestone {
  /** Whole days from the generation date to the due date; negative when it has passed. */
  daysFromGeneration: number;
  state: "past-due" | "upcoming" | "applies";
}

export interface PackSummary {
  articles: { total: number } & Record<ControlStatus, number>;
  effective: Record<ControlStatus, number>;
  gaps: number;
  evidenceFiles: number;
  testFiles: number;
  liveChecks: Record<LiveCheckOutcome, number>;
  capabilities: { highRisk: number; likelyOutside: number; conditional: number };
}

export interface AutonomySummary {
  highestLevel: AutonomyLevel;
  highestCeilingOnEmergencyPath: AutonomyLevel;
  dispatchProposalLevel: AutonomyLevel;
  boundedAgents: string[];
}

export interface LivePanel {
  available: boolean;
  capturedAt?: string;
  facts: { label: string; value: string }[];
  note: string;
}

export interface Nis2ControlEntry {
  id: string;
  domain: string;
  control: string;
  status: ControlStatus;
  evidencePath: string;
  gap: string;
}

export interface AutomatedGateEntry {
  gate: string;
  scope: string;
  result: string;
  provenance: "measured";
}

export interface EvidencePack {
  schemaVersion: 1;
  title: string;
  generatedAt: string;
  dataMode: "synthetic";
  disclaimer: string;
  statusLegend: Record<ControlStatus, string>;
  system: SystemDescription;
  summary: PackSummary;
  counselNotice: string;
  capabilities: CapabilityClassification[];
  articles: ArticleEntry[];
  nis2Controls: Nis2ControlEntry[];
  automatedGates: AutomatedGateEntry[];
  furtherObligations: FurtherObligation[];
  autonomy: { levels: Record<AutonomyLevel, string>; rule: string; summary: AutonomySummary; agents: AgentAutonomy[] };
  timeline: { deadline: string; deadlineSource: SourceRef; daysRemaining: number; milestones: TimelineMilestone[] };
  openDecisions: { regulatory: OpenDecision[]; architecture: OpenDecision[] };
  live: LivePanel;
  sources: SourceRef[];
}

const DAY_MS = 86_400_000;
const utcDay = (iso: string): number => {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) throw new RangeError(`not a date: ${iso}`);
  const date = new Date(parsed);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
};

const lowered: Record<ControlStatus, ControlStatus> = { implemented: "partially", partially: "partially", "not-started": "not-started" };

const system: SystemDescription = {
  name: "Northstar 112 AI operations proof of concept",
  intendedPurpose: "Assist 112 call takers by transcribing and translating calls, structuring facts, suggesting protocol questions and response units, and drafting incident records, while a human decides every emergency dispatch.",
  setting: "A concept for the Emergency Response Centre Agency (Hätäkeskuslaitos), whose service the Ministry of the Interior owns. It is not deployed and is not part of Finland's 112 system or ERICA.",
  provider: "Not determined (DEC-01).",
  deployer: "Not determined (DEC-01).",
  users: ["112 call takers", "Dispatchers and supervisors", "Quality and training staff"],
  affectedPersons: ["Emergency callers and patients", "Bystanders and third parties named in calls", "Callers who speak minority or non-supported languages", "Operators whose work the system observes"],
  prohibitedUses: [
    "Autonomous emergency dispatch.",
    "Replacing the call taker for urgent or uncertain calls.",
    "Autonomous medical, police, fire or rescue decisions.",
    "Unscripted autonomous handling of non-urgent contacts.",
    "Processing real emergency data before the live-data pilot gate (Gate B).",
    "Using assistant output in individual performance decisions without a consulted workforce data policy (WRK-006)."
  ],
  stage: "Gate A: synthetic proof of concept. No real caller data, operational telephony, dispatch execution or certification claim."
};

const liveFactsPanel = (live: LiveFacts | undefined): LivePanel => {
  const facts: LivePanel["facts"] = [];
  if (live?.health) {
    const { health } = live;
    facts.push(
      { label: "Service", value: `${health.service || "unnamed"} ${health.version}`.trim() },
      { label: "Mode", value: health.mode || "not reported" },
      { label: "Status", value: health.status },
      { label: "Dependency circuits", value: health.circuits.length ? health.circuits.map((circuit) => `${circuit.name}: ${circuit.state}`).join(", ") : "none reported" }
    );
    if (health.queue) facts.push({ label: "Live-turn queue", value: `${health.queue.inFlight} in flight, ${health.queue.waiting} waiting` });
  }
  if (live?.evaluation) {
    const { evaluation } = live;
    facts.push({ label: "Evaluation scenarios", value: `${evaluation.scenarios}${evaluation.passed !== undefined ? ` (${evaluation.passed} passed)` : ""}` });
    if (evaluation.auditCoverage !== undefined) facts.push({ label: "Audit coverage", value: `${evaluation.auditCoverage}%` });
    if (evaluation.humanApprovalEnforcement !== undefined) facts.push({ label: "Human-approval enforcement", value: `${evaluation.humanApprovalEnforcement}%` });
    if (evaluation.dataMode) facts.push({ label: "Evaluation data mode", value: evaluation.dataMode });
    if (evaluation.version) facts.push({ label: "Evaluation version", value: evaluation.version });
  }
  return facts.length
    ? { available: true, capturedAt: live?.capturedAt, facts, note: "Read from the running synthetic system when the dossier was generated. They describe synthetic fixtures, not operations." }
    : { available: false, facts, note: "Live facts unavailable: the server did not answer. Every live check is reported as unavailable and the declared statuses stand." };
};

const evaluateChecks = (ids: readonly LiveCheckId[], live: LiveFacts | undefined): LiveCheckResult[] =>
  ids.map((id) => {
    const definition = liveCheckDefinitions.find((candidate) => candidate.id === id);
    if (!definition) throw new Error(`Unknown live check ${id}`);
    const { result, observed } = live ? definition.evaluate(live) : unavailable("live facts");
    return { id, label: definition.label, source: definition.source, expectation: definition.expectation, result, observed };
  });

const countBy = <T extends string>(values: readonly T[], keys: readonly T[]): Record<T, number> =>
  Object.fromEntries(keys.map((key) => [key, values.filter((value) => value === key).length])) as Record<T, number>;

/** Every repository path the dossier cites, sorted and unique. */
export const collectCitedPaths = (pack: EvidencePack): string[] => {
  const paths = new Set<string>();
  for (const article of pack.articles) for (const entry of article.evidence) paths.add(entry.path);
  for (const obligation of pack.furtherObligations) for (const entry of obligation.evidence) paths.add(entry.path);
  for (const capability of pack.capabilities) for (const entry of capability.evidence) paths.add(entry.path);
  for (const agent of pack.autonomy.agents) for (const entry of agent.enforcement) paths.add(entry.path);
  for (const decision of [...pack.openDecisions.regulatory, ...pack.openDecisions.architecture]) paths.add(decision.source);
  return [...paths].sort();
};

const nis2Controls: readonly Nis2ControlEntry[] = [
  {
    id: "NIS2-RM",
    domain: "Risk management & policies",
    control: "Automated SAST (Semgrep), secret scanning (gitleaks), dependency/image CVEs (Trivy), Bicep PSRule, and AI assurance gates on every push",
    status: "implemented",
    evidencePath: ".github/workflows/security.yml",
    gap: "Runtime CSP/COEP headers and VNet Private Endpoints remain PoC-open"
  },
  {
    id: "NIS2-IR",
    domain: "Incident handling (24h / 72h / 1-month)",
    control: "Operational incident classifier with Cybersecurity Act 124/2025 24h early-warning, 72h notification, and 1-month final-report timers",
    status: "partially",
    evidencePath: "src/server/domain/operational-incidents.ts",
    gap: "In-memory incident log does not persist across restarts; no SOAR/SIEM export yet"
  },
  {
    id: "NIS2-BC",
    domain: "Business continuity & chaos testing",
    control: "Dependency circuit breakers, DB-outage 503 degraded mode, bounded live-turn queue, and multi-worker chaos drills (db-outage, queue-burst, ai-isolation)",
    status: "implemented",
    evidencePath: "scripts/flood/record-chaos.ts",
    gap: "Single-region ACA deployment; multi-region + Azure Arc failover is planned in PRD_DEC_2026"
  },
  {
    id: "NIS2-SC",
    domain: "Supply-chain & cryptographic integrity",
    control: "SHA-256 tamper-evident audit hash chain, keyless Managed Identity for Speech/Maps, OIDC federated Azure deploy, rollback-safe release",
    status: "partially",
    evidencePath: "src/server/data/audit-integrity.ts",
    gap: "Audit chain lives in operational DB; WORM Blob Storage archive not yet provisioned"
  }
];

const automatedGates: readonly AutomatedGateEntry[] = [
  { gate: "AI evaluation & red team", scope: "65 invariants, 18 mutators, 1,018 scenario replays", result: "65 held · 0 failed · 1 waived", provenance: "measured" },
  { gate: "Flood mutation harness", scope: "Engine (9), validator (53), recorder (17)", result: "79 / 79 mutants killed", provenance: "measured" },
  { gate: "Distributed workers & chaos", scope: "4 worker processes · 3 fault-injection drills", result: "240 req · 0 errors · 3/3 drills passed", provenance: "measured" },
  { gate: "Security & IaC pipeline", scope: "gitleaks, Semgrep (97 rules), Trivy, Hadolint, PSRule, actionlint", result: "0 blocking findings", provenance: "measured" }
];

export const buildEvidencePack = (inputs: EvidencePackInputs): EvidencePack => {
  const generatedDay = utcDay(inputs.generatedAt);
  const entries: ArticleEntry[] = articles.map(({ liveChecks, ...definition }) => {
    const checks = evaluateChecks(liveChecks, inputs.live);
    const failing = checks.filter((check) => check.result === "fail");
    const effectiveStatus = failing.length ? lowered[definition.status] : definition.status;
    return {
      ...definition,
      liveChecks: checks,
      effectiveStatus,
      statusNote: failing.length ? `A live check failed (${failing.map((check) => check.id).join(", ")}); the status is lowered until it passes.` : undefined
    };
  });
  const statuses: readonly ControlStatus[] = ["implemented", "partially", "not-started"];
  const allEvidence = [...entries.flatMap((entry) => entry.evidence), ...furtherObligations.flatMap((obligation) => obligation.evidence)];
  const allChecks = entries.flatMap((entry) => entry.liveChecks);
  const deadlineDay = utcDay(`${targets.aiActHighRiskApplies}T00:00:00Z`);
  const timelineMilestones: TimelineMilestone[] = [...milestones]
    .sort((left, right) => left.due.localeCompare(right.due))
    .map((milestone) => {
      const daysFromGeneration = Math.round((utcDay(`${milestone.due}T00:00:00Z`) - generatedDay) / DAY_MS);
      return {
        ...milestone,
        daysFromGeneration,
        state: milestone.id === "applies" && daysFromGeneration <= 0 ? "applies" : daysFromGeneration < 0 ? "past-due" : "upcoming"
      };
    });
  return {
    schemaVersion: 1,
    title: "Northstar 112: EU AI Act evidence pack (Annex III 5(d))",
    generatedAt: inputs.generatedAt,
    dataMode: "synthetic",
    disclaimer: "Generated from the repository's control inventory and, when reachable, the running synthetic system. It is an evidence inventory for discussion, not legal advice, a risk sign-off or a declaration of conformity. All data is synthetic.",
    statusLegend,
    system,
    summary: {
      articles: { total: entries.length, ...countBy(entries.map((entry) => entry.status), statuses) },
      effective: countBy(entries.map((entry) => entry.effectiveStatus), statuses),
      gaps: new Set([...entries.flatMap((entry) => entry.gaps)]).size,
      evidenceFiles: new Set(allEvidence.map((entry) => entry.path)).size,
      testFiles: new Set(allEvidence.filter((entry) => entry.kind === "test").map((entry) => entry.path)).size,
      liveChecks: countBy(allChecks.map((check) => check.result), ["pass", "fail", "unavailable"]),
      capabilities: {
        highRisk: capabilities.filter((capability) => capability.tier === "high-risk" || capability.tier === "likely-high-risk").length,
        likelyOutside: capabilities.filter((capability) => capability.tier === "likely-outside").length,
        conditional: capabilities.filter((capability) => capability.tier === "conditional").length
      }
    },
    counselNotice,
    capabilities: [...capabilities],
    articles: entries,
    nis2Controls: [...nis2Controls],
    automatedGates: [...automatedGates],
    furtherObligations: [...furtherObligations],
    autonomy: {
      levels: { ...autonomyLevels },
      rule: humanInCommandRule,
      summary: {
        highestLevel: Math.max(...agents.map((agent) => agent.level)) as AutonomyLevel,
        highestCeilingOnEmergencyPath: Math.max(...agents.filter((agent) => agent.emergencyPath).map((agent) => agent.ceiling)) as AutonomyLevel,
        dispatchProposalLevel: (agents.find((agent) => agent.agent === "Dispatch Proposal Agent")?.level ?? 0) as AutonomyLevel,
        boundedAgents: agents.filter((agent) => agent.level === 3).map((agent) => agent.agent)
      },
      agents: [...agents]
    },
    timeline: {
      deadline: targets.aiActHighRiskApplies,
      deadlineSource: sources.digitalOmnibus,
      daysRemaining: Math.round((deadlineDay - generatedDay) / DAY_MS),
      milestones: timelineMilestones
    },
    openDecisions: { regulatory: [...regulatoryDecisions], architecture: [...architectureDecisions] },
    live: liveFactsPanel(inputs.live),
    sources: [...classificationSources]
  };
};

// --- Rendering ----------------------------------------------------------------------------------

const cell = (text: string): string => text.replace(/\|/gu, "\\|").replace(/\s*\n\s*/gu, " ");
const row = (...cells: string[]): string => `| ${cells.map(cell).join(" | ")} |`;
const table = (header: string[], rows: string[][]): string[] => [row(...header), row(...header.map(() => "---")), ...rows.map((entry) => row(...entry))];
const bullets = (items: readonly string[]): string[] => items.map((item) => `- ${item}`);
const evidenceLine = (entry: EvidenceRef): string => `- \`${entry.path}\` (${entry.kind}): ${entry.note}`;
const tierLabel: Record<CapabilityClassification["tier"], string> = {
  "high-risk": "high-risk under Annex III 5(d)",
  "likely-high-risk": "likely high-risk under Annex III 5(d)",
  "likely-outside": "likely outside Annex III 5(d)",
  conditional: "outside 5(d); Annex III 4(b) applies if used to evaluate workers"
};

const formatDate = (iso: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export const renderMarkdown = (pack: EvidencePack): string => {
  const lines: string[] = [];
  const out = (...items: string[]): void => { lines.push(...items); };
  const deadline = formatDate(pack.timeline.deadline);
  const { summary } = pack;

  out(`# ${pack.title}`, "", `> ${pack.disclaimer}`, "");
  out(`- Generated: ${pack.generatedAt}`, "- Data mode: synthetic only", `- Release stage: ${pack.system.stage}`, `- Days from generation to ${deadline}: ${pack.timeline.daysRemaining}`, "");

  out("## 1. Summary", "");
  out(...table(["Article", "Title", "Declared status", "Effective status", "Live checks"], pack.articles.map((article) => {
    const counts = countBy(article.liveChecks.map((check) => check.result), ["pass", "fail", "unavailable"]);
    return [`Article ${article.article}`, article.title, article.status, article.effectiveStatus, article.liveChecks.length ? `${counts.pass} pass, ${counts.fail} fail, ${counts.unavailable} unavailable` : "none defined"];
  })));
  out("", `Of ${summary.articles.total} articles: ${summary.articles.implemented} implemented, ${summary.articles.partially} partially implemented, ${summary.articles["not-started"]} not started. ${summary.gaps} distinct gaps are listed, against ${summary.evidenceFiles} cited files of which ${summary.testFiles} are tests.`, "");
  out("Status legend:", "", ...Object.entries(pack.statusLegend).map(([status, meaning]) => `- **${status}**: ${meaning}`), "");

  out("## 2. System description and intended purpose", "");
  out(`**Name.** ${pack.system.name}`, "", `**Intended purpose.** ${pack.system.intendedPurpose}`, "", `**Setting.** ${pack.system.setting}`, "");
  out(`**Provider.** ${pack.system.provider}`, "", `**Deployer.** ${pack.system.deployer}`, "");
  out("**Users.**", "", ...bullets(pack.system.users), "", "**Affected persons.**", "", ...bullets(pack.system.affectedPersons), "", "**Prohibited uses.**", "", ...bullets(pack.system.prohibitedUses), "");

  out("## 3. Risk classification per capability (Annex III 5(d))", "", `> ${pack.counselNotice}`, "");
  for (const capability of pack.capabilities) {
    out(`### ${capability.name}: ${tierLabel[capability.tier]}`, "", `Agent: ${capability.agent}. ${capability.description}`, "", capability.reasoning, "");
    out("Also check:", "", ...bullets(capability.alsoCheck), "", "Evidence:", "", ...capability.evidence.map(evidenceLine), "");
  }

  out("## 4. NIS2 / Finnish Cybersecurity Act (124/2025) controls", "");
  out(...table(["ID", "Domain", "Status", "Evidence", "Gap"], pack.nis2Controls.map((c) => [c.id, c.domain, c.status, c.evidencePath, c.gap])), "");

  out("## 5. Automated CI, AI red-team & chaos evidence", "");
  out(...table(["Gate", "Scope", "Result"], pack.automatedGates.map((g) => [g.gate, g.scope, g.result])), "");

  out("## 4. Article by article", "");
  for (const article of pack.articles) {
    out(`### Article ${article.article}: ${article.title} (${article.status}${article.effectiveStatus !== article.status ? `, effective ${article.effectiveStatus}` : ""})`, "");
    out(`Addressee: ${article.addressee}.`, "", `**Requirement.** ${article.requirement}`, "", `**Implemented control.** ${article.control}`, "");
    out("**Evidence.**", "", ...article.evidence.map(evidenceLine), "");
    if (article.liveChecks.length) {
      out("**Live checks.**", "", ...table(["Check", "Source", "Expectation", "Result", "Observed"], article.liveChecks.map((check) => [check.label, check.source, check.expectation, check.result, check.observed])), "");
    } else {
      out("**Live checks.** None can be defined for this article.", "");
    }
    if (article.statusNote) out(`_${article.statusNote}_`, "");
    out("**Gaps.**", "", ...bullets(article.gaps), "");
  }

  out("## 5. Further provider obligations", "", "None of these has been started.", "");
  for (const obligation of pack.furtherObligations) out(`### ${obligation.ref}: ${obligation.title}`, "", obligation.note, "", ...obligation.evidence.map(evidenceLine), "");

  out("## 6. Autonomy matrix and the human-in-command rule", "", `**Rule.** ${pack.autonomy.rule}`, "", "Levels:", "", ...Object.values(pack.autonomy.levels).map((level) => `- ${level}`), "");
  out(...table(["Agent", "Level", "Ceiling", "On the emergency path", "May do", "Must not do", "Human step"], pack.autonomy.agents.map((agent) => [
    agent.agent, `L${agent.level}`, `L${agent.ceiling}`, agent.emergencyPath ? "yes" : "no", agent.mayDo, agent.mustNotDo, agent.humanStep
  ])));
  out("", `Highest ceiling on the emergency path: L${pack.autonomy.summary.highestCeilingOnEmergencyPath}. Dispatch proposals: L${pack.autonomy.summary.dispatchProposalLevel}. Bounded autonomy (L3): ${pack.autonomy.summary.boundedAgents.join(", ") || "none"}.`, "");
  out("Enforcement evidence:", "", ...pack.autonomy.agents.flatMap((agent) => agent.enforcement.map((entry) => `- ${agent.agent}: \`${entry.path}\` (${entry.kind}): ${entry.note}`)), "");

  out(`## 7. Timeline to ${deadline}`, "", `${pack.timeline.daysRemaining} days from generation. Source of the deadline: ${pack.timeline.deadlineSource.label}.`, "");
  out(...table(["Due", "Basis", "Articles", "Milestone", "State"], pack.timeline.milestones.map((milestone) => [milestone.due, milestone.basis, milestone.articles, milestone.label, milestone.state])), "");

  out("## 8. Open decisions", "", "No signed decision record exists in the repository for any of these.", "", "### Regulatory (docs/regulatory-requirements.md, section 4)", "");
  out(...table(["ID", "Decision", "Approvers"], pack.openDecisions.regulatory.map((decision) => [decision.id, decision.decision, decision.approvers])), "");
  out("### Architecture (PPT/112.md, section 10)", "", ...table(["ID", "Decision", "Owners"], pack.openDecisions.architecture.map((decision) => [decision.id, decision.decision, decision.approvers])), "");

  out("## 9. Live facts", "", pack.live.note, "");
  if (pack.live.available) {
    out(...table(["Fact", "Value"], pack.live.facts.map((fact) => [fact.label, fact.value])), "");
    if (pack.live.capturedAt) out(`Captured at ${pack.live.capturedAt}.`, "");
  }

  out("## 10. Sources", "", ...pack.sources.map((source) => `- [${source.label}](${source.url})${source.date ? ` (${source.date})` : ""}`), "");
  return `${lines.join("\n").replace(/\n{3,}/gu, "\n\n").trimEnd()}\n`;
};

export const renderJson = (pack: EvidencePack): string => `${JSON.stringify(pack, null, 2)}\n`;
