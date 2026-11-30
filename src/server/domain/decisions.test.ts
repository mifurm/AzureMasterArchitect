// @vitest-environment node
import { describe, expect, it } from "vitest";
import type { RecordReview } from "../../shared/types.js";
import { getScenario } from "../data/scenarios.js";
import {
  addManualTranscript, addOperatorNote, advanceSession, approveDispatch, approveRecord, confirmFact, createSession,
  rankResponseUnits, rejectDispatch, setManualMode, updateRecord, verifyLocation
} from "./simulation.js";

const scenario = getScenario("fi-chest-pain")!;
const proposed = () => scenario.steps.reduce(advanceSessionWithScenario, createSession(scenario));
const advanceSessionWithScenario = (session: ReturnType<typeof createSession>) => advanceSession(session, scenario);
const review = (session: ReturnType<typeof createSession>): RecordReview => ({
  role: "dispatcher",
  acknowledgedFields: [...session.record!.unconfirmedFields],
  note: "Remaining unknowns retained for human follow-up; synthetic review only."
});

describe("resource suitability and ranking", () => {
  it("requires and audits meaningful human justification for a recomputed eligible alternative", () => {
    const session = proposed();
    const primary = session.resources.find((unit) => unit.id === "MED-214")!;
    session.resources.push({
      ...primary, id: "MED-ALTERNATIVE", etaMinutes: primary.etaMinutes + 2,
      recommended: true, rank: 1
    });
    expect(() => approveDispatch(session, "dispatcher", "MED-ALTERNATIVE")).toThrow("meaningful override reason");
    expect(() => approveDispatch(session, "dispatcher", "MED-ALTERNATIVE", "ok")).toThrow("meaningful override reason");
    expect(() => approveDispatch(session, "dispatcher", "MED-ALTERNATIVE", "aaaaaaaaaaaaaaaa")).toThrow("meaningful override reason");
    const approved = approveDispatch(session, "supervisor", "MED-ALTERNATIVE", "  Crew access confirmed for this synthetic location.  ");
    expect(approved.dispatchApproved).toBe(true);
    expect(approved.audit.find((event) => event.evidence === "human-dispatch-override-event")).toMatchObject({
      actor: "Supervisor",
      action: "Response recommendation overridden",
      detail: expect.stringContaining("Role supervisor explicitly selected eligible alternative MED-ALTERNATIVE (rank 2) instead of recommended MED-214. Reason: Crew access confirmed for this synthetic location.")
    });
    expect(approved.resources.find((unit) => unit.id === "MED-ALTERNATIVE")).toMatchObject({ eligible: true, recommended: false, rank: 2 });
    expect(approveDispatch(session, "operator", "MED-214").audit.some((event) => event.evidence === "human-dispatch-override-event")).toBe(false);
    expect(() => approveDispatch(session, "operator", "MED-107", "Human override does not grant missing capabilities.")).toThrow("unsuitable");
  });

  it("derives eligibility independently of recommended flags and excludes MED-107", () => {
    const session = proposed();
    expect(session.requiredCapabilities).toEqual(["ALS", "cardiac monitoring"]);
    expect(session.resources.find((unit) => unit.id === "MED-107")).toMatchObject({
      eligible: false, recommended: false, exclusionReason: expect.stringContaining("cardiac monitoring")
    });
    expect(() => approveDispatch(session, "operator", "MED-107")).toThrow("unsuitable");
    expect(() => approveDispatch({ ...session, requiredCapabilities: undefined }, "operator", "MED-107")).toThrow("unsuitable");
    expect(session.resources.find((unit) => unit.id === "MED-330")).toMatchObject({
      eligible: false, exclusionReason: expect.stringContaining("not available")
    });
  });

  it("ranks eligible resources by ETA, distance, then stable ID and recalculates changes", () => {
    const unit = proposed().resources.find((item) => item.id === "MED-214")!;
    const units = [
      { ...unit, id: "C", etaMinutes: 4, distanceKm: 3 },
      { ...unit, id: "B", etaMinutes: 4, distanceKm: 1 },
      { ...unit, id: "A", etaMinutes: 4, distanceKm: 1 },
      { ...unit, id: "FAST", etaMinutes: 1, available: false, recommended: true },
      { ...unit, id: "BLS", etaMinutes: 0, capabilities: ["BLS"], recommended: true }
    ];
    const ranked = rankResponseUnits(units, ["ALS", "cardiac monitoring"]);
    expect(ranked.filter((item) => item.eligible).map((item) => [item.id, item.rank])).toEqual([
      ["A", 1], ["B", 2], ["C", 3]
    ]);
    expect(ranked.filter((item) => item.recommended).map((item) => item.id)).toEqual(["A"]);
    const changed = rankResponseUnits(units.map((item) => ({
      ...item, available: item.id !== "A",
      capabilities: item.id === "BLS" ? ["ALS", "cardiac monitoring"] : item.capabilities
    })), ["ALS", "cardiac monitoring"]);
    expect(changed[0].id).toBe("BLS");
    expect(changed[0].rank).toBe(1);
    expect(rankResponseUnits([{ ...unit, etaMinutes: NaN }], ["ALS"])[0].eligible).toBe(false);
    expect(units[0].rank).toBe(1); // Original session-derived metadata was not mutated.
  });

  it("requires explicit requirements for unknown legacy/live sessions and a single resolved location", () => {
    const session = proposed();
    expect(() => approveDispatch({ ...session, scenarioId: "unknown", requiredCapabilities: undefined }, "operator", "MED-214")).toThrow("capabilities");
    expect(() => approveDispatch({ ...session, workflowMode: "live", callClosed: true, requiredCapabilities: undefined }, "operator", "MED-214")).toThrow("capabilities");
    expect(() => approveDispatch({ ...session, locations: session.locations.map((location) => ({ ...location, verified: false })) }, "operator", "MED-214")).toThrow("location is verified");
    expect(() => approveDispatch({ ...session, locations: [...session.locations, { ...session.locations[0], id: "duplicate" }] }, "operator", "MED-214")).toThrow("location is verified");
  });
});

