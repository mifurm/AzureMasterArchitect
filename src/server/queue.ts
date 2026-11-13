import { SimulationError } from "./domain/simulation.js";

/**
 * A bounded concurrency queue for admission control under surge load (for
 * example, many centres sending live transcript turns concurrently during a
 * mass-casualty event). It limits how many tasks run at once and how many
 * may wait, so the server degrades predictably (reject new work with a
 * clear error) instead of unboundedly queuing requests, exhausting memory,
 * or letting database connections pile up. This keeps the existing
 * synchronous request/response contract (the caller still gets the
 * processed result back) while adding backpressure.
 */

export class QueueOverloadError extends SimulationError {
  constructor(name: string) {
    super(`The ${name} queue is at capacity. Try again shortly.`, 503);
  }
}

export interface BoundedQueueOptions {
  /** Maximum tasks running at the same time. */
  concurrency: number;
  /** Maximum tasks allowed to wait once concurrency is saturated; beyond this, new tasks are rejected. */
  maxQueueLength: number;
}

export interface BoundedQueue {
  run<T>(task: () => Promise<T>): Promise<T>;
  readonly inFlight: number;
  readonly waiting: number;
}

export const createBoundedQueue = (name: string, options: BoundedQueueOptions): BoundedQueue => {
  if (!Number.isInteger(options.concurrency) || options.concurrency < 1) {
    throw new Error("concurrency must be a positive integer.");
  }
  if (!Number.isInteger(options.maxQueueLength) || options.maxQueueLength < 0) {
    throw new Error("maxQueueLength must be a non-negative integer.");
  }
  let inFlight = 0;
  const waiters: (() => void)[] = [];

  const acquire = (): Promise<void> | undefined => {
    if (inFlight < options.concurrency) {
      inFlight += 1;
      return undefined;
    }
    if (waiters.length >= options.maxQueueLength) {
      throw new QueueOverloadError(name);
    }
    return new Promise<void>((resolve) => {
      waiters.push(() => {
        inFlight += 1;
        resolve();
      });
    });
  };

  const release = () => {
    inFlight -= 1;
    const next = waiters.shift();
    if (next) next();
  };

  return {
    run: async <T>(task: () => Promise<T>): Promise<T> => {
      const wait = acquire();
      if (wait) await wait;
      try {
        return await task();
      } finally {
        release();
      }
    },
    get inFlight() {
      return inFlight;
    },
    get waiting() {
      return waiters.length;
    }
  };
};
