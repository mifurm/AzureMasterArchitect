// @vitest-environment node
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { scenarios } from "../../../server/data/scenarios.js";
import { beginLiveCall, closeLiveCall, ingestLiveTurn } from "../../../server/domain/live-call.js";
import { addOperatorNote, advanceSession, approveDispatch, approveRecord, confirmFact, createSession, rejectDispatch, setManualMode } from "../../../server/domain/simulation.js";
import type { LiveTranscriptInput, SimulationSession } from "../../types.js";
import { agentForActor, authorityLevel, cityAgents } from "./agents.js";
import { beatsBetween, describeBeat } from "./beats.js";
import { flowOf, observeSession } from "./observe.js";

const scenario = (id: string) => {
  const found = scenarios.find((item) => item.id === id);
  if (!found) throw new Error(`Missing scenario ${id}`);
  return found;
};

/** Every snapshot of a scenario as the API would hand it out: created, then one per advance, until the call stops moving. */
const play = (id: string): SimulationSession[] => {
  const definition = scenario(id);
  const snapshots = [createSession(definition)];
  while (snapshots.length <= definition.steps.length && !["awaiting-approval", "completed", "escalated", "manual"].includes(snapshots.at(-1)!.status)) {
    snapshots.push(advanceSession(snapshots.at(-1)!, definition));
  }
  return snapshots;
};

describe("the five agents of scope.md", () => {
  it("are exactly Call Assist, Triage Guidance, Non-Urgent Contact, Dispatch Proposal and Incident Record, with the scope's levels", () => {
    expect(cityAgents.map((agent) => [agent.actor, agent.ceiling])).toEqual([
      ["Call Assist Agent", "L1"],
      ["Triage Guidance Agent", "L2"],
      ["Non-Urgent Contact Agent", "L3"],
      ["Dispatch Proposal Agent", "L1"],
      ["Incident Record Agent", "L2"]
    ]);
    expect(cityAgents.filter((agent) => agent.approximate).map((agent) => agent.id)).toEqual(["triage"]);
  });

  it("keep the location check inside Call Assist while it stays visible under its own audit actor", () => {
    expect(agentForActor("Location Verification Agent")?.id).toBe("assist");
    expect(agentForActor("Safety Policy")).toBeUndefined();
    expect(agentForActor("Operator")).toBeUndefined();
  });

  it("need L3 only to act alone: no recommendation, assist or draft can reach it", () => {
    expect(authorityLevel).toEqual({ assist: "L1", recommend: "L1", draft: "L2", act: "L3" });
  });
});

describe("observing the emergency call (Finnish chest pain)", () => {
  const snapshots = play("fi-chest-pain");
  const [created, arrival, location, proposed] = snapshots;

  it("starts with every agent standing by and nobody deciding", () => {
    const view = observeSession(created);
    expect(view.flow).toBe("unknown");
    expect(Object.values(view.agents).every((agent) => agent.phase === "standing-by" && agent.outputs === 0)).toBe(true);
    expect(view.gate).toBe("idle");
    expect(view.operator).toBe("standing-by");
  });

  it("marks the non-urgent agent as not needed once the call is known to be an emergency", () => {
    const view = observeSession(arrival);
    expect(view.flow).toBe("emergency");
    expect(view.agents.nonurgent.phase).toBe("not-needed");
    expect(view.agents.assist).toMatchObject({ phase: "working", counts: { lines: 2, facts: 2 } });
    expect(view.agents.triage.last).toMatchObject({ kind: "question" });
    expect(view.gate).toBe("idle");
    expect(view.operator).toBe("listening");
  });

  it("holds the dispatch barrier closed and waits for a person once units are proposed", () => {
    expect(observeSession(location).gate).toBe("idle");
    const view = observeSession(proposed);
    expect(view.gate).toBe("waiting");
    expect(view.agents.dispatch).toMatchObject({ phase: "waiting-for-human", awaits: "approval", counts: { units: 3, eligible: 1 } });
    expect(view.agents.dispatch.acts).toBe(0);
    expect(view.agents.record).toMatchObject({ phase: "waiting-for-human", awaits: "review", counts: { drafts: 1 } });
    expect(view.operator).toBe("deciding");
    // The policy engine's "human decision required" is the gate working, not a handover: nobody has taken the call over.
    expect(proposed.audit.some((event) => event.actor === "Safety Policy" && event.evidence === "POL-DISPATCH-001")).toBe(true);
    expect(view.handover).toBeUndefined();
  });

  it("opens the barrier only after the recorded human approval, and names the approved unit", () => {
    const approved = approveDispatch(proposed, "operator", "MED-214");
    const view = observeSession(approved);
    expect(view.gate).toBe("open");
    expect(view.approvedUnit).toBe("MED-214");
    // The dispatch is decided; what is left for the person is to review the record the agent drafted.
    expect(view.operator).toBe("deciding");
    expect(view.decisions.map((event) => event.action)).toContain("Simulated dispatch approved");
    for (const snapshot of snapshots.slice(0, -1)) expect(observeSession(snapshot).gate).not.toBe("open");
  });

  it("never lets an agent write the approval: no audit event of a human decision comes from an agent actor", () => {
    const approved = approveDispatch(proposed, "operator", "MED-214");
    for (const event of approved.audit.filter((item) => item.evidence === "human-approval-event")) {
      expect(agentForActor(event.actor)).toBeUndefined();
    }
  });

  it("shows the record as accepted only after a person accepted it", () => {
    const approved = approveDispatch(proposed, "operator", "MED-214");
    expect(observeSession(approved).record).toBe("draft");
    const closed = approveRecord(approved, { role: "operator", acknowledgedFields: approved.record!.unconfirmedFields, note: "Reviewed against the call.", expectedRevision: approved.record!.revision });
    const view = observeSession(closed);
    expect(view.record).toBe("accepted");
    expect(view.agents.record.phase).toBe("finished");
    expect(view.operator).toBe("decided");
  });
});

