import { randomUUID } from "node:crypto";
import { MongoClient, type ClientSession } from "mongodb";
import type { ActivityAnalytics } from "../../shared/analytics.js";
import type { AuditEvent, RecordingSummary, SimulationSession } from "../../shared/types.js";
import { SimulationError } from "../domain/simulation.js";
import { validateSessionUpdate, type SessionStore } from "./session-store.js";
import { emptyChain, extendChain, verifyChain } from "./audit-integrity.js";

type SessionDoc = { _id: string; snapshot: SimulationSession; revision: number; lock: number; updatedAt: Date };
type EventDoc = { _id: string; sessionId: string; sequence: number; event: AuditEvent };
type RevisionDoc = { _id: string; sessionId: string; revision: number; snapshot: SimulationSession };
type RecordingDoc = { _id: string; sessionId: string; summary: RecordingSummary };
type ChunkDoc = { _id: string; sessionId: string; recordingId: string; sequence: number; data: Buffer };
type AuditChainDoc = { _id: string; head: string; eventCount: number };

const key = (...parts: (string | number)[]) => parts.join(":");
const validDate = (value: string) => {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new Error("Invalid session timestamp.");
  return date;
};

export interface DocumentDbStoreOptions {
  /** Maximum pooled connections per process. Default is the MongoDB driver default (100). */
  maxPoolSize?: number;
  /** Minimum pooled connections kept warm. Default is the driver default (0). */
  minPoolSize?: number;
}

