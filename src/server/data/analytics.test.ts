// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { afterEach, describe, expect, it } from "vitest";
import { createSessionStore, type SessionStore } from "./session-store.js";
import { scenarios } from "./scenarios.js";
import { createSession } from "../domain/simulation.js";
import { analyticsViewsSql } from "./analytics.js";

describe("gathered activity analytics", () => {
  let store: SessionStore | undefined;
  afterEach(async () => { await store?.close(); store = undefined; });

  it("reports empty data without fabricating a zero latency measurement", async () => {
    store = await createSessionStore();
    expect(await store.analytics()).toMatchObject({
      source: "postgresql", dataMode: "synthetic", totalSessions: 0,
      liveSessions: 0, completedSessions: 0, averageProcessingMs: null, daily: []
    });
  });

  it("counts persisted calls and samples exactly, including updates and deletion", async () => {
    store = await createSessionStore();
    const first = createSession(scenarios[0]);
    first.workflowMode = "live";
    first.manualMode = true;
    first.dispatchApproved = true;
    first.gaps = [{ id: "gap", kind: "fact", assessment: "Excluded private detail", status: "open", sourceLineIds: [] }];
    first.latency = [
      { id: "a", stage: "transcript-processing", durationMs: 120, timestamp: first.createdAt, exceeded: true, budgetMs: 100 },
      { id: "b", stage: "transcript-processing", durationMs: 80, timestamp: first.createdAt, exceeded: false },
      { id: "c", stage: "transcript-roundtrip", durationMs: 900, timestamp: first.createdAt, exceeded: false }
    ];
    await store.create(first);
    await store.create({ ...createSession(scenarios[1]), status: "completed" });
    expect(await store.analytics()).toMatchObject({
      totalSessions: 2, liveSessions: 1, completedSessions: 1, manualSessions: 1,
      dispatchApprovedSessions: 1, openGaps: 1, latencySamples: 3,
      latencyExceededSamples: 1, averageProcessingMs: 100,
      daily: [{ sessions: 2, completed: 1, manual: 1 }]
    });
    await store.update(first.id, current => ({ ...current, manualMode: false, gaps: [] }));
    expect(await store.analytics()).toMatchObject({ totalSessions: 2, manualSessions: 0, openGaps: 0 });
    await store.delete(first.id);
    expect(await store.analytics()).toMatchObject({ totalSessions: 1, latencySamples: 0, averageProcessingMs: null });
  });

  it("exposes only the documented projection and complete independent geography reference data", async () => {
    const db = new PGlite();
    try {
      await db.exec("CREATE TABLE sessions (id TEXT, snapshot JSONB, updated_at TIMESTAMPTZ)");
      await db.exec(analyticsViewsSql);
      const callColumns = await db.query<{ column_name: string }>(
        "SELECT column_name FROM information_schema.columns WHERE table_schema='analytics' AND table_name='call_summary'"
      );
      expect(callColumns.rows.map(row => row.column_name).sort()).toEqual([
        "session_id", "scenario_id", "created_at", "updated_at", "status", "workflow_mode",
        "manual_mode", "dispatch_approved", "dispatch_rejected", "call_closed",
        "transcript_lines", "audit_events", "open_gaps", "data_mode"
      ].sort());
      const centres = await db.query<{ count: number }>("SELECT count(*)::int AS count FROM analytics.centre_reference");
      const fleet = await db.query<{ count: number }>("SELECT count(*)::int AS count FROM analytics.fleet_reference");
      expect(centres.rows[0].count).toBe(6);
      expect(fleet.rows[0].count).toBe(77);
      const privateColumns = await db.query<{ column_name: string }>(
        `SELECT column_name FROM information_schema.columns WHERE table_schema='analytics'
         AND column_name IN ('snapshot','transcript','facts','record','evidence','recording','contacts','detail')`
      );
      expect(privateColumns.rows).toEqual([]);
    } finally { await db.close(); }
  });
});
