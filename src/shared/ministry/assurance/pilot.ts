import { actual2025, sources, targets } from "../core/baseline.js";
import { languages } from "../core/languages.js";
import type { Provenance, SourceRef } from "../core/provenance.js";
import { createRng, type Rng } from "../core/rng.js";
import { incidentClasses, type IncidentClass, type QaLanguage } from "./qa-lexicon.js";

export { achievedPower, detectableEffect, requiredSampleSize, type DesignKind, type PowerInput, type PowerOptions, type SampleSize } from "./power.js";

// --- Mittari 5 timeline -----------------------------------------------------------------------

export interface TimelineEntry {
  id: string;
  /** Calendar year, for ordering. */
  year: number;
  when: string;
  label: string;
  detail: string;
  /** Agreed or published facts versus dates this design proposes. */
  basis: "agreed" | "proposed";
  provenance: Provenance;
  source?: SourceRef;
}

/** The case-study finish-line hypotheses (scope.md). Hypotheses to be tested, never results. */
export const PILOT_HYPOTHESES = { handlingTimeReduction: 0.15, reportingEffortReduction: 0.6, nonUrgentDeflection: 0.3 } as const;

export const mittari5Timeline: readonly TimelineEntry[] = [
  {
    id: "map", year: targets.aiOpportunitiesMappedYear, when: `${targets.aiOpportunitiesMappedYear}`, basis: "agreed", provenance: "target",
    label: "AI opportunities mapped",
    detail: "Mittari 5 (future technologies): the Agency maps its AI opportunities, with ethical and data-security review. This showcase and the evidence pack are mapping artefacts.",
    source: sources.performanceAgreement
  },
  {
    id: "decide", year: targets.aiOpportunitiesMappedYear, when: `${targets.aiOpportunitiesMappedYear}, second half`, basis: "proposed", provenance: "target",
    label: "Classification and scope decided",
    detail: "Counsel confirms the Annex III 5(d) classification per capability (DEC-01, DEC-02); the training-room protocol is agreed with employee representatives."
  },
  {
    id: "training-room", year: targets.aiPilotYear, when: `${targets.aiPilotYear}, first half`, basis: "proposed", provenance: "target",
    label: "Training-room crossover",
    detail: "8–12 trainee operators handle scripted role-play calls with and without the assistant: the first place real humans are measured without real calls."
  },
  {
    id: "rtt", year: 2027, when: targets.realTimeTextDeadline, basis: "agreed", provenance: "target",
    label: "Real-time text deadline",
    detail: "Emergency real-time text goes live nationally. It competes with the pilot for the same operators, systems and attention.",
    source: sources.rtt
  },
  {
    id: "pilot", year: targets.aiPilotYear, when: `${targets.aiPilotYear}`, basis: "agreed", provenance: "target",
    label: "AI piloted",
    detail: "Mittari 5: pilots run in 2027. This design reads it as Shadow, then Assist, with a human deciding everything throughout.",
    source: sources.performanceAgreement
  },
  {
    id: "ai-act", year: 2027, when: targets.aiActHighRiskApplies, basis: "agreed", provenance: "target",
    label: "AI Act high-risk obligations apply",
    detail: "Annex III 5(d) systems must meet the high-risk obligations from this date. Operational use after it needs the evidence pack complete.",
    source: sources.digitalOmnibus
  }
];

// --- KPIs and phases --------------------------------------------------------------------------

export type KpiId =
  | "alarm-delay-median" | "silent-error-rate" | "critical-entity-accuracy" | "sus" | "nasa-tlx"
  | "override-rate" | "answer-time" | "erica-incidents" | "handling-time";

export interface Kpi {
  id: KpiId;
  label: string;
  definition: string;
  threshold: string;
  /** What kind of statement the threshold is. Observed levels are always measured by the pilot. */
  provenance: Provenance;
  baseline?: string;
  sources?: SourceRef[];
}

