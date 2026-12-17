import { createApp } from "./app.js";
import { createSessionStore } from "./data/session-store.js";
import { createResilientStore } from "./data/resilient-store.js";
import { createDocumentDbStore } from "./data/documentdb-store.js";
import { createOfflineOutboxStore } from "./data/offline-outbox.js";
import { createGateway, gatewayConfiguration } from "./distributed/gateway.js";
import { createLiveTurnProducer } from "./distributed/live-turns.js";
import { runLiveTurnWorker } from "./distributed/worker.js";

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "127.0.0.1";

const positiveInt = (name: string, minimum: number): number | undefined => {
  const raw = process.env[name];
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < minimum) {
    throw new Error(`${name} must be an integer >= ${minimum} when configured.`);
  }
  return value;
};

const run = async () => {
  const component = process.env.NORTHSTAR_COMPONENT ?? "monolith";
  if (component === "gateway") {
    const server = createGateway(gatewayConfiguration(process.env));
    server.listen(port, host, () => console.log(`Northstar gateway listening on http://${host}:${port}`));
    const shutdown = () => server.close();
    process.once("SIGTERM", shutdown);
    process.once("SIGINT", shutdown);
    return;
  }
  const databaseUrl = process.env.DATABASE_URL?.trim();
  const documentDbUri = process.env.DOCUMENTDB_URI?.trim();
  if (databaseUrl && documentDbUri) {
    throw new Error("Configure either DATABASE_URL or DOCUMENTDB_URI, not both.");
  }
  if (component !== "monolith" && (!databaseUrl || !["worker", "commands", "queries", "providers"].includes(component))) {
    throw new Error("Distributed components require DATABASE_URL and a supported NORTHSTAR_COMPONENT.");
  }
  if (component === "worker" && databaseUrl) {
    const shutdown = new AbortController();
    process.once("SIGTERM", () => shutdown.abort());
    process.once("SIGINT", () => shutdown.abort());
    await runLiveTurnWorker(databaseUrl, port, shutdown.signal);
    return;
  }
  if (component !== "monolith" && component !== "commands" && component !== "queries" && component !== "providers") {
    throw new Error("Unsupported NORTHSTAR_COMPONENT.");
  }
  if (component !== "monolith" && process.env.OFFLINE_OUTBOX_DIR) {
    throw new Error("The legacy offline outbox is not supported in distributed mode.");
  }
  if (process.env.REQUIRE_EXTERNAL_DATABASE === "true" && !databaseUrl && !documentDbUri) {
    throw new Error("DATABASE_URL or DOCUMENTDB_URI is required for this deployment; embedded storage is disabled.");
  }
  const openStore = () => documentDbUri
    ? createDocumentDbStore(documentDbUri, process.env.DOCUMENTDB_DATABASE ?? "northstar", {
        maxPoolSize: positiveInt("DOCUMENTDB_POOL_MAX", 1),
        minPoolSize: positiveInt("DOCUMENTDB_POOL_MIN", 0)
      })
    : createSessionStore({
        databaseUrl,
        liveTurnBroker: component === "commands",
        dataDir: process.env.SESSION_DATA_DIR ?? "./data/sessions",
        poolMax: positiveInt("DATABASE_POOL_MAX", 1),
        poolMin: positiveInt("DATABASE_POOL_MIN", 0),
        poolIdleTimeoutMillis: positiveInt("DATABASE_POOL_IDLE_TIMEOUT_MS", 1)
      });
  // An external database can be stopped or restarting (a nightly stop, maintenance). The server then starts
  // anyway and serves everything that does not save calls; saved-call routes answer 503 until it returns.
  // Misconfiguration (bad credentials, missing database) is still a start-up failure.
  const sessions = databaseUrl || documentDbUri ? await createResilientStore(openStore) : await openStore();
  const outboxDir = process.env.OFFLINE_OUTBOX_DIR?.trim();
  const outboxStore = outboxDir ? createOfflineOutboxStore(sessions, { outboxDir }) : undefined;
  const store = outboxStore ?? sessions;
  let reconcileTimer: ReturnType<typeof setInterval> | undefined;
  if (outboxStore) {
    const intervalMs = positiveInt("OFFLINE_OUTBOX_RECONCILE_INTERVAL_MS", 1000) ?? 30_000;
    reconcileTimer = setInterval(() => {
      void outboxStore.reconcile().then(({ replayed, remaining }) => {
        if (replayed > 0) console.log(`Offline outbox reconciled ${replayed} buffered operation(s); ${remaining} remaining.`);
      }).catch((error: unknown) => console.error("Offline outbox reconciliation failed:", error));
    }, intervalMs);
    reconcileTimer.unref();
  }
  let app: ReturnType<typeof createApp>;
  let producer: ReturnType<typeof createLiveTurnProducer> | undefined;
  try {
    if (component === "commands" && databaseUrl) {
      producer = createLiveTurnProducer(databaseUrl, positiveInt("LIVE_TURN_BROKER_CAPACITY", 1) ?? 2000);
    }
    app = createApp(store, { component: component === "monolith" ? undefined : component, submitLiveTurn: producer?.submit });
  } catch (error) {
    try {
      await Promise.all([sessions.close(), producer?.close()]);
    } catch (closeError) {
      throw new AggregateError([error, closeError], "Application initialization and database shutdown failed.");
    }
    throw error;
  }
  const server = app.listen(port, host, () => {
    console.log(`Northstar 112 POC listening on http://${host}:${port}`);
  });
  const shutdown = () => {
    if (reconcileTimer) clearInterval(reconcileTimer);
    server.close((error) => {
      void Promise.all([sessions.close(), producer?.close()]).then(() => {
        if (error) {
          console.error("HTTP shutdown failed:", error);
          process.exitCode = 1;
        }
      }).catch((closeError: unknown) => {
        console.error("Database shutdown failed:", closeError);
        process.exitCode = 1;
      });
    });
  };
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
};

try {
  await run();
} catch (error) {
  console.error("Northstar component failed:", error);
  process.exitCode = 1;
}
