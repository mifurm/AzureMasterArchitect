// @vitest-environment node
import { describe, expect, it } from "vitest";
import { buildReviewSession, type ReviewItem } from "./canary.js";
import { scoreSession } from "./scoring.js";
import {
  currentDisplay, currentItem, elapsedMs, lastOutcome, reviewReducer, startReview, type ReviewAction, type ReviewState
} from "./workflow.js";

const items = buildReviewSession({ seed: 14, calls: 8, errorRate: 0.5 });
const plantedItem = items.find((item) => item.planted) as ReviewItem;

const run = (state: ReviewState, actions: ReviewAction[]): ReviewState => actions.reduce(reviewReducer, state);

const deepFreeze = <T>(value: T): T => {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
};

/** A state positioned on a given item, 1 s after it was shown. */
const onItem = (item: ReviewItem): ReviewState => {
  let state = startReview(items, 0);
  while (currentItem(state)!.id !== item.id) {
    state = run(state, [{ type: "accept", atMs: 1_000 }, { type: "next", atMs: 1_000 }]);
  }
  return state;
};

describe("starting a review", () => {
  it("begins on the first record with nothing done", () => {
    const state = startReview(items, 5_000);
    expect(state.phase).toBe("reviewing");
    expect(state.index).toBe(0);
    expect(currentItem(state)).toBe(items[0]);
    expect(state.work).toEqual({ opened: [], visible: [], firstEvidenceMs: null, editing: null, fixes: {} });
    expect(state.decisions).toEqual([]);
    expect(lastOutcome(state)).toBeUndefined();
  });

  it("is finished at once when there is nothing to review", () => {
    const state = startReview([], 0);
    expect(state.phase).toBe("finished");
    expect(currentDisplay(state)).toBeUndefined();
  });
});

describe("opening evidence", () => {
  it("records the first opening, its time, and keeps the record when the highlight is hidden again", () => {
    let state = startReview(items, 1_000);
    state = reviewReducer(state, { type: "toggle-evidence", field: "phone", atMs: 4_500 });
    expect(state.work).toMatchObject({ opened: ["phone"], visible: ["phone"], firstEvidenceMs: 3_500 });
    state = reviewReducer(state, { type: "toggle-evidence", field: "phone", atMs: 6_000 });
    expect(state.work).toMatchObject({ opened: ["phone"], visible: [], firstEvidenceMs: 3_500 });
    state = reviewReducer(state, { type: "toggle-evidence", field: "age", atMs: 9_000 });
    expect(state.work).toMatchObject({ opened: ["phone", "age"], visible: ["age"], firstEvidenceMs: 3_500 });
  });

  it("opens the evidence of a field when its fix editor opens", () => {
    const state = reviewReducer(startReview(items, 0), { type: "edit", field: "address", atMs: 2_000 });
    expect(state.work).toMatchObject({ editing: "address", opened: ["address"], visible: ["address"], firstEvidenceMs: 2_000 });
    expect(reviewReducer(state, { type: "edit", field: null, atMs: 3_000 }).work.editing).toBeNull();
  });
});

describe("fixing a field", () => {
  it("stores a corrected value and closes the editor", () => {
    let state = reviewReducer(startReview(items, 0), { type: "edit", field: "phone", atMs: 1 });
    state = reviewReducer(state, { type: "apply-fix", field: "phone", value: "  040 555 0000  " });
    expect(state.work.fixes).toEqual({ phone: "040 555 0000" });
    expect(state.work.editing).toBeNull();
  });

  it("treats the AI's own value as no change and ignores an empty value", () => {
    const item = items[0];
    let state = reviewReducer(startReview(items, 0), { type: "apply-fix", field: "age", value: "999" });
    expect(state.work.fixes).toEqual({ age: "999" });
    state = reviewReducer(state, { type: "apply-fix", field: "age", value: item.record.age });
    expect(state.work.fixes).toEqual({});
    const editing = reviewReducer(startReview(items, 0), { type: "edit", field: "age", atMs: 1 });
    expect(reviewReducer(editing, { type: "apply-fix", field: "age", value: "   " })).toBe(editing);
  });

  it("can undo a fix", () => {
    let state = reviewReducer(startReview(items, 0), { type: "apply-fix", field: "age", value: "999" });
    state = reviewReducer(state, { type: "undo-fix", field: "age" });
    expect(state.work.fixes).toEqual({});
  });
});