export async function createDocumentDbStore(
  uri: string,
  databaseName: string,
  options: DocumentDbStoreOptions = {}
): Promise<SessionStore> {
  if (!databaseName || !/^[a-zA-Z0-9_-]+$/.test(databaseName)) {
    throw new Error("DOCUMENTDB_DATABASE must contain only letters, numbers, underscores, and hyphens.");
  }
  if (options.maxPoolSize !== undefined && (!Number.isInteger(options.maxPoolSize) || options.maxPoolSize < 1)) {
    throw new Error("maxPoolSize must be a positive integer.");
  }
  if (options.minPoolSize !== undefined && (!Number.isInteger(options.minPoolSize) || options.minPoolSize < 0)) {
    throw new Error("minPoolSize must be a non-negative integer.");
  }
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 5000,
    promoteBuffers: true,
    ignoreUndefined: true,
    maxPoolSize: options.maxPoolSize,
    minPoolSize: options.minPoolSize
  });
  const db = client.db(databaseName);
  const sessions = db.collection<SessionDoc>("sessions");
  const events = db.collection<EventDoc>("session_events");
  const revisions = db.collection<RevisionDoc>("session_revisions");
  const recordings = db.collection<RecordingDoc>("session_recordings");
  const chunks = db.collection<ChunkDoc>("session_recording_chunks");
  const auditChains = db.collection<AuditChainDoc>("session_audit_chains");
  const health = db.collection<{ _id: string }>("transaction_probe");
  const healthSecond = db.collection<{ _id: string }>("transaction_probe_second");

  const transaction = async <T>(work: (tx: ClientSession) => Promise<T>): Promise<T> => {
    const tx = client.startSession();
    try {
      const result = await tx.withTransaction(() => work(tx));
      if (result === undefined) throw new Error("DocumentDB transaction returned no result.");
      return result;
    } finally {
      await tx.endSession();
    }
  };
  try {
    await client.connect();
    await sessions.createIndex({ updatedAt: -1, _id: 1 });
    await events.createIndex({ sessionId: 1, "event.id": 1 }, { unique: true });
    await revisions.createIndex({ sessionId: 1, revision: 1 }, { unique: true });
    await recordings.createIndex({ sessionId: 1 });
    await chunks.createIndex({ sessionId: 1, recordingId: 1, sequence: 1 }, { unique: true });
    await auditChains.createIndex({ _id: 1 });
    await health.createIndex({ _id: 1 });
    await healthSecond.createIndex({ _id: 1 });
    await transaction(async tx => {
      const id = randomUUID();
      await health.insertOne({ _id: id }, { session: tx });
      await healthSecond.insertOne({ _id: id }, { session: tx });
      await health.deleteOne({ _id: id }, { session: tx });
      await healthSecond.deleteOne({ _id: id }, { session: tx });
      return true;
    });
  } catch (error) {
    await client.close();
    throw error;
  }

  const read = async (id: string, tx?: ClientSession, lock = false): Promise<SessionDoc> => {
    const options = { session: tx };
    const doc = lock
      ? await sessions.findOneAndUpdate({ _id: id }, { $inc: { lock: 1 } }, { ...options, returnDocument: "after" })
      : await sessions.findOne({ _id: id }, options);
    if (!doc) throw new SimulationError("Simulation session not found.", 404);
    return doc;
  };
  const extendAuditChain = async (tx: ClientSession, sessionId: string, newEvents: AuditEvent[]) => {
    if (!newEvents.length) return;
    const existing = await auditChains.findOne({ _id: sessionId }, { session: tx });
    const chain = extendChain(existing ? { head: existing.head, length: existing.eventCount } : emptyChain, newEvents);
    await auditChains.updateOne(
      { _id: sessionId },
      { $set: { head: chain.head, eventCount: chain.length } },
      { upsert: true, session: tx }
    );
  };
  const save = async (tx: ClientSession, doc: SessionDoc, next: SimulationSession) => {
    const date = validDate(next.updatedAt);
    validateSessionUpdate(doc.snapshot, next);
    const additions = next.audit.slice(doc.snapshot.audit.length);
    if (additions.length) await events.insertMany(additions.map((event, index) => ({
      _id: key(next.id, doc.snapshot.audit.length + index), sessionId: next.id,
      sequence: doc.snapshot.audit.length + index, event
    })), { session: tx });
    await extendAuditChain(tx, next.id, additions);
    const revision = doc.revision + 1;
    await revisions.insertOne({ _id: key(next.id, revision), sessionId: next.id, revision, snapshot: next }, { session: tx });
    await sessions.updateOne({ _id: next.id }, { $set: { snapshot: next, updatedAt: date, revision } }, { session: tx });
  };
  const getRecording = async (tx: ClientSession, sessionId: string, recordingId: string) => {
    const doc = await recordings.findOne({ _id: key(sessionId, recordingId), sessionId }, { session: tx });
    if (!doc) throw new SimulationError("Recording not found.", 404);
    return doc.summary;
  };
  const listRecordings = async (tx: ClientSession, sessionId: string) =>
    (await recordings.find({ sessionId }, { session: tx }).sort({ "summary.createdAt": 1, _id: 1 }).toArray())
      .map(item => item.summary);
  const auditRecording = async (tx: ClientSession, doc: SessionDoc, summary: RecordingSummary) => {
    const timestamp = summary.completedAt ?? summary.createdAt;
    const next: SimulationSession = {
      ...doc.snapshot, updatedAt: timestamp,
      audit: [...doc.snapshot.audit, {
        id: randomUUID(), timestamp, actor: "System",
        action: summary.status === "active" ? "Recording started" : "Recording completed",
        detail: `Synthetic recording ${summary.id}: ${summary.contentType}, ${summary.byteLength} bytes, ${summary.chunks} chunks.`,
        level: "info", evidence: JSON.stringify(summary)
      }]
    };
    await save(tx, doc, next);
  };

  return {
    create: session => transaction(async tx => {
      await sessions.insertOne({ _id: session.id, snapshot: session, updatedAt: validDate(session.updatedAt), revision: 0, lock: 0 }, { session: tx });
      if (session.audit.length) await events.insertMany(session.audit.map((event, sequence) => ({
        _id: key(session.id, sequence), sessionId: session.id, sequence, event
      })), { session: tx });
      await extendAuditChain(tx, session.id, session.audit);
      await revisions.insertOne({ _id: key(session.id, 0), sessionId: session.id, revision: 0, snapshot: session }, { session: tx });
      return session;
    }),
    get: async id => (await read(id)).snapshot,
    update: (id, change) => transaction(async tx => {
      const doc = await read(id, tx, true);
      const next = change(structuredClone(doc.snapshot));
      await save(tx, doc, next);
      return next;
    }),
    export: id => transaction(async tx => {
      await read(id, tx, true);
      const history = await revisions.find({ sessionId: id }, { session: tx }).sort({ revision: 1 }).toArray();
      const session = history.at(-1)?.snapshot;
      if (!session) throw new Error("Session revision history is missing.");
      return { schemaVersion: 1, dataMode: "synthetic", exportedAt: new Date().toISOString(),
        session, revisions: history.map(item => item.snapshot), recordings: await listRecordings(tx, id) };
    }),
    list: async (limit, offset) => (await sessions.find().sort({ updatedAt: -1, _id: 1 }).skip(offset).limit(limit).toArray())
      .map(({ snapshot }) => ({
        id: snapshot.id, scenarioId: snapshot.scenarioId, createdAt: snapshot.createdAt,
        updatedAt: snapshot.updatedAt, status: snapshot.status, transcriptLines: snapshot.transcript.length
      })),
    delete: id => transaction(async tx => {
      await read(id, tx, true);
      await chunks.deleteMany({ sessionId: id }, { session: tx });
      await recordings.deleteMany({ sessionId: id }, { session: tx });
      await revisions.deleteMany({ sessionId: id }, { session: tx });
      await events.deleteMany({ sessionId: id }, { session: tx });
      await auditChains.deleteOne({ _id: id }, { session: tx });
      await sessions.deleteOne({ _id: id }, { session: tx });
      return true;
    }).then(() => undefined),
    createRecording: (sessionId, contentType) => transaction(async tx => {
      const doc = await read(sessionId, tx, true);
      if (typeof contentType !== "string" ||
          !/^audio\/(?:(?:webm|ogg)(?:;\s*codecs=(?:opus|"opus"))?|wav|wave|x-wav)$/i.test(contentType.trim())) {
        throw new SimulationError("Unsupported recording content type.", 400);
      }
      const summary: RecordingSummary = {
        id: randomUUID(), sessionId, contentType: contentType.trim().toLowerCase(),
        createdAt: new Date().toISOString(), status: "active", byteLength: 0, chunks: 0
      };
      await recordings.insertOne({ _id: key(sessionId, summary.id), sessionId, summary }, { session: tx });
      await auditRecording(tx, doc, summary);
      return summary;
    }),
    appendRecording: (sessionId, recordingId, sequence, data) => {
      if (!(data instanceof Uint8Array) || data.byteLength === 0 || data.byteLength > 1048576) {
        return Promise.reject(new SimulationError("Recording chunks must contain 1 byte to 1 MiB.", 400));
      }
      const bytes = Buffer.from(data);
      return transaction(async tx => {
        await read(sessionId, tx, true);
        const summary = await getRecording(tx, sessionId, recordingId);
        if (!Number.isSafeInteger(sequence) || sequence < 0 || sequence >= 1000) {
          throw new SimulationError("Recording sequence must be an integer from 0 to 999.", 400);
        }
        if (sequence < summary.chunks) {
          const previous = await chunks.findOne({ _id: key(sessionId, recordingId, sequence) }, { session: tx });
          if (!previous || !Buffer.from(previous.data).equals(bytes)) throw new SimulationError("Recording retry has different content.", 409);
          return summary;
        }
        if (summary.status !== "active") throw new SimulationError("Recording is completed.", 409);
        if (sequence !== summary.chunks) throw new SimulationError("Recording chunks must be sequential, starting at zero.", 409);
        if (summary.byteLength + bytes.length > 20 * 1048576) throw new SimulationError("Recording exceeds the 20 MiB limit.", 413);
        await chunks.insertOne({ _id: key(sessionId, recordingId, sequence), sessionId, recordingId, sequence, data: bytes }, { session: tx });
        const next = { ...summary, byteLength: summary.byteLength + bytes.length, chunks: summary.chunks + 1 };
        await recordings.updateOne({ _id: key(sessionId, recordingId) }, { $set: { summary: next } }, { session: tx });
        return next;
      });
    },
    completeRecording: (sessionId, recordingId) => transaction(async tx => {
      const doc = await read(sessionId, tx, true);
      const summary = await getRecording(tx, sessionId, recordingId);
      if (summary.status === "completed") return summary;
      const next: RecordingSummary = { ...summary, status: "completed", completedAt: new Date().toISOString() };
      await recordings.updateOne({ _id: key(sessionId, recordingId) }, { $set: { summary: next } }, { session: tx });
      await auditRecording(tx, doc, next);
      return next;
    }),
    listRecordings: sessionId => transaction(async tx => {
      await read(sessionId, tx, true);
      return listRecordings(tx, sessionId);
    }),
    readRecording: (sessionId, recordingId) => transaction(async tx => {
      await read(sessionId, tx, true);
      const summary = await getRecording(tx, sessionId, recordingId);
      const parts = await chunks.find({ sessionId, recordingId }, { session: tx }).sort({ sequence: 1 }).toArray();
      const data = new Uint8Array(Buffer.concat(parts.map(part => Buffer.from(part.data))));
      if (data.byteLength !== summary.byteLength || parts.length !== summary.chunks ||
          parts.some((part, index) => part.sequence !== index)) {
        throw new Error("Recording metadata does not match stored chunks.");
      }
      return { summary, data };
    }),
    analytics: async () => {
      const now = new Date();
      const cutoff = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 29)).toISOString();
      const result: ActivityAnalytics = {
        generatedAt: now.toISOString(), dataMode: "synthetic", source: "documentdb",
        totalSessions: 0, liveSessions: 0, completedSessions: 0, manualSessions: 0,
        dispatchApprovedSessions: 0, openGaps: 0, latencySamples: 0,
        latencyExceededSamples: 0, averageProcessingMs: null, daily: []
      };
      const daily = new Map<string, { date: string; sessions: number; completed: number; manual: number }>();
      let totalMs = 0;
      let countMs = 0;
      for await (const { snapshot } of sessions.find()) {
        result.totalSessions++;
        if (snapshot.workflowMode === "live") result.liveSessions++;
        if (snapshot.status === "completed") result.completedSessions++;
        if (snapshot.manualMode) result.manualSessions++;
        if (snapshot.dispatchApproved) result.dispatchApprovedSessions++;
        result.openGaps += (snapshot.gaps ?? []).filter(gap => gap.status === "open").length;
        for (const sample of snapshot.latency ?? []) {
          result.latencySamples++;
          if (sample.exceeded) result.latencyExceededSamples++;
          if (sample.stage === "transcript-processing") { totalMs += sample.durationMs; countMs++; }
        }
        if (snapshot.createdAt >= cutoff) {
          const date = snapshot.createdAt.slice(0, 10);
          const day = daily.get(date) ?? { date, sessions: 0, completed: 0, manual: 0 };
          day.sessions++;
          if (snapshot.status === "completed") day.completed++;
          if (snapshot.manualMode) day.manual++;
          daily.set(date, day);
        }
      }
      result.averageProcessingMs = countMs ? totalMs / countMs : null;
      result.daily = [...daily.values()].sort((a, b) => a.date.localeCompare(b.date));
      return result;
    },
    ping: async () => { await db.command({ ping: 1 }); },
    verifyIntegrity: id => transaction(async tx => {
      await read(id, tx, true);
      const ordered = await events.find({ sessionId: id }, { session: tx }).sort({ sequence: 1 }).toArray();
      const chain = await auditChains.findOne({ _id: id }, { session: tx });
      return verifyChain(ordered.map(item => item.event), chain?.head ?? emptyChain.head, chain?.eventCount ?? emptyChain.length);
    }),
    close: async () => { await client.close(); }
  };
}