describe("a person who says no, or switches the assistance off, has not escalated the call", () => {
  const snapshots = play("fi-chest-pain");
  const proposed = snapshots.at(-1)!;
  const reason = "The unit is needed for an earlier incident.";

  it("tells the rejection apart from an escalation: nothing stopped, nothing was sent, and the record still waits for review", () => {
    const rejected = rejectDispatch(proposed, reason, "operator");
    const view = observeSession(rejected);
    expect(view.handover).toMatchObject({ kind: "rejected", event: { actor: "Operator", action: "Dispatch proposal rejected", detail: reason, evidence: "human-rejection-event" } });
    expect(view.gate).toBe("rejected");
    expect(view.approvedUnit).toBeUndefined();
    expect(view.agents.dispatch).toMatchObject({ phase: "finished", last: { kind: "rejected", text: reason } });
    // The person has not taken the call over because something failed: there is still a record to review, and that is theirs to do.
    expect(view.operator).toBe("deciding");
    expect(view.agents.record).toMatchObject({ phase: "waiting-for-human", awaits: "review" });
    expect(view.agents.assist.phase).toBe("paused");
  });

  it("carries the rejection to the stage as the person's own stamp, never as an alert", () => {
    const beats = beatsBetween(proposed, rejectDispatch(proposed, reason, "operator"));
    expect(beats.find((beat) => beat.id === "rejected")).toMatchObject({ kind: "stamp", tone: "human", from: "operator", to: "dispatch", label: "Rejected by a person" });
    expect(beats.some((beat) => beat.kind === "alert")).toBe(false);
  });

  it("is decided once the record is accepted, and the manual mode that the rejection started is still shown", () => {
    const rejected = rejectDispatch(proposed, reason, "operator");
    const accepted = approveRecord(rejected, { role: "operator", acknowledgedFields: rejected.record!.unconfirmedFields, note: "Reviewed against the call.", expectedRevision: rejected.record!.revision });
    const view = observeSession(accepted);
    expect(view.record).toBe("accepted");
    expect(view.operator).toBe("decided");
    expect(view.handover?.kind).toBe("rejected");
  });

  it("shows manual mode that a person switched on as its own cause, in the product's words, and nothing once it is switched off", () => {
    const manual = setManualMode(snapshots[1], true);
    const view = observeSession(manual);
    expect(view.operator).toBe("took-over");
    expect(view.handover).toMatchObject({ kind: "manual", event: { actor: "Operator", action: "Manual mode enabled", evidence: "POL-FALLBACK-007" } });
    expect(view.agents.assist.phase).toBe("paused");
    expect(observeSession(setManualMode(manual, false)).handover).toBeUndefined();
  });

  it("keeps the proposal waiting for the person when manual mode is switched on, but reads the gate as manual", () => {
    const manual = setManualMode(proposed, true);
    const view = observeSession(manual);
    expect(view.gate).toBe("manual");
    expect(view.agents.dispatch.phase).toBe("paused");
    expect(view.handover?.kind).toBe("manual");
  });
});

