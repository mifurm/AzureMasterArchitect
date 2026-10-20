import { mkdir } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import type {
  SimulationSession,
  SessionExport,
  SessionSummary
} from "../../shared/types.js";
import { SimulationError } from "../domain/simulation.js";

interface SqlClient {
  query<T extends Record<string, unknown>>(
    sql: string,
    parameters?: unknown[]
  ): Promise<{ rows: T[] }>;
}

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
  ping(): Promise<void>;
  close(): Promise<void>;
}

export const createSessionStore = async (
  options: { databaseUrl?: string; dataDir?: string } = {}
): Promise<SessionStore> => {
  if (!options.databaseUrl && options.dataDir) {
    await mkdir(path.dirname(path.resolve(options.dataDir)), {
      recursive: true,
      mode: 0o700
    });
  }
  const embedded = options.databaseUrl ? undefined : new PGlite(options.dataDir);
  const pool = options.databaseUrl
    ? new Pool({
        connectionString: options.databaseUrl,
        connectionTimeoutMillis: 5000,
        statement_timeout: 10000,
        max: 5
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

  const appendEvents = async (
    client: SqlClient,
    session: SimulationSession,
    from: number
  ) => {
    for (let index = from; index < session.audit.length; index += 1) {
      await client.query(
        "INSERT INTO session_events (session_id, sequence, event) VALUES ($1, $2, $3::jsonb)",
        [session.id, index, JSON.stringify(session.audit[index])]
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

  return {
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
    export: async (id) => {
      const { rows } = await database.query<{ snapshot: SimulationSession }>(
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
        revisions: rows.map((row) => row.snapshot)
      };
    },
    list: async (limit, offset) => {
      const { rows } = await database.query<{ summary: SessionSummary }>(
        `SELECT jsonb_build_object(
          'id', id,
          'scenarioId', snapshot->>'scenarioId',
          'createdAt', snapshot->>'createdAt',
          'updatedAt', snapshot->>'updatedAt',
          'status', snapshot->>'status',
          'transcriptLines', jsonb_array_length(snapshot->'transcript')
        ) AS summary FROM sessions
        ORDER BY updated_at DESC, id LIMIT $1 OFFSET $2`,
        [limit, offset]
      );
      return rows.map((row) => row.summary);
    },
    update: (id, change) =>
      transaction(async (client) => {
        const current = await read(client, id, true);
        const next = change(structuredClone(current));
        if (
          next.id !== current.id ||
          next.scenarioId !== current.scenarioId ||
          next.createdAt !== current.createdAt ||
          next.audit.length < current.audit.length ||
          !isDeepStrictEqual(next.audit.slice(0, current.audit.length), current.audit)
        ) {
          throw new Error("Session identity and existing audit events cannot be changed.");
        }
        await appendEvents(client, next, current.audit.length);
        await client.query(
          "UPDATE sessions SET snapshot = $2::jsonb, updated_at = $3 WHERE id = $1",
          [id, JSON.stringify(next), next.updatedAt]
        );
        await appendRevision(client, next);
        return next;
      }),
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
    close
  };
};