describe("filing a record", () => {
  it("builds the decision from what was done and reveals the outcome", () => {
    const field = plantedItem.planted!.field;
    let state = onItem(plantedItem);
    const shownAt = state.shownAtMs;
    state = run(state, [
      { type: "toggle-evidence", field, atMs: shownAt + 3_000 },
      { type: "edit", field, atMs: shownAt + 4_000 },
      { type: "apply-fix", field, value: plantedItem.truth[field] },
      { type: "accept", atMs: shownAt + 9_000 }
    ]);
    expect(state.phase).toBe("revealed");
    expect(state.decisions.at(-1)).toEqual({
      itemId: plantedItem.id, accepted: true, fixedFields: [field], openedEvidenceFields: [field], decisionMs: 9_000,
      fixedValues: { [field]: plantedItem.truth[field] }, firstEvidenceMs: 3_000
    });
    expect(lastOutcome(state)).toMatchObject({ itemId: plantedItem.id, verdict: "caught", rubberStamp: false });
  });

  it("calls an unchanged record filed without evidence a rubber stamp, and a planted error missed", () => {
    const state = run(onItem(plantedItem), [{ type: "accept", atMs: 4_000 }]);
    expect(lastOutcome(state)).toMatchObject({ verdict: "missed", rubberStamp: true });
    expect(state.decisions.at(-1)).toMatchObject({ fixedFields: [], openedEvidenceFields: [], firstEvidenceMs: null });
  });

  it("ignores everything except moving on once the record is filed", () => {
    const filed = run(startReview(items, 0), [{ type: "accept", atMs: 1_000 }]);
    for (const action of [
      { type: "toggle-evidence", field: "phone", atMs: 2_000 }, { type: "edit", field: "phone", atMs: 2_000 },
      { type: "apply-fix", field: "phone", value: "1" }, { type: "accept", atMs: 3_000 }
    ] as ReviewAction[]) {
      expect(reviewReducer(filed, action)).toBe(filed);
    }
    expect(filed.decisions).toHaveLength(1);
  });
});

describe("the time on a record", () => {
  it("counts from the moment the record was shown and freezes when it is filed", () => {
    const state = startReview(items, 10_000);
    expect(elapsedMs(state, 10_000)).toBe(0);
    expect(elapsedMs(state, 17_500)).toBe(7_500);
    const filed = reviewReducer(state, { type: "accept", atMs: 17_500 });
    expect(elapsedMs(filed, 99_000)).toBe(7_500);
  });

  it("leaves out the time the lab was hidden", () => {
    let state = startReview(items, 0);
    state = run(state, [{ type: "pause", atMs: 5_000 }, { type: "pause", atMs: 6_000 }]);
    expect(elapsedMs(state, 20_000)).toBe(5_000);
    state = run(state, [{ type: "resume", atMs: 15_000 }, { type: "resume", atMs: 16_000 }]);
    expect(state.pausedMs).toBe(10_000);
    expect(elapsedMs(state, 18_000)).toBe(8_000);
    const filed = reviewReducer(state, { type: "accept", atMs: 18_000 });
    expect(filed.decisions[0].decisionMs).toBe(8_000);
  });

  it("measures the time to first evidence without the hidden time", () => {
    let state = run(startReview(items, 0), [{ type: "pause", atMs: 2_000 }, { type: "resume", atMs: 12_000 }]);
    state = reviewReducer(state, { type: "toggle-evidence", field: "phone", atMs: 14_000 });
    expect(state.work.firstEvidenceMs).toBe(4_000);
  });
});

describe("moving on", () => {
  it("starts the next record with a clean slate and a new clock", () => {
    let state = run(startReview(items, 0), [
      { type: "toggle-evidence", field: "phone", atMs: 500 }, { type: "apply-fix", field: "age", value: "999" },
      { type: "pause", atMs: 600 }, { type: "resume", atMs: 900 }, { type: "accept", atMs: 1_000 }
    ]);
    state = reviewReducer(state, { type: "next", atMs: 2_000 });
    expect(state.phase).toBe("reviewing");
    expect(state.index).toBe(1);
    expect(state.shownAtMs).toBe(2_000);
    expect(state.pausedMs).toBe(0);
    expect(state.work).toEqual({ opened: [], visible: [], firstEvidenceMs: null, editing: null, fixes: {} });
    expect(elapsedMs(state, 5_000)).toBe(3_000);
  });

  it("does not move on before the record is filed", () => {
    const state = startReview(items, 0);
    expect(reviewReducer(state, { type: "next", atMs: 1 })).toBe(state);
  });

  it("finishes after the last record", () => {
    let state = startReview(items, 0);
    for (let step = 0; step < items.length; step += 1) state = run(state, [{ type: "accept", atMs: 1_000 }, { type: "next", atMs: 1_000 }]);
    expect(state.phase).toBe("finished");
    expect(state.decisions).toHaveLength(items.length);
    expect(currentItem(state)).toBeUndefined();
    const score = scoreSession(state.items, state.decisions);
    expect(score.filed).toBe(items.length);
    expect(score.rubberStamp.rate).toBe(1);
    expect(score.missed.rate).toBe(1);
  });
});

describe("what a screen may show", () => {
  it("offers a display model with no ground truth before the answer", () => {
    const display = currentDisplay(onItem(plantedItem))!;
    const json = JSON.stringify(display);
    for (const key of ['"planted"', '"truth"', '"kind"', '"aiValue"', '"truthValue"']) expect(json).not.toContain(key);
    expect(display.id).toBe(plantedItem.id);
  });

  it("does not change the state it is given", () => {
    const state = deepFreeze(startReview(structuredClone(items), 0));
    expect(() => run(state, [
      { type: "toggle-evidence", field: "phone", atMs: 100 }, { type: "edit", field: "age", atMs: 200 },
      { type: "apply-fix", field: "age", value: "999" }, { type: "pause", atMs: 300 }, { type: "resume", atMs: 400 },
      { type: "accept", atMs: 500 }, { type: "next", atMs: 600 }
    ])).not.toThrow();
  });
});
