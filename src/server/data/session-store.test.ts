// @vitest-environment node

import { access, mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, describe, expect, it } from "vitest";
import { getScenario } from "./scenarios.js";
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
    const directory = await mkdtemp(path.join(os.tmpdir(), "northstar-sessions-"));
    directories.push(directory);
    const dataDir = path.join(directory, "database");
    const store = await open(dataDir);
    const session = await store.create(createSession(scenario()));
    for (let index = 0; index < 3; index += 1) {
      await store.update(session.id, (current) => advanceSession(current, scenario()));
    }
    await store.update(session.id, approveRecord);
    const approved = await store.update(session.id, (current) =>
      approveDispatch(current, "operator", "MED-214"));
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

  it("fails a configured external connection instead of falling back to embedded storage", async () => {
    const directory = await mkdtemp(path.join(os.tmpdir(), "northstar-connection-"));
    directories.push(directory);
    const dataDir = path.join(directory, "must-not-be-created");
    await expect(createSessionStore({
      databaseUrl: "postgresql://test:test@127.0.0.1:1/test",
      dataDir
    })).rejects.toThrow();
    await expect(access(dataDir)).rejects.toThrow();
  });
});
