// @vitest-environment node
import { describe, expect, it } from "vitest";
import { scenarios } from "../../../server/data/scenarios";
import { advanceSession, approveDispatch, approveRecord, createSession, rejectDispatch } from "../../../server/domain/simulation";
import { cityAgents } from "../../../shared/ministry/city/agents";
import { beatsBetween } from "../../../shared/ministry/city/beats";
import { observeSession, type AgentPhase, type AgentView, type OperatorPhase } from "../../../shared/ministry/city/observe";
import type { SimulationSession } from "../../../shared/types";
import { messages } from "../../messages";
import { polishMessages } from "../../messages-pl";
import { agentCopy, levelMeaning } from "./copy";
import { probeText } from "./probe";
import { stories } from "./stories";
import { agentStatus, agentTally, flowLabel, operatorStatus } from "./text";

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
    const phases: AgentPhase[] = ["standing-by", "working", "waiting-for-human", "handed-over", "finished", "not-needed"];
    const operatorPhases: OperatorPhase[] = ["standing-by", "listening", "deciding", "took-over", "decided"];
    const base = observeSession(play("fi-chest-pain")[1]);
    const missing = new Set<string>();
    const need = (text: string | undefined) => { if (text && !catalogued(text)) missing.add(text); };
    for (const agent of cityAgents) {
      for (const phase of phases) {
        for (const awaits of [undefined, "approval", "review", "confirmation"] as const) {
          need(agentStatus({ ...base.agents[agent.id], phase, awaits }, { ...base, operator: "took-over" }));
          need(agentStatus({ ...base.agents[agent.id], phase, awaits }, base));
        }
      }
    }
    for (const phase of operatorPhases) for (const gate of ["waiting", "open", "idle"] as const) for (const flow of ["emergency", "non-urgent"] as const) {
      need(operatorStatus(phase, { ...base, gate, flow }));
      need(flowLabel(flow, phase));
    }
    need(flowLabel("unknown"));
    expect([...missing]).toEqual([]);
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
