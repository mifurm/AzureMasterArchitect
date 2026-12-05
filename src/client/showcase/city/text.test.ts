// @vitest-environment node
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { scenarios } from "../../../server/data/scenarios";
import { beginLiveCall, ingestLiveTurn, reportLiveFailure } from "../../../server/domain/live-call";
import { advanceSession, approveDispatch, approveRecord, createSession, rejectDispatch, setManualMode } from "../../../server/domain/simulation";
import { cityAgents } from "../../../shared/ministry/city/agents";
import { beatsBetween } from "../../../shared/ministry/city/beats";
import { observeSession, type AgentPhase, type AgentView, type OperatorPhase } from "../../../shared/ministry/city/observe";
import type { LiveTranscriptInput, SimulationSession } from "../../../shared/types";
import { messages } from "../../messages";
import { polishMessages } from "../../messages-pl";
import { agentCopy, levelMeaning } from "./copy";
import { probeText } from "./probe";
import { stories } from "./stories";
import { agentStatus, agentTally, flowLabel, handoverText, operatorStatus } from "./text";

const catalogued = (text: string): boolean => Object.hasOwn(messages, text) && Object.hasOwn(polishMessages, text);

const play = (id: string): SimulationSession[] => {
  const definition = scenarios.find((scenario) => scenario.id === id)!;
  const snapshots = [createSession(definition)];
  while (snapshots.length <= definition.steps.length && !["awaiting-approval", "completed", "escalated", "manual"].includes(snapshots.at(-1)!.status)) {
    snapshots.push(advanceSession(snapshots.at(-1)!, definition));
  }
  return snapshots;
};

