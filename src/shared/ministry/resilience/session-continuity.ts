import type { LangCode } from "../core/languages.js";
import type { RevealKind } from "../core/scripts.js";
import { homeHubFor, type CentreId, type HubId, type Speaker } from "./topology.js";

/**
 * Cross-centre AI session continuity (PPT/112.md section 5). The AI session follows the call identifier,
 * not a building. Everything here is pure: each function returns a new session and never mutates its input.
 */

/** A replication lag meaning "the link is lost": no item written to the session ever reaches the peer hub. */
export const replicationLinkLostMs = Number.MAX_SAFE_INTEGER;

export interface TranscriptTurn {
  /** Position in the call, counted from 0. Kept across handoffs so that a gap stays visible. */
  index: number;
  speaker: Speaker;
  lang: LangCode;
  text: string;
  /** Finnish rendering, when the line was translated. */
  translation?: string;
  /** Epoch milliseconds at which the turn was written to the session. */
  at: number;
}

export type FactStatus = "reported" | "inferred" | "verified" | "operator-confirmed";

export interface SessionFact {
  kind: RevealKind;
  value: string;
  status: FactStatus;
  evidenceTurn: number;
  at: number;
}

export interface OperatorCorrection {
  kind: RevealKind;
  /** The value the correction replaced, or null when nothing was recorded before. */
  from: string | null;
  to: string;
  by: string;
  at: number;
}

export interface SessionCounts {
  turns: number;
  facts: number;
  corrections: number;
}

export interface HandoffRecord {
  at: number;
  fromCentre: CentreId;
  toCentre: CentreId;
  fromHub: HubId;
  toHub: HubId;
  crossHub: boolean;
  replicationLagMs: number;
  carried: SessionCounts;
  missing: SessionCounts;
}

export interface AiSession {
  callId: string;
  centre: CentreId;
  ownerHub: HubId;
  openedAt: number;
  turns: readonly TranscriptTurn[];
  facts: readonly SessionFact[];
  corrections: readonly OperatorCorrection[];
  nextTurnIndex: number;
  /** Index of the last transcript turn the peer hub holds, or -1 when it holds none. */
  replicatedUpTo: number;
  /** The peer hub is this many milliseconds behind the owner. */
  replicationLagMs: number;
  handoffs: readonly HandoffRecord[];
}

export interface TransferOutcome {
  session: AiSession;
  /** Context the receiving side does not have, listed explicitly. It is never reconstructed. */
  missingContext: string[];
}

export const sessionCounts = (session: Pick<AiSession, "turns" | "facts" | "corrections">): SessionCounts => ({
  turns: session.turns.length,
  facts: session.facts.length,
  corrections: session.corrections.length
});

const assertLag = (lagMs: number): void => {
  if (!(Number.isFinite(lagMs) && lagMs >= 0)) throw new RangeError("replicationLagMs must be a finite, non-negative number");
};

export const openSession = (input: { callId: string; centre: CentreId; now: number; replicationLagMs?: number }): AiSession => {
  const { callId, centre, now, replicationLagMs = 0 } = input;
  assertLag(replicationLagMs);
  return {
    callId,
    centre,
    ownerHub: homeHubFor(centre),
    openedAt: now,
    turns: [],
    facts: [],
    corrections: [],
    nextTurnIndex: 0,
    replicatedUpTo: -1,
    replicationLagMs,
    handoffs: []
  };
};

/** The peer hub is `replicationLagMs` behind the owner at `now`: it holds the longest prefix of turns at least that old. */
export const syncReplication = (session: AiSession, now: number): AiSession => {
  const horizon = now - session.replicationLagMs;
  let replicatedUpTo = -1;
  for (const turn of session.turns) {
    if (turn.at > horizon) break;
    replicatedUpTo = turn.index;
  }
  return replicatedUpTo === session.replicatedUpTo ? session : { ...session, replicatedUpTo };
};

export const setReplicationLag = (session: AiSession, replicationLagMs: number, now: number): AiSession => {
  assertLag(replicationLagMs);
  return syncReplication({ ...session, replicationLagMs }, now);
};

export const appendTurn = (
  session: AiSession,
  input: { speaker: Speaker; lang: LangCode; text: string; translation?: string },
  now: number
): AiSession => {
  const turn: TranscriptTurn = { index: session.nextTurnIndex, at: now, ...input };
  return syncReplication({ ...session, turns: [...session.turns, turn], nextTurnIndex: session.nextTurnIndex + 1 }, now);
};

/** A turn the AI could not transcribe still occupies its place in the call, so the gap stays visible. */
export const skipTurn = (session: AiSession): AiSession => ({ ...session, nextTurnIndex: session.nextTurnIndex + 1 });

export const addFact = (
  session: AiSession,
  input: { kind: RevealKind; value: string; evidenceTurn: number; status?: FactStatus },
  now: number
): AiSession => {
  const fact: SessionFact = { status: "reported", ...input, at: now };
  return { ...session, facts: [...session.facts, fact] };
};

export interface EffectiveFact {
  kind: RevealKind;
  value: string;
  status: FactStatus;
}

