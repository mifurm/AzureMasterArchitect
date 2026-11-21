import {
  openSession, replicationLinkLostMs, sessionCounts, setReplicationLag, transferCall,
  type AiSession, type SessionCounts, type TransferOutcome
} from "../../../shared/ministry/resilience/session-continuity.js";
import type { SessionSummary } from "../../../shared/ministry/resilience/contract.js";
import type { CentreId } from "../../../shared/ministry/resilience/topology.js";

export const summariseSession = (session: AiSession): SessionSummary => ({
  callId: session.callId,
  centre: session.centre,
  ownerHub: session.ownerHub,
  ...sessionCounts(session),
  replicatedUpTo: session.replicatedUpTo,
  replicationLagMs: session.replicationLagMs,
  handoffs: session.handoffs.length
});

export interface SessionDirectoryOptions {
  maxSessions: number;
  maxTurnsPerSession: number;
  /** Replication lag given to a new session and used by a transfer that does not state one. */
  defaultReplicationLagMs: number;
}

export interface DirectoryTransfer {
  before: SessionCounts;
  replicationLagMs: number;
  replicationLost: boolean;
  outcome: TransferOutcome;
  fromCentre: CentreId;
}

export interface SessionDirectory {
  get(callId: string): AiSession | undefined;
  /** Returns the call's session, opening one at `centre` on the first turn. */
  open(callId: string, centre: CentreId): AiSession;
  isFull(callId: string): boolean;
  /** Replaces the session with the result of `change`, keeping the most recently used sessions when over the bound. */
  update(callId: string, change: (session: AiSession) => AiSession): AiSession | undefined;
  transfer(callId: string, toCentre: CentreId, request: { replicationLagMs?: number; replicationLost?: boolean }): DirectoryTransfer | undefined;
  /** Most recently used first. */
  list(): AiSession[];
}

/** In-memory store of AI sessions keyed by call identifier. Bounded, because the API is open to anyone who can reach it. */
export const createSessionDirectory = (options: SessionDirectoryOptions, clock: () => number = Date.now): SessionDirectory => {
  const sessions = new Map<string, AiSession>();

  const store = (session: AiSession): AiSession => {
    sessions.delete(session.callId);
    sessions.set(session.callId, session);
    while (sessions.size > options.maxSessions) {
      const oldest = sessions.keys().next();
      if (oldest.done) break;
      sessions.delete(oldest.value);
    }
    return session;
  };

  return {
    get: (callId) => sessions.get(callId),
    open: (callId, centre) =>
      sessions.get(callId) ?? store(openSession({ callId, centre, now: clock(), replicationLagMs: options.defaultReplicationLagMs })),
    isFull: (callId) => (sessions.get(callId)?.nextTurnIndex ?? 0) >= options.maxTurnsPerSession,
    update: (callId, change) => {
      const session = sessions.get(callId);
      return session ? store(change(session)) : undefined;
    },
    transfer: (callId, toCentre, request) => {
      const session = sessions.get(callId);
      if (!session) return undefined;
      const now = clock();
      const replicationLost = request.replicationLost === true;
      const replicationLagMs = replicationLost ? replicationLinkLostMs : (request.replicationLagMs ?? options.defaultReplicationLagMs);
      const prepared = setReplicationLag(session, replicationLagMs, now);
      const outcome = transferCall(prepared, toCentre, now);
      store(outcome.session);
      return { before: sessionCounts(prepared), replicationLagMs, replicationLost, outcome, fromCentre: session.centre };
    },
    list: () => [...sessions.values()].reverse()
  };
};
