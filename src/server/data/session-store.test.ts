// @vitest-environment node

import { access, mkdtemp, rm } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getScenario } from "./scenarios.js";
import { summariseSimulation } from "../../shared/session-summary.js";
import { createSessionStore, type SessionStore } from "./session-store.js";
import {
  addManualTranscript,
  advanceSession,
  approveDispatch,
  approveRecord,
  createSession,
  setManualMode
} from "../domain/simulation.js";

describe("persistent session storage", () => {
  const stores: SessionStore[] = [];
  const directories: string[] = [];
  afterEach(async () => {
    for (const store of stores.splice(0)) await store.close();
    for (const directory of directories.splice(0)) {
      await rm(directory, { recursive: true });
    }
  });

  const open = async (dataDir?: string) => {
    const store = await createSessionStore({ dataDir });
    stores.push(store);
    return store;
  };
  const scenario = () => {
    const value = getScenario("fi-chest-pain");
    if (!value) throw new Error("Required test scenario not found.");
    return value;
  };

  it("recovers the transcript, facts, record, decisions, and audit after a database restart", async () => {
    const directory = await mkdtemp(path.join(process.cwd(), ".northstar-sessions-"));
    directories.push(directory);
    const dataDir = path.join(directory, "database");
    const store = await open(dataDir);
    const session = await store.create(createSession(scenario()));
    for (let index = 0; index < 3; index += 1) {
      await store.update(session.id, (current) => advanceSession(current, scenario()));
    }
    await store.update(session.id, (current) =>
      approveDispatch(current, "operator", "MED-214"));
    const approved = await store.update(session.id, (current) => approveRecord(current, {
      role: "operator",
      acknowledgedFields: current.record?.unconfirmedFields ?? [],
      note: "Synthetic reviewer acknowledges unresolved uncertainty; no clinical verification."
    }));
    expect(approved.transcript.length).toBeGreaterThan(0);
    expect(approved.facts.length).toBeGreaterThan(0);
    expect(approved.record?.status).toBe("approved");
    await store.close();
    stores.splice(stores.indexOf(store), 1);

    const reopened = await open(dataDir);
    expect(await reopened.get(session.id)).toEqual(approved);
    const exported = await reopened.export(session.id);
    expect(exported.revisions).toHaveLength(6);
    expect(exported.revisions[0]).toEqual(session);
    expect(exported.revisions.at(-1)).toEqual(approved);
    expect(exported.revisions[1].transcript.length).toBeGreaterThan(0);
    expect(await reopened.list(10, 0)).toEqual([
      expect.objectContaining({ id: session.id, status: "completed" })
    ]);
    const integrity = await reopened.verifyIntegrity(session.id);
    expect(integrity).toMatchObject({ verified: true, eventCount: approved.audit.length });
    await reopened.close();
    stores.splice(stores.indexOf(reopened), 1);
    const database = new PGlite(dataDir);
    try {
      const result = await database.query<{ event: unknown }>(
        "SELECT event FROM session_events WHERE session_id = $1 ORDER BY sequence",
        [session.id]
      );
      expect(result.rows.map((row) => row.event)).toEqual(approved.audit);
    } finally {
      await database.close();
    }
  });

  it("detects a direct database-level edit of a historical audit event", async () => {
    const directory = await mkdtemp(path.join(process.cwd(), ".northstar-sessions-"));
    directories.push(directory);
    const dataDir = path.join(directory, "database");
    const store = await open(dataDir);
    const session = await store.create(createSession(scenario()));
    await store.update(session.id, (current) => setManualMode(current, true));
    expect((await store.verifyIntegrity(session.id)).verified).toBe(true);
    await store.close();
    stores.splice(stores.indexOf(store), 1);

    const database = new PGlite(dataDir);
    try {
      await database.query(
        "UPDATE session_events SET event = jsonb_set(event, '{detail}', '\"tampered directly in the database\"') WHERE session_id = $1 AND sequence = 0",
        [session.id]
      );
    } finally {
      await database.close();
    }

    const reopened = await open(dataDir);
    const result = await reopened.verifyIntegrity(session.id);
    expect(result.verified).toBe(false);
    expect(result.expectedHead).not.toBe(result.storedHead);
  });

  it("serializes concurrent changes without losing notes or audit events", async () => {
    const store = await open();
    const session = await store.create(createSession(scenario()));
    await store.update(session.id, (current) => setManualMode(current, true));
    await Promise.all([
      store.update(session.id, (current) => addManualTranscript(current, "First note")),
      store.update(session.id, (current) => addManualTranscript(current, "Second note"))
    ]);
    const saved = await store.get(session.id);
    expect(saved.transcript.map((line) => line.original)).toEqual([
      "[Manual fallback note] First note", "[Manual fallback note] Second note"
    ]);
    expect(saved.audit).toHaveLength(4);
  });

  it("rolls back both snapshot and events on failure and rejects rewritten audit history", async () => {
    const store = await open();
    const session = await store.create(createSession(scenario()));
    await expect(store.update(session.id, (current) => ({
      ...current,
      audit: [...current.audit, ...current.audit]
    }))).rejects.toThrow();
    expect(await store.get(session.id)).toEqual(session);
    expect((await store.export(session.id)).revisions).toEqual([session]);
    await expect(store.update(session.id, (current) => ({
      ...setManualMode(current, true),
      updatedAt: "invalid timestamp"
    }))).rejects.toThrow();
    expect(await store.get(session.id)).toEqual(session);
    expect((await store.export(session.id)).revisions).toEqual([session]);
    await expect(store.update(session.id, (current) => {
      current.audit[0].detail = "Rewritten history";
      return current;
    })).rejects.toThrow("existing audit events cannot be changed");
    expect(await store.get(session.id)).toEqual(session);
    await expect(store.update(session.id, () => {
      throw new Error("Rejected domain change");
    })).rejects.toThrow("Rejected domain change");
    expect(await store.get(session.id)).toEqual(session);
  });

  it("paginates saved sessions without exposing transcript bodies in the list", async () => {
    const store = await open();
    const first = createSession(scenario());
    first.updatedAt = "2026-10-20T07:00:00.000Z";
    const second = createSession(scenario());
    second.updatedAt = "2026-10-20T08:00:00.000Z";
    await store.create(first);
    await store.create(second);
    expect(await store.list(1, 0)).toEqual([
      { id: second.id, scenarioId: second.scenarioId, createdAt: second.createdAt,
        updatedAt: second.updatedAt, status: "ready", transcriptLines: 0 }
    ]);
    expect((await store.list(1, 1))[0].id).toBe(first.id);
    await store.delete(second.id);
    await expect(store.get(second.id)).rejects.toThrow("not found");
    expect(await store.list(10, 0)).toHaveLength(1);
  });

  it("lists what a register shows, built where the data is and in the same shape as the helper that other stores use", async () => {
    const store = await open();
    const session = await store.create(createSession(scenario()));
    const listed = async (id: string) => (await store.list(10, 0)).find((item) => item.id === id);
    expect(await listed(session.id)).toEqual({
      id: session.id, scenarioId: session.scenarioId, createdAt: session.createdAt,
      updatedAt: session.updatedAt, status: "ready", transcriptLines: 0
    });
    for (let index = 0; index < 3; index += 1) {
      await store.update(session.id, (current) => advanceSession(current, scenario()));
    }
    const decided = await store.update(session.id, (current) => approveDispatch(current, "operator", "MED-214"));
    expect(await listed(session.id)).toEqual(summariseSimulation(decided));
    expect(await listed(session.id)).toMatchObject({ recordStatus: "draft", dispatch: "approved", classification: expect.any(String), location: expect.any(String) });
    const closed = await store.update(session.id, (current) => approveRecord(current, {
      role: "operator", acknowledgedFields: current.record?.unconfirmedFields ?? [],
      note: "Synthetic reviewer acknowledges unresolved uncertainty; no clinical verification."
    }));
    expect(await listed(session.id)).toEqual(summariseSimulation(closed));
    expect((await listed(session.id))?.recordStatus).toBe("approved");
  });

  it("fails a configured external connection instead of falling back to embedded storage", async () => {
    const directory = await mkdtemp(path.join(process.cwd(), ".northstar-connection-"));
    directories.push(directory);
    const dataDir = path.join(directory, "must-not-be-created");
    await expect(createSessionStore({
      databaseUrl: "postgresql://test:test@127.0.0.1:1/test",
      dataDir
    })).rejects.toThrow();
    await expect(access(dataDir)).rejects.toThrow();
  });

  it("persists binary recordings across reopen and exports metadata with atomic audit revisions", async () => {
    const directory = await mkdtemp(path.join(process.cwd(), ".northstar-recordings-"));
    directories.push(directory);
    const dataDir = path.join(directory, "database");
    const store = await open(dataDir);
    const session = await store.create(createSession(scenario()));
    const recording = await store.createRecording(session.id, "audio/webm;codecs=opus");
    expect(recording).toMatchObject({ sessionId: session.id, status: "active", chunks: 0, byteLength: 0 });
    expect((await store.export(session.id)).revisions).toHaveLength(2);
    await store.appendRecording(session.id, recording.id, 0, new Uint8Array([0, 255, 128]));
    await store.appendRecording(session.id, recording.id, 1, new Uint8Array([1, 2]));
    const completed = await store.completeRecording(session.id, recording.id);
    expect(completed).toMatchObject({ status: "completed", byteLength: 5, chunks: 2, completedAt: expect.any(String) });
    expect(await store.completeRecording(session.id, recording.id)).toEqual(completed);
    await store.close();
    stores.splice(stores.indexOf(store), 1);
    const reopened = await open(dataDir);
    expect(await reopened.listRecordings(session.id)).toEqual([completed]);
    expect(await reopened.readRecording(session.id, recording.id)).toEqual({
      summary: completed, data: new Uint8Array([0, 255, 128, 1, 2])
    });
    const exported = await reopened.export(session.id);
    expect(exported.recordings).toEqual([completed]);
    expect(exported.revisions).toHaveLength(3);
    expect(exported.session.audit.slice(-2).map((event) => JSON.parse(event.evidence ?? ""))).toEqual([recording, completed]);
    expect(JSON.stringify(exported)).not.toContain('"data":');
    await reopened.delete(session.id);
    await expect(reopened.readRecording(session.id, recording.id)).rejects.toThrow("not found");
    await reopened.close();
    stores.splice(stores.indexOf(reopened), 1);
    const database = new PGlite(dataDir);
    try {
      for (const table of ["session_recordings", "session_recording_chunks", "session_revisions", "session_events"]) {
        const result = await database.query<{ count: number }>(`SELECT count(*)::integer AS count FROM ${table}`);
        expect(result.rows[0].count).toBe(0);
      }
    } finally {
      await database.close();
    }
  });

  it("enforces sequential chunks and identical retries, including concurrent and completed retries", async () => {
    const store = await open();
    const session = await store.create(createSession(scenario()));
    const recording = await store.createRecording(session.id, "audio/ogg");
    const bytes = new Uint8Array([1, 2, 3]);
    await expect(store.appendRecording(session.id, recording.id, 1, bytes)).rejects.toThrow("sequential");
    for (const sequence of [-1, 0.5, NaN, 1000]) {
      await expect(store.appendRecording(session.id, recording.id, sequence, bytes)).rejects.toThrow("sequence");
    }
    const results = await Promise.all([
      store.appendRecording(session.id, recording.id, 0, bytes),
      store.appendRecording(session.id, recording.id, 0, bytes)
    ]);
    expect(results[0]).toEqual(results[1]);
    expect(results[0]).toMatchObject({ chunks: 1, byteLength: 3 });
    await expect(store.appendRecording(session.id, recording.id, 0, new Uint8Array([1, 2, 4]))).rejects.toThrow("different content");
    const completed = await store.completeRecording(session.id, recording.id);
    expect(await store.appendRecording(session.id, recording.id, 0, bytes)).toEqual(completed);
    await expect(store.appendRecording(session.id, recording.id, 1, bytes)).rejects.toThrow("completed");
    expect((await store.readRecording(session.id, recording.id)).data).toEqual(bytes);
  });

  it("isolates session recording access and validates supported audio containers", async () => {
    const store = await open();
    const first = await store.create(createSession(scenario()));
    const second = await store.create(createSession(scenario()));
    const recording = await store.createRecording(first.id, "audio/wav");
    expect(await store.listRecordings(second.id)).toEqual([]);
    for (const operation of [
      () => store.readRecording(second.id, recording.id),
      () => store.appendRecording(second.id, recording.id, 0, new Uint8Array([1])),
      () => store.completeRecording(second.id, recording.id),
      () => store.createRecording("missing", "audio/wav"),
      () => store.listRecordings("missing")
    ]) await expect(operation()).rejects.toThrow("not found");
    for (const type of ["video/webm", "audio/mpeg", "audio/webm;codecs=unknown", "application/octet-stream", ""]) {
      await expect(store.createRecording(first.id, type)).rejects.toThrow("content type");
    }
    for (const type of ["audio/webm", "audio/ogg;codecs=opus", "audio/x-wav"]) {
      await expect(store.createRecording(second.id, type)).resolves.toMatchObject({ contentType: type });
    }
    expect(await store.listRecordings(first.id)).toEqual([recording]);
  });

  it("enforces chunk and 20 MiB recording byte limits without losing accepted bytes", async () => {
    const store = await open();
    const session = await store.create(createSession(scenario()));
    const recording = await store.createRecording(session.id, "audio/webm");
    await expect(store.appendRecording(session.id, recording.id, 0, new Uint8Array())).rejects.toThrow("1 MiB");
    await expect(store.appendRecording(session.id, recording.id, 0, new Uint8Array(1048577))).rejects.toThrow("1 MiB");
    const bytes = new Uint8Array(1048576).fill(173);
    for (let sequence = 0; sequence < 20; sequence++) {
      await store.appendRecording(session.id, recording.id, sequence, bytes);
    }
    await expect(store.appendRecording(session.id, recording.id, 20, new Uint8Array([1]))).rejects.toThrow("20 MiB");
    const saved = await store.readRecording(session.id, recording.id);
    expect(saved.summary).toMatchObject({ chunks: 20, byteLength: 20 * 1048576 });
    expect(Buffer.from(saved.data).equals(Buffer.alloc(20 * 1048576, 173))).toBe(true);
  }, 30000);

  it("enforces 1000 chunks and snapshots caller bytes before asynchronous append", async () => {
    const store = await open();
    const session = await store.create(createSession(scenario()));
    const recording = await store.createRecording(session.id, "audio/ogg");
    const bytes = new Uint8Array([17]);
    const pending = store.appendRecording(session.id, recording.id, 0, bytes);
    bytes[0] = 99;
    await pending;
    for (let sequence = 1; sequence < 1000; sequence++) {
      await store.appendRecording(session.id, recording.id, sequence, new Uint8Array([17]));
    }
    await expect(store.appendRecording(session.id, recording.id, 1000, bytes)).rejects.toThrow("sequence");
    const saved = await store.readRecording(session.id, recording.id);
    expect(saved.summary).toMatchObject({ chunks: 1000, byteLength: 1000 });
    expect(saved.data).toEqual(new Uint8Array(1000).fill(17));
  }, 30000);

  it("rolls recording creation and completion back together with failed snapshot/audit writes", async () => {
    const store = await open();
    const session = await store.create(createSession(scenario()));
    const invalidDate = vi.spyOn(Date.prototype, "toISOString").mockReturnValue("invalid timestamp");
    try {
      await expect(store.createRecording(session.id, "audio/wav")).rejects.toThrow();
    } finally {
      invalidDate.mockRestore();
    }
    expect(await store.listRecordings(session.id)).toEqual([]);
    expect(await store.get(session.id)).toEqual(session);
    const recording = await store.createRecording(session.id, "audio/wav");
    const before = await store.export(session.id);
    const invalidCompletion = vi.spyOn(Date.prototype, "toISOString").mockReturnValue("invalid timestamp");
    try {
      await expect(store.completeRecording(session.id, recording.id)).rejects.toThrow();
    } finally {
      invalidCompletion.mockRestore();
    }
    expect(await store.listRecordings(session.id)).toEqual([recording]);
    const after = await store.export(session.id);
    expect(after.session).toEqual(before.session);
    expect(after.revisions).toEqual(before.revisions);
  });

  it("rejects an invalid connection pool size for scale tuning", async () => {
    await expect(createSessionStore({ databaseUrl: "postgresql://localhost/test", poolMax: 0 })).rejects.toThrow("poolMax");
    await expect(createSessionStore({ databaseUrl: "postgresql://localhost/test", poolMin: -1 })).rejects.toThrow("poolMin");
  });
});