/** The latest value per fact kind, with operator corrections overriding what the AI reported. */
export const effectiveFacts = (session: Pick<AiSession, "facts" | "corrections">): EffectiveFact[] => {
  const latest = new Map<RevealKind, { at: number; fact: EffectiveFact }>();
  const consider = (at: number, fact: EffectiveFact) => {
    const existing = latest.get(fact.kind);
    if (!existing || at >= existing.at) latest.set(fact.kind, { at, fact });
  };
  for (const fact of session.facts) consider(fact.at, { kind: fact.kind, value: fact.value, status: fact.status });
  for (const correction of session.corrections) {
    consider(correction.at, { kind: correction.kind, value: correction.to, status: "operator-confirmed" });
  }
  return [...latest.values()].map((entry) => entry.fact);
};

export const recordCorrection = (
  session: AiSession,
  input: { kind: RevealKind; to: string; by?: string },
  now: number
): AiSession => {
  const from = effectiveFacts(session).find((fact) => fact.kind === input.kind)?.value ?? null;
  const correction: OperatorCorrection = { kind: input.kind, from, to: input.to, by: input.by ?? "operator", at: now };
  return { ...session, corrections: [...session.corrections, correction] };
};

const formatIndexRanges = (indices: readonly number[]): string => {
  const ranges: string[] = [];
  let start = indices[0];
  let previous = start;
  for (const index of [...indices.slice(1), Number.NaN]) {
    if (index === previous + 1) {
      previous = index;
      continue;
    }
    ranges.push(start === previous ? String(start) : `${start}\u2013${previous}`);
    start = index;
    previous = index;
  }
  return ranges.join(", ");
};

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? "" : "s"}`;

const describeMissing = (
  missing: { turns: readonly TranscriptTurn[]; facts: readonly SessionFact[]; corrections: readonly OperatorCorrection[] },
  toHub: HubId,
  now: number,
  linkLost: boolean
): string[] => {
  const lines: string[] = [];
  if (linkLost && (missing.turns.length || missing.facts.length || missing.corrections.length)) {
    lines.push(`Replication to hub ${toHub} is lost: none of this call's AI context reached it.`);
  }
  if (missing.turns.length) {
    const newest = missing.turns[missing.turns.length - 1];
    lines.push(
      `Transcript ${missing.turns.length === 1 ? "turn" : "turns"} ${formatIndexRanges(missing.turns.map((turn) => turn.index))} ` +
        `(${plural(missing.turns.length, "turn")}, newest ${((now - newest.at) / 1000).toFixed(1)} s old) not replicated to hub ${toHub}.`
    );
  }
  for (const fact of missing.facts) {
    lines.push(`Draft fact ${fact.kind} = "${fact.value}" (from turn ${fact.evidenceTurn}) not replicated to hub ${toHub}.`);
  }
  for (const correction of missing.corrections) {
    lines.push(`Operator correction ${correction.kind}: "${correction.from ?? "nothing recorded"}" \u2192 "${correction.to}" not replicated to hub ${toHub}.`);
  }
  return lines;
};

/**
 * Hand the AI session to the centre that now holds the call. Between centres served by the same hub the whole
 * session is already on that hub. Between hubs only what replication has delivered arrives, and everything else
 * is listed in `missingContext` rather than reconstructed.
 */
export const transferCall = (session: AiSession, toCentre: CentreId, now: number): TransferOutcome => {
  if (toCentre === session.centre) return { session, missingContext: [] };
  const synced = syncReplication(session, now);
  const toHub = homeHubFor(toCentre);
  const crossHub = toHub !== synced.ownerHub;
  const horizon = now - synced.replicationLagMs;

  const carriedTurns = crossHub ? synced.turns.filter((turn) => turn.index <= synced.replicatedUpTo) : synced.turns;
  const carriedFacts = crossHub ? synced.facts.filter((fact) => fact.at <= horizon) : synced.facts;
  const carriedCorrections = crossHub ? synced.corrections.filter((correction) => correction.at <= horizon) : synced.corrections;
  const missing = {
    turns: synced.turns.filter((turn) => !carriedTurns.includes(turn)),
    facts: synced.facts.filter((fact) => !carriedFacts.includes(fact)),
    corrections: synced.corrections.filter((correction) => !carriedCorrections.includes(correction))
  };

  const handoff: HandoffRecord = {
    at: now,
    fromCentre: synced.centre,
    toCentre,
    fromHub: synced.ownerHub,
    toHub,
    crossHub,
    replicationLagMs: synced.replicationLagMs,
    carried: sessionCounts({ turns: carriedTurns, facts: carriedFacts, corrections: carriedCorrections }),
    missing: sessionCounts(missing)
  };

  return {
    session: {
      ...synced,
      centre: toCentre,
      ownerHub: toHub,
      turns: carriedTurns,
      facts: carriedFacts,
      corrections: carriedCorrections,
      replicatedUpTo: carriedTurns.length ? carriedTurns[carriedTurns.length - 1].index : -1,
      handoffs: [...synced.handoffs, handoff]
    },
    missingContext: describeMissing(missing, toHub, now, synced.replicationLagMs >= replicationLinkLostMs)
  };
};
