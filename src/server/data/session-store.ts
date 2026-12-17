import { mkdir } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import type {
  SimulationSession,
  RecordingSummary,
  SessionExport,
  SessionSummary,
  AuditEvent
} from "../../shared/types.js";
import type { LiveTranscriptInput } from "../../shared/types.js";
import { liveTurnSchemaSql, type LiveTurnResult } from "../distributed/live-turns.js";
import { SimulationError } from "../domain/simulation.js";
import type { ActivityAnalytics } from "../../shared/analytics.js";
import { activityAnalyticsSql, analyticsViewStatements } from "./analytics.js";
import { emptyChain, extendChain, verifyChain, type AuditIntegrityResult } from "./audit-integrity.js";

interface SqlClient {
  query<T extends Record<string, unknown>>(
    sql: string,
    parameters?: unknown[]
  ): Promise<{ rows: T[] }>;
}

export const validateSessionUpdate = (current: SimulationSession, next: SimulationSession): void => {
  if (next.workflowMode !== current.workflowMode || next.assistanceMode !== current.assistanceMode) {
    throw new Error("Session workflow and assistance mode cannot be changed.");
  }
  if (
    next.id !== current.id ||
    next.scenarioId !== current.scenarioId ||
    next.createdAt !== current.createdAt ||
    next.audit.length < current.audit.length ||
    !isDeepStrictEqual(next.audit.slice(0, current.audit.length), current.audit)
  ) {
    throw new Error("Session identity and existing audit events cannot be changed.");
  }
  if (
    (next.shadowReviews?.length ?? 0) < (current.shadowReviews?.length ?? 0) ||
    !isDeepStrictEqual((next.shadowReviews ?? []).slice(0, current.shadowReviews?.length ?? 0), current.shadowReviews ?? [])
  ) {
    throw new Error("Existing shadow reviews cannot be changed.");
  }
};

export interface SessionStore {
  create(session: SimulationSession): Promise<SimulationSession>;
  get(id: string): Promise<SimulationSession>;
  export(id: string): Promise<SessionExport>;
  list(limit: number, offset: number): Promise<SessionSummary[]>;
  update(
    id: string,
    change: (session: SimulationSession) => SimulationSession
  ): Promise<SimulationSession>;
  delete(id: string): Promise<void>;
  createRecording(sessionId: string, contentType: string): Promise<RecordingSummary>;
  appendRecording(sessionId: string, recordingId: string, sequence: number, data: Uint8Array): Promise<RecordingSummary>;
  completeRecording(sessionId: string, recordingId: string): Promise<RecordingSummary>;
  listRecordings(sessionId: string): Promise<RecordingSummary[]>;
  readRecording(sessionId: string, recordingId: string): Promise<{ summary: RecordingSummary; data: Uint8Array }>;
  ping(): Promise<void>;
  analytics(): Promise<ActivityAnalytics>;
  verifyIntegrity(id: string): Promise<AuditIntegrityResult>;
  close(): Promise<void>;
}

export interface SessionStoreOptions {
  databaseUrl?: string;
  liveTurnBroker?: boolean;
  dataDir?: string;
  /** Maximum pooled connections. Default 5; tune for expected per-instance concurrency. */
  poolMax?: number;
  /** Minimum pooled connections kept warm. Default 0 (pg's default, no minimum). */
  poolMin?: number;
  /** Milliseconds an idle connection stays open before being closed. Default 10000 (pg's default). */
  poolIdleTimeoutMillis?: number;
}