/** Proposed band for the share of assistant output that operators override or edit. To be set from training-room data. */
export const OVERRIDE_RATE_BAND = { low: 0.05, high: 0.4 } as const;
export const SUS_THRESHOLD = 68;

const percent = (value: number): string => `${Math.round(value * 100)}%`;

export const kpis: Readonly<Record<KpiId, Kpi>> = {
  "alarm-delay-median": {
    id: "alarm-delay-median", label: "Alarm-delay median, EMS A tasks", provenance: "target",
    definition: "Median seconds from answering to the alarm for EMS tasks assessed as class A, from ERICA timestamps.",
    threshold: `At most ${targets.alarmDelayMedianSeconds.emsATasks} s and no worse than the centre's own pre-pilot baseline.`,
    sources: [sources.performanceAgreement, sources.budget2027]
  },
  "silent-error-rate": {
    id: "silent-error-rate", label: "Silent-error rate", provenance: "unmeasured",
    definition: "Share of critical errors (address, number, symptom, instruction) that the assistant shows without a warning and the operator does not correct.",
    threshold: "Threshold fixed in Discover (AIQ-003). Critical-error rates outrank average model scores (PPT/112.md §8).",
    baseline: "Not measurable on synthetic data."
  },
  "critical-entity-accuracy": {
    id: "critical-entity-accuracy", label: "Critical-entity accuracy per language", provenance: "unmeasured",
    definition: "Accuracy of locations, numbers, symptoms and instructions, reported separately for each language with a confidence interval.",
    threshold: "The lower confidence bound must clear an agreed floor per language. A language that misses it is withdrawn, never averaged away.",
    baseline: "No expert-reviewed Finnish or Swedish emergency audio set exists in this repository."
  },
  sus: {
    id: "sus", label: "System Usability Scale", provenance: "target",
    definition: "Operators' SUS score for the assistant after the training-room and live sessions.",
    threshold: `At least ${SUS_THRESHOLD}, the commonly cited average SUS score.`
  },
  "nasa-tlx": {
    id: "nasa-tlx", label: "NASA-TLX workload", provenance: "target",
    definition: "Self-reported workload during assisted and unassisted calls.",
    threshold: "Not above the unassisted baseline. The non-inferiority margin is set in Discover."
  },
  "override-rate": {
    id: "override-rate", label: "Override-rate band", provenance: "target",
    definition: "Share of assistant output that operators correct, reject or override.",
    threshold: `Inside ${percent(OVERRIDE_RATE_BAND.low)}–${percent(OVERRIDE_RATE_BAND.high)} (proposed). Below it suggests automation bias, above it suggests unhelpful output.`
  },
  "answer-time": {
    id: "answer-time", label: "Answer-time KPIs unaffected", provenance: "target",
    definition: "Mean answer time and the share of calls answered within 30 seconds.",
    threshold: `Mean below ${targets.meanAnswerSecondsBelow} s and at least ${targets.answeredWithin30sPercent}% within 30 s, and no worse than the baseline.`,
    baseline: `${actual2025.meanAnswerSeconds} s mean and ${actual2025.answeredWithin30sPercent}% within 30 s in 2025 (published).`,
    sources: [sources.accounts2025, sources.performanceAgreement]
  },
  "erica-incidents": {
    id: "erica-incidents", label: "AI-attributable ERICA incidents", provenance: "target",
    definition: "Incidents in ERICA, telephony or alerting that an investigation attributes to the AI plane.",
    threshold: `Zero, with the ERICA availability target of ${targets.ericaAvailabilityPercent}% unaffected.`,
    sources: [sources.performanceAgreement]
  },
  "handling-time": {
    id: "handling-time", label: "Call-handling time", provenance: "unmeasured",
    definition: "Time from answering to completing the call, per condition.",
    threshold: `Hypothesis of a ${percent(PILOT_HYPOTHESES.handlingTimeReduction)} reduction (scope.md). Measured in the training room first and never assumed.`
  }
};

