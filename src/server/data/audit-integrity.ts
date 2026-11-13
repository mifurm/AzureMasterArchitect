/**
 * Tamper-evident hash chaining for session audit events.
 *
 * Audit events are already append-only at the application layer (see
 * `docs/assurance-register.md`'s "POC persistence" control), but nothing
 * previously detected a direct database-level edit of a historical event
 * row. This module computes a SHA-256 hash chain over the ordered event
 * sequence, so any change to a historical event's content, order, or count
 * changes the recomputed chain head and is detected by `verifyChain`.
 *
 * This is an application-level integrity check, not WORM (write-once,
 * read-many) storage, a notarised ledger, or legal non-repudiation evidence.
 * It detects tampering; it does not physically prevent it. A production
 * deployment should additionally rely on database-level privilege
 * separation and, where required, immutable storage.
 */
import { createHash } from "node:crypto";
import type { AuditEvent } from "../../shared/types.js";

export const GENESIS_HASH = "0".repeat(64);

const canonical = (event: AuditEvent): string =>
  JSON.stringify({
    id: event.id,
    timestamp: event.timestamp,
    actor: event.actor,
    action: event.action,
    detail: event.detail,
    level: event.level,
    evidence: event.evidence ?? null
  });

export const hashLink = (previousHash: string, event: AuditEvent): string =>
  createHash("sha256").update(`${previousHash}:${canonical(event)}`).digest("hex");

export interface AuditChain {
  head: string;
  length: number;
}

export const emptyChain: AuditChain = { head: GENESIS_HASH, length: 0 };

export const extendChain = (chain: AuditChain, newEvents: AuditEvent[]): AuditChain => {
  let head = chain.head;
  for (const event of newEvents) head = hashLink(head, event);
  return { head, length: chain.length + newEvents.length };
};

export const computeChain = (events: AuditEvent[]): AuditChain => extendChain(emptyChain, events);

export interface AuditIntegrityResult {
  verified: boolean;
  eventCount: number;
  expectedHead: string;
  storedHead: string;
}

export const verifyChain = (events: AuditEvent[], storedHead: string, storedCount: number): AuditIntegrityResult => {
  const recomputed = computeChain(events);
  return {
    verified: recomputed.head === storedHead && recomputed.length === storedCount && events.length === storedCount,
    eventCount: events.length,
    expectedHead: recomputed.head,
    storedHead
  };
};