export const createSessionStore = async (
  options: SessionStoreOptions = {}
): Promise<SessionStore & {
  processLiveTurn(change: (session: SimulationSession, input: LiveTranscriptInput) => SimulationSession): Promise<boolean>;
  expireLiveTurnResults(): Promise<void>;
}> => {
  if (!options.databaseUrl && options.dataDir) {
    await mkdir(path.dirname(path.resolve(options.dataDir)), {
      recursive: true,
      mode: 0o700
    });
  }
  if (options.poolMax !== undefined && (!Number.isInteger(options.poolMax) || options.poolMax < 1)) {
    throw new Error("poolMax must be a positive integer.");
  }
  if (options.poolMin !== undefined && (!Number.isInteger(options.poolMin) || options.poolMin < 0)) {
    throw new Error("poolMin must be a non-negative integer.");
  }
  const embedded = options.databaseUrl ? undefined : new PGlite(options.dataDir);
  const pool = options.databaseUrl
    ? new Pool({
        connectionString: options.databaseUrl,
        connectionTimeoutMillis: 5000,
        statement_timeout: 10000,
        max: options.poolMax ?? 5,
        min: options.poolMin,
        idleTimeoutMillis: options.poolIdleTimeoutMillis
      })
    : undefined;
  pool?.on("error", (error) => console.error("Database pool error:", error));

  const database: SqlClient = embedded ?? {
    query: async <T extends Record<string, unknown>>(
      sql: string,
      parameters?: unknown[]
    ) => {
      if (!pool) throw new Error("Database is not configured.");
      return pool.query<T>(sql, parameters);
    }
  };

  const transaction = async <T>(
    work: (client: SqlClient) => Promise<T>
  ): Promise<T> => {
    if (embedded) return embedded.transaction(work);
    if (!pool) throw new Error("Database is not configured.");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        throw new AggregateError([error, rollbackError], "Database rollback failed.");
      }
      throw error;
    } finally {
      client.release();
    }
  };

  const close = async () => {
    if (embedded) await embedded.close();
    if (pool) await pool.end();
  };

  try {
    await transaction(async (client) => {
      if (pool) await client.query("SELECT pg_advisory_xact_lock(1122026)");
      await client.query(`
        CREATE TABLE IF NOT EXISTS session_schema (
          version INTEGER PRIMARY KEY CHECK (version = 1)
        )
      `);
      await client.query("INSERT INTO session_schema VALUES (1) ON CONFLICT DO NOTHING");
      await client.query(`
        CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          snapshot JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL
        )
      `);
      await client.query(`
        CREATE INDEX IF NOT EXISTS sessions_updated_at ON sessions (updated_at DESC, id)
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS session_events (
          session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
          sequence INTEGER NOT NULL,
          event JSONB NOT NULL,
          PRIMARY KEY (session_id, sequence)
        )
      `);
      await client.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS session_event_ids
        ON session_events (session_id, (event->>'id'))
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS session_revisions (
          session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
          revision INTEGER NOT NULL,
          snapshot JSONB NOT NULL,
          PRIMARY KEY (session_id, revision)
        )
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS session_recordings (
          session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
          id TEXT NOT NULL,
          summary JSONB NOT NULL,
          PRIMARY KEY (session_id, id)
        )
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS session_recording_chunks (
          session_id TEXT NOT NULL,
          recording_id TEXT NOT NULL,
          sequence INTEGER NOT NULL CHECK (sequence >= 0 AND sequence < 1000),
          data BYTEA NOT NULL CHECK (octet_length(data) > 0 AND octet_length(data) <= 1048576),
          PRIMARY KEY (session_id, recording_id, sequence),
          FOREIGN KEY (session_id, recording_id)
            REFERENCES session_recordings(session_id, id) ON DELETE CASCADE
        )
      `);
      await client.query(`
        CREATE TABLE IF NOT EXISTS session_audit_chain (
          session_id TEXT PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
          head TEXT NOT NULL,
          event_count INTEGER NOT NULL
        )
      `);
      for (const statement of analyticsViewStatements) await client.query(statement);
      if (options.liveTurnBroker) await client.query(liveTurnSchemaSql);
    });
  } catch (error) {
    await close();
    throw error;
  }

  const read = async (client: SqlClient, id: string, lock = false) => {
    const { rows } = await client.query<{ snapshot: SimulationSession }>(
      `SELECT snapshot FROM sessions WHERE id = $1${lock ? " FOR UPDATE" : ""}`,
      [id]
    );
    const session = rows[0]?.snapshot;
    if (!session) throw new SimulationError("Simulation session not found.", 404);
    return session;
  };

  const getChain = async (client: SqlClient, sessionId: string) => {
    const { rows } = await client.query<{ head: string; event_count: number }>(
      "SELECT head, event_count FROM session_audit_chain WHERE session_id = $1",
      [sessionId]
    );
    return rows[0] ? { head: rows[0].head, length: rows[0].event_count } : emptyChain;
  };

  const appendEvents = async (
    client: SqlClient,
    session: SimulationSession,
    from: number
  ) => {
    const newEvents = session.audit.slice(from);
    for (let index = from; index < session.audit.length; index += 1) {
      await client.query(
        "INSERT INTO session_events (session_id, sequence, event) VALUES ($1, $2, $3::jsonb)",
        [session.id, index, JSON.stringify(session.audit[index])]
      );
    }
    if (newEvents.length) {
      const chain = extendChain(await getChain(client, session.id), newEvents);
      await client.query(
        `INSERT INTO session_audit_chain (session_id, head, event_count) VALUES ($1, $2, $3)
         ON CONFLICT (session_id) DO UPDATE SET head = EXCLUDED.head, event_count = EXCLUDED.event_count`,
        [session.id, chain.head, chain.length]
      );
    }
  };

  const appendRevision = async (client: SqlClient, session: SimulationSession) => {
    await client.query(
      `INSERT INTO session_revisions (session_id, revision, snapshot)
       SELECT $1, COALESCE(MAX(revision), -1) + 1, $2::jsonb
       FROM session_revisions WHERE session_id = $1`,
      [session.id, JSON.stringify(session)]
    );
  };

  const saveUpdate = async (client: SqlClient, current: SimulationSession, next: SimulationSession) => {
    validateSessionUpdate(current, next);
    await appendEvents(client, next, current.audit.length);
    await client.query(
      "UPDATE sessions SET snapshot = $2::jsonb, updated_at = $3 WHERE id = $1",
      [current.id, JSON.stringify(next), next.updatedAt]
    );
    await appendRevision(client, next);
    return next;
  };

  const recording = async (client: SqlClient, sessionId: string, recordingId: string) => {
    const { rows } = await client.query<{ summary: RecordingSummary }>(
      "SELECT summary FROM session_recordings WHERE session_id = $1 AND id = $2",
      [sessionId, recordingId]
    );
    if (!rows[0]) throw new SimulationError("Recording not found.", 404);
    return rows[0].summary;
  };
  const recordings = async (client: SqlClient, sessionId: string) => {
    const { rows } = await client.query<{ summary: RecordingSummary }>(
      "SELECT summary FROM session_recordings WHERE session_id = $1 ORDER BY summary->>'createdAt', id",
      [sessionId]
    );
    return rows.map((row) => row.summary);
  };
  const saveRecording = async (client: SqlClient, summary: RecordingSummary) => {
    await client.query(
      "UPDATE session_recordings SET summary = $3::jsonb WHERE session_id = $1 AND id = $2",
      [summary.sessionId, summary.id, JSON.stringify(summary)]
    );
  };
  const auditRecording = async (
    client: SqlClient, session: SimulationSession, summary: RecordingSummary
  ) => {
    const timestamp = summary.completedAt ?? summary.createdAt;
    const next: SimulationSession = {
      ...session,
      updatedAt: timestamp,
      audit: [...session.audit, {
        id: randomUUID(),
        timestamp,
        actor: "System",
        action: summary.status === "active" ? "Recording started" : "Recording completed",
        detail: `Synthetic recording ${summary.id}: ${summary.contentType}, ${summary.byteLength} bytes, ${summary.chunks} chunks.`,
        level: "info",
        evidence: JSON.stringify(summary)
      }]
    };
    await appendEvents(client, next, session.audit.length);
    await client.query(
      "UPDATE sessions SET snapshot = $2::jsonb, updated_at = $3 WHERE id = $1",
      [session.id, JSON.stringify(next), next.updatedAt]
    );
    await appendRevision(client, next);
  };

  return {
    analytics: async () => {
      const { rows } = await database.query<{ activity: ActivityAnalytics }>(activityAnalyticsSql);
      if (!rows[0]) throw new Error("Activity analytics query returned no result.");
      return rows[0].activity;
    },
    create: (session) =>
      transaction(async (client) => {
        await client.query(
          "INSERT INTO sessions (id, snapshot, updated_at) VALUES ($1, $2::jsonb, $3)",
          [session.id, JSON.stringify(session), session.updatedAt]
        );
        await appendEvents(client, session, 0);
        await appendRevision(client, session);
        return session;
      }),
    get: (id) => read(database, id),
    export: (id) => transaction(async (client) => {
      await read(client, id, true);
      const { rows } = await client.query<{ snapshot: SimulationSession }>(
        "SELECT snapshot FROM session_revisions WHERE session_id = $1 ORDER BY revision",
        [id]
      );
      const session = rows.at(-1)?.snapshot;
      if (!session) throw new SimulationError("Simulation session not found.", 404);
      return {
        schemaVersion: 1,
        dataMode: "synthetic",
        exportedAt: new Date().toISOString(),
        session,
        revisions: rows.map((row) => row.snapshot),
        recordings: await recordings(client, id)
      };
    }),
    createRecording: (sessionId, contentType) => transaction(async (client) => {
      const session = await read(client, sessionId, true);
      if (typeof contentType !== "string" ||
          !/^audio\/(?:(?:webm|ogg)(?:;\s*codecs=(?:opus|"opus"))?|wav|wave|x-wav)$/i.test(contentType.trim())) {
        throw new SimulationError("Unsupported recording content type.", 400);
      }
      const summary: RecordingSummary = {
        id: randomUUID(), sessionId, contentType: contentType.trim().toLowerCase(),
        createdAt: new Date().toISOString(), status: "active", byteLength: 0, chunks: 0
      };
      await client.query(
        "INSERT INTO session_recordings (session_id, id, summary) VALUES ($1, $2, $3::jsonb)",
        [sessionId, summary.id, JSON.stringify(summary)]
      );
      await auditRecording(client, session, summary);
      return summary;
    }),
    appendRecording: (sessionId, recordingId, sequence, data) => {
      // Copy before awaiting the transaction so callers cannot mutate bytes in flight.
      if (!(data instanceof Uint8Array) || data.byteLength === 0 || data.byteLength > 1048576) {
        return Promise.reject(new SimulationError("Recording chunks must contain 1 byte to 1 MiB.", 400));
      }
      const hex = Buffer.from(data).toString("hex");
      return transaction(async (client) => {
        await read(client, sessionId, true);
        const summary = await recording(client, sessionId, recordingId);
        if (!Number.isSafeInteger(sequence) || sequence < 0 || sequence >= 1000) {
          throw new SimulationError("Recording sequence must be an integer from 0 to 999.", 400);
        }
        if (sequence < summary.chunks) {
          const { rows } = await client.query<{ hex: string }>(
            `SELECT encode(data, 'hex') AS hex FROM session_recording_chunks
             WHERE session_id = $1 AND recording_id = $2 AND sequence = $3`,
            [sessionId, recordingId, sequence]
          );
          if (rows[0]?.hex !== hex) throw new SimulationError("Recording retry has different content.", 409);
          return summary;
        }
        if (summary.status !== "active") throw new SimulationError("Recording is completed.", 409);
        if (sequence !== summary.chunks) throw new SimulationError("Recording chunks must be sequential, starting at zero.", 409);
        if (summary.byteLength + hex.length / 2 > 20 * 1048576) {
          throw new SimulationError("Recording exceeds the 20 MiB limit.", 413);
        }
        await client.query(
          `INSERT INTO session_recording_chunks (session_id, recording_id, sequence, data)
           VALUES ($1, $2, $3, decode($4, 'hex'))`,
          [sessionId, recordingId, sequence, hex]
        );
        const next = { ...summary, byteLength: summary.byteLength + hex.length / 2, chunks: summary.chunks + 1 };
        await saveRecording(client, next);
        return next;
      });
    },
    completeRecording: (sessionId, recordingId) => transaction(async (client) => {
      const session = await read(client, sessionId, true);
      const summary = await recording(client, sessionId, recordingId);
      if (summary.status === "completed") return summary;
      const next: RecordingSummary = { ...summary, status: "completed", completedAt: new Date().toISOString() };
      await saveRecording(client, next);
      await auditRecording(client, session, next);
      return next;
    }),
    listRecordings: (sessionId) => transaction(async (client) => {
      await read(client, sessionId, true);
      return recordings(client, sessionId);
    }),
    readRecording: (sessionId, recordingId) => transaction(async (client) => {
      await read(client, sessionId, true);
      const summary = await recording(client, sessionId, recordingId);
      const { rows } = await client.query<{ hex: string }>(
        `SELECT encode(data, 'hex') AS hex FROM session_recording_chunks
         WHERE session_id = $1 AND recording_id = $2 ORDER BY sequence`,
        [sessionId, recordingId]
      );
      const data = new Uint8Array(Buffer.concat(rows.map((row) => Buffer.from(row.hex, "hex"))));
      if (data.byteLength !== summary.byteLength || rows.length !== summary.chunks) {
        throw new Error("Recording metadata does not match stored chunks.");
      }
      return { summary, data };
    }),
    list: async (limit, offset) => {
      // The same shape as summariseSimulation, built where the data is so a list never loads whole sessions. A key whose
      // value is null (no record yet, nothing decided) is stripped, so it is absent rather than null.
      const { rows } = await database.query<{ summary: SessionSummary }>(
        `SELECT jsonb_strip_nulls(jsonb_build_object(
          'id', id,
          'scenarioId', snapshot->>'scenarioId',
          'createdAt', snapshot->>'createdAt',
          'updatedAt', snapshot->>'updatedAt',
          'status', snapshot->>'status',
          'transcriptLines', jsonb_array_length(snapshot->'transcript'),
          'recordStatus', snapshot->'record'->>'status',
          'classification', NULLIF(snapshot->'record'->>'classification', 'Not confirmed'),
          'location', NULLIF(snapshot->'record'->>'location', 'Not confirmed'),
          'dispatch', CASE WHEN snapshot->>'dispatchApproved' = 'true' THEN 'approved'
                           WHEN snapshot->>'dispatchRejected' = 'true' THEN 'rejected' END
        )) AS summary FROM sessions
        ORDER BY updated_at DESC, id LIMIT $1 OFFSET $2`,
        [limit, offset]
      );
      return rows.map((row) => row.summary);
    },
    update: (id, change) =>
      transaction(async (client) => {
        const current = await read(client, id, true);
        return saveUpdate(client, current, change(structuredClone(current)));
      }),
    processLiveTurn: change => transaction(async (client) => {
      if (!options.liveTurnBroker) throw new Error("Live turn broker is not configured.");
      // Lock the session first, just like direct updates and deletes. Each worker only sees the earliest
      // outstanding command for that session; other sessions can proceed without waiting on this lock.
      const { rows: candidates } = await client.query<{ id: string; session_id: string }>(
        `SELECT c.id, c.session_id FROM live_turn_commands c
         JOIN sessions s ON s.id = c.session_id
         WHERE c.result IS NULL AND NOT EXISTS (
           SELECT 1 FROM live_turn_commands previous
           WHERE previous.session_id = c.session_id AND previous.result IS NULL AND previous.position < c.position
         )
         ORDER BY c.position LIMIT 1 FOR UPDATE OF s SKIP LOCKED`
      );
      const candidate = candidates[0];
      if (!candidate) return false;
      // Re-read after locking: another worker may have finished the selected command
      // between this transaction's statement snapshot and lock acquisition.
      const { rows } = await client.query<{ input: LiveTranscriptInput }>(
        "SELECT input FROM live_turn_commands WHERE id = $1 AND result IS NULL", [candidate.id]
      );
      const command = rows[0];
      if (!command) return false;
      const current = await read(client, candidate.session_id);
      let next: SimulationSession | undefined;
      let result: LiveTurnResult;
      try {
        next = change(structuredClone(current), command.input);
        result = { session: next };
      } catch (error) {
        if (!(error instanceof SimulationError)) throw error;
        result = { error: error.message, status: error.statusCode };
      }
      if (next) await saveUpdate(client, current, next);
      await client.query(
        "UPDATE live_turn_commands SET input = NULL, result = $2::jsonb, finished_at = now() WHERE id = $1",
        [candidate.id, JSON.stringify(result)]
      );
      return true;
    }),
    expireLiveTurnResults: async () => {
      if (!options.liveTurnBroker) throw new Error("Live turn broker is not configured.");
      await database.query("DELETE FROM live_turn_commands WHERE finished_at < now() - interval '1 minute'");
    },
    delete: async (id) => {
      const { rows } = await database.query<{ id: string }>(
        "DELETE FROM sessions WHERE id = $1 RETURNING id",
        [id]
      );
      if (!rows.length) throw new SimulationError("Simulation session not found.", 404);
    },
    ping: async () => {
      const { rows } = await database.query(
        "SELECT version FROM session_schema WHERE version = 1"
      );
      if (rows.length !== 1) throw new Error("Database schema is not initialized.");
    },
    verifyIntegrity: (id) => transaction(async (client) => {
      await read(client, id, true);
      const { rows } = await client.query<{ event: AuditEvent }>(
        "SELECT event FROM session_events WHERE session_id = $1 ORDER BY sequence",
        [id]
      );
      const chain = await getChain(client, id);
      return verifyChain(rows.map((row) => row.event), chain.head, chain.length);
    }),
    close
  };
};
