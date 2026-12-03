import type { DatabaseControlProblem, DatabaseServerState } from "../shared/types.js";

/**
 * Starts the environment's PostgreSQL flexible server from the application. The tenant's governance automation stops the
 * server every night, and the application keeps running without it (README, "When the database is stopped").
 *
 * The application's managed identity holds a custom role that can read the server and start it, nothing else
 * (scripts/ci/grant-database-start.sh), so this module has no way to stop, restart, change or delete the server. Which server
 * it is comes from DATABASE_SERVER_ID, never from a request.
 */

const managementEndpoint = "https://management.azure.com";
const apiVersion = "2024-08-01";

// subscriptions/{id}/resourceGroups/{name}/providers/Microsoft.DBforPostgreSQL/flexibleServers/{name}, and nothing around it. A
// resource group name may hold any letter or digit (rg-hätäkeskus is valid) and . _ ( ) -, but never a segment of only dots, and
// nothing that could change the URL: no slash, query, fragment, percent sign or space.
const serverIdPattern = new RegExp(
  String.raw`^/subscriptions/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/resourceGroups/(?!\.{1,2}/)[\p{L}\p{N}._()-]{1,90}/providers/Microsoft\.DBforPostgreSQL/flexibleServers/[a-z0-9][a-z0-9-]{0,62}$`,
  "iu"
);

const knownStates: ReadonlySet<string> = new Set(["Ready", "Stopped", "Starting", "Stopping", "Updating", "Disabled", "Dropping"]);

/** `busy` is the server being in a state that cannot be started from: stopping, updating, dropping. */
export class DatabaseControlError extends Error {
  constructor(
    message: string,
    readonly problem: DatabaseControlProblem | "busy",
    readonly state?: DatabaseServerState,
    options?: { cause?: unknown }
  ) {
    super(message, options);
    this.name = "DatabaseControlError";
  }
}

export interface DatabaseControl {
  /** The server's state, read from Azure and reused for a few seconds. */
  state(): Promise<DatabaseServerState>;
  /** Starts a stopped server. A running or starting one is left alone; one that is stopping or being updated is refused. */
  start(): Promise<DatabaseServerState>;
}

/** What this module needs of an Azure credential: `DefaultAzureCredential` is one. */
export interface AzureTokenSource {
  getToken(scope: string, options?: { abortSignal?: AbortSignal }): Promise<{ token: string } | null>;
}

export interface DatabaseControlOptions {
  serverId: string;
  credential: AzureTokenSource;
  fetch?: typeof fetch;
  now?: () => number;
  /** How long a reading of the server's state is reused. */
  stateTtlMs?: number;
  /** After a start, a server still reported as stopped counts as starting for this long, and no second start is sent. */
  startCooldownMs?: number;
  timeoutMs?: number;
  logger?: Pick<Console, "info" | "warn">;
}

const reasonOf = (error: unknown): string => (error instanceof Error ? error.message || error.name : String(error));

