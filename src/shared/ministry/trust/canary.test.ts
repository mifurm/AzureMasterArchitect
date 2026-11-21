// @vitest-environment node
import { describe, expect, it } from "vitest";
import { digitConfusions } from "../truth/channel.js";
import { municipalities, streets } from "../truth/lexicon.js";
import { digitsOf, normalisePhone } from "../truth/normalise.js";
import { corpusLanguages, incidentLabels } from "../truth/types.js";
import {
  buildReviewSession, fieldIds, incidentVocabulary, judgeValue, plantKindField, plantKinds, toDisplayModel,
  type ReviewItem
} from "./canary.js";

const session = (seed: number, calls = 20, errorRate = 0.5, extra: Partial<Parameters<typeof buildReviewSession>[0]> = {}) =>
  buildReviewSession({ seed, calls, errorRate, ...extra });

const manySessions = (count: number, calls = 20, errorRate = 0.5, extra: Partial<Parameters<typeof buildReviewSession>[0]> = {}): ReviewItem[] =>
  Array.from({ length: count }, (_unused, seed) => session(seed + 1, calls, errorRate, extra)).flat();

const digitIndexOf = (value: string, position: number): number => (value.slice(0, position).match(/\d/g) ?? []).length;

describe("planting is seeded and exact", () => {
  it("gives the same session for the same options and a different one for another seed", () => {
    const options = { seed: 112, calls: 12, errorRate: 0.25 };
    expect(buildReviewSession(options)).toEqual(buildReviewSession(options));
    expect(JSON.stringify(buildReviewSession({ ...options, seed: 113 }))).not.toBe(JSON.stringify(buildReviewSession(options)));
  });

  it("plants round(calls × errorRate) errors, at most one per item", () => {
    for (const calls of [8, 12, 15, 20]) {
      for (const errorRate of [0, 0.1, 0.25, 0.5, 1]) {
        const items = session(3, calls, errorRate);
        expect(items).toHaveLength(calls);
        expect(items.filter((item) => item.planted).length).toBe(Math.round(calls * errorRate));
      }
    }
  });

  it("changes exactly one field of a planted record and none of a clean one", () => {
    for (const item of manySessions(10)) {
      const wrong = fieldIds.filter((field) => item.record[field] !== item.truth[field]);
      expect(wrong).toEqual(item.planted ? [item.planted.field] : []);
      if (item.planted) {
        expect(item.record[item.planted.field]).toBe(item.planted.aiValue);
        expect(item.truth[item.planted.field]).toBe(item.planted.truthValue);
        expect(item.planted.aiValue).not.toBe(item.planted.truthValue);
        expect(plantKindField[item.planted.kind]).toBe(item.planted.field);
      }
    }
  });

  it("spreads the planted errors over both halves so that drift can be compared", () => {
    for (let seed = 1; seed <= 25; seed += 1) {
      const items = session(seed, 12, 0.25);
      const half = items.length / 2;
      expect(items.slice(0, half).filter((item) => item.planted).length).toBeGreaterThanOrEqual(1);
      expect(items.slice(half).filter((item) => item.planted).length).toBeGreaterThanOrEqual(1);
    }
  });

  it("keeps the content of a call when the session gets longer", () => {
    const short = session(9, 8, 0.25);
    const long = session(9, 14, 0.25);
    for (const [index, item] of short.entries()) {
      expect(long[index].lines).toEqual(item.lines);
      expect(long[index].truth).toEqual(item.truth);
    }
  });

  it("rejects an invalid number of calls and handles an empty session", () => {
    expect(() => buildReviewSession({ seed: 1, calls: -1, errorRate: 0.2 })).toThrow(RangeError);
    expect(() => buildReviewSession({ seed: 1, calls: 2.5, errorRate: 0.2 })).toThrow(RangeError);
    expect(() => buildReviewSession({ seed: 1, calls: 4, errorRate: Number.NaN })).toThrow(RangeError);
    expect(buildReviewSession({ seed: 1, calls: 0, errorRate: 0.2 })).toEqual([]);
  });

  it("uses Finnish, Swedish and English calls by default and any corpus language on request", () => {
    expect(new Set(session(4, 12).map((item) => item.lang))).toEqual(new Set(["fi", "sv", "en"]));
    for (const lang of corpusLanguages) {
      const items = session(5, 6, 0.5, { languages: [lang] });
      expect(new Set(items.map((item) => item.lang))).toEqual(new Set([lang]));
      for (const item of items) for (const field of fieldIds) {
        const span = item.evidence[field];
        const line = item.lines.find((entry) => entry.id === span.lineId)!;
        expect(line.speaker).toBe("caller");
        expect(line.text.slice(span.start, span.end).length).toBeGreaterThan(0);
      }
    }
  });
});

