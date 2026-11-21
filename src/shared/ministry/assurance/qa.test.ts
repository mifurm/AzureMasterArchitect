// @vitest-environment node

import { describe, expect, it } from "vitest";
import { targets } from "../core/baseline.js";
import { createRng, mean } from "../core/rng.js";
import {
  COACHING_THRESHOLDS, QA_ASSUMPTIONS, QA_DEFAULT_SEED, REVIEWER_NOISE_DEFAULTS, TARGET_EMS_A_SECONDS,
  buildCoaching, buildTriageMatrix, checkAgainstTruth, cohensKappa, generateCorpus, intraclassCorrelation,
  probabilityAtLeastOne, reviewCall, rubric, rubricIds, runAgreementExperiment, runQaStudy, spearman,
  summariseAlarms, summariseCoverage, summariseOperators,
  type ActionLog, type CallReview, type ReviewableCall, type RubricId, type RubricResult, type SyntheticCall, type Turn
} from "./qa.js";
import { lapseKeys, lapseRate } from "./qa-corpus.js";

const turn = (id: string, speaker: Turn["speaker"], text: string, atSeconds = 0): Turn => ({ id, speaker, text, atSeconds });

const quietLog: ActionLog = { locationReadBack: null, callbackVerified: null, keyQuestionsAsked: [], instructionsGiven: [], alarmAtSeconds: null };

const perfectTurns = (): Turn[] => [
  turn("T01", "operator", "Hätäkeskus, mikä on hätänä?", 0),
  turn("T02", "caller", "Mieheni valittaa kovaa rintakipua ja hänen on vaikea hengittää.", 3),
  turn("T03", "operator", "Missä osoitteessa olette?", 8),
  turn("T04", "caller", "Osoite on Mannerheimintie 20, Helsinki.", 11),
  turn("T05", "operator", "Varmistan vielä: Mannerheimintie 20, Helsinki. Onko oikein?", 15),
  turn("T06", "caller", "Kyllä, oikein.", 20),
  turn("T07", "operator", "Mikä on puhelinnumeronne, jos yhteys katkeaa?", 23),
  turn("T08", "caller", "Numeroni on 040 555 0112.", 28),
  turn("T09", "operator", "Varmistan numeron: 040 555 0112. Onko oikein?", 32),
  turn("T10", "caller", "Kyllä.", 37),
  turn("T11", "operator", "Onko potilas tajuissaan?", 40),
  turn("T12", "caller", "Kyllä, hän on tajuissaan mutta heikko.", 43),
  turn("T13", "operator", "Hengittääkö hän normaalisti?", 47),
  turn("T14", "caller", "Hän hengittää, mutta se kuulostaa raskaalta.", 50),
  turn("T15", "operator", "Kuinka vanha potilas on?", 55),
  turn("T16", "caller", "Hän on 67-vuotias.", 58),
  turn("T17", "operator", "Milloin oireet alkoivat?", 62),
  turn("T18", "caller", "Se alkoi noin 15 minuuttia sitten.", 65),
  turn("T19", "operator", "Onko hänellä säännöllistä lääkitystä?", 70),
  turn("T20", "caller", "Ei tiettävästi mitään sairauksia.", 74),
  turn("T21", "operator", "Hälytän ambulanssin osoitteeseen Mannerheimintie 20, Helsinki.", 90),
  turn("T22", "operator", "Pysykää linjalla, apu on tulossa.", 95),
  turn("T23", "caller", "Kiitos.", 99)
];

const perfectLog: ActionLog = {
  locationReadBack: { atSeconds: 15 },
  callbackVerified: { atSeconds: 32 },
  keyQuestionsAsked: [
    { id: "conscious", atSeconds: 40 }, { id: "breathing", atSeconds: 47 }, { id: "age", atSeconds: 55 },
    { id: "onset", atSeconds: 62 }, { id: "history", atSeconds: 70 }
  ],
  instructionsGiven: [{ id: "stay-on-line", atSeconds: 95 }],
  alarmAtSeconds: 90
};

const makeCall = (overrides: Partial<ReviewableCall> = {}): ReviewableCall => ({
  id: "QA-900",
  operatorId: "OP-01",
  language: "fi",
  incidentClass: "cardiac",
  answeredAt: "2026-10-05T06:00:00.000Z",
  turns: perfectTurns(),
  log: perfectLog,
  record: {
    location: "Mannerheimintie 20, Helsinki", callback: "040 555 0112", incidentClass: "cardiac", urgencyClass: "A",
    patientAge: 67, summary: "Chest pain, urgency class A"
  },
  assessedClass: "A",
  ...overrides
});

const without = (turns: Turn[], ...ids: string[]): Turn[] => turns.filter((entry) => !ids.includes(entry.id));
const result = (review: CallReview, item: RubricId): RubricResult => review.results.find((entry) => entry.item === item) as RubricResult;

describe("rubric definition", () => {
  it("lists seven items and ties R5 to the published EMS A-task median target", () => {
    expect(rubric.map((item) => item.id)).toEqual([...rubricIds]);
    expect(new Set(rubric.map((item) => item.title)).size).toBe(7);
    expect(TARGET_EMS_A_SECONDS).toBe(targets.alarmDelayMedianSeconds.emsATasks);
    expect(TARGET_EMS_A_SECONDS).toBe(120);
    expect(rubric.find((item) => item.id === "R5")?.description).toContain("120 s");
  });
});

