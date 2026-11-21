// @vitest-environment node

import { describe, expect, it } from "vitest";
import { finnishChestPainScript, ukrainianCollapseScript } from "../../../shared/ministry/core/scripts.js";
import {
  checkAgainstHandset, extractCandidates, findScriptLine, geocode, haversineMeters, homonymDisplacementMeters, readEricaContext,
  transcribe, translateToFinnish, validateCandidates
} from "./models.js";

const line = (script: typeof finnishChestPainScript, id: string) => {
  const found = script.lines.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`No line ${id}`);
  return found;
};

const fiLocation = line(finnishChestPainScript, "fi-4");
const ukLocation = line(ukrainianCollapseScript, "uk-4");

describe("simulated model endpoints", () => {
  it("transcribes synthetic audio as exactly what was said and translates from the phrase table", () => {
    expect(transcribe(ukLocation.text)).toBe(ukLocation.text);
    expect(translateToFinnish(ukLocation.text, "uk")).toBe(ukLocation.translations.fi);
    expect(translateToFinnish("Hei", "fi")).toBe("Hei");
    expect(translateToFinnish("Невідома фраза", "uk")).toBeNull();
  });

  it("extracts the facts a script line carries, and none from text it does not know", () => {
    expect(extractCandidates(fiLocation.text, "ok").map((fact) => fact.kind)).toEqual(["consciousness", "location", "caller-name"]);
    expect(extractCandidates("Jokin ihan muu lause.", "ok")).toEqual([]);
    expect(findScriptLine(ukLocation.text)?.script.id).toBe("uk-collapse-helsinki");
  });

  it("hallucinates facts whose cited evidence is not in the call when told to contradict", () => {
    const candidates = extractCandidates(fiLocation.text, "contradict");
    expect(candidates.map((fact) => fact.kind)).toEqual(["consciousness", "location", "caller-name"]);
    for (const candidate of candidates) expect(fiLocation.text).not.toContain(candidate.span);
  });
});

describe("deterministic validation of model suggestions", () => {
  const validate = (text: string, mode: "ok" | "contradict", existing: { kind: "location" | "incident"; value: string }[] = []) =>
    validateCandidates({ candidates: extractCandidates(text, mode), transcript: text, turnIndex: 4, existing });

  it("accepts supported facts and carries their evidence and turn", () => {
    const { accepted, flagged } = validate(fiLocation.text, "ok");
    expect(flagged).toEqual([]);
    expect(accepted).toContainEqual({ kind: "location", value: "Mannerheimintie 20, Helsinki", evidence: "Mannerheimintie 20 Helsingissä", turnIndex: 4 });
  });

  it("flags every unsupported suggestion and accepts none of it", () => {
    const { accepted, flagged } = validate(fiLocation.text, "contradict");
    expect(accepted).toEqual([]);
    expect(flagged).toHaveLength(3);
    expect(flagged.every((fact) => fact.reason === "unsupported-evidence")).toBe(true);
    expect(flagged[0].detail).toContain("does not appear in the transcript");
  });

  it("flags a fact that contradicts what the session already holds, but not a repeat of it", () => {
    const contradicting = validate(ukLocation.text, "ok", [{ kind: "location", value: "Mannerheimintie 20, Helsinki" }]);
    expect(contradicting.accepted).toEqual([]);
    expect(contradicting.flagged).toEqual([
      expect.objectContaining({ kind: "location", reason: "contradicts-earlier-fact", detail: expect.stringContaining("Mannerheimintie 20, Helsinki") })
    ]);
    const repeated = validate(ukLocation.text, "ok", [{ kind: "location", value: "Aleksis Kiven katu 14, Helsinki" }]);
    expect(repeated.flagged).toEqual([]);
    expect(repeated.accepted).toHaveLength(1);
  });

  it("says when the value it contradicts was confirmed by the operator", () => {
    const { flagged } = validateCandidates({
      candidates: extractCandidates(ukLocation.text, "ok"), transcript: ukLocation.text, turnIndex: 1,
      existing: [{ kind: "location", value: "Mannerheimintie 22, Helsinki", status: "operator-confirmed" }]
    });
    expect(flagged[0].detail).toContain('Contradicts the operator-confirmed value "Mannerheimintie 22, Helsinki"');
  });

  it("rejects a suggestion that cites nothing", () => {
    const { flagged } = validateCandidates({
      candidates: [{ kind: "incident", value: "Fire", span: "" }], transcript: "Rintaani sattuu", turnIndex: 0, existing: []
    });
    expect(flagged[0].reason).toBe("unsupported-evidence");
  });
});

describe("geocoding and the handset-position cross-check", () => {
  it("measures great-circle distance", () => {
    const helsinki = { lat: 60.1699, lon: 24.9384 };
    const turku = { lat: 60.4518, lon: 22.2666 };
    expect(haversineMeters(helsinki, turku) / 1000).toBeGreaterThan(149);
    expect(haversineMeters(helsinki, turku) / 1000).toBeLessThan(152);
    expect(haversineMeters(helsinki, helsinki)).toBe(0);
  });

  it("resolves a script address close to, but not exactly on, the handset fix", () => {
    const point = geocode("Aleksis Kiven katu 14, Helsinki", "ok");
    const context = readEricaContext(ukLocation.text);
    expect(point).not.toBeNull();
    expect(context).not.toBeNull();
    const check = checkAgainstHandset(point!, context!);
    expect(check.distanceMeters).toBeGreaterThan(10);
    expect(check.distanceMeters).toBeLessThan(25);
    expect(check).toMatchObject({ toleranceMeters: 60, consistent: true });
  });

  it("places a hallucinated match kilometres away, where the cross-check catches it", () => {
    const wrong = geocode("Aleksis Kiven katu 14, Helsinki", "contradict");
    const context = readEricaContext(ukLocation.text)!;
    const check = checkAgainstHandset(wrong!, context);
    expect(check.distanceMeters).toBeGreaterThan(homonymDisplacementMeters - 100);
    expect(check.distanceMeters).toBeLessThan(homonymDisplacementMeters + 100);
    expect(check.consistent).toBe(false);
  });

  it("does not invent coordinates for an unknown address", () => {
    expect(geocode("Tuntematon katu 1, Helsinki", "ok")).toBeNull();
    expect(geocode("Tuntematon katu 1, Helsinki", "contradict")).toBeNull();
  });

  it("serves the handset position only once AML has arrived, and only for known calls", () => {
    expect(readEricaContext(line(finnishChestPainScript, "fi-2").text)).toBeNull();
    expect(readEricaContext(fiLocation.text)).toMatchObject({ lat: finnishChestPainScript.aml.lat, accuracyMeters: 40 });
    expect(readEricaContext("Ei tunnettu lause.")).toBeNull();
  });
});
