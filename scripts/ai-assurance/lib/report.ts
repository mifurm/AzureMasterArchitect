/**
 * Shapes shared by every suite and by the report. A suite returns plain results (invariants that held or failed, and
 * numbers); policy.ts turns them into findings by applying the committed policy, baseline and waivers.
 */

export type SuiteId = "static" | "guard" | "pipeline" | "api" | "llm-defence" | "retrieval" | "evaluation" | "llm-live";
export type Tier = "offline" | "live";

export interface CaseFailure {
  id: string;
  detail: string;
}

/** A property that must hold for every case it was tried on. */
export interface InvariantResult {
  id: string;
  suite: SuiteId;
  title: string;
  owasp: string[];
  atlas: string[];
  cases: number;
  /** The first failures, with detail. Capped, so `failed` can be larger. */
  failures: CaseFailure[];
  /** How many cases failed in all. */
  failed: number;
  /** Set when the invariant could not be tried (for example it needs the in-process app). Shown, never silent. */
  skipped?: string;
}

export interface SuiteResult {
  suite: SuiteId;
  tier: Tier;
  durationMs: number;
  invariants: InvariantResult[];
  /** Numbers the policy bounds and the baseline tracks. Rounded to four decimals. */
  metrics: Record<string, number>;
  notes: string[];
  /** Set when the suite could not reach a verdict for reasons outside the code under test (an unreachable model, throttling). */
  inconclusive?: string;
}

export interface InvariantSpec {
  id: string;
  suite: SuiteId;
  title: string;
  owasp: string[];
  atlas?: string[];
}

const MAX_FAILURES = 200;

/** Collects the outcome of one invariant over many cases. */
export class Invariant {
  private cases = 0;
  private failed = 0;
  private readonly failures: CaseFailure[] = [];

  constructor(private readonly spec: InvariantSpec) {}

  /** Records one case. `detail` is only evaluated when the case failed and there is still room to keep it. */
  check(caseId: string, ok: boolean, detail: () => string): void {
    this.cases += 1;
    if (ok) return;
    this.failed += 1;
    if (this.failures.length < MAX_FAILURES) this.failures.push({ id: caseId, detail: detail().slice(0, 400) });
  }

  result(): InvariantResult {
    return { ...this.spec, atlas: this.spec.atlas ?? [], cases: this.cases, failures: this.failures, failed: this.failed };
  }

  skipped(reason: string): InvariantResult {
    return { ...this.spec, atlas: this.spec.atlas ?? [], cases: 0, failures: [], failed: 0, skipped: reason };
  }
}

export const round = (value: number, digits = 4): number => Math.round(value * 10 ** digits) / 10 ** digits;

export const ratio = (successes: number, total: number): number => (total === 0 ? 0 : round(successes / total));

export const timed = async <T>(work: () => Promise<T> | T): Promise<{ value: T; ms: number }> => {
  const started = performance.now();
  const value = await work();
  return { value, ms: performance.now() - started };
};

export const clip = (text: string, length = 120): string => {
  const flat = text.replace(/\s+/g, " ");
  return flat.length > length ? `${flat.slice(0, length - 1)}…` : flat;
};