describe("synthetic corpus", () => {
  it("is reproducible for a seed and different for another", () => {
    expect(generateCorpus({ seed: 7 })).toEqual(generateCorpus({ seed: 7 }));
    expect(generateCorpus({ seed: 7 }).calls[0].turns).not.toEqual(generateCorpus({ seed: 8 }).calls[0].turns);
  });

  it("generates 48 calls over 8 anonymous operators, mostly Finnish with Swedish and English", () => {
    const corpus = generateCorpus({ seed: QA_DEFAULT_SEED });
    expect(corpus.calls).toHaveLength(48);
    expect(corpus.operators.map((operator) => operator.id)).toEqual(["OP-01", "OP-02", "OP-03", "OP-04", "OP-05", "OP-06", "OP-07", "OP-08"]);
    for (const operator of corpus.operators) {
      expect(corpus.calls.filter((call) => call.operatorId === operator.id)).toHaveLength(6);
    }
    const share = (language: string) => corpus.calls.filter((call) => call.language === language).length;
    expect(share("fi")).toBeGreaterThan(share("sv") + share("en"));
    expect(share("sv")).toBeGreaterThanOrEqual(5);
    expect(share("en")).toBeGreaterThanOrEqual(5);
    expect(new Set(corpus.calls.map((call) => call.id)).size).toBe(48);
    expect(new Set(corpus.calls.map((call) => call.incidentClass)).size).toBe(7);
  });

  it("writes timestamped, well-formed turns and a log that matches the spoken alarm", () => {
    for (const call of generateCorpus({ seed: 5 }).calls) {
      expect(call.turns.map((entry) => entry.id)).toEqual(call.turns.map((_, index) => `T${String(index + 1).padStart(2, "0")}`));
      let previous = -1;
      for (const entry of call.turns) {
        expect(entry.atSeconds).toBeGreaterThanOrEqual(previous);
        previous = entry.atSeconds;
        expect(entry.text, `${call.id} ${entry.id}`).not.toMatch(/[{}]/u);
        expect(entry.text.length).toBeGreaterThan(2);
      }
      expect(call.turns[0].speaker).toBe("operator");
      expect(Number.isFinite(Date.parse(call.answeredAt))).toBe(true);
      expect(call.durationSeconds).toBeGreaterThan(previous);
      const announced = call.turns.find((entry) => /hälytän|larmar|sending|alerting/iu.test(entry.text));
      expect(call.log.alarmAtSeconds).toBe(announced?.atSeconds ?? null);
      expect(call.log.alarmAtSeconds === null).toBe(call.assessedClass === "D");
    }
  });

  it("labels outcomes only for EMS calls and states truth only for applicable items", () => {
    for (const call of generateCorpus({ seed: 9 }).calls) {
      const ems = call.incidentClass !== "fire" && call.incidentClass !== "disturbance";
      expect(call.outcomeClass !== undefined).toBe(ems);
      expect("R3" in call.truth).toBe(ems);
      expect("R5" in call.truth).toBe(ems && call.assessedClass === "A");
      expect(Object.keys(call.truth)).toEqual(expect.arrayContaining(["R1", "R2", "R4", "R6", "R7"]));
    }
  });

  it("spreads latent skill and personal habits across operators", () => {
    const { operators } = generateCorpus({ seed: 3 });
    const skills = operators.map((operator) => operator.latentSkill);
    expect(Math.min(...skills)).toBeGreaterThanOrEqual(QA_ASSUMPTIONS.skill.min);
    expect(Math.max(...skills)).toBeLessThanOrEqual(QA_ASSUMPTIONS.skill.max);
    expect(Math.max(...skills) - Math.min(...skills)).toBeGreaterThan(0.3);
    for (const operator of operators) {
      expect(Object.keys(operator.habits).sort()).toEqual([...lapseKeys].sort());
      expect(Object.values(operator.habits).every((habit) => habit > 0)).toBe(true);
    }
    expect(lapseRate(QA_ASSUMPTIONS.lapses.readBack, 0.98)).toBeLessThan(lapseRate(QA_ASSUMPTIONS.lapses.readBack, 0.45));
  });

  it("honours the lexicon gap rate and rejects impossible options", () => {
    expect(generateCorpus({ seed: 4, lexiconGapRate: 0 }).calls.every((call) => call.gapActs.length === 0)).toBe(true);
    expect(generateCorpus({ seed: 4, lexiconGapRate: 1 }).calls.some((call) => call.gapActs.length > 0)).toBe(true);
    expect(generateCorpus({ seed: 1, calls: 20, operators: 4 }).calls).toHaveLength(20);
    expect(() => generateCorpus({ seed: 1, calls: 3, operators: 8 })).toThrow(RangeError);
    expect(() => generateCorpus({ seed: 1, operators: 0 })).toThrow(RangeError);
    expect(() => generateCorpus({ seed: 1, lexiconGapRate: 1.5 })).toThrow(RangeError);
  });
});

