import { createServer } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { createSessionStore } from "../data/session-store.js";
import { isTransientStoreError } from "../data/resilient-store.js";
import { ingestLiveTurn } from "../domain/live-call.js";
import { applyProtocolCatalog, loadProtocolCatalog } from "../domain/protocols.js";

export async function runLiveTurnWorker(databaseUrl: string, port: number, signal: AbortSignal) {
  const protocols = loadProtocolCatalog();
  const budgetMs = process.env.TRANSCRIPT_PROCESSING_BUDGET_MS === undefined
    ? undefined : Number(process.env.TRANSCRIPT_PROCESSING_BUDGET_MS);
  if (budgetMs !== undefined && (!Number.isFinite(budgetMs) || budgetMs <= 0)) {
    throw new Error("TRANSCRIPT_PROCESSING_BUDGET_MS must be a positive number when configured.");
  }
  const store = await createSessionStore({ databaseUrl, liveTurnBroker: true, poolMax: 1 });
  const health = createServer((request, response) => {
    const live = (request.method === "GET" || request.method === "HEAD") && request.url === "/api/health/live";
    response.writeHead(live ? 200 : 404, { "Cache-Control": "no-store" }).end();
  });
  try {
    await new Promise<void>((resolve, reject) => {
      health.once("error", reject);
      health.listen(port, "127.0.0.1", resolve);
    });
    let cleanupAt = 0;
    while (!signal.aborted) {
      try {
        if (Date.now() >= cleanupAt) {
          await store.expireLiveTurnResults();
          cleanupAt = Date.now() + 30_000;
        }
        if (!await store.processLiveTurn((session, input) =>
          applyProtocolCatalog(ingestLiveTurn(session, input, budgetMs), protocols))) await sleep(50);
      } catch (error) {
        const retryableTransaction = error instanceof Error && "code" in error &&
          (error.code === "40P01" || error.code === "40001");
        if (!isTransientStoreError(error) && !retryableTransaction) throw error;
        console.error("Live turn worker will retry its rolled-back transaction:", error);
        await sleep(1000);
      }
    }
  } finally {
    health.close();
    await store.close();
  }
}
