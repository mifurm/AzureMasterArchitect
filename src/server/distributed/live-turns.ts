import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { Pool } from "pg";
import type { LiveTranscriptInput, SimulationSession } from "../../shared/types.js";
import { StoreUnavailableError, isTransientStoreError } from "../data/resilient-store.js";
import { SimulationError } from "../domain/simulation.js";

export type SubmitLiveTurn = (sessionId: string, input: LiveTranscriptInput) => Promise<SimulationSession>;
export type LiveTurnResult = { session: SimulationSession } | { error: string; status: number };

export class LiveTurnUnavailable extends SimulationError {
  constructor(message: string) {
    super(message, 503);
  }
}

export const liveTurnSchemaSql = `
  CREATE TABLE IF NOT EXISTS live_turn_commands (
    position BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    id UUID UNIQUE NOT NULL,
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
    input JSONB,
    result JSONB,
    finished_at TIMESTAMPTZ
  );
  CREATE INDEX IF NOT EXISTS live_turn_pending ON live_turn_commands (session_id, position) WHERE result IS NULL;
  CREATE INDEX IF NOT EXISTS live_turn_finished ON live_turn_commands (finished_at) WHERE finished_at IS NOT NULL;
`;

export function createLiveTurnProducer(databaseUrl: string, capacity: number, waitMs = 5_000) {
  if (!Number.isSafeInteger(capacity) || capacity < 1) throw new Error("LIVE_TURN_BROKER_CAPACITY must be a positive integer.");
  const pool = new Pool({ connectionString: databaseUrl, max: 5, connectionTimeoutMillis: 3000, statement_timeout: 5000 });
  pool.on("error", error => console.error("Live turn producer database pool error:", error));

  const submit: SubmitLiveTurn = async (sessionId, input) => {
    let id: string = randomUUID();
    let commitAttempted = false;
    try {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        await client.query("SELECT pg_advisory_xact_lock(1122027)");
        const payload = JSON.stringify(input);
        const { rows } = await client.query<{ session_exists: boolean; has_room: boolean; pending_id: string | null }>(
          `SELECT EXISTS (SELECT 1 FROM sessions WHERE id = $1) AS session_exists,
                  (SELECT count(*) FROM live_turn_commands WHERE result IS NULL) < $2 AS has_room,
                  (SELECT id FROM live_turn_commands
                   WHERE session_id = $1 AND result IS NULL AND input = $3::jsonb
                   ORDER BY position LIMIT 1) AS pending_id`,
          [sessionId, capacity, payload]
        );
        if (!rows[0].session_exists) throw new SimulationError("Simulation session not found.", 404);
        if (rows[0].pending_id) {
          id = rows[0].pending_id;
        } else {
          if (!rows[0].has_room) throw new LiveTurnUnavailable("The speech turn queue is full. Try again shortly.");
          await client.query(
            "INSERT INTO live_turn_commands (id, session_id, input) VALUES ($1, $2, $3::jsonb)",
            [id, sessionId, payload]
          );
        }
        commitAttempted = true;
        await client.query("COMMIT");
      } catch (error) {
        try {
          await client.query("ROLLBACK");
        } catch (rollbackError) {
          console.error("Live turn enqueue rollback failed:", rollbackError);
        }
        throw error;
      } finally {
        client.release();
      }

      const deadline = performance.now() + waitMs;
      while (performance.now() < deadline) {
        const { rows } = await pool.query<{ result: LiveTurnResult | null }>(
          "SELECT result FROM live_turn_commands WHERE id = $1", [id]
        );
        if (!rows.length) throw new SimulationError("Simulation session not found.", 404);
        const result = rows[0].result;
        if (result && "session" in result) return result.session;
        if (result) throw new SimulationError(result.error, result.status);
        await sleep(50);
      }
      throw new LiveTurnUnavailable("The speech turn is still queued. Retry with the same transcript event ID.");
    } catch (error) {
      if (isTransientStoreError(error)) {
        console.error("Live turn broker unavailable:", error);
        if (commitAttempted) {
          throw new LiveTurnUnavailable("The speech turn could not be confirmed. Retry with the same transcript event ID.");
        }
        throw new StoreUnavailableError(1);
      }
      if (error instanceof Error && "code" in error && error.code === "23503" && !commitAttempted) {
        throw new SimulationError("Simulation session not found.", 404);
      }
      throw error;
    }
  };
  return { submit, close: () => pool.end() };
}