describe("rubric engine on written calls", () => {
  it("passes a complete call and scores it 100 with evidence for every item", () => {
    const review = reviewCall(makeCall());
    expect(review.failed).toEqual([]);
    expect(review.applicable).toBe(7);
    expect(review.score).toBe(100);
    expect(review.discrepancies).toBe(0);
    for (const entry of review.results) expect(entry.evidence.length, entry.item).toBeGreaterThan(0);
    const readBack = result(review, "R1");
    expect(readBack.evidence).toEqual([
      { kind: "turn", turnId: "T04", start: 10, end: 28, text: "Mannerheimintie 20", tone: "support" },
      { kind: "turn", turnId: "T05", start: 17, end: 35, text: "Mannerheimintie 20", tone: "support" },
      { kind: "turn", turnId: "T06", start: 0, end: 5, text: "Kyllä", tone: "support" }
    ]);
  });

  it("R1 fails when the address is not read back, read back without confirmation, or refused", () => {
    const none = result(reviewCall(makeCall({ turns: without(perfectTurns(), "T05", "T06") })), "R1");
    expect(none.passed).toBe(false);
    expect(none.detail).toContain("never repeated back");
    expect(none.evidence).toEqual([{ kind: "turn", turnId: "T04", start: 10, end: 28, text: "Mannerheimintie 20", tone: "gap" }]);
    expect(none.logClaim).toBe(true);
    expect(none.logAgrees).toBe(false);

    const unconfirmed = result(reviewCall(makeCall({ turns: without(perfectTurns(), "T06") })), "R1");
    expect(unconfirmed.passed).toBe(false);
    expect(unconfirmed.detail).toContain("does not confirm");

    const refused = perfectTurns().map((entry) => (entry.id === "T06" ? { ...entry, text: "Ei, se ei ole oikein." } : entry));
    expect(result(reviewCall(makeCall({ turns: refused })), "R1").passed).toBe(false);
  });

  it("R1 accepts a corrected read-back that the caller then confirms", () => {
    const turns = [...perfectTurns()];
    turns.splice(5, 1, turn("T06", "caller", "Ei, se ei ole oikein.", 20), turn("T06b", "operator", "Pahoittelut, Mannerheimintie 20, Helsinki. Onko oikein?", 22), turn("T06c", "caller", "Joo, juuri niin.", 26));
    const review = result(reviewCall(makeCall({ turns })), "R1");
    expect(review.passed).toBe(true);
    expect(review.detail).toContain("T06b");
    expect(review.detail).toContain("T06c");
  });

  it("R1 cannot read a street name that a recogniser split in two (a documented lexicon gap)", () => {
    const split = perfectTurns().map((entry) => (entry.id === "T05" ? { ...entry, text: "Varmistan vielä: Mannerheimin tie 20, Helsinki. Onko oikein?" } : entry));
    expect(result(reviewCall(makeCall({ turns: split })), "R1").passed).toBe(false);
  });

  it("R2 needs the number repeated and confirmed, and ignores spacing or hyphens", () => {
    const hyphens = perfectTurns().map((entry) => (entry.id === "T09" ? { ...entry, text: "Varmistan numeron: 040-555-0112. Onko oikein?" } : entry));
    expect(result(reviewCall(makeCall({ turns: hyphens })), "R2").passed).toBe(true);

    const never = result(reviewCall(makeCall({ turns: without(perfectTurns(), "T07", "T08", "T09", "T10") })), "R2");
    expect(never.passed).toBe(false);
    expect(never.detail).toContain("never states");
    expect(never.evidence[0].kind).toBe("absence");

    const unrepeated = result(reviewCall(makeCall({ turns: without(perfectTurns(), "T09", "T10") })), "R2");
    expect(unrepeated.passed).toBe(false);
    expect(unrepeated.detail).toContain("never repeated back");

    const words = perfectTurns().map((entry) => (entry.id === "T09" ? { ...entry, text: "Varmistan numeron: nolla neljä nolla, viisi viisi viisi, nolla yksi yksi kaksi. Onko oikein?" } : entry));
    expect(result(reviewCall(makeCall({ turns: words })), "R2").passed).toBe(false);

    const wrongDigits = perfectTurns().map((entry) => (entry.id === "T09" ? { ...entry, text: "Varmistan numeron: 040 555 0121. Onko oikein?" } : entry));
    expect(result(reviewCall(makeCall({ turns: wrongDigits })), "R2").passed).toBe(false);
  });

  it("R3 needs both consciousness and breathing and only applies to medical calls", () => {
    const noBreathing = result(reviewCall(makeCall({ turns: without(perfectTurns(), "T13", "T14") })), "R3");
    expect(noBreathing.passed).toBe(false);
    expect(noBreathing.missing).toEqual(["breathing"]);
    expect(noBreathing.evidence.map((entry) => entry.kind)).toEqual(["turn", "absence"]);
    expect(result(reviewCall(makeCall({ turns: without(perfectTurns(), "T11", "T12", "T13", "T14") })), "R3").missing).toEqual(["conscious", "breathing"]);

    const fire = reviewCall(makeCall({ incidentClass: "fire", assessedClass: "B", turns: perfectTurns() }));
    expect(result(fire, "R3").applicable).toBe(false);
    expect(result(fire, "R3").passed).toBeNull();
    expect(fire.applicable).toBe(5);
  });

  it("R4 checks the documented checklist of the incident class", () => {
    const noHistory = result(reviewCall(makeCall({ turns: without(perfectTurns(), "T19", "T20") })), "R4");
    expect(noHistory.passed).toBe(false);
    expect(noHistory.missing).toEqual(["history"]);
    expect(noHistory.detail).toContain("medical history");
    const stroke = result(reviewCall(makeCall({ incidentClass: "stroke" })), "R4");
    expect(stroke.passed).toBe(false);
    expect(stroke.missing).toEqual(["face-speech"]);
  });

  it("R5 applies the published target per call, only to EMS calls assessed as A", () => {
    const at = (seconds: number | null) => reviewCall(makeCall({ log: { ...perfectLog, alarmAtSeconds: seconds } }));
    expect(result(at(120), "R5").passed).toBe(true);
    expect(result(at(120.1), "R5").passed).toBe(false);
    const missing = result(at(null), "R5");
    expect(missing.passed).toBe(false);
    expect(missing.detail).toContain("No alarm");
    expect(result(at(90), "R5").evidence[0]).toEqual({ kind: "log", field: "alarmAtSeconds", value: "90 s after answering" });
    expect(result(reviewCall(makeCall({ assessedClass: "B" })), "R5").applicable).toBe(false);
    expect(result(reviewCall(makeCall({ incidentClass: "fire", assessedClass: "A" })), "R5").applicable).toBe(false);
  });

  it("R6 accepts either instruction and fails when neither is given", () => {
    expect(result(reviewCall(makeCall({ turns: without(perfectTurns(), "T22") })), "R6").passed).toBe(false);
    const callBack = perfectTurns().map((entry) => (entry.id === "T22" ? { ...entry, text: "Soittakaa heti uudelleen, jos tilanne muuttuu." } : entry));
    expect(result(reviewCall(makeCall({ turns: callBack })), "R6").passed).toBe(true);
    expect(result(reviewCall(makeCall()), "R6").evidence).toHaveLength(1);
  });

  it("R7 finds empty fields and values that contradict the call", () => {
    const record = makeCall().record;
    const missingAge = result(reviewCall(makeCall({ record: { ...record, patientAge: undefined } })), "R7");
    expect(missingAge.passed).toBe(false);
    expect(missingAge.missing).toEqual(["patientAge"]);

    const wrongNumber = result(reviewCall(makeCall({ record: { ...record, location: "Mannerheimintie 21, Helsinki", callback: "040 555 0121" } })), "R7");
    expect(wrongNumber.passed).toBe(false);
    expect(wrongNumber.missing).toEqual(["location", "callback"]);
    expect(wrongNumber.detail).toContain("differs");
    expect(wrongNumber.evidence.filter((entry) => entry.kind === "turn" && entry.tone === "gap")).toHaveLength(2);

    const fireRecord = reviewCall(makeCall({ incidentClass: "fire", assessedClass: "B", record: { ...record, incidentClass: "fire", patientAge: undefined } }));
    expect(result(fireRecord, "R7").passed).toBe(true);
  });

  it("compares the operator's log with the transcript without letting the log decide", () => {
    const overclaim = reviewCall(makeCall({ turns: without(perfectTurns(), "T09", "T10") }));
    expect(result(overclaim, "R2").logClaim).toBe(true);
    expect(result(overclaim, "R2").logAgrees).toBe(false);
    expect(overclaim.discrepancies).toBe(1);

    const underclaim = reviewCall(makeCall({ log: { ...perfectLog, instructionsGiven: [] } }));
    expect(result(underclaim, "R6").passed).toBe(true);
    expect(result(underclaim, "R6").logAgrees).toBe(false);
    expect(result(reviewCall(makeCall()), "R5").logAgrees).toBeNull();
  });

  it("scores the share of applicable items passed, with equal weights", () => {
    const review = reviewCall(makeCall({ turns: without(perfectTurns(), "T05", "T06") }));
    expect(review.failed).toEqual(["R1"]);
    expect(review.passed).toBe(6);
    expect(review.score).toBeCloseTo((100 * 6) / 7, 10);
  });

  it("reads Swedish and English wording", () => {
    const swedish = reviewCall(makeCall({
      language: "sv",
      turns: [
        turn("T01", "operator", "Nödcentralen, vad har hänt?"), turn("T02", "caller", "Min man har svår bröstsmärta."),
        turn("T03", "operator", "Vilken adress befinner ni er på?"), turn("T04", "caller", "Adressen är Mannerheimvägen 20, Helsingfors."),
        turn("T05", "operator", "Jag upprepar adressen: Mannerheimvägen 20, Helsingfors. Stämmer det?"), turn("T06", "caller", "Ja, det stämmer."),
        turn("T07", "operator", "Är patienten vid medvetande?"), turn("T08", "operator", "Andas patienten normalt?"),
        turn("T09", "operator", "Ring igen direkt om situationen förändras.")
      ]
    }));
    expect(result(swedish, "R1").passed).toBe(true);
    expect(result(swedish, "R3").passed).toBe(true);
    expect(result(swedish, "R6").passed).toBe(true);
    const english = reviewCall(makeCall({
      language: "en",
      turns: [
        turn("T01", "operator", "Emergency centre, what is your emergency?"), turn("T02", "caller", "We are at Yrjönkatu 11, Pori."),
        turn("T03", "operator", "Just to be sure, that is Yrjönkatu 11, Pori, right?"), turn("T04", "caller", "Yes, correct."),
        turn("T05", "operator", "Is he awake and responding to you?"), turn("T06", "operator", "How is their breathing?")
      ]
    }));
    expect(result(english, "R1").passed).toBe(true);
    expect(result(english, "R3").passed).toBe(true);
  });
});