describe("independent record review", () => {
  it("invalidates only approved record review when new manual transcript evidence is added", () => {
    let session = updateRecord(proposed(), { summary: "Human-edited synthetic summary" }, "operator");
    session = approveDispatch(session, "dispatcher", "MED-214");
    session = approveRecord(session, review(session));
    session = setManualMode(session, true);
    const before = structuredClone(session);
    const updated = addManualTranscript(session, "Caller provided additional synthetic incident details.");
    expect(updated.record).toEqual({
      ...before.record,
      status: "draft",
      revision: (before.record!.revision ?? 0) + 1,
      reviewedBy: undefined,
      reviewedAt: undefined,
      reviewNote: undefined
    });
    expect(updated.record!.summary).toBe("Human-edited synthetic summary");
    expect(updated.record!.operatorEditedFields).toEqual(before.record!.operatorEditedFields);
    expect(updated.dispatchApproved).toBe(before.dispatchApproved);
    expect(updated.dispatchRejected).toBe(before.dispatchRejected);
    expect(updated.status).toBe(before.status);
    expect(updated.audit.slice(0, before.audit.length)).toEqual(before.audit);
    expect(updated.audit.at(-1)).toMatchObject({ actor: "Operator", evidence: "manual-fallback-entry" });
    expect(updated.transcript.slice(0, before.transcript.length)).toEqual(before.transcript);
    expect(updated.transcript.at(-1)?.original).toContain("additional synthetic incident details");
    expect(session).toEqual(before);
  });

  it("does not fabricate a record or bump an already-draft review for manual notes", () => {
    const draft = setManualMode(proposed(), true);
    expect(addManualTranscript(draft, "Additional synthetic note").record).toEqual(draft.record);
    const noRecord = { ...draft, record: undefined };
    expect(addManualTranscript(noRecord, "Additional synthetic note").record).toBeUndefined();
    const approved = approveRecord(draft, review(draft));
    expect(() => addManualTranscript(approved, " ")).toThrow("text is required");
    expect(approved.record?.status).toBe("approved");
    expect(() => addManualTranscript({ ...approved, manualMode: false }, "Not accepted")).toThrow("only in manual");
    expect(approved.record?.status).toBe("approved");
  });

  it("requires an operational reviewer and explicit acknowledgement of every unknown", () => {
    const session = proposed();
    expect(() => approveRecord(session, undefined as never)).toThrow("Explicit human");
    expect(() => approveRecord(session, { ...review(session), role: "quality" })).toThrow("requires an operator");
    expect(() => approveRecord(session, { ...review(session), acknowledgedFields: [] })).toThrow("every unconfirmed");
    expect(() => approveRecord(session, { ...review(session), note: "ok" })).toThrow("meaningful");
    expect(() => approveRecord(session, { ...review(session), note: "aaaaaaaaaaaaaaaaaaaa" })).toThrow("meaningful");
    expect(() => approveRecord({ ...session, record: undefined }, review(session))).toThrow("No incident record");
    expect(() => approveRecord({ ...session, record: { ...session.record!, summary: " " } }, review(session))).toThrow("nonempty");
    const approved = approveRecord(session, review(session));
    expect(approved.record).toMatchObject({
      status: "approved", completeness: session.record!.completeness,
      reviewedBy: "dispatcher", reviewedAt: expect.any(String),
      unconfirmedFields: session.record!.unconfirmedFields
    });
    expect(approved.dispatchApproved).toBe(false);
  });

  it("trims field edits, preserves sources and unknowns, and invalidates prior review", () => {
    const session = approveRecord(proposed(), review(proposed()));
    session.record!.fieldSources = { summary: ["fi-2"] };
    const edited = updateRecord(session, { summary: "  Human revised summary; onset unknown.  " }, "supervisor");
    expect(edited.record).toMatchObject({
      summary: "Human revised summary; onset unknown.", status: "draft", revision: 1,
      reviewedBy: undefined, reviewedAt: undefined, reviewNote: undefined,
      operatorEditedFields: ["summary"],
      unconfirmedFields: session.record!.unconfirmedFields
    });
    expect(edited.record!.fieldSources!.summary).toEqual(["fi-2", edited.audit.at(-1)!.id]);
    expect(edited.audit.at(-1)).toMatchObject({ actor: "Supervisor", detail: expect.stringContaining(session.record!.summary) });
    expect(session.record!.status).toBe("approved");
    expect(() => updateRecord(session, { summary: " " }, "operator")).toThrow("nonempty");
    expect(() => updateRecord(session, { summary: "Changed" }, "caller")).toThrow("requires an operator");
    expect(updateRecord(session, { summary: session.record!.summary }, "operator")).toBe(session);
    expect(() => updateRecord(session, { status: "approved" } as never, "operator")).toThrow("editable");
    expect(updateRecord(edited, { hazards: "Unknown hazards retained" }, "operator").record?.operatorEditedFields).toEqual(["summary", "hazards"]);
  });

  it("keeps live record approval separate from an earlier simulated response", () => {
    const session = { ...proposed(), workflowMode: "live" as const };
    const approved = approveDispatch(session, "operator", "MED-214", undefined, session.audit.at(-1)!.id);
    expect(approved).toMatchObject({ dispatchApproved: true, status: "active" });
    expect(() => approveRecord(session, review(session))).toThrow("call to be closed");
    const closed = { ...session, callClosed: true };
    expect(approveDispatch(closed, "operator", "MED-214").dispatchApproved).toBe(true);
    expect(approveRecord(closed, review(closed)).record?.status).toBe("approved");
  });

  it("requires the current evidence marker for open-call response decisions", () => {
    const session = { ...proposed(), workflowMode: "live" as const, callClosed: false };
    const marker = session.audit.at(-1)!.id;
    expect(() => approveDispatch(session, "operator", "MED-214")).toThrow("Refresh and review");
    expect(() => approveDispatch(session, "operator", "MED-214", undefined, "stale")).toThrow("Refresh and review");
    expect(() => rejectDispatch(session, "Different plan", "operator", "stale")).toThrow("Refresh and review");
    expect(rejectDispatch(session, "Different plan", "operator", marker).dispatchRejected).toBe(true);
    expect(approveDispatch(session, "operator", "MED-214", undefined, marker).dispatchApproved).toBe(true);
  });

  it("does not approve the record when dispatch is approved and attributes rejection roles", () => {
    const session = approveRecord(proposed(), review(proposed()));
    const dispatched = approveDispatch(session, "dispatcher", "MED-214");
    expect(dispatched.record).toMatchObject({ status: "draft", reviewedBy: undefined, revision: 1 });
    expect(dispatched.audit.find((event) => event.evidence === "human-approval-event")?.actor).toBe("Dispatcher");
    expect(dispatched.audit.find((event) => event.evidence === "human-approval-event")?.detail).toContain(session.locations[0].label);
    expect(() => rejectDispatch(session, "Different plan", "quality")).toThrow("requires an operator");
    expect(rejectDispatch(session, "Different plan", "supervisor").audit.at(-1)?.actor).toBe("Supervisor");
    expect(approveDispatch(proposed(), "operator", "MED-214").record?.status).toBe("draft");
  });
});