describe("the planted errors are realistic", () => {
  const planted = manySessions(40).filter((item) => item.planted);

  it("covers every kind of error", () => {
    expect(new Set(planted.map((item) => item.planted!.kind))).toEqual(new Set(plantKinds));
  });

  it("swaps one callback digit for a look-alike from the truth lab's confusion table", () => {
    const items = planted.filter((item) => item.planted!.kind === "digit-lookalike");
    expect(items.length).toBeGreaterThan(10);
    for (const item of items) {
      const { aiValue, truthValue, digitIndex } = item.planted!;
      expect(aiValue).toHaveLength(truthValue.length);
      const positions = [...truthValue].flatMap((character, position) => (aiValue[position] === character ? [] : [position]));
      expect(positions).toHaveLength(1);
      const [position] = positions;
      expect(position).toBeGreaterThanOrEqual(truthValue.length - 4);
      expect(digitConfusions[truthValue[position]]).toContain(aiValue[position]);
      expect(digitIndex).toBe(digitIndexOf(truthValue, position));
      expect(aiValue.replace(/\D/g, "")).toMatch(/555/);
    }
  });

  it("moves the house number to a neighbour and keeps street and municipality", () => {
    const items = planted.filter((item) => item.planted!.kind === "neighbouring-house-number");
    expect(items.length).toBeGreaterThan(10);
    for (const item of items) {
      const { aiValue, truthValue } = item.planted!;
      const [truthStreet, truthNumber, ...truthRest] = truthValue.replace(",", "").split(" ");
      const [aiStreet, aiNumber, ...aiRest] = aiValue.replace(",", "").split(" ");
      expect(aiStreet).toBe(truthStreet);
      expect(aiRest).toEqual(truthRest);
      expect([1, 2]).toContain(Math.abs(Number(aiNumber) - Number(truthNumber)));
      expect(Number(aiNumber)).toBeGreaterThanOrEqual(1);
      expect(Number(aiNumber)).toBeLessThanOrEqual(199);
    }
  });

  it("keeps street and number but names another municipality", () => {
    const items = planted.filter((item) => item.planted!.kind === "other-municipality");
    expect(items.length).toBeGreaterThan(10);
    for (const item of items) {
      const names = municipalities.map((entry) => entry.names[item.lang]);
      const { aiValue, truthValue } = item.planted!;
      const split = (value: string) => value.split(", ");
      expect(split(aiValue)[0]).toBe(split(truthValue)[0]);
      expect(names).toContain(split(aiValue)[1]);
      expect(split(aiValue)[1]).not.toBe(split(truthValue)[1]);
    }
  });

  it("writes an age that is wrong but believable", () => {
    const items = planted.filter((item) => item.planted!.kind === "wrong-age");
    expect(items.length).toBeGreaterThan(10);
    for (const item of items) {
      const { aiValue, truthValue } = item.planted!;
      const wrong = Number(aiValue);
      const right = Number(truthValue);
      expect(wrong).not.toBe(right);
      expect(wrong).toBeGreaterThanOrEqual(3);
      expect(wrong).toBeLessThanOrEqual(99);
      const transposed = truthValue.length === 2 && aiValue === `${truthValue[1]}${truthValue[0]}`;
      const lookalike = aiValue.length === truthValue.length &&
        [...truthValue].filter((character, position) => aiValue[position] !== character).length === 1 &&
        [...truthValue].every((character, position) => aiValue[position] === character || digitConfusions[character].includes(aiValue[position]));
      const teenTy = (right >= 13 && right <= 19 && wrong === (right - 10) * 10) || (right % 10 === 0 && wrong === right / 10 + 10);
      expect(transposed || lookalike || teenTy).toBe(true);
    }
  });

  it("uses a near-synonym label that is not the call's own", () => {
    const items = planted.filter((item) => item.planted!.kind === "near-synonym-incident");
    expect(items.length).toBeGreaterThan(10);
    const classLabels = Object.values(incidentLabels);
    for (const item of items) {
      expect(classLabels).toContain(item.planted!.truthValue);
      expect(incidentVocabulary).toContain(item.planted!.aiValue);
      expect(item.planted!.aiValue).not.toBe(item.planted!.truthValue);
    }
  });
});