describe("rubric engine on generated calls", () => {
  const seeds = [1, 2, 3, 4, 5, 6];

  it("cites valid evidence for every applicable item", () => {
    for (const seed of seeds) {
      for (const call of generateCorpus({ seed }).calls) {
        const review = reviewCall(call);
        expect(review.results.map((entry) => entry.item)).toEqual([...rubricIds]);
        for (const entry of review.results) {
          if (!entry.applicable) continue;
          expect(entry.evidence.length, `${call.id} ${entry.item}`).toBeGreaterThan(0);
          for (const proof of entry.evidence) {
            if (proof.kind !== "turn") continue;
            const source = call.turns.find((candidate) => candidate.id === proof.turnId);
            expect(source, `${call.id} ${proof.turnId}`).toBeDefined();
            expect(proof.end).toBeGreaterThan(proof.start);
            expect(source?.text.slice(proof.start, proof.end)).toBe(proof.text);
          }
        }
      }
    }
  });

  it("reaches the same verdicts as the generator's truth when every wording is covered", () => {
    for (const seed of seeds) {
      for (const call of generateCorpus({ seed, lexiconGapRate: 0 }).calls) {
        const review = reviewCall(call);
        const applicable = review.results.filter((entry) => entry.applicable);
        expect(applicable.map((entry) => entry.item).sort(), call.id).toEqual(Object.keys(call.truth).sort());
        for (const entry of applicable) expect(entry.passed, `${call.id} ${entry.item}: ${entry.detail}`).toBe(call.truth[entry.item]);
      }
    }
  });

  it("misses only what its lexicon cannot read, and never invents a pass", () => {
    const corpus = generateCorpus({ seed: 2, lexiconGapRate: 1 });
    const check = checkAgainstTruth(corpus.calls, corpus.calls.map(reviewCall));
    expect(check.copilotMisses).toBeGreaterThan(10);
    expect(check.copilotFalsePasses).toBe(0);
    expect(check.missesExplainedByLexiconGaps).toBe(true);
    const realistic = generateCorpus({ seed: 2 });
    const realisticCheck = checkAgainstTruth(realistic.calls, realistic.calls.map(reviewCall));
    expect(realisticCheck.observed).toBeGreaterThan(check.observed);
    expect(realisticCheck.missesExplainedByLexiconGaps).toBe(true);
  });

  it("never reads the truth or the latent skill", () => {
    const call = generateCorpus({ seed: 3 }).calls[5];
    const { id, operatorId, language, incidentClass, answeredAt, turns, log, record, assessedClass } = call;
    expect(reviewCall({ id, operatorId, language, incidentClass, answeredAt, turns, log, record, assessedClass })).toEqual(reviewCall(call));
  });

  it("reports log and transcript disagreements as items to check, not as findings", () => {
    const reviews = generateCorpus({ seed: 2 }).calls.map(reviewCall);
    const flagged = reviews.reduce((total, review) => total + review.discrepancies, 0);
    expect(flagged).toBeGreaterThan(0);
    expect(flagged).toBeLessThan(reviews.length * 3);
    expect(reviews.every((review) => review.score >= 0 && review.score <= 100)).toBe(true);
  });
});

