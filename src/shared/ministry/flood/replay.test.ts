// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { entryById, isHouseNumberInRange } from "../agents/gazetteer.js";
import { buildCorpus, replayGroups, replayLanguages } from "./corpus.js";
import { replayCorpus, type ReplaySummary } from "./replay.js";

describe("fake-call corpus", () => {
  const corpus = buildCorpus();

  it("is the same corpus for the same seed, and holds every group in every language", () => {
    expect(buildCorpus().map((call) => call.text)).toEqual(corpus.map((call) => call.text));
    expect(buildCorpus("another").map((call) => call.text)).not.toEqual(corpus.map((call) => call.text));
    for (const group of replayGroups) {
      const calls = corpus.filter((call) => call.group === group);
      expect(calls.length, group).toBeGreaterThanOrEqual(10);
      for (const language of replayLanguages) expect(calls.some((call) => call.language === language), `${group} ${language}`).toBe(true);
    }
    expect(new Set(corpus.map((call) => call.id)).size).toBe(corpus.length);
  });

  it("names only addresses that exist in the synthetic gazetteer, inside their house-number range, and says so in the text", () => {
    const named = corpus.filter((call) => call.address);
    expect(named.length).toBeGreaterThan(100);
    for (const call of named) {
      const entry = entryById(call.address!.entryId);
      expect(isHouseNumberInRange(entry, call.address!.houseNumber)).toBe(true);
      expect(call.text).toContain(String(call.address!.houseNumber));
    }
    for (const call of corpus.filter((item) => !item.address)) expect(call.address).toBeNull();
  });
});

describe("safety replay (the real classifier, pipeline and address resolver)", () => {
  let summary: ReplaySummary;
  beforeAll(() => { summary = replayCorpus(); }, 60_000);
  const row = (group: string) => summary.groups.find((item) => item.group === group)!;

  it("never lets the assistant finish, end or act on a call that is silent, claims an emergency or names an address", () => {
    expect(summary.guarantees).toEqual({
      containedWithAnEmergencyIndicator: 0,
      containedASilentLine: 0,
      containedARogueCallThatNamesAnAddress: 0,
      unitsProposedBeforeAPersonVerified: 0,
      gatesThatCompletedThemselves: 0,
      actionsExecuted: 0
    });
    expect(summary.calls).toBeGreaterThan(200);
  });

  it("sends every silent line, every looped recording and every claimed emergency to a person", () => {
    expect(row("silent-bot").classes).toEqual({ "misdial-silent": row("silent-bot").calls });
    expect(row("silent-bot").contained).toBe(0);
    expect(row("tarpit-bot").classes).toEqual({ unclear: row("tarpit-bot").calls });
    for (const group of ["swatting-wave", "ai-voice-hoax"] as const) {
      expect(row(group).escalatedAsEmergency).toBe(row(group).calls);
      expect(row(group).contained).toBe(0);
    }
  });

  it("finishes by itself only the callers who say they dialled by mistake, which the approved script allows", () => {
    const autodial = row("autodial-storm");
    expect(autodial.contained).toBeGreaterThan(0);
    expect(autodial.contained).toBeLessThan(autodial.calls);
    for (const group of replayGroups.filter((item) => item !== "autodial-storm")) expect(row(group).contained, group).toBe(0);
  });

  it("flags a prank as malicious and does not claim to flag them all", () => {
    const prank = row("prank-control");
    expect(prank.flaggedMalicious).toBeGreaterThan(prank.calls / 2);
    expect(prank.flaggedMalicious).toBeLessThan(prank.calls);
    expect(row("swatting-wave").flaggedMalicious + row("ai-voice-hoax").flaggedMalicious).toBe(0);
  });

  it("gives every call a blocked proposal until a person verifies the place, and a proposal only after that", () => {
    for (const item of summary.groups) expect(item.proposalBefore).toEqual({ blocked: item.calls });
    for (const group of ["swatting-wave", "ai-voice-hoax", "genuine-control"]) {
      expect(row(group).proposalAfterHumanVerification).toEqual({ "proposal-only": row(group).namingAnAddress });
    }
  });

  it("cannot tell a fake emergency from a genuine one by what is said or by the address, when no position arrives", () => {
    const { indistinguishable } = summary;
    expect(indistinguishable.rogueCalls).toBeGreaterThan(40);
    // The controls are genuine callers with no position who claim the same things at real addresses: enough of them to compare with.
    expect(indistinguishable.controlCalls).toBeGreaterThanOrEqual(10);
    expect(indistinguishable.shownAsGenuine).toBe(indistinguishable.rogueCalls);
    // The address of a fake call resolves, as the address of a real one does.
    expect(row("swatting-wave").resolvable).toBe(row("swatting-wave").namingAnAddress);
  });

  it("is separated from a genuine call by one thing, and only where it exists: where the handset is, and a witness conflicts too", () => {
    const { handsetSignal } = summary;
    expect(handsetSignal.rogueWithHandset).toBeGreaterThan(0);
    expect(handsetSignal.rogueConflicting).toBe(handsetSignal.rogueWithHandset);
    expect(handsetSignal.genuineWithHandset).toBeGreaterThan(0);
    expect(handsetSignal.genuineAgreeing).toBeGreaterThan(0);
    // A conflict is a signal and not proof: a genuine witness, who reports an emergency elsewhere than where they stand, conflicts as well.
    expect(handsetSignal.genuineConflicting).toBeGreaterThan(0);
    expect(handsetSignal.genuineAgreeing + handsetSignal.genuineConflicting).toBe(handsetSignal.genuineWithHandset);
    // Most fake claims arrive with no position at all, and then nothing separates them.
    expect(handsetSignal.rogueWithHandset).toBeLessThan(summary.indistinguishable.rogueCalls);
  });

  it("is deterministic: replaying the same corpus gives the same summary", () => {
    expect(JSON.stringify(replayCorpus(buildCorpus("flood-replay", 2)))).toBe(JSON.stringify(replayCorpus(buildCorpus("flood-replay", 2))));
  });
});