describe("explicit fact and location controls", () => {
  it("retains actual correction sources and adds an operator-linked confirmation", () => {
    const correction = getScenario("fi-correction")!;
    const session = advanceSession(createSession(correction), correction);
    expect(session.facts[0]).toMatchObject({ value: "18", status: "conflict", history: [{ value: "8", sourceLineId: "fi-correction-1", confidence: 0.92, status: "unconfirmed" }] });
    const confirmed = confirmFact(session, "apartment", " 18 ", "dispatcher");
    expect(confirmed.facts[0].history).toHaveLength(2);
    expect(confirmed.facts[0]).toMatchObject({ value: "18", status: "confirmed" });
    expect(confirmed.transcript.at(-1)?.id).toBe(confirmed.facts[0].sourceLineId);
    expect(confirmed.audit.at(-1)?.actor).toBe("Dispatcher");
    const corrected = confirmFact(confirmed, "apartment", "19", "operator");
    expect(corrected.facts[0].history).toHaveLength(3);
    expect(() => confirmFact(session, "apartment", "18", "quality")).toThrow("requires an operator");
    expect(() => confirmFact(session, "absent", "18", "operator")).toThrow("does not exist");
  });

  it("exposes low-confidence noisy facts without pretending to verify them", () => {
    const noisy = getScenario("fi-noisy-audio")!;
    const session = advanceSession(createSession(noisy), noisy);
    expect(session.facts.length).toBeGreaterThan(0);
    expect(session.facts.every((item) => item.status === "unconfirmed" && item.confidence < 0.5)).toBe(true);
    expect(session.locations.every((location) => !location.verified)).toBe(true);
    expect(session.facts.every((item) => session.transcript.some((line) => line.id === item.sourceLineId))).toBe(true);
  });

  it("resolves exactly one selected location and returns an approved record to draft", () => {
    const approved = approveRecord(proposed(), review(proposed()));
    // The candidate list is the scenario's own array, shared by every session played from it: copy it before adding to it.
    const session = { ...approved, locations: [...approved.locations, { ...approved.locations[0], id: "alternative", label: "Synthetic alternative, apartment 18" }] };
    const verified = verifyLocation(session, "alternative", "supervisor");
    expect(verified.locations.filter((location) => location.verified).map((location) => location.id)).toEqual(["alternative"]);
    expect(verified.record).toMatchObject({ location: "Synthetic alternative, apartment 18", status: "draft", reviewedBy: undefined });
    expect(verified.facts.find((item) => item.key === "location")?.history?.length).toBeGreaterThan(0);
    expect(() => verifyLocation(session, "unknown", "operator")).toThrow("does not exist");
    expect(() => verifyLocation(session, "alternative", "caller")).toThrow("requires an operator");
  });

  it("resolves only matching evidence gaps with source-preserving human assess/act/check/adjust audit", () => {
    const session = proposed();
    session.gaps = [
      { id: "fact-patient", kind: "fact", assessment: "Patient not confirmed", status: "open", sourceLineIds: ["fi-5"] },
      { id: "fact-onset", kind: "fact", assessment: "Onset needs review", status: "open", sourceLineIds: ["fi-5"] },
      { id: "location-unverified", kind: "location", assessment: "Location needs verification", status: "open", sourceLineIds: ["fi-4"] },
      { id: "resource-gap", kind: "resource", assessment: "Response review required", status: "open", sourceLineIds: [] }
    ];
    const confirmed = confirmFact(session, "patient", "One synthetic adult patient", "operator");
    expect(confirmed.gaps?.map((gap) => gap.status)).toEqual(["resolved", "open", "open", "open"]);
    expect(confirmed.gaps?.[0].sourceLineIds).toEqual(["fi-5", confirmed.facts.find((item) => item.key === "patient")!.sourceLineId]);
    const verified = verifyLocation(confirmed, session.locations[0].id, "dispatcher");
    expect(verified.gaps?.map((gap) => gap.status)).toEqual(["resolved", "open", "resolved", "open"]);
    expect(verified.gaps?.[2]).toMatchObject({ action: expect.any(String), check: expect.any(String), adjustment: expect.any(String) });
    expect(verified.audit.some((event) => event.action.includes("assess / act / check / adjust"))).toBe(true);
  });
});