describe("observing the contained non-urgent call (lost property)", () => {
  const snapshots = play("en-non-urgent");

  it("lets the non-urgent agent act on its own, with nobody in the call and no dispatch involved; only the record it drafted waits for a person", () => {
    const view = observeSession(snapshots.at(-1)!);
    expect(view.flow).toBe("non-urgent");
    expect(view.agents.nonurgent).toMatchObject({ phase: "finished", acts: 2 });
    expect(view.agents.assist).toMatchObject({ phase: "not-needed", outputs: 0 });
    expect(view.agents.triage.phase).toBe("not-needed");
    expect(view.agents.dispatch.phase).toBe("not-needed");
    expect(view.gate).toBe("idle");
    expect(view.decisions).toHaveLength(0);
    // Nobody is asked during the contact, and nobody is asked about a dispatch. The draft is the one thing left for a person.
    for (const snapshot of snapshots.slice(0, -1)) expect(observeSession(snapshot).operator).not.toBe("deciding");
    expect(view.operator).toBe("deciding");
    expect(view.agents.record).toMatchObject({ phase: "waiting-for-human", awaits: "review" });

    // Once a person has accepted the record there is nothing left for anyone: the operator is free again.
    const final = snapshots.at(-1)!;
    const accepted = approveRecord(final, { role: "operator", acknowledgedFields: final.record!.unconfirmedFields, note: "Reviewed against the call.", expectedRevision: final.record!.revision });
    expect(observeSession(accepted)).toMatchObject({ operator: "standing-by", record: "accepted" });
  });

  it("keeps what the non-urgent agent understood with it: only the record draft is delivered to the operator, for later review", () => {
    const beats = snapshots.slice(1).flatMap((snapshot, index) => beatsBetween(snapshots[index], snapshot));
    expect(beats.filter((beat) => beat.to === "operator" && beat.kind !== "ruling").map((beat) => beat.kind)).toEqual(["draft"]);
    expect(beats.find((beat) => beat.label.startsWith("Request:"))).toMatchObject({ kind: "note", from: "nonurgent", to: "nonurgent" });
  });

  it("still drafts a record for a person to review later", () => {
    const view = observeSession(snapshots.at(-1)!);
    expect(view.agents.record).toMatchObject({ phase: "waiting-for-human", awaits: "review" });
  });

  it("sends the caller's voice to the non-urgent agent, not to Call Assist", () => {
    const beats = beatsBetween(snapshots[1], snapshots[2]);
    expect(beats.filter((beat) => beat.kind === "voice").every((beat) => beat.to === "nonurgent")).toBe(true);
    expect(beats.some((beat) => beat.kind === "script" && beat.from === "nonurgent" && beat.to === "caller")).toBe(true);
    expect(beats.some((beat) => beat.kind === "words")).toBe(false);
  });
});

describe("observing the non-urgent call that hides an emergency (pharmacy, a friend has collapsed)", () => {
  const snapshots = play("en-hidden-emergency");
  const final = snapshots.at(-1)!;

  it("stops the non-urgent agent and hands the call to the operator", () => {
    const view = observeSession(final);
    expect(flowOf(final)).toBe("non-urgent");
    expect(view.agents.nonurgent.phase).toBe("handed-over");
    expect(view.agents.nonurgent.last).toMatchObject({ kind: "stopped", text: "Automation stopped" });
    expect(view.operator).toBe("took-over");
    expect(view.handover).toMatchObject({ kind: "escalated", event: { actor: "Safety Policy", action: "Immediate escalation", level: "blocked", evidence: "POL-ESCALATE-002" } });
  });

  it("animates the stop as an alert from the non-urgent agent to the operator and a red ruling", () => {
    const beats = beatsBetween(snapshots[0], final);
    expect(beats.find((beat) => beat.kind === "alert")).toMatchObject({ from: "nonurgent", to: "operator", tone: "stop" });
    expect(beats.find((beat) => beat.kind === "ruling")).toMatchObject({ tone: "stop", label: "Immediate escalation" });
  });

  it("hands what the non-urgent agent understood to the operator as context, and the three agents of the call wait on hand for the person", () => {
    const beats = beatsBetween(snapshots[0], final);
    expect(beats.find((beat) => beat.label.startsWith("Emergency indicator"))).toMatchObject({ kind: "fact", from: "nonurgent", to: "operator" });
    const view = observeSession(final);
    for (const id of ["assist", "triage", "dispatch"] as const) expect(view.agents[id].phase, id).toBe("standing-by");
  });
});