export const kpiList: readonly Kpi[] = Object.values(kpis);

export type PhaseId = "discover" | "shadow" | "assist" | "approve" | "expand" | "scale";
export type KpiRole = "move" | "hold" | "measure";

export interface PhaseKpi {
  kpi: KpiId;
  /** Must move towards its threshold, must not get worse than baseline, or is only measured in this phase. */
  role: KpiRole;
}

export interface PilotPhase {
  id: PhaseId;
  order: number;
  name: string;
  summary: string;
  /** Whether the phase falls inside the Mittari 5 pilot year or beyond it. */
  scope: "inside Mittari 5" | "beyond the 2027 pilot";
  environment: string;
  humans: string;
  gate: string;
  entry: string[];
  exit: string[];
  stop: string[];
  kpis: PhaseKpi[];
}

const highRiskDate = new Date(`${targets.aiActHighRiskApplies}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export const pilotPhases: readonly PilotPhase[] = [
  {
    id: "discover", order: 1, name: "Discover", scope: "inside Mittari 5", gate: "Gate A: synthetic only",
    summary: "Settle interfaces, permissions, legal basis and security, and measure operators with and without the assistant in the training room.",
    environment: "Training room, scripted role-play calls, synthetic data only",
    humans: "8–12 trainee operators handle scripted calls with and without the assistant. No real caller is involved.",
    entry: [
      "AI opportunities mapped (Mittari 5) and a named pilot owner (GOV-002)",
      "Training-room protocol, scripts and measures agreed with employee representatives (WRK-005)",
      "Classification questions DEC-01 and DEC-02 opened with counsel"
    ],
    exit: [
      "ERICA and telephony interfaces, audio permissions, legal basis, security approach, peak concurrency and WAN topology documented (PPT/112.md §9, step 1)",
      "Crossover completed with the planned cohort: handling time, SUS, NASA-TLX and override behaviour measured against the unassisted condition",
      "Threshold per KPI and per language approved (AIQ-003); the relevance (osuvuus) measure agreed with STM and THL",
      "DPIA and FRIA scoped; no real data used"
    ],
    stop: [
      "A trainee or observer reports an unsafe or misleading output that is unresolved before the next session",
      "No lawful route to process real audio in Shadow can be identified",
      "Scripts or data turn out to contain real caller information"
    ],
    kpis: [
      { kpi: "handling-time", role: "measure" }, { kpi: "sus", role: "measure" }, { kpi: "nasa-tlx", role: "measure" },
      { kpi: "override-rate", role: "measure" }, { kpi: "critical-entity-accuracy", role: "measure" }
    ]
  },
  {
    id: "shadow", order: 2, name: "Shadow", scope: "inside Mittari 5", gate: "Gate B: live-data pilot approval",
    summary: "Run authorised AI processing on real calls without affecting operator screens or ERICA; benchmark quality and latency.",
    environment: "Real calls, output hidden from operators, independent reviewers",
    humans: "Operators see nothing new. Reviewers compare the assistant's output with an independent reference.",
    entry: [
      "Gate B approvals signed: DEC-01 to DEC-12 as applicable, DPIA, FRIA, lawful basis and an authorised, isolated audio gateway",
      "Training-room results reviewed by the governance board (GOV-009)",
      "Method for an independently adjudicated reference corpus agreed"
    ],
    exit: [
      "Per-language critical-entity accuracy has a confidence interval above its floor for Finnish and Swedish; other languages stay out of scope until they do",
      "Silent-error rate measured on complete denominators and below its threshold",
      "Transcript and translation latency within budget at peak concurrency",
      "Isolation verified: no change in answer time, alarm delay or ERICA behaviour"
    ],
    stop: [
      "Any measurable effect on call answering, routing, alerting or ERICA",
      "Any unauthorised access to audio or transcripts",
      "A language misses its floor: withdraw that language"
    ],
    kpis: [
      { kpi: "critical-entity-accuracy", role: "move" }, { kpi: "silent-error-rate", role: "move" },
      { kpi: "answer-time", role: "hold" }, { kpi: "erica-incidents", role: "hold" }
    ]
  },
  {
    id: "assist", order: 3, name: "Assist", scope: "inside Mittari 5", gate: "Gate C: controlled operational pilot",
    summary: "Read-only transcript and incoming translation for operators, with clear uncertainty and the interpreter fallback.",
    environment: "Real calls, a few seats, read-only assistance",
    humans: "Operators read the transcript and translation and decide everything. The assistant cannot act.",
    entry: [
      "Shadow exit criteria met",
      "Workforce consultation complete and training delivered (WRK-001 to WRK-003)",
      "Stop and rollback exercised (MON-005, MED-009)",
      "Manual fallback drill passed with the assistant switched off (SEC-008)"
    ],
    exit: [
      `SUS at or above ${SUS_THRESHOLD}`,
      "NASA-TLX not above the unassisted baseline",
      "Override rate inside its band",
      "Alarm-delay median no worse than baseline; answer-time KPIs unaffected",
      "Zero AI-attributable ERICA incidents"
    ],
    stop: [
      "Silent-error rate above its threshold",
      "Override rate falls below the band (rubber-stamping) or rises above it",
      "NASA-TLX worse than baseline",
      "Any AI-attributable ERICA incident, or any use of assistant data in an individual performance review (WRK-006)"
    ],
    kpis: [
      { kpi: "sus", role: "move" }, { kpi: "nasa-tlx", role: "hold" }, { kpi: "override-rate", role: "move" },
      { kpi: "alarm-delay-median", role: "hold" }, { kpi: "answer-time", role: "hold" },
      { kpi: "erica-incidents", role: "hold" }, { kpi: "handling-time", role: "measure" }
    ]
  },
  {
    id: "approve", order: 4, name: "Approve", scope: "beyond the 2027 pilot", gate: "Gate C: controlled operational pilot",
    summary: "Evidence-linked summaries and controlled, operator-approved updates to ERICA.",
    environment: "Real calls, write access only through explicit operator approval",
    humans: "The operator reviews every summary and every proposed update. Silence is never approval (HUM-004).",
    entry: [
      "Assist exit criteria met",
      "An approved, supported ERICA write interface that requires operator confirmation",
      "Summary design reviewed for automation bias: no pre-selected acceptance"
    ],
    exit: [
      "Summary factuality and omission rates within agreed thresholds",
      "Unedited-acceptance rate inside its band",
      `Reporting effort and handling time measured against baseline (hypotheses: ${percent(PILOT_HYPOTHESES.reportingEffortReduction)} and ${percent(PILOT_HYPOTHESES.handlingTimeReduction)} lower, not assumed)`,
      "Audit replay shows what the operator saw at every approval (REC-008)"
    ],
    stop: [
      "Any ERICA write without an explicit human approval",
      "Unedited-acceptance rate above its band",
      "A summary error that reaches a dispatch decision"
    ],
    kpis: [
      { kpi: "handling-time", role: "move" }, { kpi: "override-rate", role: "move" },
      { kpi: "silent-error-rate", role: "hold" }, { kpi: "erica-incidents", role: "hold" }
    ]
  },
  {
    id: "expand", order: 5, name: "Expand", scope: "beyond the 2027 pilot", gate: "Gate C: controlled operational pilot",
    summary: "Classification suggestions, only after the safety, human-factors and resilience gates are met.",
    environment: "Real calls; suggestions are advice and the operator assigns the class",
    humans: "The operator sees a suggested class with its evidence and uncertainty, and chooses.",
    entry: [
      "Approve exit criteria met",
      "Human-factors evaluation of automation bias, anchoring and cognitive load (HUM-007)",
      "Protocol owners approved the guidance content and versions (MED-006)",
      "AI Act classification confirmed and FRIA approved (DEC-01, DEC-02, GOV-005)"
    ],
    exit: [
      "Relevance (osuvuus) of the risk assessment measured with STM and THL, with no increase in under-triage against baseline",
      "Override rate inside its band for every class and language",
      "Per-language accuracy floors still met",
      "Independent safety review signed"
    ],
    stop: [
      "Any rise in under-triage of class A",
      "Override rate leaves its band for any class",
      "Drift in languages or audio conditions beyond the agreed limit"
    ],
    kpis: [
      { kpi: "alarm-delay-median", role: "hold" }, { kpi: "silent-error-rate", role: "hold" },
      { kpi: "override-rate", role: "move" }, { kpi: "critical-entity-accuracy", role: "hold" }, { kpi: "erica-incidents", role: "hold" }
    ]
  },
  {
    id: "scale", order: 6, name: "Scale", scope: "beyond the 2027 pilot", gate: "Gate D: production",
    summary: "National capacity, hub failure, cross-centre transfer, model rollback and optional per-centre autonomy.",
    environment: "All six centres, resilience exercises",
    humans: "Operators keep working with the assistant off whenever an exercise or a failure switches it off.",
    entry: [
      "Expand exit criteria met",
      `Conformity evidence complete before the high-risk obligations apply on ${highRiskDate}`,
      "Post-market monitoring in operation (MON-001)"
    ],
    exit: [
      "Peak-concurrency and hub-failure tests passed within budget",
      "Model rollback exercised end to end",
      "With the assistant off, answer time and alarm delay stay within their baselines",
      `ERICA availability target of ${targets.ericaAvailabilityPercent}% unaffected`
    ],
    stop: [
      "Any AI-attributable loss of availability",
      "Failover or rollback misses its budget",
      "A serious incident that triggers an AI Act reporting duty"
    ],
    kpis: [{ kpi: "answer-time", role: "hold" }, { kpi: "erica-incidents", role: "hold" }, { kpi: "alarm-delay-median", role: "hold" }]
  }
];

// --- Training-room crossover ------------------------------------------------------------------

export type Condition = "assisted" | "unassisted";
export type ScriptSet = "X" | "Y";
export type SequenceId = "AX-UY" | "AY-UX" | "UX-AY" | "UY-AX";

export interface RolePlayScript {
  id: string;
  set: ScriptSet;
  /** Matched scripts in sets X and Y share a slot, an incident class and a language. */
  slot: number;
  incident: IncidentClass;
  language: QaLanguage;
  label: string;
}

export interface CrossoverSession {
  session: 1 | 2;
  condition: Condition;
  set: ScriptSet;
  /** In the order the trainee handles them. */
  scripts: RolePlayScript[];
}

export interface CrossoverRow {
  operator: string;
  sequence: SequenceId;
  sessions: [CrossoverSession, CrossoverSession];
}

export interface CrossoverBalance {
  sequenceCounts: Record<SequenceId, number>;
  /** Largest minus smallest number of trainees per sequence. */
  sequenceSpread: number;
  assistedFirst: number;
  unassistedFirst: number;
  /** Largest gap between assisted and unassisted uses of any one script. */
  scriptConditionSpread: number;
  /** Largest gap between the most and least frequent position of any one script. */
  positionSpread: number;
}

export interface CrossoverSchedule {
  seed: number | string;
  callsPerCondition: number;
  scripts: RolePlayScript[];
  rows: CrossoverRow[];
  balance: CrossoverBalance;
}

export const CROSSOVER_LIMITS = { minOperators: 8, maxOperators: 12, minCalls: 2, maxCalls: 12 } as const;

const sequences: readonly { id: SequenceId; first: { condition: Condition; set: ScriptSet }; second: { condition: Condition; set: ScriptSet } }[] = [
  { id: "AX-UY", first: { condition: "assisted", set: "X" }, second: { condition: "unassisted", set: "Y" } },
  { id: "UX-AY", first: { condition: "unassisted", set: "X" }, second: { condition: "assisted", set: "Y" } },
  { id: "AY-UX", first: { condition: "assisted", set: "Y" }, second: { condition: "unassisted", set: "X" } },
  { id: "UY-AX", first: { condition: "unassisted", set: "Y" }, second: { condition: "assisted", set: "X" } }
];

const rolePlayTemplates: readonly { incident: IncidentClass; language: QaLanguage }[] = [
  { incident: "cardiac", language: "fi" }, { incident: "fall-injury", language: "fi" }, { incident: "stroke", language: "sv" },
  { incident: "breathing", language: "fi" }, { incident: "collapse", language: "en" }, { incident: "fire", language: "fi" },
  { incident: "cardiac", language: "sv" }, { incident: "disturbance", language: "fi" }, { incident: "stroke", language: "fi" },
  { incident: "fall-injury", language: "en" }, { incident: "collapse", language: "fi" }, { incident: "breathing", language: "sv" }
];

/** Order in which a trainee handles the scripts: a row of a Latin square (Williams design for even sizes). */
export const latinSquareRow = (size: number, row: number): number[] => {
  const first = (position: number): number => {
    if (size % 2 === 1) return position;
    if (position === 0) return 0;
    return position % 2 === 1 ? (position + 1) / 2 : size - position / 2;
  };
  return Array.from({ length: size }, (_, position) => (row + first(position)) % size);
};

const shuffled = <T>(items: readonly T[], rng: Rng): T[] => {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = rng.int(0, index);
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
};

const buildScripts = (callsPerCondition: number): RolePlayScript[] =>
  (["X", "Y"] as const).flatMap((set) =>
    Array.from({ length: callsPerCondition }, (_, index) => {
      const template = rolePlayTemplates[index % rolePlayTemplates.length];
      return {
        id: `RP-${set}${String(index + 1).padStart(2, "0")}`,
        set, slot: index + 1, incident: template.incident, language: template.language,
        label: `${incidentClasses[template.incident].label}, ${languages[template.language].englishName}`
      };
    }));

/**
 * Counterbalanced two-period crossover. Each trainee handles two matched sets of scripted calls, one with and
 * one without the assistant. The four sequences balance condition order and set assignment; the order of calls
 * within a session follows a Latin square so that no script always comes first.
 */
export const generateCrossover = (options: { operators: number; callsPerCondition?: number; seed: number | string }): CrossoverSchedule => {
  const { operators } = options;
  const callsPerCondition = options.callsPerCondition ?? 6;
  if (!Number.isInteger(operators) || operators < CROSSOVER_LIMITS.minOperators || operators > CROSSOVER_LIMITS.maxOperators) {
    throw new RangeError(`operators must be an integer from ${CROSSOVER_LIMITS.minOperators} to ${CROSSOVER_LIMITS.maxOperators}`);
  }
  if (!Number.isInteger(callsPerCondition) || callsPerCondition < CROSSOVER_LIMITS.minCalls || callsPerCondition > CROSSOVER_LIMITS.maxCalls) {
    throw new RangeError(`callsPerCondition must be an integer from ${CROSSOVER_LIMITS.minCalls} to ${CROSSOVER_LIMITS.maxCalls}`);
  }
  const scripts = buildScripts(callsPerCondition);
  const bySet = (set: ScriptSet): RolePlayScript[] => scripts.filter((script) => script.set === set);
  const trainees = Array.from({ length: operators }, (_, index) => `T-${String(index + 1).padStart(2, "0")}`);
  const dealt = shuffled(trainees, createRng(`crossover:${options.seed}`));
  const offsetY = Math.floor(callsPerCondition / 2);

  const rows = dealt.map((operator, dealtIndex): CrossoverRow => {
    const sequence = sequences[dealtIndex % sequences.length];
    const session = (number: 1 | 2, part: { condition: Condition; set: ScriptSet }): CrossoverSession => {
      const order = latinSquareRow(callsPerCondition, (dealtIndex + (part.set === "Y" ? offsetY : 0)) % callsPerCondition);
      const setScripts = bySet(part.set);
      return { session: number, condition: part.condition, set: part.set, scripts: order.map((slot) => setScripts[slot]) };
    };
    return { operator, sequence: sequence.id, sessions: [session(1, sequence.first), session(2, sequence.second)] };
  }).sort((left, right) => left.operator.localeCompare(right.operator));

  const sequenceCounts = Object.fromEntries(sequences.map((sequence) => [sequence.id, 0])) as Record<SequenceId, number>;
  const uses = new Map<string, { assisted: number; unassisted: number; positions: number[] }>(
    scripts.map((script) => [script.id, { assisted: 0, unassisted: 0, positions: Array<number>(callsPerCondition).fill(0) }])
  );
  let assistedFirst = 0;
  for (const row of rows) {
    sequenceCounts[row.sequence] += 1;
    if (row.sessions[0].condition === "assisted") assistedFirst += 1;
    for (const session of row.sessions) {
      session.scripts.forEach((script, position) => {
        const tally = uses.get(script.id);
        if (!tally) return;
        tally[session.condition] += 1;
        tally.positions[position] += 1;
      });
    }
  }
  const counts = Object.values(sequenceCounts);
  const tallies = [...uses.values()];
  return {
    seed: options.seed,
    callsPerCondition,
    scripts,
    rows,
    balance: {
      sequenceCounts,
      sequenceSpread: Math.max(...counts) - Math.min(...counts),
      assistedFirst,
      unassistedFirst: operators - assistedFirst,
      scriptConditionSpread: Math.max(...tallies.map((tally) => Math.abs(tally.assisted - tally.unassisted))),
      positionSpread: Math.max(...tallies.map((tally) => Math.max(...tally.positions) - Math.min(...tally.positions)))
    }
  };
};

// --- Reuse economics of a shared "112 Lab" ----------------------------------------------------

/** Every figure is an editable, MODELLED placeholder to be replaced by procurement quotes. Amounts in EUR thousand. */
export interface LabAssumptions {
  agencies: number;
  languages: number;
  years: number;
  platformBuildKEur: number;
  integrationKEurPerAgency: number;
  languageValidationKEurPerLanguage: number;
  governancePackKEur: number;
  annualRunKEur: number;
  /** Extra build cost of a multi-tenant shared core (isolation, shared governance, coordination). */
  sharedBuildPremium: number;
  /** Share of language validation each agency repeats for its own vocabulary. */
  languageDomainShare: number;
  /** Share of the governance pack that is agency-specific (FRIA, DPIA, oversight design, training). */
  governanceAgencyShare: number;
  /** Extra run cost for each additional agency on the shared platform, as a share of the base run cost. */
  runScalingPerAgency: number;
}

export const DEFAULT_LAB_ASSUMPTIONS: LabAssumptions = {
  agencies: 4, languages: 6, years: 5,
  platformBuildKEur: 900, integrationKEurPerAgency: 250, languageValidationKEurPerLanguage: 120,
  governancePackKEur: 180, annualRunKEur: 300,
  sharedBuildPremium: 0.25, languageDomainShare: 0.25, governanceAgencyShare: 0.4, runScalingPerAgency: 0.15
};

export const LAB_AGENCIES = ["EMS", "Police", "Rescue", "Social crisis"] as const;

export interface LabCost {
  platform: number;
  integration: number;
  languages: number;
  governance: number;
  oneOff: number;
  annualRun: number;
  total: number;
}

export interface LabEconomics {
  assumptions: LabAssumptions;
  duplicated: LabCost;
  shared: LabCost;
  saving: number;
  savingPercent: number;
  /** Smallest number of agencies at which sharing is no dearer than duplication, up to 20. */
  breakEvenAgencies: number | null;
  avoided: { platformBuilds: number; languageValidations: number; governancePacks: number };
}

const validateLab = (assumptions: LabAssumptions): void => {
  const integers: [string, number][] = [["agencies", assumptions.agencies], ["languages", assumptions.languages], ["years", assumptions.years]];
  for (const [name, value] of integers) if (!Number.isInteger(value) || value < 1) throw new RangeError(`${name} must be a positive integer`);
  const amounts: [string, number][] = [
    ["platformBuildKEur", assumptions.platformBuildKEur], ["integrationKEurPerAgency", assumptions.integrationKEurPerAgency],
    ["languageValidationKEurPerLanguage", assumptions.languageValidationKEurPerLanguage], ["governancePackKEur", assumptions.governancePackKEur],
    ["annualRunKEur", assumptions.annualRunKEur], ["sharedBuildPremium", assumptions.sharedBuildPremium], ["runScalingPerAgency", assumptions.runScalingPerAgency]
  ];
  for (const [name, value] of amounts) if (!(value >= 0)) throw new RangeError(`${name} must not be negative`);
  for (const [name, value] of [["languageDomainShare", assumptions.languageDomainShare], ["governanceAgencyShare", assumptions.governanceAgencyShare]] as const) {
    if (!(value >= 0 && value <= 1)) throw new RangeError(`${name} must be within [0, 1]`);
  }
};

const costOf = (parts: Omit<LabCost, "oneOff" | "total">, years: number): LabCost => {
  const oneOff = parts.platform + parts.integration + parts.languages + parts.governance;
  return { ...parts, oneOff, total: oneOff + parts.annualRun * years };
};

const costsFor = (assumptions: LabAssumptions): { duplicated: LabCost; shared: LabCost } => {
  const { agencies: n, languages: l, years } = assumptions;
  const languageWork = l * assumptions.languageValidationKEurPerLanguage;
  return {
    duplicated: costOf({
      platform: n * assumptions.platformBuildKEur,
      integration: n * assumptions.integrationKEurPerAgency,
      languages: n * languageWork,
      governance: n * assumptions.governancePackKEur,
      annualRun: n * assumptions.annualRunKEur
    }, years),
    shared: costOf({
      platform: assumptions.platformBuildKEur * (1 + assumptions.sharedBuildPremium),
      integration: n * assumptions.integrationKEurPerAgency,
      languages: languageWork * (1 - assumptions.languageDomainShare + assumptions.languageDomainShare * n),
      governance: assumptions.governancePackKEur * (1 - assumptions.governanceAgencyShare + assumptions.governanceAgencyShare * n),
      annualRun: assumptions.annualRunKEur * (1 + assumptions.runScalingPerAgency * (n - 1))
    }, years)
  };
};

export const labEconomics = (assumptions: LabAssumptions): LabEconomics => {
  validateLab(assumptions);
  const { duplicated, shared } = costsFor(assumptions);
  let breakEven: number | null = null;
  for (let agencies = 1; agencies <= 20 && breakEven === null; agencies += 1) {
    const trial = costsFor({ ...assumptions, agencies });
    if (trial.shared.total <= trial.duplicated.total) breakEven = agencies;
  }
  const { agencies: n, languages: l } = assumptions;
  return {
    assumptions, duplicated, shared,
    saving: duplicated.total - shared.total,
    savingPercent: duplicated.total > 0 ? (100 * (duplicated.total - shared.total)) / duplicated.total : 0,
    breakEvenAgencies: breakEven,
    avoided: {
      platformBuilds: n - 1,
      languageValidations: l * n - l * (1 - assumptions.languageDomainShare + assumptions.languageDomainShare * n),
      governancePacks: n - (1 - assumptions.governanceAgencyShare + assumptions.governanceAgencyShare * n)
    }
  };
};
