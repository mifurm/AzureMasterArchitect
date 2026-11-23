/**
 * Keeps the server useful while its session database is unreachable.
 *
 * Without this, a stopped or restarting database took the whole site down: the process exited at start-up,
 * and the health probes that include the database got the replica restarted and then taken out of rotation,
 * even though only the saved-call features need storage. The Ministry showcase, the scenario library and the
 * evaluation and executive reports never touch it.
 *
 * What changes while the database is away:
 *  - start-up no longer exits; the server listens and keeps trying to connect, backing off up to a cap;
 *  - every store call fails with `StoreUnavailableError` (HTTP 503, `Retry-After`), so nothing is ever
 *    accepted without durable storage and nothing falls back to ephemeral storage;
 *  - after a connectivity failure calls fail at once for a short window instead of each waiting out its
 *    own connection timeout;
 *  - when the database returns, the next attempt succeeds without a restart.
 *
 * What does not change: a store that answers with a definite error at start-up (wrong password, missing
 * database, bad configuration) is still a start-up failure, because retrying cannot fix it.
 */
import { SimulationError } from "../domain/simulation.js";
import type { SessionStore } from "./session-store.js";

/** Raised, and answered with HTTP 503, whenever the session store cannot be reached. */
export class StoreUnavailableError extends SimulationError {
  constructor(
    readonly retryAfterSeconds: number,
    cause?: unknown
  ) {
    super(
      "Saved-call storage is temporarily unavailable. Nothing was saved. Try again shortly; the showcase and the views that do not save calls are not affected.",
      503
    );
    this.name = "StoreUnavailableError";
    if (cause !== undefined) this.cause = cause;
  }
}

const transientErrnoCodes = new Set([
  "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT", "EPIPE", "EHOSTUNREACH", "ENETUNREACH", "ENOTFOUND", "EAI_AGAIN"
]);

// SQLSTATE class 08 is "connection exception"; 57P01/57P02/57P03 are shutdown, crash and "starting up";
// 53300 is "too many connections". Every other code is a definite answer from a server that is reachable.
const transientSqlStates = new Set(["57P01", "57P02", "57P03", "53300"]);

const transientMessage = new RegExp(
  [
    "connection terminated",
    "connection timeout",
    "timeout exceeded when trying to connect",
    "server closed the connection",
    "connection refused",
    "could not connect",
    "database system is (?:starting up|shutting down|in recovery mode)",
    "getaddrinfo",
    "server selection timed out",
    "topology was destroyed",
    "pool is (?:closed|draining)",
    "client network socket disconnected"
  ].join("|"),
  "i"
);

/**
 * True when the failure means "the database cannot be reached right now" rather than "the database
 * refused this": network errors, a server that is starting or shutting down, and an exhausted connection
 * limit. Looks through `cause` and `AggregateError.errors`.
 */
export const isTransientStoreError = (error: unknown): boolean => {
  const seen = new Set<unknown>();
  const visit = (value: unknown): boolean => {
    if (!value || typeof value !== "object" || seen.has(value)) return false;
    seen.add(value);
    const { code, cause, errors, name, message } = value as {
      code?: unknown; cause?: unknown; errors?: unknown; name?: unknown; message?: unknown;
    };
    if (typeof code === "string") {
      if (transientErrnoCodes.has(code) || code.startsWith("08") || transientSqlStates.has(code)) return true;
    }
    if (typeof name === "string" && /^Mongo(?:Network|ServerSelection)(?:Timeout)?Error$/.test(name)) return true;
    if (typeof message === "string" && transientMessage.test(message)) return true;
    return visit(cause) || (Array.isArray(errors) && errors.some(visit));
  };
  return visit(error);
};

export interface ResilientStoreOptions {
  /** How long to wait for the first attempt before returning a store that keeps connecting in the background. */
  startupGraceMs?: number;
  /** Delay before the second attempt; it doubles after each failure up to `maxRetryDelayMs`. */
  initialRetryDelayMs?: number;
  maxRetryDelayMs?: number;
  /** After a connectivity failure, calls fail immediately for this long instead of waiting out their own timeout. */
  failFastMs?: number;
  /** Value of the `Retry-After` header on 503 responses. */
  retryAfterSeconds?: number;
  isTransient?: (error: unknown) => boolean;
  logger?: Pick<Console, "info" | "warn">;
  now?: () => number;
}

export interface ResilientStoreStatus {
  state: "ready" | "connecting";
  attempts: number;
  /** Message of the most recent failed connection attempt; cleared once connected. */
  lastError?: string;
}

export interface ResilientStore extends SessionStore {
  status(): ResilientStoreStatus;
}

type Attempt = { ok: true } | { ok: false; error: unknown };

const describe = (error: unknown): string => {
  if (error instanceof Error) return error.message || error.name;
  return String(error);
};