export const createDatabaseControl = (options: DatabaseControlOptions): DatabaseControl => {
  const { serverId, credential } = options;
  const send = options.fetch ?? fetch;
  const now = options.now ?? Date.now;
  const stateTtlMs = options.stateTtlMs ?? 3000;
  const startCooldownMs = options.startCooldownMs ?? 60_000;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const logger = options.logger ?? console;

  let reading: { state: DatabaseServerState; at: number } | undefined;
  let failure: { error: unknown; at: number } | undefined;
  let pendingRead: Promise<DatabaseServerState> | undefined;
  let pendingStart: Promise<DatabaseServerState> | undefined;
  let startedAt = Number.NEGATIVE_INFINITY;

  const call = async (method: "GET" | "POST", path: string): Promise<Response> => {
    let token: string | undefined;
    try {
      // A token request that never answers would hold every status request behind it, so it is bounded like the call itself.
      token = (await credential.getToken(`${managementEndpoint}/.default`, { abortSignal: AbortSignal.timeout(timeoutMs) }))?.token;
    } catch (error) {
      logger.warn(`Database control: no Azure token (${reasonOf(error)}).`);
      throw new DatabaseControlError("The application could not sign in to Azure to reach the database server.", "unreachable", undefined, { cause: error });
    }
    if (!token) {
      logger.warn("Database control: Azure returned no token.");
      throw new DatabaseControlError("The application could not sign in to Azure to reach the database server.", "unreachable");
    }
    let response: Response;
    try {
      response = await send(`${managementEndpoint}${serverId}${path}?api-version=${apiVersion}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs)
      });
    } catch (error) {
      logger.warn(`Database control: ${method} ${path || "/"} failed (${reasonOf(error)}).`);
      throw new DatabaseControlError("Azure did not answer the request about the database server.", "unreachable", undefined, { cause: error });
    }
    if (response.ok) return response;
    // Only the status and Azure's error code are logged: the message carries subscription and resource names.
    const code = await response.json().then((body: { error?: { code?: unknown } }) => String(body?.error?.code ?? ""), () => "");
    logger.warn(`Database control: ${method} ${path || "/"} answered ${response.status}${code ? ` ${code}` : ""}.`);
    if (response.status === 401 || response.status === 403) {
      throw new DatabaseControlError("The application is not allowed to start the database.", "not-permitted");
    }
    throw new DatabaseControlError("Azure refused the request about the database server.", "unreachable");
  };

  const read = async (): Promise<DatabaseServerState> => {
    try {
      const response = await call("GET", "");
      const body = (await response.json().catch(() => undefined)) as { properties?: { state?: unknown } } | undefined;
      const reported = body?.properties?.state;
      let state: DatabaseServerState = typeof reported === "string" && knownStates.has(reported) ? (reported as DatabaseServerState) : "Unknown";
      // Azure takes a moment to report a start it has accepted.
      if (state === "Stopped" && now() - startedAt < startCooldownMs) state = "Starting";
      reading = { state, at: now() };
      failure = undefined;
      return state;
    } catch (error) {
      failure = { error, at: now() };
      throw error;
    }
  };

  // A reading, and a failure to get one, are reused for a few seconds, so a stream of status requests reaches Azure once in that time.
  const state = (fresh = false): Promise<DatabaseServerState> => {
    if (!fresh && reading && now() - reading.at < stateTtlMs) return Promise.resolve(reading.state);
    if (!fresh && failure && now() - failure.at < stateTtlMs) return Promise.reject(failure.error);
    pendingRead ??= read().finally(() => {
      pendingRead = undefined;
    });
    return pendingRead;
  };

  const start = async (): Promise<DatabaseServerState> => {
    const current = await state(true);
    if (current === "Ready" || current === "Starting") return current;
    if (current !== "Stopped") {
      throw new DatabaseControlError(`The database server is ${current.toLowerCase()}. Try again in a minute.`, "busy", current);
    }
    await call("POST", "/start");
    startedAt = now();
    logger.info("Database control: the start of the database server was accepted.");
    reading = { state: "Starting", at: now() };
    return "Starting";
  };

  return {
    state: () => state(),
    // Two requests at once send one start.
    start: () => {
      pendingStart ??= start().finally(() => {
        pendingStart = undefined;
      });
      return pendingStart;
    }
  };
};

/** The control for the server named by DATABASE_SERVER_ID, or undefined when this environment has none. */
export const loadDatabaseControl = (
  env: NodeJS.ProcessEnv,
  credential: AzureTokenSource,
  options: Partial<Omit<DatabaseControlOptions, "serverId" | "credential">> = {}
): DatabaseControl | undefined => {
  const serverId = env.DATABASE_SERVER_ID?.trim();
  if (!serverId) return undefined;
  if (!serverIdPattern.test(serverId)) {
    throw new Error("DATABASE_SERVER_ID must be the resource ID of an Azure Database for PostgreSQL flexible server when configured.");
  }
  return createDatabaseControl({ ...options, serverId, credential });
};
