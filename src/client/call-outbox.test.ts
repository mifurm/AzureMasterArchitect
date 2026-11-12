import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { LiveTranscriptInput } from "../shared/types.js";
import {
  clearManualDraft, clearPendingTurns, queuePendingTurn, readManualDraft,
  readPendingTurns, removePendingTurn, saveManualDraft
} from "./call-outbox.js";

const turn = (id = "turn-1"): LiveTranscriptInput => ({
  id, original: "  Synthetic original evidence.  ", translated: " Synthetic translation. ",
  language: "Finnish", speaker: "Caller", confidence: 0.91, atSeconds: 3,
  durationSeconds: 2, recordingId: "recording-1", translationStatus: "translated"
});

describe("synthetic operator-note manual drafts", () => {
  const draftsKey = "northstar:manual-drafts:v1";
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("restores exact draft evidence across reload and isolates sessions and pending turns", async () => {
    const text = "  Synthetic note with uncertainty.\nKeep exact wording.  ";
    expect(readManualDraft("missing")).toBe("");
    saveManualDraft("session-1", text);
    saveManualDraft("session-2", "Another synthetic note");
    queuePendingTurn("session-1", turn());
    vi.resetModules();
    const reloaded = await import("./call-outbox.js");
    expect(reloaded.readManualDraft("session-1")).toBe(text);
    expect(reloaded.readManualDraft("session-2")).toBe("Another synthetic note");
    reloaded.saveManualDraft("session-1", " Updated synthetic note ");
    expect(readManualDraft("session-1")).toBe(" Updated synthetic note ");
    expect(readPendingTurns("session-1")).toEqual([turn()]);
    expect(localStorage.length).toBe(2);
  });

  it("clears only the requested draft, including empty text, and preserves whitespace", () => {
    saveManualDraft("session-1", "First");
    saveManualDraft("session-2", "Second");
    saveManualDraft("session-1", "");
    expect(readManualDraft("session-1")).toBe("");
    expect(readManualDraft("session-2")).toBe("Second");
    saveManualDraft("session-1", "   ");
    expect(readManualDraft("session-1")).toBe("   ");
    clearManualDraft("session-1");
    clearManualDraft("missing");
    expect(readManualDraft("session-1")).toBe("");
    expect(readManualDraft("session-2")).toBe("Second");
  });

  it("bounds session drafts and text without eviction, allowing updates and clearing at capacity", () => {
    for (let index = 0; index < 100; index++) saveManualDraft(`session-${index}`, `Synthetic note ${index}`);
    const before = localStorage.getItem(draftsKey);
    expect(() => saveManualDraft("overflow", "Rejected note")).toThrow("full");
    expect(() => saveManualDraft("session-0", "a".repeat(2001))).toThrow();
    expect(localStorage.getItem(draftsKey)).toBe(before);
    saveManualDraft("session-0", "a".repeat(2000));
    expect(readManualDraft("session-0")).toBe("a".repeat(2000));
    expect(readManualDraft("session-99")).toBe("Synthetic note 99");
    clearManualDraft("session-1");
    saveManualDraft("replacement", "Replacement note");
    expect(readManualDraft("replacement")).toBe("Replacement note");
    expect(JSON.parse(localStorage.getItem(draftsKey) ?? "").drafts).toHaveLength(100);
  });

  it.each([
    "{", "null", "[]",
    JSON.stringify({ version: 2, drafts: [] }),
    JSON.stringify({ version: 1, drafts: {} }),
    JSON.stringify({ version: 1, drafts: [{ sessionId: "session-1", text: 42 }] }),
    JSON.stringify({ version: 1, drafts: [{ sessionId: "session-1", text: "" }] }),
    JSON.stringify({ version: 1, drafts: [{ sessionId: "session-1", text: "a".repeat(2001) }] }),
    JSON.stringify({ version: 1, drafts: [{ sessionId: "", text: "Note" }] }),
    JSON.stringify({ version: 1, drafts: [{ sessionId: "session-1", text: "Note", unknown: true }] }),
    JSON.stringify({ version: 1, drafts: [{ sessionId: "session-1", text: "First" }, { sessionId: "session-1", text: "Second" }] }),
    JSON.stringify({ version: 1, drafts: Array.from({ length: 101 }, (_, index) => ({ sessionId: `session-${index}`, text: "Note" })) })
  ])("rejects malformed envelopes without discarding any stored drafts (%s)", (raw) => {
    localStorage.setItem(draftsKey, raw);
    expect(() => readManualDraft("session-1")).toThrow("corrupt or unsupported");
    expect(() => saveManualDraft("session-2", "New note")).toThrow("corrupt or unsupported");
    expect(() => saveManualDraft("session-1", "")).toThrow("corrupt or unsupported");
    expect(() => clearManualDraft("session-1")).toThrow("corrupt or unsupported");
    expect(localStorage.getItem(draftsKey)).toBe(raw);
  });

  it("rejects invalid session identifiers without writing", () => {
    for (const sessionId of ["", "a".repeat(201)]) {
      expect(() => readManualDraft(sessionId)).toThrow();
      expect(() => saveManualDraft(sessionId, "Note")).toThrow();
      expect(() => clearManualDraft(sessionId)).toThrow();
    }
    expect(localStorage.getItem(draftsKey)).toBeNull();
  });

  it("surfaces quota and storage failures, preserving the previously saved draft", () => {
    saveManualDraft("session-1", "Unsaved synthetic uncertainty");
    const before = localStorage.getItem(draftsKey);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Quota exceeded"); });
    expect(() => saveManualDraft("session-1", "Replacement")).toThrow("Unable to save manual draft");
    expect(() => clearManualDraft("session-1")).toThrow("Unable to save manual draft");
    expect(localStorage.getItem(draftsKey)).toBe(before);
    expect(readManualDraft("session-1")).toBe("Unsaved synthetic uncertainty");
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("Blocked"); });
    expect(() => readManualDraft("session-1")).toThrow("Unable to read manual draft");
    expect(() => saveManualDraft("session-1", "Replacement")).toThrow("Unable to read manual draft");
    expect(() => clearManualDraft("session-1")).toThrow("Unable to read manual draft");
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => { throw new Error("Unavailable"); });
    expect(() => readManualDraft("session-1")).toThrow("Unable to read manual draft");
    expect(() => saveManualDraft("session-1", "Replacement")).toThrow("Unable to read manual draft");
    expect(() => clearManualDraft("session-1")).toThrow("Unable to read manual draft");
  });
});
const storageKey = (sessionId = "session-1") => `northstar:call-outbox:v1:${encodeURIComponent(sessionId)}`;