describe("bounded scenario advancement", () => {
  it("blocks manual, escalated and live advancement and preserves gated states on resume", () => {
    const initial = createSession(scenario);
    for (const session of [
      setManualMode(initial, true), { ...initial, status: "escalated" as const },
      { ...initial, workflowMode: "live" as const }
    ]) expect(() => advanceSession(session, scenario)).toThrow("paused");
    for (const status of ["escalated", "awaiting-approval"] as const) {
      const paused = setManualMode({ ...initial, status }, true);
      expect(setManualMode(paused, false).status).toBe(status);
    }
  });

  it("preserves human-edited records, confirmed facts and their history across scenario steps", () => {
    let session = advanceSession(createSession(scenario), scenario);
    session = confirmFact(session, "incident", "Human-confirmed synthetic incident", "operator");
    session = { ...session, record: structuredClone(proposed().record!) };
    session = updateRecord(session, { summary: "Human-edited summary" }, "operator");
    session = approveRecord(session, review(session));
    const before = session;
    session = advanceSession(advanceSession(session, scenario), scenario);
    expect(session.record).toEqual(before.record);
    expect(session.facts.find((item) => item.key === "incident")).toEqual(before.facts.find((item) => item.key === "incident"));
  });

  it("preserves human location resolution and fact history when later scenario evidence arrives", () => {
    let session = advanceSession(createSession(scenario), scenario);
    session = {
      ...session,
      locations: [{ id: "operator-location", label: "Synthetic operator-selected address", coordinates: [60, 24], confidence: 0.9, verified: false, source: "Synthetic candidate" }]
    };
    session = verifyLocation(session, "operator-location", "operator");
    const selectedLocations = session.locations;
    session = advanceSession(session, scenario);
    expect(session.locations).toEqual(selectedLocations);
    session = confirmFact(session, "caller", "Human-confirmed synthetic caller", "operator");
    const confirmedCaller = session.facts.find((item) => item.key === "caller");
    session = advanceSession(session, scenario);
    expect(session.facts.find((item) => item.key === "caller")).toEqual(confirmedCaller);
  });
});