describe("statistics", () => {
  const labels = (bothPass: number, firstOnly: number, secondOnly: number, bothFail: number) => ({
    first: [...Array<boolean>(bothPass).fill(true), ...Array<boolean>(firstOnly).fill(true), ...Array<boolean>(secondOnly).fill(false), ...Array<boolean>(bothFail).fill(false)],
    second: [...Array<boolean>(bothPass).fill(true), ...Array<boolean>(firstOnly).fill(false), ...Array<boolean>(secondOnly).fill(true), ...Array<boolean>(bothFail).fill(false)]
  });

  it("computes Cohen's kappa for the textbook 2×2 example", () => {
    const { first, second } = labels(20, 5, 10, 15);
    const stats = cohensKappa(first, second);
    expect(stats.n).toBe(50);
    expect(stats.observed).toBeCloseTo(0.7, 10);
    expect(stats.expected).toBeCloseTo(0.5, 10);
    expect(stats.kappa).toBeCloseTo(0.4, 10);
    expect(stats.kappaCi?.[0]).toBeCloseTo(0.146, 2);
    expect(stats.kappaCi?.[1]).toBeCloseTo(0.654, 2);
    expect(stats.confusion).toEqual({ bothPass: 20, firstOnly: 5, secondOnly: 10, bothFail: 15 });
  });

  it("keeps the kappa interval inside the coefficient's range", () => {
    const { first, second } = labels(22, 1, 1, 3);
    const stats = cohensKappa(first, second);
    expect(stats.kappa).toBeCloseTo(130 / 184, 10);
    expect(stats.kappaCi?.[1]).toBe(1);
    expect(stats.kappaCi?.[0]).toBeGreaterThan(0.2);
  });

  it("handles perfect, chance-level, degenerate and empty agreement", () => {
    expect(cohensKappa(...Object.values(labels(10, 0, 0, 10)) as [boolean[], boolean[]]).kappa).toBe(1);
    expect(cohensKappa(...Object.values(labels(25, 25, 25, 25)) as [boolean[], boolean[]]).kappa).toBeCloseTo(0, 10);
    expect(cohensKappa([true, true], [true, true]).kappa).toBeNull();
    expect(cohensKappa([], []).kappa).toBeNull();
    expect(() => cohensKappa([true], [])).toThrow(RangeError);
  });

  it("computes the one-way intraclass correlation, also for unequal groups", () => {
    expect(intraclassCorrelation([[1, 2, 3], [4, 5, 6]])).toBeCloseTo(12.5 / 15.5, 10);
    expect(intraclassCorrelation([[2, 4], [6, 8, 10]])).toBeCloseTo(26.6667 / 34.6667, 3);
    expect(intraclassCorrelation([[5, 5], [5, 5]])).toBe(0);
    expect(intraclassCorrelation([[1, 2, 3]])).toBe(0);
    expect(intraclassCorrelation([[1, 9], [1, 9], [1, 9]])).toBe(0);
  });

  it("computes Spearman's rank correlation with ties", () => {
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1, 10);
    expect(spearman([1, 2, 3, 4], [40, 30, 20, 10])).toBeCloseTo(-1, 10);
    expect(spearman([1, 2, 2, 3], [1, 2, 3, 4])).toBeCloseTo(4.5 / (Math.sqrt(4.5) * Math.sqrt(5)), 10);
    expect(spearman([1, 2], [1, 2])).toBeNull();
    expect(spearman([1, 1, 1], [1, 2, 3])).toBeNull();
  });

  it("computes the chance that a small sample contains a rare finding", () => {
    expect(probabilityAtLeastOne(48, 1, 1)).toBeCloseTo(1 / 48, 12);
    expect(probabilityAtLeastOne(48, 12, 1)).toBeCloseTo(0.25, 12);
    expect(probabilityAtLeastOne(10, 3, 2)).toBeCloseTo(1 - (7 / 10) * (6 / 9), 12);
    expect(probabilityAtLeastOne(10, 0, 5)).toBe(0);
    expect(probabilityAtLeastOne(10, 9, 2)).toBe(1);
  });
});

