// @vitest-environment node

import { randomUUID } from "node:crypto";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { createSessionStore, type SessionStore } from "./data/session-store.js";

describe("integrated call and decision API", () => {
  let store: SessionStore;
  let app: ReturnType<typeof createApp>;
  beforeEach(async () => {
    store = await createSessionStore();
    app = createApp(store);
  });
  afterEach(async () => {
    await store.close();
    vi.unstubAllEnvs();
  });
  const create = async (mode: "scenario" | "live" = "scenario") => {
    const response = await request(app).post("/api/sessions")
      .send({ scenarioId: "fi-chest-pain", mode, syntheticOnly: true }).expect(201);
    return String(response.body.id);
  };
  const advance = async (id: string) => {
    for (let index = 0; index < 3; index += 1) {
      await request(app).post(`/api/sessions/${id}/advance`).expect(200);
    }
  };
  const input = (original: string) => ({
    id: randomUUID(), original, speaker: "Caller", language: "English",
    confidence: 0.96, atSeconds: 2, translationStatus: "not-required"
  });
  it("requires explicit synthetic-only consent to start a live call", async () => {
    await request(app).post("/api/sessions")
      .send({ scenarioId: "fi-chest-pain", mode: "live" }).expect(400);
  });

  it("isolates synthetic shadow capture from simulated dispatch, guidance and caller automation", async () => {
    await request(app).post("/api/sessions")
      .send({ scenarioId: "fi-chest-pain", mode: "scenario", assistanceMode: "shadow" }).expect(400);
    await request(app).post("/api/sessions")
      .send({ scenarioId: "fi-chest-pain", mode: "live", assistanceMode: "shadow" }).expect(400);
    const created = await request(app).post("/api/sessions")
      .send({ scenarioId: "fi-chest-pain", mode: "live", assistanceMode: "shadow", syntheticOnly: true }).expect(201);
    const id = created.body.id as string;
    expect(created.body).toMatchObject({ assistanceMode: "shadow", resources: [], locations: [], guidance: [] });
    const first = input("Lost property.");
    const captured = await request(app).post(`/api/sessions/${id}/transcript/live`).send(first).expect(200);
    expect(captured.body.nonUrgent).toBeUndefined();
    expect(captured.body.transcript).toHaveLength(1);
    const finding = input("Chest pain. Address is Mannerheimintie 20 Helsinki.");
    const next = await request(app).post(`/api/sessions/${id}/transcript/live`).send(finding).expect(200);
    expect(next.body.facts.some((fact: { key: string }) => fact.key === "symptoms")).toBe(true);
    expect(next.body).toMatchObject({ resources: [], locations: [], guidance: [], requiredCapabilities: [] });
    expect(next.body.protocolEvidence).toBeUndefined();
    expect(next.body.transcript.some((line: { source: string }) => line.source === "script")).toBe(false);
    await request(app).post(`/api/sessions/${id}/dispatch/approve`)
      .send({ unitId: "MED-214", role: "operator" }).expect(403);
    await request(app).post(`/api/sessions/${id}/dispatch/reject`)
      .send({ reason: "Synthetic response", role: "operator" }).expect(403);
    await request(app).post(`/api/sessions/${id}/facts/symptoms/confirm`)
      .send({ value: "Chest pain reported", role: "operator" }).expect(403);
    await request(app).post(`/api/sessions/${id}/location/verify`)
      .send({ candidateId: "candidate", role: "operator" }).expect(403);
    await request(app).patch(`/api/sessions/${id}/record`)
      .send({ changes: { summary: "Changed" }, role: "operator", expectedRevision: next.body.record.revision }).expect(403);
    await request(app).post(`/api/sessions/${id}/record/approve`)
      .send({ role: "operator", expectedRevision: next.body.record.revision, acknowledgedFields: [], note: "" }).expect(403);
    await request(app).post(`/api/sessions/${id}/fallback`).send({ action: "interpreter" }).expect(403);
    await request(app).post(`/api/sessions/${id}/manual`).send({ enabled: true }).expect(403);
    await request(app).post(`/api/sessions/${id}/transcript/manual`).send({ text: "Synthetic manual edit." }).expect(403);
    await request(app).get(`/api/sessions/${id}/fleet/MED-214/route`).expect(403);
    const closed = await request(app).post(`/api/sessions/${id}/live/close`).expect(200);
    expect(closed.body).toMatchObject({ status: "completed", callClosed: true, dispatchApproved: false });
    expect(closed.body.gaps.some((gap: { status: string }) => gap.status === "open")).toBe(false);
    await request(app).post(`/api/sessions/${id}/live/reassess`)
      .send({ role: "operator", note: "No operational response." }).expect(403);
    await expect(store.update(id, session => ({ ...session, assistanceMode: "demonstration" })))
      .rejects.toThrow("mode cannot be changed");
  });

  it("stores source-linked reviewer assessments only after shadow capture, with idempotent retries", async () => {
    const created = await request(app).post("/api/sessions")
      .send({ scenarioId: "fi-chest-pain", mode: "live", assistanceMode: "shadow", syntheticOnly: true }).expect(201);
    const id = created.body.id as string;
    const speech = input("The synthetic patient has chest pain.");
    await request(app).post(`/api/sessions/${id}/transcript/live`).send(speech).expect(200);
    const review = {
      id: randomUUID(), referenceId: "case-1:finding-1", referenceLanguage: "English",
      sourceLineId: speech.id, area: "facts", finding: "Chest pain",
      outcome: "omitted", note: "The reference finding was not present in the synthetic output.", role: "quality"
    };
    await request(app).post(`/api/sessions/${id}/shadow/reviews`).send(review).expect(400);
    await request(app).post(`/api/sessions/${id}/live/close`).expect(200);
    await request(app).post(`/api/sessions/${id}/shadow/reviews`)
      .send({ ...review, sourceLineId: "not-a-source" }).expect(400);
    const saved = await request(app).post(`/api/sessions/${id}/shadow/reviews`).send(review).expect(200);
    expect(saved.body.shadowReviews).toHaveLength(1);
    expect(saved.body.shadowReviews[0]).toMatchObject({
      sourceLineId: speech.id, area: "facts", outcome: "omitted", reviewedBy: "quality"
    });
    expect(saved.body.audit.at(-1)).toMatchObject({ action: "Synthetic shadow finding reviewed", evidence: speech.id });
    const retry = await request(app).post(`/api/sessions/${id}/shadow/reviews`).send(review).expect(200);
    expect(retry.body.shadowReviews).toHaveLength(1);
    await request(app).post(`/api/sessions/${id}/shadow/reviews`)
      .send({ ...review, outcome: "match" }).expect(409);
    await request(app).post(`/api/sessions/${id}/shadow/reviews`)
      .send({ ...review, id: randomUUID() }).expect(409);
    const corrected = await request(app).post(`/api/sessions/${id}/shadow/reviews`)
      .send({ ...review, id: randomUUID(), supersedesId: review.id, outcome: "match",
        note: "The linked synthetic output contains the finding." }).expect(200);
    expect(corrected.body.shadowReviews).toHaveLength(2);
    await request(app).post(`/api/sessions/${id}/shadow/reviews`)
      .send({ ...review, id: randomUUID(), supersedesId: review.id }).expect(409);
    const missing = await request(app).post(`/api/sessions/${id}/shadow/reviews`)
      .send({ id: randomUUID(), referenceId: "case-1:unrecognized", referenceLanguage: "Finnish",
        area: "transcript", finding: "Synthetic breathing difficulty", outcome: "omitted",
        note: "No recognized source turn was produced.", role: "quality" }).expect(200);
    expect(missing.body.shadowReviews.at(-1)).not.toHaveProperty("sourceLineId");
    await expect(store.update(id, session => ({ ...session, shadowReviews: [] })))
      .rejects.toThrow("Existing shadow reviews cannot be changed");
    const exported = await request(app).get(`/api/sessions/${id}/export`).expect(200);
    expect(exported.body.session.shadowReviews).toHaveLength(3);
  });
  it("preserves target-language provenance and rejects a stale critical-fact review", async () => {
    const id = await create("live");
    const first = { ...input("I have chest pain."), translated: "Minulla on rintakipua.",
      translationLanguage: "Finnish", translationStatus: "translated" };
    const saved = await request(app).post(`/api/sessions/${id}/transcript/live`).send(first).expect(200);
    expect(saved.body.transcript[0].translationLanguage).toBe("Finnish");
    const changed = input("No chest pain.");
    await request(app).post(`/api/sessions/${id}/transcript/live`).send(changed).expect(200);
    await request(app).post(`/api/sessions/${id}/facts/symptoms/confirm`).send({
      value: "Chest pain reported", role: "operator", assertion: "present", expectedSourceLineId: first.id
    }).expect(409);
    const reviewed = await request(app).post(`/api/sessions/${id}/facts/symptoms/confirm`).send({
      value: "Chest pain denied", role: "operator", assertion: "absent", expectedSourceLineId: changed.id
    }).expect(200);
    expect(reviewed.body.facts.find((fact: { key: string }) => fact.key === "symptoms").assertion).toBe("absent");
    expect(reviewed.body.requiredCapabilities).toEqual([]);
  });

  it("matches the 2,000-character manual-note draft bound at the API", async () => {
    const id = await create();
    await request(app).post(`/api/sessions/${id}/manual`).send({ enabled: true }).expect(200);
    await request(app).post(`/api/sessions/${id}/transcript/manual`).send({ text: "x".repeat(2001) }).expect(400);
    const saved = await request(app).post(`/api/sessions/${id}/transcript/manual`).send({ text: "x".repeat(2000) }).expect(200);
    expect(saved.body.transcript.at(-1).original).toContain("x".repeat(2000));
  });

  it("persists human fallback when an exact intent follows earlier unclassified call content", async () => {
    const id = await create("live");
    await request(app).post(`/api/sessions/${id}/transcript/live`).send(input("I swallowed some tablets.")).expect(200);
    await request(app).post(`/api/sessions/${id}/transcript/live`).send(input("Lost property.")).expect(200);
    const saved = await request(app).get(`/api/sessions/${id}`).expect(200);
    expect(saved.body).toMatchObject({ status: "manual", manualMode: true });
    expect(saved.body.nonUrgent).toBeUndefined();
    expect(saved.body.audit.at(-1).action).toBe("Non-urgent entry blocked");
    expect(saved.body.transcript).toHaveLength(2);
  });

  it("does not persist a safe non-urgent disposition after a translated acknowledgement contradicts its source", async () => {
    const id = await create("live");
    await request(app).post(`/api/sessions/${id}/transcript/live`).send(input("Lost property.")).expect(200);
    await request(app).post(`/api/sessions/${id}/transcript/live`).send({
      ...input("I need help."), translated: "Kiitos.", translationLanguage: "Finnish", translationStatus: "translated"
    }).expect(200);
    const saved = await request(app).get(`/api/sessions/${id}`).expect(200);
    expect(saved.body.nonUrgent.state).toBe("escalated");
    expect(saved.body.manualMode).toBe(true);
    expect(saved.body.record.classification).toBe("Unclassified incident — operator review required");
    expect(saved.body.gaps).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "fact:incident", status: "open" }),
      expect.objectContaining({ id: "location", status: "open" })
    ]));
  });

  it("closes with an explicit manual gap rather than claiming incomplete audio was saved", async () => {
    vi.stubEnv("ENABLE_SYNTHETIC_RECORDING", "true");
    const id = await create("live");
    await request(app).post(`/api/sessions/${id}/recordings`)
      .send({ contentType: "audio/webm", syntheticOnly: true }).expect(201);
    const closed = await request(app).post(`/api/sessions/${id}/live/close`).expect(200);
    expect(closed.body.manualMode).toBe(true);
    expect(closed.body.warning).toContain("incomplete synthetic recording");
    expect(closed.body.gaps.find((gap: { id: string }) => gap.id === "provider").status).toBe("open");
  });

  it("rejects the unsuitable available unit and keeps record approval independent", async () => {
    const id = await create();
    await advance(id);
    await request(app).post(`/api/sessions/${id}/dispatch/approve`)
      .send({ unitId: "MED-107", role: "operator" }).expect(400);
    const approved = await request(app).post(`/api/sessions/${id}/dispatch/approve`)
      .send({ unitId: "MED-214", role: "operator" }).expect(200);
    expect(approved.body.record.status).toBe("draft");
    expect(approved.body.audit.some((event: { evidence?: string }) => event.evidence === "record-approval-event")).toBe(false);
  });

  it("edits and explicitly reviews the current record revision without losing source history", async () => {
    const id = await create();
    await advance(id);
    const before = await request(app).get(`/api/sessions/${id}`).expect(200);
    const edited = await request(app).patch(`/api/sessions/${id}/record`)
      .send({ role: "operator", expectedRevision: before.body.record.revision ?? 0, changes: { summary: "Operator corrected the synthetic incident summary." } }).expect(200);
    await request(app).post(`/api/sessions/${id}/record/approve`)
      .send({ role: "operator", expectedRevision: edited.body.record.revision ?? 0, acknowledgedFields: [], note: "" }).expect(400);
    const reviewed = await request(app).post(`/api/sessions/${id}/record/approve`)
      .send({
        role: "operator", expectedRevision: edited.body.record.revision ?? 0,
        acknowledgedFields: edited.body.record.unconfirmedFields,
        note: "All residual synthetic uncertainties have been reviewed and remain explicitly unknown."
      }).expect(200);
    expect(reviewed.body.record.status).toBe("approved");
    expect(reviewed.body.record.reviewedBy).toBe("operator");
    const exported = await request(app).get(`/api/sessions/${id}/export`).expect(200);
    expect(exported.body.revisions.some((revision: { record?: { summary: string } }) =>
      revision.record?.summary === before.body.record.summary)).toBe(true);
  });

  it("rejects stale edits and stale record approvals rather than overwriting a new draft", async () => {
    const id = await create();
    await advance(id);
    const before = await request(app).get(`/api/sessions/${id}`).expect(200);
    const revision = before.body.record.revision ?? 0;
    await request(app).patch(`/api/sessions/${id}/record`)
      .send({ role: "operator", expectedRevision: revision, changes: { summary: "First correction." } }).expect(200);
    await request(app).patch(`/api/sessions/${id}/record`)
      .send({ role: "operator", expectedRevision: revision, changes: { summary: "Stale correction." } }).expect(409);
    await request(app).post(`/api/sessions/${id}/record/approve`)
      .send({ role: "operator", expectedRevision: revision, acknowledgedFields: [], note: "" }).expect(409);
  });

  it("audits a human rejection and requires an operational reviewer", async () => {
    const id = await create();
    await advance(id);
    await request(app).post(`/api/sessions/${id}/dispatch/reject`)
      .send({ role: "quality", reason: "Not an operational decision-maker." }).expect(403);
    const rejected = await request(app).post(`/api/sessions/${id}/dispatch/reject`)
      .send({ role: "dispatcher", reason: "An alternative response plan is needed." }).expect(200);
    expect(rejected.body.manualMode).toBe(true);
    expect(rejected.body.audit.at(-1).actor).toBe("Dispatcher");
  });

  it("persists ordered live turns, deduplicates retries and rejects fixture advancement", async () => {
    const id = await create("live");
    await request(app).post(`/api/sessions/${id}/advance`).expect(400);
    const first = input("My name is Elina. I have chest pain.");
    await request(app).post(`/api/sessions/${id}/transcript/live`).send(first).expect(200);
    await request(app).post(`/api/sessions/${id}/transcript/live`).send(first).expect(200);
    const second = input("Address is Mannerheimintie 20 Helsinki.");
    const response = await request(app).post(`/api/sessions/${id}/transcript/live`).send(second).expect(200);
    expect(response.body.transcript.map((line: { id: string }) => line.id)).toEqual([first.id, second.id]);
    expect(response.body.record.fieldSources.summary).toEqual([first.id, second.id]);
    expect(response.body.resources.find((unit: { id: string }) => unit.id === "MED-107").eligible).toBe(false);
    await request(app).post(`/api/sessions/${id}/transcript/live`)
      .send({ ...first, original: "Changed evidence" }).expect(409);
  });

  it("wires live source confirmation and location verification before an explicit human decision", async () => {
    const id = await create("live");
    const turn = await request(app).post(`/api/sessions/${id}/transcript/live`)
      .send(input("Chest pain. Address is Mannerheimintie 20 Helsinki.")).expect(200);
    await request(app).post(`/api/sessions/${id}/facts/symptoms/confirm`)
      .send({ value: "Chest pain reported", role: "operator" }).expect(200);
    await request(app).post(`/api/sessions/${id}/location/verify`)
      .send({ candidateId: turn.body.locations[0].id, role: "operator" }).expect(200);
    const closed = await request(app).post(`/api/sessions/${id}/live/close`).expect(200);
    expect(closed.body.callClosed).toBe(true);
    expect(closed.body.dispatchApproved).toBe(false);
    await request(app).post(`/api/sessions/${id}/dispatch/approve`)
      .send({ unitId: "MED-214", role: "operator" }).expect(200);
    await request(app).post(`/api/sessions/${id}/transcript/live`).send(input("Late speech.")).expect(400);
  });

  it("allows an early simulated decision, retains later evidence, and requires a current human review", async () => {
    const id = await create("live");
    const first = input("Chest pain. Address is Mannerheimintie 20 Helsinki.");
    const turn = await request(app).post(`/api/sessions/${id}/transcript/live`).send(first).expect(200);
    await request(app).post(`/api/sessions/${id}/dispatch/approve`)
      .send({ unitId: "MED-214", role: "operator" }).expect(400);
    await request(app).post(`/api/sessions/${id}/facts/symptoms/confirm`)
      .send({ value: "Chest pain reported", role: "operator" }).expect(200);
    await request(app).post(`/api/sessions/${id}/dispatch/approve`)
      .send({ unitId: "MED-214", role: "operator" }).expect(400);
    const verified = await request(app).post(`/api/sessions/${id}/location/verify`)
      .send({ candidateId: turn.body.locations[0].id, role: "operator" }).expect(200);
    const staleAuditId = verified.body.audit.at(-1).id;
    const changed = await request(app).post(`/api/sessions/${id}/transcript/live`)
      .send(input("Synthetic status remains unchanged.")).expect(200);
    await request(app).post(`/api/sessions/${id}/dispatch/approve`)
      .send({ unitId: "MED-214", role: "operator" }).expect(409);
    await request(app).post(`/api/sessions/${id}/dispatch/approve`)
      .send({ unitId: "MED-214", role: "operator", expectedAuditId: staleAuditId }).expect(409);
    await request(app).post(`/api/sessions/${id}/dispatch/reject`)
      .send({ reason: "Synthetic alternative plan.", role: "operator", expectedAuditId: staleAuditId }).expect(409);
    const approved = await request(app).post(`/api/sessions/${id}/dispatch/approve`)
      .send({ unitId: "MED-214", role: "operator", expectedAuditId: changed.body.audit.at(-1).id }).expect(200);
    expect(approved.body).toMatchObject({ callClosed: false, dispatchApproved: true, status: "active" });
    expect(approved.body.record.status).toBe("draft");
    await request(app).post(`/api/sessions/${id}/dispatch/approve`)
      .send({ unitId: "MED-214", role: "operator" }).expect(400);

    const update = input("The synthetic patient is now unconscious.");
    const continued = await request(app).post(`/api/sessions/${id}/transcript/live`).send(update).expect(200);
    expect(continued.body.transcript.at(-1).id).toBe(update.id);
    expect(continued.body.record.response).toContain("MED-214");
    expect(continued.body.gaps).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "dispatch:review", status: "open", sourceLineIds: [update.id] })
    ]));
    const later = input("Another synthetic update.");
    await request(app).post(`/api/sessions/${id}/transcript/live`).send(later).expect(200);
    await request(app).post(`/api/sessions/${id}/dispatch/review-updates`)
      .send({ role: "operator", note: "Reviewed response.", expectedSourceLineId: update.id }).expect(409);
    await request(app).post(`/api/sessions/${id}/dispatch/review-updates`)
      .send({ role: "quality", note: "Reviewed response.", expectedSourceLineId: later.id }).expect(403);
    const responseReview = { role: "operator", note: "Reviewed the synthetic response against both updates.", expectedSourceLineId: later.id };
    const reviewed = await request(app).post(`/api/sessions/${id}/dispatch/review-updates`)
      .send(responseReview).expect(200);
    expect(reviewed.body.gaps.find((gap: { id: string }) => gap.id === "dispatch:review")).toMatchObject({
      status: "resolved", sourceLineIds: [update.id, later.id]
    });
    const retry = await request(app).post(`/api/sessions/${id}/dispatch/review-updates`)
      .send(responseReview).expect(200);
    expect(retry.body.audit).toHaveLength(reviewed.body.audit.length);
    await request(app).post(`/api/sessions/${id}/dispatch/review-updates`)
      .send({ ...responseReview, note: "A different review." }).expect(409);
    const edited = await request(app).patch(`/api/sessions/${id}/record`).send({
      role: "operator", expectedRevision: reviewed.body.record.revision,
      changes: { summary: "Human-updated synthetic summary." }
    }).expect(200);
    const editEvent = edited.body.audit.findLast((event: { action: string }) => event.action === "Incident record field updated");
    expect(edited.body.gaps.find((gap: { id: string }) => gap.id === "dispatch:review")).toMatchObject({
      status: "open", sourceLineIds: [editEvent.id]
    });
    await request(app).post(`/api/sessions/${id}/dispatch/review-updates`)
      .send({ role: "operator", note: "The earlier review is stale.", expectedSourceLineId: later.id }).expect(409);
    await request(app).post(`/api/sessions/${id}/dispatch/review-updates`)
      .send({ role: "operator", note: "Reviewed the edited synthetic record.", expectedSourceLineId: editEvent.id }).expect(200);
    const closed = await request(app).post(`/api/sessions/${id}/live/close`).expect(200);
    expect(closed.body).toMatchObject({ callClosed: true, dispatchApproved: true, status: "manual" });
    expect(closed.body.gaps.find((gap: { id: string }) => gap.id === "fact:condition").status).toBe("open");
    await request(app).post(`/api/sessions/${id}/transcript/live`).send(input("Late speech.")).expect(400);
  });

  it("records provider failure after an early simulated decision without erasing that decision", async () => {
    const id = await create("live");
    const turn = await request(app).post(`/api/sessions/${id}/transcript/live`)
      .send(input("Chest pain. Address is Mannerheimintie 20 Helsinki.")).expect(200);
    await request(app).post(`/api/sessions/${id}/facts/symptoms/confirm`)
      .send({ value: "Chest pain reported", role: "operator" }).expect(200);
    const verified = await request(app).post(`/api/sessions/${id}/location/verify`)
      .send({ candidateId: turn.body.locations[0].id, role: "operator" }).expect(200);
    await request(app).post(`/api/sessions/${id}/dispatch/approve`)
      .send({ unitId: "MED-214", role: "operator", expectedAuditId: verified.body.audit.at(-1).id }).expect(200);
    const failed = await request(app).post(`/api/sessions/${id}/live/failure`)
      .send({ reason: "Synthetic speech provider unavailable." }).expect(200);
    expect(failed.body).toMatchObject({ dispatchApproved: true, manualMode: true, callClosed: false });
    expect(failed.body.gaps).toEqual(expect.arrayContaining([
      expect.objectContaining({ id: "provider", status: "open" })
    ]));
    const closed = await request(app).post(`/api/sessions/${id}/live/close`).expect(200);
    expect(closed.body).toMatchObject({ dispatchApproved: true, status: "manual", callClosed: true });
  });

  it("gates optional recording and exports/downloads source-linked synthetic bytes", async () => {
    const id = await create("live");
    await request(app).post(`/api/sessions/${id}/recordings`)
      .send({ contentType: "audio/webm", syntheticOnly: true }).expect(503);
    vi.stubEnv("ENABLE_SYNTHETIC_RECORDING", "true");
    await request(app).post(`/api/sessions/${id}/recordings`)
      .send({ contentType: "audio/webm", syntheticOnly: false }).expect(400);
    const recording = await request(app).post(`/api/sessions/${id}/recordings`)
      .send({ contentType: "audio/webm", syntheticOnly: true }).expect(201);
    const recordingId = String(recording.body.id);
    await request(app).put(`/api/sessions/${id}/recordings/${recordingId}/chunks/0`)
      .set("Content-Type", "application/octet-stream").send(Buffer.from([1, 2, 3])).expect(200);
    const linked = await request(app).post(`/api/sessions/${id}/transcript/live`)
      .send({ ...input("A synthetic recorded statement."), recordingId }).expect(200);
    expect(linked.body.transcript[0].recordingId).toBe(recordingId);
    await request(app).post(`/api/sessions/${id}/recordings/${recordingId}/complete`).expect(200);
    const exported = await request(app).get(`/api/sessions/${id}/export`).expect(200);
    expect(exported.body.recordings[0]).toMatchObject({ id: recordingId, byteLength: 3, status: "completed" });
    const audio = await request(app).get(`/api/sessions/${id}/recordings/${recordingId}/audio`).expect(200);
    expect(audio.headers["cache-control"]).toBe("no-store");
    expect(audio.headers["content-type"]).toContain("audio/webm");
    expect(audio.body).toEqual(Buffer.from([1, 2, 3]));
  });

  it("does not permit cross-call recording links", async () => {
    vi.stubEnv("ENABLE_SYNTHETIC_RECORDING", "true");
    const first = await create("live");
    const second = await create("live");
    const recording = await request(app).post(`/api/sessions/${first}/recordings`)
      .send({ contentType: "audio/webm", syntheticOnly: true }).expect(201);
    await request(app).post(`/api/sessions/${second}/transcript/live`)
      .send({ ...input("Synthetic statement."), recordingId: recording.body.id }).expect(404);
  });

  it("accepts an exact 1 MiB audio chunk and explicitly rejects a larger payload", async () => {
    vi.stubEnv("ENABLE_SYNTHETIC_RECORDING", "true");
    const id = await create("live");
    const recording = await request(app).post(`/api/sessions/${id}/recordings`)
      .send({ contentType: "audio/webm", syntheticOnly: true }).expect(201);
    const url = `/api/sessions/${id}/recordings/${recording.body.id}/chunks/0`;
    await request(app).put(url).set("Content-Type", "application/octet-stream")
      .send(Buffer.alloc(1_048_577)).expect(413);
    await request(app).put(url).set("Content-Type", "application/octet-stream")
      .send(Buffer.alloc(1_048_576)).expect(200);
    const list = await request(app).get(`/api/sessions/${id}/recordings`).expect(200);
    expect(list.body[0].byteLength).toBe(1_048_576);
  });

  it("records actual roundtrip samples idempotently and exposes server processing measurements", async () => {
    const id = await create("live");
    const turn = input("My name is Elina.");
    await request(app).post(`/api/sessions/${id}/transcript/live`).send(turn).expect(200);
    await request(app).post(`/api/sessions/${id}/latency`).send({ id: turn.id, durationMs: 23.5 }).expect(200);
    const repeated = await request(app).post(`/api/sessions/${id}/latency`).send({ id: turn.id, durationMs: 23.5 }).expect(200);
    expect(repeated.body.latency.filter((sample: { stage: string }) => sample.stage === "transcript-roundtrip")).toHaveLength(1);
    expect(repeated.body.latency.find((sample: { stage: string }) => sample.stage === "transcript-processing").durationMs).toBeGreaterThanOrEqual(0);
  });
});
