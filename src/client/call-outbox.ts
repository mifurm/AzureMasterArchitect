import { z } from "zod";
import type { LiveTranscriptInput } from "../shared/types.js";

const identifier = z.string().min(1).max(200);
const turnSchema = z.object({
  id: identifier,
  original: z.string().min(1).max(2000),
  translated: z.string().min(1).max(2000).optional(),
  translationLanguage: z.enum(["Finnish", "Swedish", "English", "Polish", "Sámi", "Russian", "Ukrainian", "Arabic", "Unsupported"]).optional(),
  language: z.enum(["Finnish", "Swedish", "English", "Polish", "Sámi", "Russian", "Ukrainian", "Arabic", "Unsupported"]),
  speaker: z.enum(["Caller", "Operator"]),
  confidence: z.number().finite().min(0).max(1),
  atSeconds: z.number().finite().nonnegative(),
  durationSeconds: z.number().finite().nonnegative().optional(),
  recordingId: identifier.optional(),
  translationStatus: z.enum(["translated", "not-required", "unavailable"])
}).strict();
const envelopeSchema = z.object({
  version: z.literal(1),
  sessionId: identifier,
  turns: z.array(turnSchema).max(100)
}).strict();

const key = (sessionId: string) =>
  `northstar:call-outbox:v1:${encodeURIComponent(identifier.parse(sessionId))}`;

const storage = (): Storage => {
  try {
    return window.localStorage;
  } catch (cause) {
    throw new Error("Offline outbox storage is unavailable; pending evidence was not saved.", { cause });
  }
};

export type OutboxStorage = "persistent" | "memory";
const memoryOutbox = new Map<string, string>();
const outboxStorage = (mode: OutboxStorage): Pick<Storage, "getItem" | "setItem" | "removeItem"> =>
  mode === "memory" ? {
    getItem: key => memoryOutbox.get(key) ?? null,
    setItem: (key, value) => { memoryOutbox.set(key, value); },
    removeItem: key => { memoryOutbox.delete(key); }
  } : storage();

export const readPendingTurns = (sessionId: string, mode: OutboxStorage = "persistent"): LiveTranscriptInput[] => {
  const storageKey = key(sessionId);
  let raw: string | null;
  try {
    raw = outboxStorage(mode).getItem(storageKey);
  } catch (cause) {
    throw new Error("Unable to read offline outbox storage.", { cause });
  }
  if (raw === null) return [];
  try {
    const envelope = envelopeSchema.parse(JSON.parse(raw));
    if (envelope.sessionId !== sessionId ||
        new Set(envelope.turns.map((turn) => turn.id)).size !== envelope.turns.length) {
      throw new Error("Offline outbox session or turn identity is invalid.");
    }
    return envelope.turns;
  } catch (cause) {
    throw new Error("Offline outbox data is corrupt or unsupported; it has not been discarded.", { cause });
  }
};

const write = (sessionId: string, turns: LiveTranscriptInput[], mode: OutboxStorage) => {
  const storageKey = key(sessionId);
  const envelope = envelopeSchema.parse({ version: 1, sessionId, turns });
  try {
    outboxStorage(mode).setItem(storageKey, JSON.stringify(envelope));
  } catch (cause) {
    throw new Error("Unable to save offline outbox; pending evidence was not updated.", { cause });
  }
};

// This is plaintext browser storage for caller-gated synthetic demonstrations, not secure storage.
export const queuePendingTurn = (sessionId: string, input: LiveTranscriptInput, mode: OutboxStorage = "persistent"): void => {
  const turn = turnSchema.parse(input);
  const turns = readPendingTurns(sessionId, mode);
  const existing = turns.find((pending) => pending.id === turn.id);
  if (existing) {
    if (JSON.stringify(existing) !== JSON.stringify(turn)) {
      throw new Error("A pending turn with this id has different evidence.");
    }
    return;
  }
  if (turns.length >= 100) throw new Error("Offline outbox is full (100 pending turns); no evidence was discarded.");
  write(sessionId, [...turns, turn], mode);
};

export const removePendingTurn = (sessionId: string, id: string, mode: OutboxStorage = "persistent"): void => {
  identifier.parse(id);
  const turns = readPendingTurns(sessionId, mode);
  write(sessionId, turns.filter((turn) => turn.id !== id), mode);
};

export const clearPendingTurns = (sessionId: string, mode: OutboxStorage = "persistent"): void => {
  const storageKey = key(sessionId);
  try {
    outboxStorage(mode).removeItem(storageKey);
  } catch (cause) {
    throw new Error("Unable to clear offline outbox storage.", { cause });
  }
};

const manualDraftsKey = "northstar:manual-drafts:v1";
const manualDraftSchema = z.object({
  sessionId: identifier,
  text: z.string().min(1).max(2000)
}).strict();
const manualDraftEnvelopeSchema = z.object({
  version: z.literal(1),
  drafts: z.array(manualDraftSchema).max(100)
}).strict();
type ManualDraft = z.infer<typeof manualDraftSchema>;

const readManualDrafts = (): ManualDraft[] => {
  let raw: string | null;
  try {
    raw = storage().getItem(manualDraftsKey);
  } catch (cause) {
    throw new Error("Unable to read manual draft storage.", { cause });
  }
  if (raw === null) return [];
  try {
    const envelope = manualDraftEnvelopeSchema.parse(JSON.parse(raw));
    if (new Set(envelope.drafts.map((draft) => draft.sessionId)).size !== envelope.drafts.length) {
      throw new Error("Manual draft session identity is duplicated.");
    }
    return envelope.drafts;
  } catch (cause) {
    throw new Error("Manual draft data is corrupt or unsupported; it has not been discarded.", { cause });
  }
};

const writeManualDrafts = (drafts: ManualDraft[]): void => {
  const envelope = manualDraftEnvelopeSchema.parse({ version: 1, drafts });
  try {
    storage().setItem(manualDraftsKey, JSON.stringify(envelope));
  } catch (cause) {
    throw new Error("Unable to save manual draft storage; existing drafts were not updated.", { cause });
  }
};

// Drafts share the synthetic-only plaintext limitation of pending transcript turns.
export const readManualDraft = (sessionId: string): string => {
  identifier.parse(sessionId);
  return readManualDrafts().find((draft) => draft.sessionId === sessionId)?.text ?? "";
};

export const saveManualDraft = (sessionId: string, text: string): void => {
  identifier.parse(sessionId);
  z.string().max(2000).parse(text);
  const drafts = readManualDrafts();
  const index = drafts.findIndex((draft) => draft.sessionId === sessionId);
  if (text === "") {
    writeManualDrafts(drafts.filter((draft) => draft.sessionId !== sessionId));
    return;
  }
  if (index === -1) {
    if (drafts.length >= 100) throw new Error("Manual draft storage is full (100 session drafts); no drafts were discarded.");
    drafts.push({ sessionId, text });
  } else {
    drafts[index] = { sessionId, text };
  }
  writeManualDrafts(drafts);
};

export const clearManualDraft = (sessionId: string): void => {
  saveManualDraft(sessionId, "");
};