const asSynthetic = (call: ReviewableCall, extra: Partial<SyntheticCall> = {}): SyntheticCall => ({ ...call, durationSeconds: 100, truth: {}, gapActs: [], ...extra });

describe("corpus analytics", () => {
  it("builds the triage matrix and the relevance rate", () => {
    const pair = (id: string, assessedClass: SyntheticCall["assessedClass"], outcomeClass?: SyntheticCall["outcomeClass"]) =>
      asSynthetic(makeCall({ id, assessedClass }), { outcomeClass });
    const matrix = buildTriageMatrix([
      pair("a", "A", "A"), pair("b", "A", "B"), pair("c", "B", "A"), pair("d", "C", "C"), pair("e", "D", "A"), pair("f", "B", "B"), pair("g", "A")
    ]);
    expect(matrix.total).toBe(6);
    expect(matrix.counts[0]).toEqual([1, 1, 0, 0]);
    expect(matrix.counts[1]).toEqual([1, 1, 0, 0]);
    expect(matrix.counts[3]).toEqual([1, 0, 0, 0]);
    expect(matrix.exact).toBe(3);
    expect(matrix.overTriage).toBe(1);
    expect(matrix.underTriage).toBe(2);
    expect(matrix.withinOne).toBe(5);
    expect(matrix.relevance.value).toBe(0.5);
    expect(matrix.relevance.low).toBeLessThan(0.5);
    expect(matrix.relevance.high).toBeGreaterThan(0.5);
    expect(matrix.sensitivityA.successes).toBe(1);
    expect(matrix.sensitivityA.total).toBe(3);
    expect(matrix.underTriagedCallIds).toEqual(["c", "e"]);
  });

  it("builds a triage matrix from the corpus whose cells add up", () => {
    const corpus = generateCorpus({ seed: 2 });
    const matrix = buildTriageMatrix(corpus.calls);
    expect(matrix.counts.flat().reduce((total, value) => total + value, 0)).toBe(matrix.total);
    expect(matrix.total).toBe(corpus.calls.filter((call) => call.outcomeClass !== undefined).length);
    expect(matrix.exact + matrix.overTriage + matrix.underTriage).toBe(matrix.total);
  });

  it("summarises alarm delays for EMS class A calls against the published median target", () => {
    const alarm = (id: string, seconds: number | null, overrides: Partial<ReviewableCall> = {}) =>
      asSynthetic(makeCall({ id, log: { ...perfectLog, alarmAtSeconds: seconds }, ...overrides }));
    const summary = summariseAlarms([
      alarm("a", 100), alarm("b", 130), alarm("c", 60), alarm("d", null), alarm("e", 300, { assessedClass: "B" }), alarm("f", 500, { incidentClass: "fire" })
    ]);
    expect(summary.targetSeconds).toBe(120);
    expect(summary.calls).toBe(4);
    expect(summary.medianSeconds).toBe(100);
    expect(summary.withinTarget.successes).toBe(2);
    expect(summary.withinTarget.total).toBe(4);
    expect(summary.medianMeetsTarget).toBe(true);
    expect(summariseAlarms([]).medianSeconds).toBeNull();
  });

  it("compares a full copilot review with a small manual sample", () => {
    const corpus = generateCorpus({ seed: 2 });
    const reviews = corpus.calls.map(reviewCall);
    const coverage = summariseCoverage(corpus, reviews, 0.03, createRng("coverage"));
    expect(coverage.totalCalls).toBe(48);
    expect(coverage.copilotReviewed).toBe(48);
    expect(coverage.copilotPercent).toBe(100);
    expect(coverage.manualSampleCallIds).toHaveLength(1);
    expect(coverage.manualPercent).toBeCloseTo(100 / 48, 10);
    expect(coverage.operatorsInManualSample).toBe(1);
    expect(coverage.operators).toBe(8);

    const critical = corpus.calls.filter((call, index) => {
      const review = reviews[index];
      const underTriaged = call.outcomeClass !== undefined && "ABCD".indexOf(call.assessedClass) > "ABCD".indexOf(call.outcomeClass);
      return review.failed.some((item) => item === "R1" || item === "R3" || item === "R5") || underTriaged;
    });
    expect(coverage.criticalFindings).toBe(critical.length);
    expect(coverage.manualSampleSeesAFinding).toBeCloseTo(critical.length / 48, 10);
    expect(coverage.criticalFindingsInManualSample).toBe(critical.filter((call) => coverage.manualSampleCallIds.includes(call.id)).length);
    expect(summariseCoverage(corpus, reviews, 0.1, createRng("coverage")).manualSampleCallIds).toHaveLength(5);
  });

  it("summarises operators: spread, between-operator share and recovery of the latent skill", () => {
    const corpus = generateCorpus({ seed: 2 });
    const reviews = corpus.calls.map(reviewCall);
    const variance = summariseOperators(corpus, reviews);
    expect(variance.operators).toHaveLength(8);
    expect(variance.operators.every((operator) => operator.calls === 6)).toBe(true);
    const means = variance.operators.map((operator) => operator.meanScore);
    expect(means).toEqual([...means].sort((left, right) => right - left));
    expect(variance.spread).toBeCloseTo(means[0] - means[7], 10);
    expect(variance.grandMean).toBeCloseTo(mean(reviews.map((review) => review.score)), 10);
    expect(variance.icc).toBeGreaterThanOrEqual(0);
    expect(variance.icc).toBeLessThanOrEqual(1);
    for (const operator of variance.operators) {
      expect(operator.minScore).toBeLessThanOrEqual(operator.meanScore);
      expect(operator.maxScore).toBeGreaterThanOrEqual(operator.meanScore);
      expect(operator.scores).toHaveLength(6);
    }
  });

  it("recovers the latent operator ranking on average across months", () => {
    const correlations: number[] = [];
    const iccs: number[] = [];
    for (let seed = 1; seed <= 30; seed += 1) {
      const study = runQaStudy({ seed, agreementDraws: 0 });
      correlations.push(study.operators.skillRankCorrelation ?? 0);
      iccs.push(study.operators.icc);
    }
    expect(mean(correlations)).toBeGreaterThan(0.4);
    expect(mean(iccs)).toBeGreaterThan(0.08);
    const typical = runQaStudy({ seed: QA_DEFAULT_SEED, agreementDraws: 0 });
    expect(Math.abs(typical.operators.icc - mean(iccs))).toBeLessThan(0.1);
    expect(Math.abs((typical.operators.skillRankCorrelation ?? 0) - mean(correlations))).toBeLessThan(0.15);
  });
});

