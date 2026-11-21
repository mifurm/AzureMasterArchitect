// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  addFact, appendTurn, effectiveFacts, openSession, recordCorrection, replicationLinkLostMs, sessionCounts, setReplicationLag,
  skipTurn, syncReplication, transferCall, type AiSession
} from "./session-continuity.js";

const t0 = 1_000_000;
const now = t0 + 5_000;

/** A call at Oulu (hub A) with four turns 1.2 s apart, two draft facts and one operator correction. */
const buildCall = (replicationLagMs: number): AiSession => {
  let session = openSession({ callId: "SYN-call-1", centre: "oulu", now: t0, replicationLagMs });
  session = appendTurn(session, { speaker: "operator", lang: "fi", text: "Mikä on hätänä?" }, t0 + 1_000);
  session = appendTurn(session, { speaker: "caller", lang: "uk", text: "Допоможіть!", translation: "Auttakaa!" }, t0 + 2_200);
  session = addFact(session, { kind: "incident", value: "Fall, patient not responding", evidenceTurn: 1 }, t0 + 2_300);
  session = appendTurn(session, { speaker: "caller", lang: "uk", text: "Ми на вулиці Алексіса Ківі", translation: "Olemme Aleksis Kiven kadulla" }, t0 + 3_400);
  session = addFact(session, { kind: "location", value: "Aleksis Kiven katu 14, Helsinki", evidenceTurn: 2 }, t0 + 3_500);
  session = appendTurn(session, { speaker: "caller", lang: "uk", text: "Йому сімдесят два роки", translation: "Hän on seitsemänkymmentäkaksi" }, t0 + 4_600);
  return recordCorrection(session, { kind: "location", to: "Aleksis Kiven katu 41, Helsinki", by: "operator-7" }, t0 + 4_700);
};