describe("what the operator types is not what Call Assist heard", () => {
  const proposed = play("fi-chest-pain").at(-1)!;

  it("does not credit Call Assist with a confirmed fact or a note, which are the person's own lines", () => {
    const before = observeSession(proposed).agents.assist;
    const confirmed = confirmFact(proposed, "incident", "Severe chest pain", "operator");
    // The product does append a line for it, written by the operator and marked as typed.
    expect(confirmed.transcript.length).toBe(proposed.transcript.length + 1);
    expect(confirmed.transcript.at(-1)).toMatchObject({ speaker: "Operator", source: "manual" });
    const after = observeSession(confirmed).agents.assist;
    expect(after.counts.lines).toBe(before.counts.lines);
    expect(after.counts.toConfirm).toBe(before.counts.toConfirm - 1);
    expect(after.outputs).toBe(before.outputs);

    const noted = addOperatorNote(confirmed, "Caller is calm now.");
    expect(observeSession(noted).agents.assist.counts.lines).toBe(before.counts.lines);
    // A person's confirmation is a decision of theirs, and that is counted as one.
    expect(observeSession(confirmed).decisions.length).toBeGreaterThan(observeSession(proposed).decisions.length);
  });

  it("does not draw those lines as speech from the operator to the caller, nor move the call's clock", () => {
    const confirmed = confirmFact(proposed, "incident", "Severe chest pain", "operator");
    const beats = beatsBetween(proposed, confirmed);
    expect(beats.some((beat) => beat.kind === "voice")).toBe(false);
    expect(beats.some((beat) => beat.label === "Fact explicitly confirmed")).toBe(true);
    expect(observeSession(confirmed).callSeconds).toBe(observeSession(proposed).callSeconds);
  });
});

describe("beats", () => {
  it("are bounded and ordered inside the window however much a batch holds", () => {
    for (const id of ["fi-chest-pain", "en-non-urgent", "en-hidden-emergency", "sv-fall", "ru-ambiguous-location"]) {
      const snapshots = play(id);
      const everything = beatsBetween(undefined, snapshots.at(-1)!);
      expect(everything.length, id).toBeGreaterThan(0);
      expect(everything.length, id).toBeLessThanOrEqual(15);
      expect(new Set(everything.map((beat) => beat.id)).size, id).toBe(everything.length);
      const starts = everything.map((beat) => beat.delayMs);
      expect(Math.max(...starts) + 1200, id).toBeLessThanOrEqual(3000 + 1300);
      for (const beat of everything) expect(beat.label.length, `${id}:${beat.id}`).toBeGreaterThan(0);
    }
  });

  it("only report what is new since the previous snapshot", () => {
    const snapshots = play("fi-chest-pain");
    const second = beatsBetween(snapshots[1], snapshots[2]);
    expect(second.some((beat) => beat.label.includes("Mannerheimintie"))).toBe(true);
    expect(second.some((beat) => beat.kind === "proposal")).toBe(false);
    expect(beatsBetween(snapshots[2], snapshots[2])).toEqual([]);
  });

  it("send the approved unit out only after the approval stamp has had time to arrive", () => {
    const proposed = play("fi-chest-pain").at(-1)!;
    const approved = approveDispatch(proposed, "operator", "MED-214");
    const beats = beatsBetween(proposed, approved);
    const stamp = beats.find((beat) => beat.kind === "stamp")!;
    const unit = beats.find((beat) => beat.kind === "unit")!;
    expect(stamp).toMatchObject({ from: "operator", to: "dispatch", tone: "human" });
    expect(unit).toMatchObject({ from: "dispatch", to: "incident" });
    expect(describeBeat(unit)).toBe("MED-214 · simulated, nobody is alerted");
    expect(unit.values).toEqual({ unit: "MED-214" });
    expect(unit.delayMs).toBeGreaterThanOrEqual(stamp.delayMs + stamp.durationMs);
  });

  it("start afresh when the session is another one", () => {
    const first = play("fi-chest-pain");
    const other = play("en-non-urgent");
    expect(beatsBetween(first.at(-1), other[1]).length).toBe(beatsBetween(undefined, other[1]).length);
  });
});