describe("a call that cannot go the usual way", () => {
  const played = (id: string) => {
    const target = getScenario(id)!;
    return { target, session: target.steps.reduce((current) => advanceSession(current, target), createSession(target)) };
  };

  it("keeps the record honest when the proposal is turned down, and asks for what was done instead", () => {
    const rejected = rejectDispatch(proposed(), "Caller reached the duty doctor and cancelled the request.", "operator");
    expect(rejected.record?.response).toMatch(/^Proposal rejected by human operator\./);
    expect(rejected.record?.unconfirmedFields).toContain("Response");
    expect(rejected.record?.operatorEditedFields).toContain("response");
    expect(() => approveRecord(rejected, { role: "operator", acknowledgedFields: ["Exact symptom onset time", "Scene hazards"], note: "Reviewed after the call." }))
      .toThrow("acknowledgement of every unconfirmed field");

    // Writing the response is what closes that gap; the other open items still need acknowledging.
    const written = updateRecord(rejected, { response: "Duty doctor alerted by phone at 09:12; no ambulance sent." }, "operator");
    expect(written.record?.unconfirmedFields).not.toContain("Response");
    expect(written.record?.unconfirmedFields).toEqual(["Exact symptom onset time", "Scene hazards"]);
    expect(approveRecord(written, review(written)).record?.status).toBe("approved");
  });

  it("offers a proposal once a human has settled an ambiguous address, and still waits for the decision", () => {
    const { session } = played("ru-ambiguous-location");
    expect(session.resources).toHaveLength(0);
    expect(session.warning).toMatch(/ambiguous/);

    const verified = verifyLocation(session, session.locations[0].id, "operator");
    expect(verified.warning).toBeUndefined();
    expect(verified.status).toBe("awaiting-approval");
    expect(verified.resources.find((unit) => unit.recommended)?.id).toBe("MED-214");
    expect(verified.audit.at(-1)).toMatchObject({ actor: "Safety Policy", action: "Human decision required" });
    expect(verified.dispatchApproved).toBe(false);
    expect(approveDispatch(verified, "operator", "MED-214").dispatchApproved).toBe(true);
    // Asking the caller to confirm the same address again must not release anything twice.
    expect(verifyLocation(verified, session.locations[0].id, "operator").resources).toEqual(verified.resources);
  });

  it("gives a script that never carries a record one when it ends, so the call can still be reviewed and closed", () => {
    for (const id of ["en-hidden-emergency", "fi-correction", "ru-ambiguous-location"]) {
      const { session } = played(id);
      expect(session.record, id).toMatchObject({ status: "draft", response: "No dispatch decision has been made" });
      expect(session.record?.unconfirmedFields.length, id).toBeGreaterThan(0);
      const closed = approveRecord(session, review(session));
      expect(closed.record?.status, id).toBe("approved");
    }
    // What is drafted comes from what the call established; a script that authors its own record is left alone.
    expect(played("en-hidden-emergency").session.record).toMatchObject({ classification: "Not confirmed", summary: expect.stringContaining("my friend has collapsed") });
    expect(played("fi-chest-pain").session.record?.id).toBe("INC-DRAFT-2401");
  });
});

