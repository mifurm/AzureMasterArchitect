// @vitest-environment node
import { afterEach, describe, expect, it } from "vitest";
import { createSessionStore, type SessionStore } from "./session-store.js";
import {
  advanceSession,
  approveDispatch,
  createSession,
  setManualMode
} from "../domain/simulation.js";
import { getScenario } from "./scenarios.js";

/**
 * An application-level backup/restore round-trip check, complementary to
 * `scripts/backup-postgres.sh`/`backup-documentdb.sh` (which operate on the
 * database itself and are not executed by this test suite). This proves the
 * existing JSON export surface can reconstruct a session's latest state and
 * full audit trail in a freshly provisioned store, which is what an
 * operator restoring into a new environment (disaster recovery, Azure Local
 * re-provisioning) would rely on.
 *
 * Limitation: `create()` only writes a single initial revision, so the
 * intermediate revision-by-revision history is not reconstructed by this
 * mechanism; only database-level backup/restore (pg_dump/mongodump)
 * preserves that. This is documented in deploy/azure-local/README.md.
 */
describe("backup/restore round-trip (application-level export/recreate)", () => {
  const stores: SessionStore[] = [];
  afterEach(async () => {
    for (const store of stores.splice(0)) await store.close();
  });
  const open = async () => {
    const store = await createSessionStore();
    stores.push(store);
    return store;
  };
  const scenario = () => {
    const value = getScenario("fi-chest-pain");
    if (!value) throw new Error("Required test scenario not found.");
    return value;
  };

  it("restores a session's latest state, facts, and full audit trail into a fresh store", async () => {
    const source = await open();
    const created = await source.create(createSession(scenario()));
    for (let index = 0; index < 3; index += 1) {
      await source.update(created.id, (current) => advanceSession(current, scenario()));
    }
    const final = await source.update(created.id, (current) => approveDispatch(current, "operator", "MED-214"));
    const backup = await source.export(final.id);

    const target = await open();
    const restored = await target.create(backup.session);

    expect(restored).toEqual(final);
    expect(await target.get(final.id)).toEqual(final);
    expect((await target.verifyIntegrity(final.id)).verified).toBe(true);
    expect((await target.export(final.id)).session).toEqual(final);
  });

  it("captures recording summary metadata in the export, but not audio bytes", async () => {
    const source = await open();
    const session = await source.create(createSession(scenario()));
    const recording = await source.createRecording(session.id, "audio/wav");
    await source.appendRecording(session.id, recording.id, 0, new Uint8Array([1, 2, 3]));
    await source.completeRecording(session.id, recording.id);
    const backup = await source.export(session.id);

    expect(backup.recordings).toHaveLength(1);
    const [savedRecording] = backup.recordings ?? [];
    expect(savedRecording).toMatchObject({ status: "completed", byteLength: 3 });
    // Audio bytes are intentionally excluded from the JSON export (see README.md);
    // restoring the recorded audio itself requires database-level backup/restore
    // (pg_dump/mongodump), not this application-level export/recreate mechanism.
    expect(Object.keys(savedRecording ?? {})).not.toContain("data");
  });

  it("documents that intermediate revision history is not reconstructed by create()", async () => {
    const source = await open();
    const session = await source.create(createSession(scenario()));
    await source.update(session.id, (current) => setManualMode(current, true));
    const backup = await source.export(session.id);
    expect(backup.revisions).toHaveLength(2);

    const target = await open();
    await target.create(backup.session);
    const restoredExport = await target.export(session.id);
    expect(restoredExport.revisions).toHaveLength(1);
  });
});