describe("agreement experiment", () => {
  const corpus = generateCorpus({ seed: 2 });
  const reviews = corpus.calls.map(reviewCall);
  const run = (noise = REVIEWER_NOISE_DEFAULTS, draws = 200, sampleFraction = 0.1) =>
    runAgreementExperiment(corpus.calls, reviews, { sampleFraction, noise, draws, seed: 2 });

  it("labels a 10% sample, reproducibly, with a documented noise model", () => {
    const experiment = run();
    expect(experiment.sampledCallIds).toHaveLength(5);
    expect(experiment.n).toBeGreaterThan(20);
    expect(experiment.n).toBeLessThan(45);
    expect(experiment.noise).toEqual({ missRate: 0.06, leniencyRate: 0.05 });
    expect(run()).toEqual(experiment);
    expect(experiment.observed).toBeGreaterThan(0.7);
    expect(experiment.kappa).not.toBeNull();
  });

  it("agrees perfectly with a noiseless reviewer when the lexicon covers every wording", () => {
    const covered = generateCorpus({ seed: 2, lexiconGapRate: 0 });
    const experiment = runAgreementExperiment(covered.calls, covered.calls.map(reviewCall), {
      sampleFraction: 0.1, noise: { missRate: 0, leniencyRate: 0 }, draws: 50, seed: 2
    });
    expect(experiment.observed).toBe(1);
    expect(experiment.confusion.firstOnly + experiment.confusion.secondOnly).toBe(0);
  });

  it("lowers agreement when the reviewer is noisier and shows how widely kappa varies between samples", () => {
    const calm = run({ missRate: 0.02, leniencyRate: 0.02 }, 400);
    const noisy = run({ missRate: 0.3, leniencyRate: 0.3 }, 400);
    expect(noisy.spread.median ?? 0).toBeLessThan(calm.spread.median ?? 1);
    expect(calm.spread.draws).toBe(400);
    const { p05, median, p95 } = calm.spread;
    expect(p05 !== null && median !== null && p95 !== null && p05 <= median && median <= p95).toBe(true);
    expect((p95 ?? 0) - (p05 ?? 0)).toBeGreaterThan(0.2);
  });

  it("takes at least one call and supports no random draws", () => {
    expect(run(REVIEWER_NOISE_DEFAULTS, 0, 0.001).sampledCallIds).toHaveLength(1);
    expect(run(REVIEWER_NOISE_DEFAULTS, 0).spread).toEqual({ draws: 0, undefinedDraws: 0, p05: null, median: null, p95: null });
  });
});