describe("a live call, which has no step index and holds the whole fleet from its first second", () => {
  const turn = (original: string, extra: Partial<LiveTranscriptInput> = {}): LiveTranscriptInput => ({
    id: randomUUID(), original, speaker: "Caller", language: "English", confidence: 0.96,
    atSeconds: 2, durationSeconds: 1, translationStatus: "not-required", ...extra
  });
  const start = () => beginLiveCall(scenario("fi-chest-pain"));
  const phases = (session: SimulationSession) => {
    const view = observeSession(session);
    return { operator: view.operator, ...Object.fromEntries(Object.entries(view.agents).map(([id, agent]) => [id, agent.phase])) };
  };

  it("keeps every agent standing by until something is said, though units are listed from the start, and proposes none", () => {
    const fresh = start();
    expect(fresh.resources.length).toBeGreaterThan(0);
    expect(phases(fresh)).toMatchObject({ operator: "standing-by", assist: "standing-by", triage: "standing-by", dispatch: "standing-by", record: "standing-by" });
    expect(observeSession(fresh).agents.dispatch.counts.units).toBe(0);
    expect(beatsBetween(undefined, fresh).some((beat) => beat.kind === "proposal")).toBe(false);
  });

  it("shows the agents at work, the operator listening and the units proposed once there is an incident to rank them for", () => {
    const first = ingestLiveTurn(start(), turn("I have chest pain."));
    expect(phases(first)).toMatchObject({ operator: "listening", assist: "working", dispatch: "working" });
    expect(observeSession(first).agents.dispatch.counts.units).toBe(first.resources.length);
    expect(beatsBetween(start(), first).filter((beat) => beat.kind === "proposal")).toHaveLength(1);
    expect(beatsBetween(first, ingestLiveTurn(first, turn("It started ten minutes ago.", { atSeconds: 5 }))).some((beat) => beat.kind === "proposal")).toBe(false);
  });

  it("hands a lost-property call that turns into an emergency to the person: the operator takes over and the dispatch agent stops", () => {
    const lost = ingestLiveTurn(start(), turn("Lost property information, please."));
    expect(phases(lost)).toMatchObject({ nonurgent: "working", operator: "standing-by", dispatch: "not-needed" });
    const danger = ingestLiveTurn(lost, turn("My friend collapsed.", { atSeconds: 6 }));
    expect(danger.status).toBe("escalated");
    // The non-urgent agent is the one the policy stopped; the dispatch agent has nothing to offer while the call is by hand.
    expect(phases(danger)).toMatchObject({ nonurgent: "handed-over", operator: "took-over", dispatch: "paused" });
    expect(observeSession(danger).handover).toMatchObject({ kind: "escalated", event: { action: "Non-urgent automation escalated", level: "blocked" } });
  });

  it("does not give an earlier turn's ruling as the reason a caller who asked for a person has the call", () => {
    const hello = ingestLiveTurn(start(), turn("Hello, I have a question."));
    const blocked = ingestLiveTurn(hello, turn("I need lost property information.", { atSeconds: 5 }));
    // The policy blocked the non-urgent script for the line before, and the call went to manual mode.
    expect(blocked.audit.some((event) => event.action === "Non-urgent entry blocked" && event.level === "blocked")).toBe(true);
    expect(observeSession(blocked).handover).toMatchObject({ kind: "manual" });

    const asked = ingestLiveTurn(blocked, turn("Please let me speak to a human operator.", { atSeconds: 9 }));
    expect(asked.status).toBe("escalated");
    const { handover } = observeSession(asked);
    expect(handover).toMatchObject({ kind: "escalated", warning: "The caller requested a human. Automated handling is paused." });
    // That ruling judged another line: it is not quoted, and the warning that the product wrote for this one is.
    expect(handover?.event).toBeUndefined();
  });

  it("keeps quoting the ruling when it judged the very turn that stopped the call, and a scripted call's ruling, which names a rule rather than a line", () => {
    const lost = ingestLiveTurn(start(), turn("Lost property information, please."));
    const danger = ingestLiveTurn(lost, turn("My friend collapsed.", { atSeconds: 6 }));
    expect(observeSession(danger).handover?.event).toMatchObject({ evidence: danger.transcript.at(-1)!.id });
    expect(observeSession(play("en-hidden-emergency").at(-1)!).handover?.event).toMatchObject({ evidence: "POL-ESCALATE-002" });
  });

  it("shows assistance paused in manual mode as paused, and a call that has ended as ended rather than as taken over", () => {
    const unsure = ingestLiveTurn(start(), turn("Hello?", { confidence: 0.4 }));
    expect(unsure.manualMode).toBe(true);
    expect(phases(unsure)).toMatchObject({ operator: "took-over", assist: "paused" });
    expect(observeSession(unsure).handover).toMatchObject({ kind: "manual", warning: unsure.warning });
    const ended = closeLiveCall(unsure);
    expect(ended.callClosed).toBe(true);
    expect(phases(ended)).toMatchObject({ operator: "standing-by", assist: "finished" });
    expect(phases(closeLiveCall(ingestLiveTurn(start(), turn("I have chest pain."))))).toMatchObject({ operator: "standing-by", assist: "finished", dispatch: "standing-by" });
  });
});
