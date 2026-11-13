import { SimulationError } from "./domain/simulation.js";

/**
 * A minimal circuit breaker, timeout, and retry wrapper for outbound calls to
 * external dependencies (Azure Speech, Azure Maps, Local Foundry, etc.).
 *
 * This reduces single-vendor concentration risk and prevents a single slow or
 * failing dependency from exhausting server resources, in line with the
 * resilience-scale roadmap's P0 "multi-provider resilience layer" item. It is
 * an application-level pattern, not a substitute for provider-side SLAs,
 * multi-region provider failover, or a tested disaster-recovery exercise.
 */

export type CircuitState = "closed" | "open" | "half-open";

export interface ResilienceOptions {
  /** Maximum time to wait for a single attempt before treating it as failed. */
  timeoutMs?: number;
  /** Number of additional attempts after the first, on retryable failures. */
  retries?: number;
  /** Base delay between retries; doubles each attempt with jitter. */
  backoffMs?: number;
  /** Consecutive failures required to open the circuit. */
  breakerThreshold?: number;
  /** How long the circuit stays open before allowing a half-open probe. */
  breakerCooldownMs?: number;
  /** Returns false to disable retries for a given error (e.g. 4xx client errors). */
  isRetryable?: (error: unknown) => boolean;
}

export interface CircuitSnapshot {
  name: string;
  state: CircuitState;
  consecutiveFailures: number;
  lastFailureAt?: string;
  lastSuccessAt?: string;
  openedAt?: string;
}

const defaultOptions: Required<Omit<ResilienceOptions, "isRetryable">> & Pick<ResilienceOptions, "isRetryable"> = {
  timeoutMs: 10_000,
  retries: 1,
  backoffMs: 200,
  breakerThreshold: 5,
  breakerCooldownMs: 30_000,
  isRetryable: undefined
};

export class CircuitOpenError extends SimulationError {
  constructor(name: string) {
    super(`The ${name} dependency is temporarily unavailable (circuit open). Try again shortly.`, 503);
  }
}

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

const withTimeout = async <T>(fn: () => Promise<T>, timeoutMs: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      fn(),
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`Operation timed out after ${timeoutMs}ms.`)), timeoutMs);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

export interface ResilientCaller {
  readonly name: string;
  run<T>(fn: () => Promise<T>, overrides?: ResilienceOptions): Promise<T>;
  snapshot(): CircuitSnapshot;
  /** Test/ops-only escape hatch to force the circuit back to closed. */
  reset(): void;
}

export const createResilientCaller = (name: string, defaults: ResilienceOptions = {}): ResilientCaller => {
  const merged = { ...defaultOptions, ...defaults };
  let state: CircuitState = "closed";
  let consecutiveFailures = 0;
  let lastFailureAt: string | undefined;
  let lastSuccessAt: string | undefined;
  let openedAt: string | undefined;
  let halfOpenProbeInFlight = false;

  const onSuccess = () => {
    state = "closed";
    consecutiveFailures = 0;
    openedAt = undefined;
    lastSuccessAt = new Date().toISOString();
  };

  const onFailure = (options: typeof merged) => {
    consecutiveFailures += 1;
    lastFailureAt = new Date().toISOString();
    if (consecutiveFailures >= options.breakerThreshold) {
      state = "open";
      openedAt = lastFailureAt;
    }
  };

  return {
    name,
    snapshot: () => ({
      name,
      state,
      consecutiveFailures,
      lastFailureAt,
      lastSuccessAt,
      openedAt
    }),
    reset: () => {
      state = "closed";
      consecutiveFailures = 0;
      openedAt = undefined;
      halfOpenProbeInFlight = false;
    },
    run: async <T>(fn: () => Promise<T>, overrides: ResilienceOptions = {}): Promise<T> => {
      const options = { ...merged, ...overrides };
      if (state === "open") {
        const cooldownElapsed = openedAt !== undefined && Date.now() - Date.parse(openedAt) >= options.breakerCooldownMs;
        if (!cooldownElapsed) throw new CircuitOpenError(name);
        if (halfOpenProbeInFlight) throw new CircuitOpenError(name);
        state = "half-open";
      }
      if (state === "half-open") halfOpenProbeInFlight = true;
      try {
        let attempt = 0;
        let lastError: unknown;
        while (attempt <= options.retries) {
          try {
            const result = await withTimeout(fn, options.timeoutMs);
            onSuccess();
            return result;
          } catch (error) {
            lastError = error;
            const retryable = options.isRetryable ? options.isRetryable(error) : true;
            if (state === "half-open" || !retryable || attempt === options.retries) {
              onFailure(options);
              throw error;
            }
            await sleep(options.backoffMs * 2 ** attempt + Math.floor(Math.random() * options.backoffMs));
            attempt += 1;
          }
        }
        throw lastError;
      } finally {
        halfOpenProbeInFlight = false;
      }
    }
  };
};

export interface ResilienceRegistry {
  get(name: string, defaults?: ResilienceOptions): ResilientCaller;
  snapshots(): CircuitSnapshot[];
}

export const createResilienceRegistry = (): ResilienceRegistry => {
  const callers = new Map<string, ResilientCaller>();
  return {
    get: (name, defaults) => {
      const existing = callers.get(name);
      if (existing) return existing;
      const caller = createResilientCaller(name, defaults);
      callers.set(name, caller);
      return caller;
    },
    snapshots: () => [...callers.values()].map(caller => caller.snapshot())
  };
};
