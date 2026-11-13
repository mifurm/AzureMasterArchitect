// @vitest-environment node
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createOfflineOutboxStore } from "./offline-outbox.js";
import { createSessionStore, type SessionStore } from "./session-store.js";
import { createSession, setManualMode } from "../domain/simulation.js";
import { getScenario } from "./scenarios.js";

const scenario = () => {
  const value = getScenario("fi-chest-pain");
  if (!value) throw new Error("Required test scenario not found.");
  return value;
};

const connectivityError = () => Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:5432"), { code: "ECONNREFUSED" });

describe("offline store-and-forward outbox", () => {
  const directories: string[] = [];
  const stores: SessionStore[] = [];
  afterEach(async () => {
    for (const store of stores.splice(0)) await store.close();
    for (const directory of directories.splice(0)) await rm(directory, { recursive: true });
  });

  const setup = async () => {
    const primary = await createSessionStore();
    stores.push(primary);
    const outboxDir = await mkdtemp(path.join(os.tmpdir(), "northstar-outbox-"));
    directories.push(outboxDir);
    let failing = false;
    const flaky: SessionStore = {
      ...primary,
      create: (session) => failing ? Promise.reject(connectivityError()) : primary.create(session),
      delete: (id) => failing ? Promise.reject(connectivityError()) : primary.delete(id),
      update: (id, change) => failing ? Promise.reject(connectivityError()) : primary.update(id, change)
    };
    const outbox = createOfflineOutboxStore(flaky, { outboxDir });
    return { primary, outbox, setFailing: (value: boolean) => { failing = value; } };
  };

  it("buffers a create() during a connectivity failure and replays it once reconnected", async () => {
    const { primary, outbox, setFailing } = await setup();
    const session = createSession(scenario());
    setFailing(true);
    const result = await outbox.create(session);
    expect(result).toEqual(session);
    expect(await outbox.pendingCount()).toBe(1);
    await expect(primary.get(session.id)).rejects.toThrow("not found");

    setFailing(false);
    const { replayed, remaining } = await outbox.reconcile();
    expect(replayed).toBe(1);
    expect(remaining).toBe(0);
    expect(await outbox.pendingCount()).toBe(0);
    expect(await primary.get(session.id)).toEqual(session);
  });

  it("buffers a delete() during a connectivity failure and replays it once reconnected", async () => {
    const { primary, outbox, setFailing } = await setup();
    const session = await outbox.create(createSession(scenario()));
    setFailing(true);
    await outbox.delete(session.id);
    expect(await outbox.pendingCount()).toBe(1);
    expect(await primary.get(session.id)).toEqual(session);

    setFailing(false);
    await outbox.reconcile();
    await expect(primary.get(session.id)).rejects.toThrow("not found");
  });

  it("does not buffer update(): it fails fast with a clear degraded-mode error", async () => {
    const { outbox, setFailing } = await setup();
    const session = await outbox.create(createSession(scenario()));
    setFailing(true);
    await expect(outbox.update(session.id, (current) => setManualMode(current, true)))
      .rejects.toThrow("degraded offline mode");
    expect(await outbox.pendingCount()).toBe(0);
  });

  it("passes update() through normally when the store is reachable", async () => {
    const { outbox } = await setup();
    const session = await outbox.create(createSession(scenario()));
    const updated = await outbox.update(session.id, (current) => setManualMode(current, true));
    expect(updated.manualMode).toBe(true);
  });

  it("does not buffer a non-connectivity error and rethrows it unchanged", async () => {
    const { outbox } = await setup();
    await expect(outbox.get("missing-id")).rejects.toThrow("not found");
    expect(await outbox.pendingCount()).toBe(0);
  });

  it("stops reconciliation at the first still-failing operation, keeping later ones buffered", async () => {
    const { primary, outbox, setFailing } = await setup();
    const first = createSession(scenario());
    const second = createSession(scenario());
    setFailing(true);
    await outbox.create(first);
    await outbox.create(second);
    expect(await outbox.pendingCount()).toBe(2);

    // Still offline: reconciliation should replay nothing and keep both buffered.
    const stillOffline = await outbox.reconcile();
    expect(stillOffline).toEqual({ replayed: 0, remaining: 2 });
    expect(await outbox.pendingCount()).toBe(2);

    setFailing(false);
    const recovered = await outbox.reconcile();
    expect(recovered).toEqual({ replayed: 2, remaining: 0 });
    expect(await primary.get(first.id)).toEqual(first);
    expect(await primary.get(second.id)).toEqual(second);
  });
});