describe("synthetic transcript offline outbox", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("retains exact evidence, ordering and session isolation after module reload", async () => {
    queuePendingTurn("session-1", turn("first"));
    queuePendingTurn("session-1", turn("second"));
    queuePendingTurn("session-2", turn("other"));
    vi.resetModules();
    const reloaded = await import("./call-outbox.js");
    expect(reloaded.readPendingTurns("session-1")).toEqual([turn("first"), turn("second")]);
    reloaded.removePendingTurn("session-1", "first");
    expect(readPendingTurns("session-1")).toEqual([turn("second")]);
    reloaded.clearPendingTurns("session-1");
    expect(readPendingTurns("session-1")).toEqual([]);
    expect(readPendingTurns("session-2")).toEqual([turn("other")]);
  });

  it("keeps shadow pending turns in memory and separate from persistent demo storage", async () => {
    queuePendingTurn("session-1", turn("shadow"), "memory");
    expect(localStorage.getItem(storageKey())).toBeNull();
    expect(readPendingTurns("session-1", "memory")).toEqual([turn("shadow")]);
    expect(readPendingTurns("session-2", "memory")).toEqual([]);
    expect(readPendingTurns("session-1")).toEqual([]);
    queuePendingTurn("session-1", turn("demo"));
    vi.resetModules();
    const reloaded = await import("./call-outbox.js");
    expect(reloaded.readPendingTurns("session-1", "memory")).toEqual([]);
    expect(reloaded.readPendingTurns("session-1")).toEqual([turn("demo")]);
    removePendingTurn("session-1", "shadow", "memory");
    expect(readPendingTurns("session-1", "memory")).toEqual([]);
    expect(readPendingTurns("session-1")).toEqual([turn("demo")]);
    clearPendingTurns("session-1", "memory");
  });

  it("deduplicates identical retries but rejects changed evidence without replacing it", () => {
    queuePendingTurn("session-1", turn());
    queuePendingTurn("session-1", { ...turn() });
    expect(readPendingTurns("session-1")).toEqual([turn()]);
    expect(() => queuePendingTurn("session-1", { ...turn(), translated: "Changed" })).toThrow("different evidence");
    expect(readPendingTurns("session-1")).toEqual([turn()]);
  });

  it("bounds turns and text without evicting pending evidence", () => {
    for (let index = 0; index < 100; index++) queuePendingTurn("session-1", turn(`turn-${index}`));
    const before = localStorage.getItem(storageKey());
    expect(() => queuePendingTurn("session-1", turn("overflow"))).toThrow("full");
    queuePendingTurn("session-1", turn("turn-0"));
    expect(localStorage.getItem(storageKey())).toBe(before);
    for (const field of ["original", "translated"]) {
      expect(() => queuePendingTurn("session-2", { ...turn(), [field]: "a".repeat(2001) })).toThrow();
    }
    queuePendingTurn("session-2", { ...turn(), original: "a".repeat(2000), translated: "b".repeat(2000) });
  });

  it.each([
    "{", "null", "[]",
    JSON.stringify({ version: 2, sessionId: "session-1", turns: [] }),
    JSON.stringify({ version: 1, sessionId: "wrong-session", turns: [turn()] }),
    JSON.stringify({ version: 1, sessionId: "session-1", turns: [turn(), turn()] }),
    JSON.stringify({ version: 1, sessionId: "session-1", turns: [{ ...turn(), confidence: "0.9" }] }),
    JSON.stringify({ version: 1, sessionId: "session-1", turns: [{ ...turn(), original: "a".repeat(2001) }] }),
    JSON.stringify({ version: 1, sessionId: "session-1", turns: [{ ...turn(), translationStatus: "invented" }] })
  ])("surfaces corrupt or unsupported storage instead of silently discarding it (%s)", (raw) => {
    localStorage.setItem(storageKey(), raw);
    expect(() => readPendingTurns("session-1")).toThrow("corrupt or unsupported");
    expect(() => queuePendingTurn("session-1", turn("new"))).toThrow();
    expect(() => removePendingTurn("session-1", "missing")).toThrow();
    expect(localStorage.getItem(storageKey())).toBe(raw);
    clearPendingTurns("session-1");
    expect(readPendingTurns("session-1")).toEqual([]);
  });

  it("surfaces unavailable storage and quota failures", () => {
    queuePendingTurn("session-1", turn());
    const before = localStorage.getItem(storageKey());
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("Quota exceeded"); });
    expect(() => queuePendingTurn("session-1", turn("new"))).toThrow("Unable to save");
    expect(localStorage.getItem(storageKey())).toBe(before);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("Blocked"); });
    expect(() => readPendingTurns("session-1")).toThrow("Unable to read");
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => { throw new Error("Blocked"); });
    expect(() => clearPendingTurns("session-1")).toThrow("Unable to clear");
    vi.spyOn(window, "localStorage", "get").mockImplementation(() => { throw new Error("Unavailable"); });
    expect(() => queuePendingTurn("session-2", turn())).toThrow("Unable to read");
  });
});