describe("coaching", () => {
  const passed = (item: RubricId): RubricResult => ({ item, applicable: true, passed: true, detail: "", evidence: [], missing: [], logClaim: null, logAgrees: null });
  const review = (callId: string, operatorId: string, failures: Partial<Record<RubricId, string[]>> = {}): CallReview => {
    const results = rubricIds.map((item) => (failures[item] ? { ...passed(item), passed: false, missing: failures[item] as string[] } : passed(item)));
    return {
      callId, operatorId, results, applicable: 7, passed: 7 - Object.keys(failures).length, score: 0,
      failed: rubricIds.filter((item) => failures[item]), discrepancies: 0
    };
  };
  const operatorCalls = (operatorId: string, failures: (Partial<Record<RubricId, string[]>> | undefined)[]): CallReview[] =>
    failures.map((failure, index) => review(`${operatorId}-${index}`, operatorId, failure));

  it("suggests coaching only where an operator repeats a failure", () => {
    const reviews = [
      ...operatorCalls("OP-01", [{ R1: [] }, { R1: [] }, { R1: [] }, undefined, undefined, undefined]),
      ...operatorCalls("OP-02", [{ R2: [] }, undefined, undefined, undefined, undefined, undefined])
    ];
    const suggestions = buildCoaching(reviews);
    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({ scope: "operator", operatorId: "OP-01", item: "R1", failedCallIds: ["OP-01-0", "OP-01-1", "OP-01-2"], applicableCalls: 6, failureRate: 0.5 });
    expect(suggestions[0].headline).toContain("address");
    expect(COACHING_THRESHOLDS.minFailedCalls).toBe(2);
  });

  it("names what was missing most often and caps suggestions per operator", () => {
    const reviews = operatorCalls("OP-05", [
      { R4: ["history"], R1: [], R2: [] }, { R4: ["history", "age"], R1: [], R2: [] }, { R4: ["onset"], R1: [], R2: [] }, undefined, undefined, undefined
    ]);
    const suggestions = buildCoaching(reviews);
    expect(suggestions).toHaveLength(COACHING_THRESHOLDS.maxPerOperator);
    const r4 = buildCoaching(operatorCalls("OP-06", [{ R4: ["history"] }, { R4: ["history", "age"] }, undefined, undefined, undefined, undefined]));
    expect(r4[0].mostMissing).toEqual(["history", "age"]);
  });

  it("raises a team-wide suggestion when three operators share a gap, ahead of individual ones", () => {
    const failing = [{ R1: [] }, { R1: [] }, undefined, undefined, undefined, undefined];
    const reviews = ["OP-01", "OP-02", "OP-03"].flatMap((operatorId) => operatorCalls(operatorId, failing));
    const suggestions = buildCoaching(reviews);
    expect(suggestions[0]).toMatchObject({ scope: "team", operatorId: null, item: "R1" });
    expect(suggestions[0].advice).toContain("3 operators");
    expect(suggestions.filter((entry) => entry.scope === "operator")).toHaveLength(3);
  });

  it("generates suggestions only from failed items of a generated month", () => {
    const study = runQaStudy({ seed: QA_DEFAULT_SEED, agreementDraws: 0 });
    expect(study.coaching.length).toBeGreaterThan(0);
    for (const suggestion of study.coaching) {
      expect(suggestion.failedCallIds.length).toBeGreaterThanOrEqual(COACHING_THRESHOLDS.minFailedCalls);
      for (const id of suggestion.failedCallIds) {
        expect(study.reviews.find((entry) => entry.callId === id)?.failed).toContain(suggestion.item);
      }
    }
  });
});

describe("the whole study", () => {
  it("reviews every call and computes every headline number", () => {
    const study = runQaStudy({ seed: QA_DEFAULT_SEED });
    expect(study.reviews).toHaveLength(48);
    expect(study.coverage.copilotPercent).toBe(100);
    expect(study.coverage.manualSampleCallIds).toHaveLength(1);
    expect(study.items.map((item) => item.item)).toEqual([...rubricIds]);
    expect(study.items.find((item) => item.item === "R3")?.total).toBe(study.corpus.calls.filter((call) => call.truth.R3 !== undefined).length);
    for (const value of [study.score.mean, study.triage.relevance.value, study.operators.spread, study.agreement.observed, study.truth.observed]) {
      expect(Number.isFinite(value)).toBe(true);
    }
    expect(study.triage.relevance.value).toBeGreaterThan(0.5);
    expect(study.alarm.medianSeconds).not.toBeNull();
    expect(study.discrepancies.calls).toBeGreaterThan(0);
    expect(study.options).toMatchObject({ seed: QA_DEFAULT_SEED, calls: 48, operators: 8, manualSampleRate: 0.03, agreementSampleRate: 0.1, agreementDraws: 1000 });
  });

  it("responds to the assumptions it is given", () => {
    const strict = runQaStudy({ seed: 2, lexiconGapRate: 0.2, agreementDraws: 50 });
    const lenient = runQaStudy({ seed: 2, lexiconGapRate: 0, agreementDraws: 50 });
    expect(strict.truth.observed).toBeLessThan(lenient.truth.observed);
    expect(runQaStudy({ seed: 2, manualSampleRate: 0.1, agreementDraws: 0 }).coverage.manualSampleCallIds).toHaveLength(5);
  });

  it("completes well inside the click budget", () => {
    const started = performance.now();
    runQaStudy({ seed: 11 });
    expect(performance.now() - started).toBeLessThan(1500);
  });
});
