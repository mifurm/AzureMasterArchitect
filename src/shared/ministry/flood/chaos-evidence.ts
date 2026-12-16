export const CHAOS_EVIDENCE_SCHEMA = 1;

export interface ChaosExperimentResult {
  id: "db-outage-recovery" | "bounded-queue-burst" | "ai-circuit-breaker";
  title: string;
  faultInjected: string;
  expectedOutcome: string;
  observedOutcome: string;
  livenessStatusDuringFault: number;
  passed: boolean;
}

export interface DistributedChaosEvidence {
  schema: typeof CHAOS_EVIDENCE_SCHEMA;
  recordedAt: string;
  commit: string;
  dirty: boolean;
  distributedLoad: {
    workerProcesses: number;
    origins: number;
    requests: number;
    accepted: number;
    rateLimited: number;
    serverErrors: number;
    wallSeconds: number;
    latencyMs: { p50: number; p95: number; max: number };
    controlCallOk: boolean;
  };
  experiments: ChaosExperimentResult[];
}

export const validateChaosEvidence = (evidence: DistributedChaosEvidence): string[] => {
  const problems: string[] = [];
  if (evidence.schema !== CHAOS_EVIDENCE_SCHEMA) problems.push(`schema must be ${CHAOS_EVIDENCE_SCHEMA}`);
  if (!evidence.commit || evidence.commit === "unknown") problems.push("commit is missing");
  if (evidence.dirty) problems.push("recorded from a dirty working tree");
  const load = evidence.distributedLoad;
  if (load.workerProcesses < 2) problems.push("distributedLoad requires at least 2 separate worker processes");
  if (load.origins < 2) problems.push("distributedLoad requires multiple distinct origins");
  if (load.requests < 100) problems.push("distributedLoad requests must be >= 100");
  if (load.serverErrors > 0) problems.push(`distributedLoad had ${load.serverErrors} server errors`);
  if (!load.controlCallOk) problems.push("control call did not succeed during distributed load");
  const expectedIds = ["db-outage-recovery", "bounded-queue-burst", "ai-circuit-breaker"] as const;
  for (const id of expectedIds) {
    const exp = evidence.experiments.find((item) => item.id === id);
    if (!exp) problems.push(`missing chaos experiment: ${id}`);
    else if (!exp.passed) problems.push(`chaos experiment failed: ${id}`);
    else if (exp.livenessStatusDuringFault !== 200) problems.push(`liveness probe did not return 200 during ${id}`);
  }
  return problems;
};