describe("the words of the city are in all four languages", () => {
  it("has every name, mode, scope line, person line, control, note and level of the five agents in the catalogue", () => {
    const missing: string[] = [];
    const need = (text: string | undefined) => { if (text && !catalogued(text)) missing.push(text); };
    for (const agent of cityAgents) {
      need(agent.short);
      need(agent.mode);
      const copy = agentCopy[agent.id];
      copy.scope.forEach(need);
      need(copy.person);
      need(copy.control.name);
      need(copy.control.text);
      need(copy.note);
    }
    Object.values(levelMeaning).forEach(need);
    for (const text of Object.values(probeText)) Object.values(text).forEach(need);
    for (const story of stories) { need(story.label); need(story.hint); }
    expect(missing).toEqual([]);
  });

  it("has every status the plates and the table can show in the catalogue, whatever the phase", () => {
    const phases: AgentPhase[] = ["standing-by", "working", "waiting-for-human", "handed-over", "paused", "finished", "not-needed"];
    const operatorPhases: OperatorPhase[] = ["standing-by", "listening", "deciding", "took-over", "decided"];
    const base = observeSession(play("fi-chest-pain")[1]);
    const missing = new Set<string>();
    const need = (text: string | undefined) => { if (text && !catalogued(text)) missing.add(text); };
    for (const agent of cityAgents) {
      for (const phase of phases) {
        for (const awaits of [undefined, "approval", "review", "confirmation"] as const) {
          for (const last of [undefined, { kind: "rejected", text: "A reason" }] as const) {
            need(agentStatus({ ...base.agents[agent.id], phase, awaits, last }, { ...base, operator: "took-over", handover: { kind: "escalated" } }));
            need(agentStatus({ ...base.agents[agent.id], phase, awaits, last }, base));
          }
        }
      }
    }
    for (const phase of operatorPhases) for (const gate of ["waiting", "open", "rejected", "idle"] as const) for (const flow of ["emergency", "non-urgent"] as const) {
      for (const kind of [undefined, "escalated", "rejected", "manual"] as const) {
        const handover = kind && { kind };
        need(operatorStatus(phase, { ...base, gate, flow, handover }));
        need(flowLabel(flow, handover));
      }
    }
    need(flowLabel("unknown"));
    expect([...missing]).toEqual([]);
  });

  it("words the handover banner for each cause in the catalogue, and quotes the product rather than a stale ruling", () => {
    const spoken: string[] = [];
    const tr = (text: string) => { spoken.push(text); return text; };
    const event = { id: "e", actor: "Operator", action: "Dispatch proposal rejected", detail: "Needed elsewhere.", level: "warning", timestamp: "2026-01-01T00:00:00Z" } as const;
    for (const kind of ["escalated", "rejected", "manual"] as const) for (const record of ["none", "draft", "accepted"] as const) {
      handoverText({ kind }, record, tr);
      handoverText({ kind, event, warning: "A warning" }, record, tr);
    }
    expect(spoken.filter((text) => !catalogued(text) && text !== "A warning" && text !== event.detail)).toEqual([]);

    const rejected = handoverText({ kind: "rejected", event }, "draft", (text) => text);
    expect(rejected.title).toBe("The proposal was rejected");
    expect(rejected.why).toBe("The person's reason: Needed elsewhere.");
    expect(rejected.next).toContain("No unit was sent");
    expect(rejected.next).toContain("record waits for a person to review it");
    expect(handoverText({ kind: "rejected", event }, "accepted", (text) => text).next).not.toContain("record");
    // An escalation that no ruling names says why in the product's own warning, and never claims which agent was handling the call.
    const asked = handoverText({ kind: "escalated", warning: "The caller requested a human. Automated handling is paused." }, "none", (text) => text);
    expect(asked).toMatchObject({ title: "A person has the call", why: "The caller requested a human. Automated handling is paused.", next: "Automation has stopped for this call" });
    expect(handoverText({ kind: "manual", warning: "Speech confidence is low" }, "none", (text) => text)).toMatchObject({
      title: "Manual mode: AI assistance is paused", why: "Speech confidence is low"
    });
    expect(flowLabel("emergency", { kind: "rejected" })).not.toMatch(/escalat/i);
    expect(flowLabel("emergency", { kind: "manual" })).not.toMatch(/escalat/i);
    expect(flowLabel("emergency", { kind: "escalated" })).toMatch(/Escalated/);
  });

  it("puts the ruling's own sentence through the translation, so that the banner is not half in English", () => {
    const ruling = {
      id: "r", actor: "Safety Policy", action: "Immediate escalation", detail: "Collapsed and unresponsive matched a severity-critical indicator.",
      level: "blocked", evidence: "POL-ESCALATE-002", timestamp: "2026-01-01T00:00:00Z"
    } as const;
    expect(handoverText({ kind: "escalated", event: ruling }, "none", (text) => `«${text}»`).why)
      .toBe("«Immediate escalation» · POL-ESCALATE-002: «Collapsed and unresponsive matched a severity-critical indicator.»");
    // A person's own reason is theirs: it is quoted as written, never run through a catalogue.
    const reason = { ...ruling, actor: "Operator", action: "Dispatch proposal rejected", detail: "Needed elsewhere.", level: "warning" } as const;
    expect(handoverText({ kind: "rejected", event: reason }, "none", (text) => `«${text}»`).why).toBe("«The person's reason»: Needed elsewhere.");
  });

  it("tallies each agent's output with catalogue labels only, label first", () => {
    const view = (id: AgentView["id"], counts: Record<string, number>, extra: Partial<AgentView> = {}): AgentView =>
      ({ id, phase: "working", outputs: 1, acts: 0, counts, events: [], ...extra });
    const spoken: string[] = [];
    const tr = (text: string) => { spoken.push(text); return text; };
    agentTally(view("assist", { lines: 6, facts: 8 }), tr);
    agentTally(view("triage", { questions: 2 }), tr);
    agentTally(view("nonurgent", { spoken: 3 }, { acts: 3 }), tr);
    agentTally(view("dispatch", { units: 3 }, { last: { kind: "decided", text: "MED-214" } }), tr);
    agentTally(view("record", { drafts: 1, completeness: 88 }), tr);
    expect(spoken.filter((text) => !catalogued(text))).toEqual([]);
  });

  it("has every question and every label of the If asked tab in the catalogue; only its long answers stay English", () => {
    const source = readFileSync(new URL("./IfAsked.tsx", import.meta.url), "utf8");
    const titles = [...source.matchAll(/<Question question="([^"]+)">/g)].map((match) => match[1]);
    const labels = [...source.matchAll(/<dt>\{tr\("([^"]+)"\)\}<\/dt>/g)].map((match) => match[1]);
    expect(titles.length).toBeGreaterThanOrEqual(7);
    expect(labels.length).toBeGreaterThanOrEqual(4);
    expect([...titles, ...labels].filter((text) => !catalogued(text))).toEqual([]);
  });

  it("has in the catalogue every warning and every stop that a live call writes, which the handover banner and the ledger quote", () => {
    const turn = (original: string, extra: Partial<LiveTranscriptInput> = {}): LiveTranscriptInput => ({
      id: randomUUID(), original, speaker: "Caller", language: "English", confidence: 0.96, atSeconds: 2, durationSeconds: 1, translationStatus: "not-required", ...extra
    });
    const start = () => beginLiveCall(scenarios.find((item) => item.id === "fi-chest-pain")!);
    const lost = ingestLiveTurn(start(), turn("Lost property information, please."));
    const entry = ingestLiveTurn(ingestLiveTurn(start(), turn("Hello, I have a question.")), turn("I need lost property information.", { atSeconds: 5 }));
    const calls: SimulationSession[] = [
      ingestLiveTurn(start(), turn("Hello?", { confidence: 0.4 })),
      ingestLiveTurn(start(), turn("Hello?", { translationStatus: "unavailable" })),
      ingestLiveTurn(lost, turn("My friend collapsed.", { atSeconds: 6 })),
      ingestLiveTurn(lost, turn("Please let me speak to a human operator.", { atSeconds: 6 })),
      entry,
      ingestLiveTurn(entry, turn("Please let me speak to a human operator.", { atSeconds: 9 })),
      ingestLiveTurn(start(), turn("I am not sure what is happening.")),
      ingestLiveTurn(start(), turn("I have chest pain."), 0),
      reportLiveFailure(start(), "The speech service did not answer.")
    ];
    const shown = new Set<string>();
    const quoted = new Set<string>();
    for (const call of [...calls, setManualMode(createSession(scenarios.find((item) => item.id === "fi-chest-pain")!), true)]) {
      if (call.warning) shown.add(call.warning);
      for (const event of call.audit) {
        if ((event.actor === "Safety Policy" || event.actor === "System") && (event.level === "warning" || event.level === "blocked")) shown.add(event.action);
        // What the banner quotes when a ruling or a switch put the call with a person.
        if ((event.actor === "Safety Policy" && event.level === "blocked") || event.action === "Manual mode enabled") quoted.add(event.detail);
      }
    }
    // The failure reason is the caller's own text, as recorded; the rest is the product's words.
    shown.delete("The speech service did not answer.");
    expect(shown.size).toBeGreaterThanOrEqual(9);
    expect([...shown].filter((text) => !catalogued(text))).toEqual([]);
    expect(quoted.size).toBeGreaterThanOrEqual(4);
    expect([...quoted].filter((text) => !catalogued(text))).toEqual([]);
  });

  it("has every template a beat can carry in the catalogue, with the placeholders of its values", () => {
    const templates = new Map<string, Set<string>>();
    const note = (snapshots: SimulationSession[]) => {
      for (let index = 0; index < snapshots.length; index += 1) {
        for (const beat of beatsBetween(snapshots[index - 1], snapshots[index])) {
          // A beat with values is a template; the stamps are fixed phrases that have to be catalogued too.
          if (beat.values) templates.set(beat.label, new Set(Object.keys(beat.values)));
          else if (beat.kind === "stamp") templates.set(beat.label, new Set());
        }
      }
    };
    const emergency = play("fi-chest-pain");
    const proposed = emergency.at(-1)!;
    const approved = approveDispatch(proposed, "operator", "MED-214");
    const closed = approveRecord(approved, { role: "operator", acknowledgedFields: approved.record!.unconfirmedFields, note: "Reviewed against the call.", expectedRevision: approved.record!.revision });
    note([...emergency, approved, closed]);
    note([...emergency, rejectDispatch(proposed, "Not needed", "operator")]);
    note(play("en-non-urgent"));
    note(play("en-hidden-emergency"));
    expect(templates.size).toBeGreaterThanOrEqual(4);
    for (const [label, names] of templates) {
      expect(catalogued(label), label).toBe(true);
      expect([...(label.match(/\{(\w+)\}/g) ?? [])].map((token) => token.slice(1, -1)).sort(), label).toEqual([...names].sort());
    }
  });
});