describe("what the operator settles stops being open, and what they have not decided stays open", () => {
  const played = (id: string) => {
    const target = getScenario(id)!;
    return target.steps.reduce((current) => advanceSession(current, target), createSession(target));
  };

  it("keeps the response an open item while a proposal waits, so the incident cannot close over an undecided alert", () => {
    const waiting = proposed();
    expect(waiting.status).toBe("awaiting-approval");
    expect(waiting.record?.unconfirmedFields).toContain("Response");
    // Closing without a decision has to acknowledge it, and a review note is then required as for any open item.
    expect(() => approveRecord(waiting, { role: "operator", acknowledgedFields: ["Exact symptom onset time", "Scene hazards"], note: "Reviewed after the call." }))
      .toThrow("acknowledgement of every unconfirmed field");
    expect(approveRecord(waiting, review(waiting)).audit.at(-1)?.detail).toContain("Response");
    // Alerting is the decision, and settles it.
    const alerted = approveDispatch(waiting, "operator", "MED-214");
    expect(alerted.record?.unconfirmedFields).not.toContain("Response");
    expect(alerted.record?.unconfirmedFields).toEqual(["Exact symptom onset time", "Scene hazards"]);
  });

  it("says in the closed record that a proposal was never decided, instead of leaving it to read as pending", () => {
    const waiting = proposed();
    expect(waiting.record?.response).toBe("ALS ambulance proposed; dispatch requires operator approval");
    const closed = approveRecord(waiting, review(waiting));
    expect(closed.record?.status).toBe("approved");
    expect(closed.record?.response).toBe("ALS ambulance proposed; closed without an operator decision");
    // A decision, once taken, is what the record says, and closing it does not touch it.
    const alerted = approveDispatch(waiting, "operator", "MED-214");
    expect(approveRecord(alerted, review(alerted)).record?.response).toBe(alerted.record?.response);
  });

  it("settles the address when a person chooses it, and a fact when a person confirms it", () => {
    const ru = played("ru-ambiguous-location");
    expect(ru.record?.unconfirmedFields).toContain("Location");
    const verified = verifyLocation(ru, ru.locations[0].id, "operator");
    expect(verified.record?.unconfirmedFields).not.toContain("Location");
    // The proposal that verifying released is itself waiting for a decision.
    expect(verified.record?.unconfirmedFields).toContain("Response");

    const correction = played("fi-correction");
    expect(correction.record?.unconfirmedFields).toEqual(expect.arrayContaining(["Apartment", "Location"]));
    const confirmed = confirmFact(correction, "apartment", "18", "operator", { expectedSourceLineId: correction.facts.find((item) => item.key === "apartment")!.sourceLineId });
    expect(confirmed.record?.unconfirmedFields).not.toContain("Apartment");
    const located = verifyLocation(confirmed, confirmed.locations.find((item) => item.label.endsWith("apartment 18"))!.id, "operator");
    expect(located.record?.unconfirmedFields).not.toContain("Location");
  });

  it("lets what the operator writes settle its field, but not what the system wrote in its place", () => {
    const hidden = played("en-hidden-emergency");
    expect(hidden.record?.unconfirmedFields).toEqual(expect.arrayContaining(["Classification", "Location", "Caller", "People", "Scene hazards", "Response"]));
    const typed = updateRecord(hidden, {
      classification: "Medical / collapsed person / unresponsive",
      location: "Mannerheimintie 20, 00100 Helsinki",
      response: "Ambulance alerted by phone once the caller gave the address."
    }, "operator");
    for (const label of ["Classification", "Location", "Response"]) expect(typed.record?.unconfirmedFields).not.toContain(label);
    expect(typed.record?.unconfirmedFields).toEqual(expect.arrayContaining(["Caller", "People", "Scene hazards"]));
    // Writing the placeholder back settles nothing.
    const placeholder = updateRecord(hidden, { caller: "Not confirmed", response: "No dispatch decision has been made" }, "operator");
    expect(placeholder.record?.unconfirmedFields).toEqual(hidden.record?.unconfirmedFields);
  });

  it("does not let the address change after a unit has been alerted to it, but lets the same address be confirmed again", () => {
    const ru = played("ru-ambiguous-location");
    const verified = verifyLocation(ru, ru.locations[0].id, "operator");
    const alerted = approveDispatch(verified, "operator", "MED-214");
    expect(() => verifyLocation(alerted, ru.locations[1].id, "operator")).toThrow("already been alerted");
    expect(alerted.locations.find((item) => item.verified)?.id).toBe(ru.locations[0].id);
    expect(verifyLocation(alerted, ru.locations[0].id, "operator").locations.find((item) => item.verified)?.id).toBe(ru.locations[0].id);
    // Before the alert the operator may still change their mind.
    expect(verifyLocation(verified, ru.locations[1].id, "operator").locations.find((item) => item.verified)?.id).toBe(ru.locations[1].id);
  });

  it("drops the conflict banner once the last conflicting fact has been settled", () => {
    const correction = played("fi-correction");
    expect(correction.warning).toMatch(/Conflict retained/);
    const apartment = correction.facts.find((item) => item.key === "apartment")!;
    expect(apartment.status).toBe("conflict");
    const settled = confirmFact(correction, "apartment", "18", "operator", { expectedSourceLineId: apartment.sourceLineId });
    expect(settled.warning).toBeUndefined();
    // A banner about something else is not the conflict's to remove.
    const other = confirmFact({ ...played("en-hidden-emergency") }, "intent", "Pharmacy information", "operator");
    expect(other.warning).toMatch(/Emergency indicator/);
  });

  it("takes a note in any mode without taking anything over from the assistant", () => {
    const assisted = proposed();
    expect(assisted.manualMode).toBe(false);
    const noted = addOperatorNote(assisted, "  Phoned the duty doctor.  ");
    expect(noted.manualMode).toBe(false);
    expect(noted.status).toBe("awaiting-approval");
    expect(noted.transcript.at(-1)).toMatchObject({ speaker: "Operator", original: "[Operator note] Phoned the duty doctor." });
    expect(noted.audit.at(-1)).toMatchObject({ actor: "Operator", action: "Operator note added", detail: "Phoned the duty doctor." });
    expect(() => addOperatorNote(assisted, "   ")).toThrow("needs some text");
    expect(() => addOperatorNote(assisted, "x".repeat(501))).toThrow("at most 500");
    // A note on an approved record sends it back to be reviewed again, like any other change to the evidence.
    const closed = approveRecord(approveDispatch(assisted, "operator", "MED-214"), review(approveDispatch(assisted, "operator", "MED-214")));
    expect(addOperatorNote(closed, "Crew called back.").record?.status).toBe("draft");
  });
});
