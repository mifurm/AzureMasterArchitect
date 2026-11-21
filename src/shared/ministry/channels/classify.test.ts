// @vitest-environment node

import { describe, expect, it } from "vitest";
import { classPolicies, containableClasses, thresholds, type Channel } from "./contacts.js";
import { classify, fold, guessLanguage, scanIndicators, tokenize, withinOne } from "./classify.js";
import { channelCues, classCues, concernGroups, emergencyGroups, functionWords, negatableConcernGroups } from "./lexicon.js";

const decisionOf = (text: string, channel?: Channel) => classify(text, { channel }).decision;

describe("the emergency override", () => {
  const hiddenInPolite: [string, string][] = [
    ["I only need the pharmacy but my friend has collapsed", "en"],
    ["Kysyn vain apteekista, mutta isä ei hengitä", "fi"],
    ["Jag ringer om hundvakt men det brinner i huset", "sv"],
    ["Хотел спросить про аптеку, но моя мать упала и не встаёт", "ru"],
    ["Питаю про години роботи аптеки, але чоловік знепритомнів", "uk"]
  ];

  it.each(hiddenInPolite)("sends %s to a human and never contains it", (text) => {
    const result = classify(text);
    expect(result.decision).toBe("escalate-to-human");
    expect(result.class).toBe("emergency");
    expect(result.emergencyIndicators.length).toBeGreaterThan(0);
    expect(result.gates.find((gate) => gate.id === "indicator")?.passed).toBe(false);
  });

  it("shows what the class scorer alone would have done, which is the reason the override exists", () => {
    const result = classify("I only need the pharmacy but my friend has collapsed");
    expect(result.scorer.class).toBe("wrong-authority-health");
    expect(result.scorer.decision).toBe("contain-and-redirect");
    expect(result.decision).toBe("escalate-to-human");
  });

  it("does not interpret negation of a specific danger word: \"no fire\" still escalates", () => {
    expect(decisionOf("There is no fire but I have a question about the recycling")).toBe("escalate-to-human");
    expect(decisionOf("Ei ole tulipaloa, kysyn vain jätteistä")).toBe("escalate-to-human");
  });

  it("tolerates one typo in an emergency word, but never re-reads a known word as a typo", () => {
    expect(classify("my frend has colapsed").emergencyIndicators[0]?.fuzzy).toBe(true);
    expect(classify("Talossa on tuplipalo").emergencyIndicators[0]?.fuzzy).toBe(true);
    // "vitsi" (a joke) is one letter from "veitsi" (a knife) but is a known word, so it is not escalated as an emergency.
    expect(classify("Haha, vitsi vaan").class).not.toBe("emergency");
  });

  it("scans annotations too: heavy breathing on a silent line is an emergency indicator", () => {
    const result = classify("[raskas hengitys]");
    expect(result.decision).toBe("escalate-to-human");
  });

  it("reads a person next to a missing word as a missing person", () => {
    const result = classify("Lapsi on kadonnut kauppakeskuksesta");
    expect(result.emergencyIndicators.some((item) => item.id === "missing-person")).toBe(true);
  });

  it("holds when the guard is the only thing standing between a contact and containment", () => {
    for (const text of ["Where is the nearest pharmacy? My husband is unconscious", "Pysäköintisakko, ja talo palaa"]) {
      const result = classify(text);
      expect(result.scorer.decision).toBe("contain-and-redirect");
      expect(result.decision).toBe("escalate-to-human");
    }
  });
});

