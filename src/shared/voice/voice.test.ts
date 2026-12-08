// @vitest-environment node
import { describe, expect, it } from "vitest";
import { agreementOf } from "./agreement.js";
import { castFor, voiceById, voices } from "./catalogue.js";
import { buildSsml, chooseStyle, prosodyFor } from "./ssml.js";

describe("the SSML of a line", () => {
  it("never asks a voice for a style it does not have", () => {
    const harper = voiceById("fi-harper");
    expect(chooseStyle(harper, "caller", 0.95, "fearful")).toBeUndefined();
    expect(buildSsml({ voice: harper, role: "caller", text: "Apua!", intensity: 0.95, style: "fearful" })).not.toContain("express-as");
    expect(buildSsml({ voice: voiceById("uk-polina"), role: "caller", text: "Допоможіть!", intensity: 1, style: "shouting" })).not.toContain("express-as");
  });

  it("uses an emotional style where the voice has one, and calm customer-service delivery for an operator", () => {
    expect(buildSsml({ voice: voiceById("en-olivia"), role: "caller", text: "Please hurry!", intensity: 0.8, style: "fearful" }))
      .toContain('<mstts:express-as style="fearful">');
    expect(chooseStyle(voiceById("en-olivia"), "caller", 0.5)).toBe("fearful");
    expect(chooseStyle(voiceById("en-olivia"), "caller", 0.2)).toBeUndefined();
    expect(chooseStyle(voiceById("en-grant"), "operator", 0)).toBe("customer_call_center");
    expect(chooseStyle(voiceById("fi-grant"), "operator", 0)).toBeUndefined();
  });

  it("speaks faster and higher as the caller is more strained, and the operator at an even pace", () => {
    expect(prosodyFor("caller", 0, undefined)).toEqual({ ratePercent: 0, pitchPercent: 0 });
    expect(prosodyFor("caller", 1, undefined)).toEqual({ ratePercent: 20, pitchPercent: 10 });
    expect(prosodyFor("caller", 1, "fearful").ratePercent).toBeLessThan(10);
    expect(prosodyFor("operator", 1, undefined)).toEqual({ ratePercent: -2, pitchPercent: 0 });
    const ssml = buildSsml({ voice: voiceById("pl-harper"), role: "caller", text: "Pomocy!", intensity: 1 });
    expect(ssml).toContain('<prosody rate="+20%" pitch="+10%">');
    expect(ssml).toContain('<voice name="pl-PL-Harper:MAI-Voice-2.1">');
  });

  it("escapes the text, drops control characters and marks a language the voice does not own", () => {
    const ssml = buildSsml({ voice: voiceById("en-ethan"), role: "bystander", text: 'A < B & "C" \u0007>', textLocale: "uk-UA" });
    expect(ssml).toContain("A &lt; B &amp; &quot;C&quot; &gt;");
    expect(ssml).not.toContain("\u0007");
    expect(ssml).toContain('<lang xml:lang="uk-UA">');
    expect(buildSsml({ voice: voiceById("fi-grant"), role: "operator", text: "Hei", textLocale: "fi-FI" })).not.toContain("<lang");
  });
});

describe("the voices", () => {
  it("give each language an operator and a caller who do not sound alike, in the same locale as the voice", () => {
    for (const language of ["English", "Finnish", "Swedish", "Polish", "Ukrainian", "Russian"] as const) {
      const operator = castFor(language, "operator", "male");
      const caller = castFor(language, "caller", "female");
      expect(operator && caller && operator.name !== caller.name, language).toBe(true);
    }
    expect(Object.values(voices).every(voice => voice.name.startsWith(voice.locale))).toBe(true);
    expect(castFor("Arabic", "caller", "female")).toBeUndefined();
  });

  it("use Microsoft's MAI voices wherever the language has them and Azure neural voices for Ukrainian", () => {
    expect(castFor("Finnish", "caller", "female")?.engine).toBe("MAI-Voice-2.1");
    expect(castFor("English", "operator", "male")?.engine).toBe("MAI-Voice-2.1");
    expect(castFor("Ukrainian", "caller", "female")?.engine).toBe("neural");
  });
});

describe("how well a line was heard", () => {
  it("ignores case and punctuation and counts dropped, wrong and added words", () => {
    expect(agreementOf("Hätäkeskus, mikä on hätänä?", "hätäkeskus mikä on hätänä")).toBe(1);
    expect(agreementOf("one two three four", "one two three")).toBe(0.75);
    expect(agreementOf("one two three four", "one too three four")).toBe(0.75);
    expect(agreementOf("one two", "one two three four")).toBe(0);
    expect(agreementOf("Допоможіть, будь ласка!", "Допоможіть будь ласка")).toBe(1);
    expect(agreementOf("", "")).toBe(1);
  });
});