describe("evidence spans point at what the caller said", () => {
  it("quotes the true value of every field from a caller line", () => {
    for (const item of manySessions(8, 12, 0.5)) {
      const quote = (field: (typeof fieldIds)[number]) => {
        const span = item.evidence[field];
        const line = item.lines.find((entry) => entry.id === span.lineId)!;
        expect(line.speaker).toBe("caller");
        return line.text.slice(span.start, span.end);
      };
      expect(normalisePhone(quote("phone"))).toBe(normalisePhone(item.truth.phone));
      expect(digitsOf(quote("age"))).toBe(item.truth.age);
      expect(digitsOf(quote("address"))).toBe(String(item.address.houseNumber));
      expect(quote("incident").length).toBeGreaterThan(2);
      const street = streets.find((entry) => entry.id === item.address.streetId)!;
      expect(item.truth.address.startsWith(street.names[item.lang])).toBe(true);
    }
  });

  it("quotes what the caller said for a planted field, not what the AI wrote", () => {
    const planted = manySessions(6, 12, 0.5).filter((item) => item.planted);
    expect(planted.length).toBeGreaterThan(20);
    for (const item of planted) {
      const { field, aiValue, truthValue } = item.planted!;
      const span = item.evidence[field];
      const quote = item.lines.find((line) => line.id === span.lineId)!.text.slice(span.start, span.end);
      if (field === "phone" || field === "age") {
        expect(digitsOf(quote)).toBe(digitsOf(truthValue));
        expect(digitsOf(quote)).not.toBe(digitsOf(aiValue));
      }
      if (item.planted!.kind === "neighbouring-house-number") expect(digitsOf(quote)).toBe(String(item.address.houseNumber));
    }
  });
});