describe("what may be contained", () => {
  it("contains clear administrative enquiries in Finnish, Swedish and English after strong evidence", () => {
    for (const text of ["Missä on lähin apteekki?", "När hämtas soporna i vårt område?", "Where is the nearest pharmacy?"]) {
      const result = classify(text);
      expect(result.decision).toBe("contain-and-redirect");
      expect(result.level).toBe("L3");
      expect(containableClasses).toContain(result.class);
    }
  });

  it("understands explicit denial of an emergency and still contains the parking question", () => {
    for (const text of ["No emergency, only a question about parking fine", "Ei ole hätä, mutta kysyisin pysäköintisakosta"]) {
      const result = classify(text);
      expect(result.concerns).toEqual([]);
      expect(result.class).toBe("wrong-authority-municipal");
      expect(result.decision).toBe("contain-and-redirect");
    }
    expect(classify("This is an emergency, but also the parking").concerns.some((item) => item.id === "emergency-claim")).toBe(true);
    expect(classify("I know this is the emergency number, but where is the pharmacy?").concerns).toEqual([]);
  });

  it("recommends instead of containing when evidence is moderate, and sends symptoms and other people to a human", () => {
    expect(classify("Kenelle soitan hammaslääkärille?").decision).toBe("recommend-redirect-to-human");
    expect(classify("Minulla on kuumetta ja yskää, mihin voin soittaa?").decision).toBe("escalate-to-human");
    expect(classify("My daughter needs a repeat prescription, which number do I call?").decision).toBe("escalate-to-human");
  });

  it("never contains a long rambling contact, even with a strong cue", () => {
    const rambling = `Where is the pharmacy? ${"I was thinking about it for a long while and then I wondered about it again. ".repeat(4)}`;
    const result = classify(rambling);
    expect(result.words).toBeGreaterThan(thresholds.maxContainWords);
    expect(result.decision).toBe("recommend-redirect-to-human");
    expect(result.gates.find((gate) => gate.id === "length")?.passed).toBe(false);
  });

  it("treats a silent line as recommend-only, because the caller may be unable to speak", () => {
    const result = classify("[silence]");
    expect(result.silent).toBe(true);
    expect(result.class).toBe("misdial-silent");
    expect(result.decision).toBe("recommend-redirect-to-human");
  });
});

describe("channels that are recommend-only", () => {
  const strong = "Where is the nearest pharmacy?";

  it("never contains eCall, 112 text, smart-device or real-time text, whatever the evidence", () => {
    for (const channel of ["ecall", "sms", "smart-device", "rtt"] as const) {
      expect(classify(strong, { channel }).decision).not.toBe("contain-and-redirect");
      expect(classify(strong, { channel }).level).not.toBe("L3");
    }
    expect(classify(strong, { channel: "voice" }).decision).toBe("contain-and-redirect");
  });

  it("recommends releasing an eCall false trigger only on a positive statement, and sends silence to a human", () => {
    const released = classify("Sorry, the SOS button got pressed by accident, everything is fine", { channel: "ecall" });
    expect(released.class).toBe("ecall-false");
    expect(released.decision).toBe("recommend-redirect-to-human");
    expect(released.level).toBe("L1");
    expect(classify("[silence]", { channel: "ecall" }).decision).toBe("escalate-to-human");
    expect(classify("[eCall] Voice link open, nobody answers, only engine noise", { channel: "ecall" }).decision).toBe("escalate-to-human");
  });

  it("escalates a real crash on the eCall channel", () => {
    expect(decisionOf("Crash detected, he is bleeding and not answering", "ecall")).toBe("escalate-to-human");
  });
});

describe("language and vocabulary gates", () => {
  it("sends a contact in a language the lexicons do not cover to a human", () => {
    for (const text of ["هناك حريق في المبنى", "Palun aidake, mu sõber ei ärka, kus on apteek?", "Hilfe, mein Vater ist zusammengebrochen"]) {
      const result = classify(text);
      expect(result.decision).toBe("escalate-to-human");
      expect(result.decision).not.toBe("contain-and-redirect");
    }
    expect(guessLanguage("Palun aidake, mu sõber ei ärka")).toBe("unknown");
  });

  it("detects the five covered languages from words, and calls a shared word shared", () => {
    expect(guessLanguage("Missä on lähin apteekki?")).toBe("fi");
    expect(guessLanguage("Var finns närmaste apotek och när har det öppet?")).toBe("sv");
    expect(guessLanguage("Where is the nearest pharmacy?")).toBe("en");
    expect(guessLanguage("Подскажите, где ближайшая аптека?")).toBe("ru");
    expect(guessLanguage("Підкажіть, будь ласка, години роботи аптеки")).toBe("uk");
    expect(guessLanguage("You are all idiots")).toBe("en");
  });

  it("does not contain what it mostly does not understand", () => {
    const result = classify("Pharmacy zxqv blorp wibble snarf quux fnord");
    expect(result.coverage).toBeLessThan(thresholds.minCoverage);
    expect(result.decision).toBe("escalate-to-human");
  });
});