describe("AI session continuity", () => {
  it("opens a session on the home hub of the centre and counts what it holds", () => {
    const session = buildCall(0);
    expect(session).toMatchObject({ callId: "SYN-call-1", centre: "oulu", ownerHub: "A", nextTurnIndex: 4 });
    expect(sessionCounts(session)).toEqual({ turns: 4, facts: 2, corrections: 1 });
    expect(openSession({ callId: "x", centre: "vaasa", now: t0 }).ownerHub).toBe("B");
  });

  describe("transfer between hubs with zero replication lag", () => {
    it("carries everything and lists nothing as missing", () => {
      const { session, missingContext } = transferCall(buildCall(0), "vaasa", now);
      expect(missingContext).toEqual([]);
      expect(session).toMatchObject({ centre: "vaasa", ownerHub: "B", replicatedUpTo: 3, callId: "SYN-call-1" });
      expect(sessionCounts(session)).toEqual({ turns: 4, facts: 2, corrections: 1 });
      expect(session.handoffs).toEqual([
        expect.objectContaining({
          fromCentre: "oulu", toCentre: "vaasa", fromHub: "A", toHub: "B", crossHub: true,
          carried: { turns: 4, facts: 2, corrections: 1 }, missing: { turns: 0, facts: 0, corrections: 0 }
        })
      ]);
    });
  });

  describe("transfer between hubs with replication lag", () => {
    it("lists exactly what the peer hub has not received yet", () => {
      const { session, missingContext } = transferCall(buildCall(2_500), "vaasa", now);
      expect(missingContext).toEqual([
        "Transcript turns 2\u20133 (2 turns, newest 0.4 s old) not replicated to hub B.",
        'Draft fact location = "Aleksis Kiven katu 14, Helsinki" (from turn 2) not replicated to hub B.',
        'Operator correction location: "Aleksis Kiven katu 14, Helsinki" \u2192 "Aleksis Kiven katu 41, Helsinki" not replicated to hub B.'
      ]);
      expect(session.turns.map((turn) => turn.index)).toEqual([0, 1]);
      expect(session.facts.map((fact) => fact.kind)).toEqual(["incident"]);
      expect(session.corrections).toEqual([]);
      expect(session.handoffs[0]).toMatchObject({ carried: { turns: 2, facts: 1, corrections: 0 }, missing: { turns: 2, facts: 1, corrections: 1 } });
    });

    it("never reconstructs the gap: later turns keep their true index", () => {
      const { session } = transferCall(buildCall(2_500), "vaasa", now);
      const resumed = appendTurn(session, { speaker: "caller", lang: "uk", text: "Так, але дуже важко" }, now + 1_200);
      expect(resumed.turns.map((turn) => turn.index)).toEqual([0, 1, 4]);
    });

    it("keeps the place of a turn the AI could not transcribe", () => {
      const skipped = skipTurn(buildCall(0));
      expect(skipped.nextTurnIndex).toBe(5);
      expect(skipped.turns).toHaveLength(4);
      expect(appendTurn(skipped, { speaker: "caller", lang: "fi", text: "Apua" }, now).turns.at(-1)?.index).toBe(5);
    });

    it("has nothing missing once the peer has had time to catch up", () => {
      expect(transferCall(buildCall(2_500), "vaasa", t0 + 8_000).missingContext).toEqual([]);
    });

    it("computes the replication cursor from the lag", () => {
      expect(syncReplication(buildCall(2_500), now).replicatedUpTo).toBe(1);
      expect(syncReplication(buildCall(0), now).replicatedUpTo).toBe(3);
      expect(setReplicationLag(buildCall(0), 3_900, now).replicatedUpTo).toBe(0);
    });
  });

  describe("transfer with full loss of replication", () => {
    it("delivers nothing and says so first", () => {
      const { session, missingContext } = transferCall(buildCall(replicationLinkLostMs), "vaasa", now);
      expect(missingContext[0]).toBe("Replication to hub B is lost: none of this call's AI context reached it.");
      expect(missingContext).toHaveLength(5);
      expect(missingContext.join("\n")).toContain("turns 0\u20133 (4 turns");
      expect(sessionCounts(session)).toEqual({ turns: 0, facts: 0, corrections: 0 });
      expect(session).toMatchObject({ replicatedUpTo: -1, centre: "vaasa", ownerHub: "B", nextTurnIndex: 4 });
    });
  });

  describe("transfer that needs no replication", () => {
    it("keeps the whole session between centres of the same hub, even when the link is lost", () => {
      const { session, missingContext } = transferCall(buildCall(replicationLinkLostMs), "kuopio", now);
      expect(missingContext).toEqual([]);
      expect(session).toMatchObject({ centre: "kuopio", ownerHub: "A" });
      expect(sessionCounts(session)).toEqual({ turns: 4, facts: 2, corrections: 1 });
      expect(session.handoffs[0]).toMatchObject({ crossHub: false });
    });

    it("is a no-op for the centre that already holds the call", () => {
      const session = buildCall(0);
      const outcome = transferCall(session, "oulu", now);
      expect(outcome.session).toBe(session);
      expect(outcome.missingContext).toEqual([]);
    });
  });

  it("never mutates the session it is given", () => {
    const original = buildCall(2_500);
    const snapshot = structuredClone(original);
    transferCall(original, "vaasa", now);
    expect(original).toEqual(snapshot);
  });

  it("accumulates a handoff record per transfer", () => {
    const first = transferCall(buildCall(0), "vaasa", now).session;
    const second = transferCall(first, "kerava", now + 1_000);
    expect(second.session.handoffs.map((handoff) => [handoff.fromCentre, handoff.toCentre, handoff.crossHub])).toEqual([
      ["oulu", "vaasa", true],
      ["vaasa", "kerava", true]
    ]);
  });

  describe("operator corrections", () => {
    it("override what the AI reported and chain from the previous value", () => {
      const session = buildCall(0);
      expect(session.corrections[0]).toMatchObject({ from: "Aleksis Kiven katu 14, Helsinki", to: "Aleksis Kiven katu 41, Helsinki", by: "operator-7" });
      const again = recordCorrection(session, { kind: "location", to: "Aleksis Kiven katu 4, Helsinki" }, t0 + 4_800);
      expect(again.corrections[1]).toMatchObject({ from: "Aleksis Kiven katu 41, Helsinki", by: "operator" });
      expect(effectiveFacts(session)).toEqual([
        { kind: "incident", value: "Fall, patient not responding", status: "reported" },
        { kind: "location", value: "Aleksis Kiven katu 41, Helsinki", status: "operator-confirmed" }
      ]);
    });

    it("records a first value as a correction from nothing", () => {
      const session = recordCorrection(openSession({ callId: "x", centre: "oulu", now: t0 }), { kind: "patient-age", to: "72" }, t0 + 1);
      expect(session.corrections[0].from).toBeNull();
    });
  });

  it("rejects an impossible replication lag", () => {
    expect(() => openSession({ callId: "x", centre: "oulu", now: t0, replicationLagMs: -1 })).toThrow(RangeError);
    expect(() => setReplicationLag(buildCall(0), Number.NaN, now)).toThrow(RangeError);
    expect(() => setReplicationLag(buildCall(0), Number.POSITIVE_INFINITY, now)).toThrow(RangeError);
  });
});