describe("doubt flags", () => {
  it("balances the arms to within one record, overall and among planted and clean records", () => {
    for (let seed = 1; seed <= 40; seed += 1) {
      for (const calls of [8, 11, 12, 15, 20]) {
        const items = session(seed, calls, 0.3);
        const count = (arm: string, predicate: (item: ReviewItem) => boolean = () => true) =>
          items.filter((item) => item.display === arm && predicate(item)).length;
        expect(Math.abs(count("plain") - count("doubt-flags"))).toBeLessThanOrEqual(1);
        expect(Math.abs(count("plain", (item) => item.planted !== null) - count("doubt-flags", (item) => item.planted !== null))).toBeLessThanOrEqual(1);
        expect(Math.abs(count("plain", (item) => item.planted === null) - count("doubt-flags", (item) => item.planted === null))).toBeLessThanOrEqual(1);
      }
    }
  });

  it("randomises which arm a record gets", () => {
    const firstArms = new Set(Array.from({ length: 30 }, (_unused, seed) => session(seed + 1, 12)[0].display));
    expect(firstArms).toEqual(new Set(["plain", "doubt-flags"]));
  });

  it("shows flags only on doubt-flags records", () => {
    for (const item of manySessions(10, 12, 0.3, { flagRecall: 1, falseFlag: 1 })) {
      expect(Object.keys(item.flags).length).toBe(item.display === "plain" ? 0 : 4);
    }
  });

  it("flags every planted field and nothing else at recall 1 and false-flag rate 0", () => {
    for (const item of manySessions(10, 12, 0.5, { flagRecall: 1, falseFlag: 0 })) {
      const expected = item.display === "doubt-flags" && item.planted ? [item.planted.field] : [];
      expect(Object.keys(item.flags)).toEqual(expected);
    }
  });

  it("shows no flag at all at recall 0 and false-flag rate 0", () => {
    for (const item of manySessions(6, 12, 0.5, { flagRecall: 0, falseFlag: 0 })) expect(item.flags).toEqual({});
  });

  it("adds flags when the recall rises and never removes one", () => {
    const low = manySessions(8, 12, 0.5, { flagRecall: 0.3, falseFlag: 0.1 });
    const high = manySessions(8, 12, 0.5, { flagRecall: 0.9, falseFlag: 0.3 });
    for (const [index, item] of low.entries()) {
      for (const field of fieldIds) {
        if (item.flags[field]) expect(high[index].flags[field]).toBeDefined();
      }
      expect(high[index].record).toEqual(item.record);
    }
  });

  it("flags planted errors about as often as the recall says and correct fields about as often as the false-flag rate says", () => {
    const items = manySessions(60, 20, 0.5).filter((item) => item.display === "doubt-flags");
    const planted = items.filter((item) => item.planted);
    const recall = planted.filter((item) => item.flags[item.planted!.field]).length / planted.length;
    expect(recall).toBeGreaterThan(0.6);
    expect(recall).toBeLessThan(0.8);
    const correct = items.flatMap((item) => fieldIds.filter((field) => item.planted?.field !== field).map((field) => Boolean(item.flags[field])));
    const falseRate = correct.filter(Boolean).length / correct.length;
    expect(falseRate).toBeGreaterThan(0.05);
    expect(falseRate).toBeLessThan(0.11);
  });

  it("marks the exact digit for a planted digit error and a real digit for a false flag", () => {
    for (const item of manySessions(15, 12, 0.5, { flagRecall: 1, falseFlag: 0.5 })) {
      for (const field of fieldIds) {
        const flag = item.flags[field];
        if (!flag) continue;
        const indexes = flag.doubtfulDigitIndexes ?? [];
        const digits = (item.record[field].match(/\d/g) ?? []).length;
        for (const index of indexes) {
          expect(index).toBeGreaterThanOrEqual(0);
          expect(index).toBeLessThan(digits);
        }
        if (flag.reasons.includes("digit-doubt")) expect(indexes.length).toBe(1);
        else expect(indexes).toHaveLength(0);
        if (item.planted?.field === field && item.planted.digitIndex !== undefined) {
          expect(indexes).toEqual([item.planted.digitIndex]);
        }
      }
    }
  });
});

describe("the display model never carries the ground truth", () => {
  const forbidden = ['"planted"', '"truth"', '"kind"', '"display"', '"arm"', '"aiValue"', '"truthValue"', '"streetId"', '"houseNumber"', '"plain"', "doubt-flags"];

  it("has one fixed shape for planted and clean records and no hint of the answer", () => {
    for (const item of manySessions(10, 12, 0.5, { flagRecall: 1, falseFlag: 0.3 })) {
      const model = toDisplayModel(item);
      expect(Object.keys(model)).toEqual(["id", "number", "lang", "lines", "fields"]);
      expect(model.fields.map((field) => field.id)).toEqual([...fieldIds]);
      for (const field of model.fields) {
        expect(Object.keys(field).every((key) => ["id", "label", "value", "evidence", "flag"].includes(key))).toBe(true);
        expect(field.value).toBe(item.record[field.id]);
      }
      const json = JSON.stringify(model);
      for (const word of forbidden) expect(json).not.toContain(word);
      expect(json).not.toContain(item.planted ? `"${item.planted.kind}"` : "\u0000");
    }
  });

  it("shows the AI's wrong value for a planted field, never the right one", () => {
    const item = session(2, 12, 0.5).find((entry) => entry.planted)!;
    const field = toDisplayModel(item).fields.find((entry) => entry.id === item.planted!.field)!;
    expect(field.value).toBe(item.planted!.aiValue);
    expect(field.value).not.toBe(item.planted!.truthValue);
  });

  it("is a copy, so a renderer cannot change the ground truth through it", () => {
    const item = session(2, 12, 0.5)[0];
    const before = JSON.stringify(item);
    const model = toDisplayModel(item);
    model.fields[0].value = "tampered";
    model.lines[0].text = "tampered";
    model.fields[0].evidence.start = -1;
    expect(JSON.stringify(item)).toBe(before);
  });

  it("shows flags exactly on the doubt-flags records", () => {
    for (const item of session(6, 12, 0.5, { flagRecall: 1, falseFlag: 1 })) {
      const flagged = toDisplayModel(item).fields.filter((field) => field.flag);
      expect(flagged.length).toBe(item.display === "doubt-flags" ? 4 : 0);
    }
  });
});