export const createResilientStore = async (
  create: () => Promise<SessionStore>,
  options: ResilientStoreOptions = {}
): Promise<ResilientStore> => {
  const startupGraceMs = options.startupGraceMs ?? 3000;
  const initialRetryDelayMs = options.initialRetryDelayMs ?? 2000;
  const maxRetryDelayMs = options.maxRetryDelayMs ?? 30_000;
  const failFastMs = options.failFastMs ?? 3000;
  const retryAfterSeconds = options.retryAfterSeconds ?? 5;
  const isTransient = options.isTransient ?? isTransientStoreError;
  const logger = options.logger ?? console;
  const now = options.now ?? Date.now;

  let delegate: SessionStore | undefined;
  let closed = false;
  let attempts = 0;
  let lastError: string | undefined;
  let failFastUntil = 0;
  let retryDelay = initialRetryDelayMs;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const attempt = async (): Promise<Attempt> => {
    attempts += 1;
    try {
      const store = await create();
      if (closed) {
        await store.close().catch(() => undefined);
        return { ok: true };
      }
      delegate = store;
      return { ok: true };
    } catch (error) {
      return { ok: false, error };
    }
  };

  const onConnected = () => {
    if (attempts > 1 && delegate) {
      logger.info(`Session store connected after ${attempts} attempts; saved-call features are available again.`);
    }
    lastError = undefined;
    retryDelay = initialRetryDelayMs;
  };

  const onFailed = (error: unknown) => {
    lastError = describe(error);
    if (attempts === 1) {
      logger.warn(
        `Session store unavailable; serving without saved-call features and retrying in the background: ${lastError}`
      );
    } else if (attempts % 10 === 0) {
      logger.warn(`Session store still unavailable after ${attempts} attempts: ${lastError}`);
    }
    scheduleRetry();
  };

  const scheduleRetry = () => {
    if (closed || delegate || timer) return;
    const wait = retryDelay;
    retryDelay = Math.min(retryDelay * 2, maxRetryDelayMs);
    timer = setTimeout(() => {
      timer = undefined;
      void attempt().then((result) => (result.ok ? onConnected() : onFailed(result.error)));
    }, wait);
    timer.unref?.();
  };

  const first = attempt();
  let graceTimer: ReturnType<typeof setTimeout> | undefined;
  const grace = new Promise<"pending">((resolve) => {
    graceTimer = setTimeout(() => resolve("pending"), startupGraceMs);
    graceTimer.unref?.();
  });
  const early = await Promise.race([first, grace]);
  clearTimeout(graceTimer);
  if (early !== "pending" && !early.ok && !isTransient(early.error)) throw early.error;
  if (delegate) {
    onConnected();
  } else {
    // Either a transient failure, or still connecting after the grace period: carry on in the background.
    void first.then((result) => {
      if (result.ok) onConnected();
      else onFailed(result.error);
    });
  }

  const unavailable = (cause?: unknown) => new StoreUnavailableError(retryAfterSeconds, cause);

  const run = async <T>(operation: (store: SessionStore) => Promise<T>): Promise<T> => {
    const store = delegate;
    if (!store || now() < failFastUntil) throw unavailable();
    try {
      return await operation(store);
    } catch (error) {
      if (!isTransient(error)) throw error;
      failFastUntil = now() + failFastMs;
      throw unavailable(error);
    }
  };

  return {
    create: (session) => run((store) => store.create(session)),
    get: (id) => run((store) => store.get(id)),
    export: (id) => run((store) => store.export(id)),
    list: (limit, offset) => run((store) => store.list(limit, offset)),
    update: (id, change) => run((store) => store.update(id, change)),
    delete: (id) => run((store) => store.delete(id)),
    createRecording: (sessionId, contentType) => run((store) => store.createRecording(sessionId, contentType)),
    appendRecording: (sessionId, recordingId, sequence, data) =>
      run((store) => store.appendRecording(sessionId, recordingId, sequence, data)),
    completeRecording: (sessionId, recordingId) => run((store) => store.completeRecording(sessionId, recordingId)),
    listRecordings: (sessionId) => run((store) => store.listRecordings(sessionId)),
    readRecording: (sessionId, recordingId) => run((store) => store.readRecording(sessionId, recordingId)),
    ping: () => run((store) => store.ping()),
    analytics: () => run((store) => store.analytics()),
    verifyIntegrity: (id) => run((store) => store.verifyIntegrity(id)),
    close: async () => {
      closed = true;
      if (timer) clearTimeout(timer);
      timer = undefined;
      const store = delegate;
      delegate = undefined;
      if (store) await store.close();
    },
    status: () => ({ state: delegate ? "ready" : "connecting", attempts, lastError })
  };
};
