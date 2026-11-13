// @vitest-environment node
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { MongoClient } from "mongodb";
import { MongoMemoryReplSet, MongoMemoryServer } from "mongodb-memory-server";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDocumentDbStore } from "./documentdb-store.js";
import { evaluationScenarios } from "./scenarios.js";
import { addManualTranscript, createSession, setManualMode } from "../domain/simulation.js";
import type { SessionStore } from "./session-store.js";
import { createApp } from "../app.js";

const target = process.env.DOCUMENTDB_TEST_URI;
const memory = process.env.DOCUMENTDB_INTEGRATION_TESTS === "memory";

describe("DocumentDB connection pool configuration validation", () => {
  it("rejects an invalid pool size before attempting to connect", async () => {
    await expect(createDocumentDbStore("mongodb://localhost/unused", "db", { maxPoolSize: 0 })).rejects.toThrow("maxPoolSize");
    await expect(createDocumentDbStore("mongodb://localhost/unused", "db", { minPoolSize: -1 })).rejects.toThrow("minPoolSize");
  });
});

describe.skipIf(!target && !memory)("DocumentDB-compatible session store integration", () => {
  let server: MongoMemoryReplSet | undefined;
  let store: SessionStore;
  let other: SessionStore;
  let uri: string;
  const database = `northstar_test_${randomUUID().replaceAll("-", "")}`;

  beforeAll(async () => {
    if (target) uri = target;
    else {
      server = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
      uri = server.getUri();
    }
    store = await createDocumentDbStore(uri, database);
    other = await createDocumentDbStore(uri, database);
  }, 120000);

  afterAll(async () => {
    await store?.close();
    await other?.close();
    if (uri) {
      const client = new MongoClient(uri);
      try { await client.connect(); await client.db(database).dropDatabase(); }
      finally { await client.close(); }
    }
    await server?.stop();
  }, 30000);

  it("persists revisions and serializes changes from two independent clients", async () => {
    const original = await store.create(createSession(evaluationScenarios[0]));
    await store.update(original.id, session => setManualMode(session, true));
    await Promise.all([
      store.update(original.id, session => addManualTranscript(session, "First")),
      other.update(original.id, session => addManualTranscript(session, "Second"))
    ]);
    const saved = await other.get(original.id);
    expect(saved.transcript.map(line => line.original).sort()).toEqual([
      "[Manual fallback note] First", "[Manual fallback note] Second"
    ]);
    expect((await store.export(original.id)).revisions).toHaveLength(4);
    expect((await store.list(100, 0)).some(item => item.id === original.id)).toBe(true);
    await expect(other.update(original.id, session => {
      session.audit[0].detail = "rewritten";
      return session;
    })).rejects.toThrow("existing audit events cannot be changed");
    expect(await store.get(original.id)).toEqual(saved);
  });

  it("rolls back snapshot, revisions and audit on failed writes", async () => {
    const original = await store.create(createSession(evaluationScenarios[0]));
    await expect(store.update(original.id, session => ({
      ...setManualMode(session, true), updatedAt: "invalid date"
    }))).rejects.toThrow("Invalid session timestamp");
    await expect(store.update(original.id, session => ({
      ...session, audit: [...session.audit, ...session.audit]
    }))).rejects.toThrow();
    expect(await other.get(original.id)).toEqual(original);
    expect((await store.export(original.id)).revisions).toEqual([original]);
  });

  it("preserves recording bytes, retry behavior, audit revisions and deletion", async () => {
    const original = await store.create(createSession(evaluationScenarios[0]));
    const recording = await store.createRecording(original.id, "audio/webm");
    const bytes = new Uint8Array([0, 128, 255]);
    const [first, retry] = await Promise.all([
      store.appendRecording(original.id, recording.id, 0, bytes),
      other.appendRecording(original.id, recording.id, 0, bytes)
    ]);
    expect(first).toEqual(retry);
    await expect(store.appendRecording(original.id, recording.id, 0, new Uint8Array([1]))).rejects.toThrow("different content");
    await expect(store.appendRecording(original.id, recording.id, 2, bytes)).rejects.toThrow("sequential");
    const completed = await other.completeRecording(original.id, recording.id);
    expect((await store.readRecording(original.id, recording.id))).toEqual({ summary: completed, data: bytes });
    expect((await store.export(original.id)).revisions).toHaveLength(3);
    await other.delete(original.id);
    await expect(store.get(original.id)).rejects.toThrow("not found");
    await expect(store.readRecording(original.id, recording.id)).rejects.toThrow("not found");
  });

  it("reports stored activity as DocumentDB without fabricating timing data", async () => {
    const before = await store.analytics();
    const session = createSession(evaluationScenarios[0]);
    session.workflowMode = "live";
    session.latency = [{ id: "sample", stage: "transcript-processing", durationMs: 120, timestamp: session.createdAt, exceeded: true }];
    await store.create(session);
    const after = await other.analytics();
    expect(after.source).toBe("documentdb");
    expect(after.totalSessions).toBe(before.totalSessions + 1);
    expect(after.liveSessions).toBe(before.liveSessions + 1);
    expect(after.latencySamples).toBe(before.latencySamples + 1);
    expect(after.latencyExceededSamples).toBe(before.latencyExceededSamples + 1);
  });

  it("verifies the audit hash chain and detects a direct database-level tamper", async () => {
    const original = await store.create(createSession(evaluationScenarios[0]));
    await store.update(original.id, session => setManualMode(session, true));
    const before = await store.verifyIntegrity(original.id);
    expect(before.verified).toBe(true);
    expect(before.eventCount).toBeGreaterThan(0);

    const client = new MongoClient(uri);
    try {
      await client.connect();
      const events = client.db(database).collection("session_events");
      const first = await events.findOne({ sessionId: original.id });
      await events.updateOne({ _id: first?._id }, { $set: { "event.detail": "tampered directly in the database" } });
    } finally {
      await client.close();
    }

    const after = await other.verifyIntegrity(original.id);
    expect(after.verified).toBe(false);
    expect(after.expectedHead).not.toBe(after.storedHead);
  });

  it("reports an empty but verified chain for a session with no audit events yet", async () => {
    const session = createSession(evaluationScenarios[0]);
    session.audit = [];
    const created = await store.create(session);
    const result = await store.verifyIntegrity(created.id);
    expect(result).toMatchObject({ verified: true, eventCount: 0 });
  });

  it("supports the existing API workflow and its DocumentDB analytics source", async () => {
    const app = createApp(store);
    const created = await request(app).post("/api/sessions").send({ scenarioId: "fi-chest-pain" }).expect(201);
    await request(app).post(`/api/sessions/${created.body.id}/advance`).expect(200);
    const saved = await request(app).get(`/api/sessions/${created.body.id}`).expect(200);
    expect(saved.body.transcript.length).toBeGreaterThan(0);
    const activity = await request(app).get("/api/analytics").expect(200);
    expect(activity.body.activity.source).toBe("documentdb");
  });

  it("supports the existing 20 MiB recording limit across multiple documents", async () => {
    const session = await store.create(createSession(evaluationScenarios[0]));
    const recording = await store.createRecording(session.id, "audio/wav");
    const bytes = new Uint8Array(1048576).fill(173);
    for (let sequence = 0; sequence < 20; sequence++) {
      await store.appendRecording(session.id, recording.id, sequence, bytes);
    }
    await expect(store.appendRecording(session.id, recording.id, 20, new Uint8Array([1]))).rejects.toThrow("20 MiB");
    const saved = await store.readRecording(session.id, recording.id);
    expect(saved.summary).toMatchObject({ chunks: 20, byteLength: 20 * 1048576 });
    expect(Buffer.from(saved.data).equals(Buffer.alloc(20 * 1048576, 173))).toBe(true);
  }, 30000);

  it.skipIf(!memory)("fails startup rather than using a standalone database without transactions", async () => {
    const standalone = await MongoMemoryServer.create();
    try {
      await expect(createDocumentDbStore(standalone.getUri(), "transaction_check")).rejects.toThrow();
    } finally {
      await standalone.stop();
    }
  }, 30000);

  it("fails closed for missing or conflicting external database configuration", () => {
    const run = (databaseUrl: string, documentDbUri: string) => spawnSync(
      process.execPath, ["--import", "tsx", "src/server/index.ts"], {
        encoding: "utf8", timeout: 15000,
        env: {
          ...process.env, REQUIRE_EXTERNAL_DATABASE: "true",
          DATABASE_URL: databaseUrl, DOCUMENTDB_URI: documentDbUri
        }
      }
    );
    const missing = run("", "");
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain("embedded storage is disabled");
    const conflicting = run("postgresql://localhost/test", "mongodb://localhost/test");
    expect(conflicting.status).toBe(1);
    expect(conflicting.stderr).toContain("not both");
  }, 30000);
});