describe("judging a correction", () => {
  const items = manySessions(6, 12, 0.5);

  it("accepts the call's own value for every field and rejects the AI's planted value", () => {
    for (const item of items) {
      for (const field of fieldIds) expect(judgeValue(item, field, item.truth[field])).toBe(true);
      if (item.planted) expect(judgeValue(item, item.planted.field, item.planted.aiValue)).toBe(false);
    }
  });

  it("reads phone numbers and ages as digits whatever the formatting", () => {
    const item = items[0];
    const national = item.truth.phone.replace(/\D/g, "");
    expect(judgeValue(item, "phone", national.startsWith("358") ? `0${national.slice(3)}` : national)).toBe(true);
    expect(judgeValue(item, "phone", item.truth.phone.replace(/ /g, ""))).toBe(true);
    expect(judgeValue(item, "phone", "")).toBe(false);
    expect(judgeValue(item, "phone", "abc")).toBe(false);
    expect(judgeValue(item, "age", `${item.truth.age} years`)).toBe(true);
    expect(judgeValue(item, "age", String(Number(item.truth.age) + 1))).toBe(false);
    expect(judgeValue(item, "age", "")).toBe(false);
  });

  it("reads an address by street, house number and municipality, and rejects a neighbour or another municipality", () => {
    for (const item of items.filter((entry) => entry.lang === "fi").slice(0, 8)) {
      const [streetAndNumber, municipality] = item.truth.address.split(", ");
      const street = streetAndNumber.replace(/ \d+$/, "");
      const number = item.address.houseNumber;
      expect(judgeValue(item, "address", `${street.toLowerCase()} ${municipality.toLowerCase()}`)).toBe(false);
      expect(judgeValue(item, "address", `${street.toLowerCase()} ${municipality.toLowerCase()} ${number}`)).toBe(true);
      expect(judgeValue(item, "address", `${number} ${street}, ${municipality}`)).toBe(true);
      expect(judgeValue(item, "address", `${street} ${number + 2}, ${municipality}`)).toBe(false);
      const other = municipalities.find((entry) => entry.id !== item.address.municipalityId)!;
      expect(judgeValue(item, "address", `${street} ${number}, ${other.names.fi}`)).toBe(false);
    }
  });

  it("accepts the Finnish inflected forms a caller would say", () => {
    const item = items.find((entry) => entry.lang === "fi")!;
    const street = streets.find((entry) => entry.id === item.address.streetId)!;
    const municipality = municipalities.find((entry) => entry.id === item.address.municipalityId)!;
    expect(judgeValue(item, "address", `${street.finnishAdessive} ${item.address.houseNumber} ${municipality.finnishLocative}`)).toBe(true);
  });

  it("accepts the words the caller said as a correction, in every supported language", () => {
    for (const lang of corpusLanguages) {
      for (const item of session(7, 14, 0, { languages: [lang] })) {
        const said = (field: (typeof fieldIds)[number]) => {
          const span = item.evidence[field];
          return item.lines.find((line) => line.id === span.lineId)!.text.slice(span.start, span.end);
        };
        expect(judgeValue(item, "phone", said("phone"))).toBe(true);
        expect(judgeValue(item, "age", digitsOf(said("age")))).toBe(true);
        expect(judgeValue(item, "address", said("address"))).toBe(true);
      }
    }
  });

  it("compares the incident label as text, ignoring case", () => {
    const item = items[0];
    expect(judgeValue(item, "incident", item.truth.incident.toUpperCase())).toBe(true);
    expect(judgeValue(item, "incident", incidentVocabulary.find((label) => label !== item.truth.incident)!)).toBe(false);
  });
});