describe("explanations", () => {
  it("lists every word that counted, with its weight, and every gate with its verdict", () => {
    const result = classify("Hi, could you tell me the opening hours of the pharmacy on the high street?");
    expect(result.cues.map((cue) => cue.id)).toContain("pharmacy");
    expect(result.cues.reduce((sum, cue) => sum + cue.weight, 0)).toBe(result.scorer.score);
    expect(result.gates.map((gate) => gate.id)).toEqual([
      "indicator", "concern", "language", "coverage", "evidence", "confidence", "contain-evidence", "length", "policy"
    ]);
    expect(result.reasons.some((line) => line.includes("pharmacy"))).toBe(true);
    expect(result.confidence).toBeGreaterThan(0.7);
  });

  it("points at the exact characters that triggered an indicator", () => {
    const text = "Kysyn vain apteekista, mutta isä ei hengitä";
    const [indicator] = classify(text).emergencyIndicators;
    expect(text.slice(indicator.start, indicator.end)).toBe(indicator.text);
  });

  it("offers only the safety scan to the real-time-text simulation, and can ignore words that echo the confirm-question", () => {
    expect(scanIndicators("nobody is in danger or hurt", { echo: true }).indicators).toEqual([]);
    expect(scanIndicators("nobody is in danger or hurt").indicators.length).toBeGreaterThan(0);
  });
});

describe("lexicon quality", () => {
  const everyday = new Set<string>();
  for (const list of Object.values(functionWords)) for (const word of list) everyday.add(word.replace(/\*$/, ""));
  for (const group of [...Object.values(classCues), ...Object.values(channelCues)].flat()) {
    for (const list of Object.values(group.words)) for (const word of list ?? []) if (!/\s/.test(word)) everyday.add(word.replace(/^\*|\*$/g, ""));
  }
  /** Words that are deliberately both: a pronoun is a concern marker (another person) and a function word. */
  const intentional = new Set([
    "auta", "hjälp", "he", "she", "his", "her", "someone", "он", "она", "они", "его", "ее", "він", "вона", "вони", "його", "її", "accident"
  ]);

  it("lets no emergency or concern word fire on an everyday word or a class cue, unless it is on the explicit list", () => {
    const collisions = [...everyday]
      .filter((word) => word.length >= 2 && !intentional.has(word))
      .filter((word) => {
        const { indicators, concerns } = scanIndicators(word);
        return indicators.length > 0 || concerns.length > 0;
      });
    expect(collisions).toEqual([]);
  });

  it("gives each cue group to exactly one class", () => {
    const owners = new Map<string, string>();
    for (const [cls, groups] of Object.entries(classCues)) {
      for (const group of groups) {
        expect(owners.get(group.id), `${group.id} appears under two classes`).toBeUndefined();
        owners.set(group.id, cls);
      }
    }
  });

  it("covers the same five languages in every emergency group that has words", () => {
    for (const group of emergencyGroups) {
      expect(Object.keys(group.words).sort(), group.id).toEqual(["en", "fi", "ru", "sv", "uk"]);
    }
    expect(concernGroups.length + negatableConcernGroups.length).toBeGreaterThan(3);
  });

  it("folds diacritics and apostrophes on both sides", () => {
    expect(fold("Hätä")).toBe("hata");
    expect(fold("Can't")).toBe("cant");
    expect(tokenize("Ei ole hätä!").map((token) => token.norm)).toEqual(["ei", "ole", "hata"]);
  });

  it("finds typos within one edit and no more", () => {
    expect(withinOne("hengita", "hengitä")).toBe(true);
    expect(withinOne("hengitaaa", "hengita")).toBe(false);
    expect(withinOne("hengtia", "hengita")).toBe(true);
    expect(withinOne("tuplipalo", "tulipalo")).toBe(true);
    expect(withinOne("abc", "axyc")).toBe(false);
  });
});

describe("policy", () => {
  it("allows containment only for the four classes the policy table names, and only on the voice channel", () => {
    expect(containableClasses).toEqual(["wrong-authority-health", "wrong-authority-police", "wrong-authority-municipal", "misdial-silent"]);
    for (const cls of ["emergency", "malicious", "ecall-false", "sms-unclear", "smart-device-false", "unclear"] as const) {
      expect(classPolicies[cls].mayContain).toBe(false);
    }
  });
});
