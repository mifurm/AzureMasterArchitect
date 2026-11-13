/**
 * A centre-local store-and-forward decorator for `SessionStore`.
 *
 * `scope.md` requires "resilience and an offline or degraded operating
 * mode." For operations whose arguments are fully serializable (creating a
 * session, deleting a session), a connectivity failure against the
 * configured store is buffered to a local durable file and replayed once the
 * store becomes reachable again, instead of being lost.
 *
 * `update()` takes an arbitrary JavaScript closure (`change`) that is not
 * safely serializable or replayable, so it is intentionally **not**
 * buffered: a connectivity failure during `update()` fails fast with a
 * clear, distinguishable error so operators fall back to the existing
 * manual-mode workflow rather than silently losing or reordering a complex
 * mutation. This is a local degraded-operating-mode mechanism for a single
 * centre's deployment (for example, Azure Local losing its connection to a
 * remote database); it does not implement cross-region replication, a
 * message broker, or conflict resolution across independently buffered
 * writers. Recording, export, analytics, and health-check calls are passed
 * straight through to the primary store and are not buffered.
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { SimulationSession } from "../../shared/types.js";
import { SimulationError } from "../domain/simulation.js";
import type { SessionStore } from "./session-store.js";

type BufferedOperation =
  | { type: "create"; session: SimulationSession }
  | { type: "delete"; id: string };

export interface OfflineOutboxStore extends SessionStore {
  /** Number of operations buffered locally, pending reconciliation. */
  pendingCount(): Promise<number>;
  /** Replays buffered operations against the primary store in order, stopping at the first failure. */
  reconcile(): Promise<{ replayed: number; remaining: number }>;
}

const defaultIsConnectivityError = (error: unknown): boolean => {
  const code = (error as { code?: unknown } | undefined)?.code;
  if (typeof code === "string" && ["ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "ECONNRESET", "EHOSTUNREACH"].includes(code)) {
    return true;
  }
  const message = error instanceof Error ? error.message : String(error);
  return /connect|connection|timed? ?out|unreachable|topology was destroyed|pool is (?:closed|draining)/i.test(message);
};

export const createOfflineOutboxStore = (
  primary: SessionStore,
  options: { outboxDir: string; isConnectivityError?: (error: unknown) => boolean }
): OfflineOutboxStore => {
  const isConnectivityError = options.isConnectivityError ?? defaultIsConnectivityError;
  const outboxPath = path.join(options.outboxDir, "offline-outbox.jsonl");

  const readOutbox = async (): Promise<BufferedOperation[]> => {
    try {
      const raw = await readFile(outboxPath, "utf8");
      return raw.split("\n").filter(line => line.trim().length > 0).map(line => JSON.parse(line) as BufferedOperation);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  };

  const writeOutbox = async (operations: BufferedOperation[]): Promise<void> => {
    await mkdir(options.outboxDir, { recursive: true, mode: 0o700 });
    await writeFile(outboxPath, operations.map(operation => JSON.stringify(operation)).join("\n") + (operations.length ? "\n" : ""), "utf8");
  };

  const buffer = async (operation: BufferedOperation): Promise<void> => {
    const existing = await readOutbox();
    await writeOutbox([...existing, operation]);
  };

  const applyOperation = (operation: BufferedOperation): Promise<unknown> => {
    switch (operation.type) {
      case "create": return primary.create(operation.session);
      case "delete": return primary.delete(operation.id);
    }
  };

  return {
    ...primary,
    create: async (session) => {
      try {
        return await primary.create(session);
      } catch (error) {
        if (!isConnectivityError(error)) throw error;
        await buffer({ type: "create", session });
        return session;
      }
    },
    delete: async (id) => {
      try {
        await primary.delete(id);
      } catch (error) {
        if (!isConnectivityError(error)) throw error;
        await buffer({ type: "delete", id });
      }
    },
    update: async (id, change) => {
      try {
        return await primary.update(id, change);
      } catch (error) {
        if (isConnectivityError(error)) {
          throw new SimulationError(
            "This change could not be applied: the session store is unreachable (degraded offline mode). " +
            "It was not buffered because it cannot be safely replayed later. Use manual fallback until connectivity returns.",
            503
          );
        }
        throw error;
      }
    },
    pendingCount: async () => (await readOutbox()).length,
    reconcile: async () => {
      const pending = await readOutbox();
      let replayed = 0;
      for (const operation of pending) {
        try {
          await applyOperation(operation);
          replayed += 1;
        } catch (error) {
          if (isConnectivityError(error)) break;
          // A non-connectivity failure (e.g. the session was already created or deleted
          // by the time connectivity returned) is dropped rather than retried forever.
          replayed += 1;
          continue;
        }
      }
      const remaining = pending.slice(replayed);
      await writeOutbox(remaining);
      return { replayed: pending.length - remaining.length, remaining: remaining.length };
    }
  };
};
