import { deepStrictEqual, strictEqual } from "node:assert";
import { spawnSync } from "node:child_process";
import { getScenario, evaluationScenarios } from "../../src/server/data/scenarios.js";
import {
  addManualTranscript, addOperatorNote, advanceSession, approveDispatch, approveRecord,
  confirmFact, createSession, recordFallbackAction, rejectDispatch, setManualMode,
  SimulationError, updateRecord, verifyLocation
} from "../../src/server/domain/simulation.js";
import type { HumanRole, IncidentRecordField, Scenario, SimulationSession } from "../../src/shared/types.js";
import { normalizeReplay } from "./replay-normalize.js";

type Action = { kind: "approveDispatch"; role: HumanRole; unit: string; reason?: string }
  | { kind: "rejectDispatch"; role: HumanRole; reason: string }
  | { kind: "approveRecord"; role: HumanRole; acknowledged: string[]; note: string }
  | { kind: "verifyLocation"; role: HumanRole; id: string }
  | { kind: "editRecord"; role: HumanRole; fields: [IncidentRecordField, string][] }
  | { kind: "confirmFact"; role: HumanRole; key: string; value: string; expected?: string }
  | { kind: "manualMode"; enabled: boolean }
  | { kind: "manualTranscript"; text: string }
  | { kind: "operatorNote"; text: string }
  | { kind: "fallback"; action: Parameters<typeof recordFallbackAction>[1] };
type Case = { scenarioId: string; actions: Action[] };
type Frame = { session: SimulationSession; error: [number, string] | null };

const prepared = (scenario: Scenario) => {
  let session = createSession(scenario);
  for (const _ of scenario.steps) {
    if (session.manualMode || ["manual", "escalated", "completed"].includes(session.status)) break;
    session = advanceSession(session, scenario);
  }
  return session;
};

const approval = (role: HumanRole, unit: string): Action => ({ kind: "approveDispatch", role, unit });
const rejection = (role: HumanRole, reason: string): Action => ({ kind: "rejectDispatch", role, reason });
const review = (acknowledged: string[], note: string): Action => ({
  kind: "approveRecord", role: "dispatcher", acknowledged, note
});
const description = "Remaining unknowns retained for synthetic review.";
const cases: Case[] = evaluationScenarios.map((scenario) => {
  const session = prepared(scenario);
  const first = session.resources.find(unit => unit.recommended)?.id ?? "unavailable";
  return {
    scenarioId: scenario.id,
    actions: [
      approval("quality", first), approval("operator", "missing"),
      ...session.resources.filter(unit => !unit.eligible).map(unit => approval("operator", unit.id)),
      approval("operator", first), approval("operator", first)
    ]
  };
});

const chestPain = getScenario("fi-chest-pain")!;
const proposed = prepared(chestPain);
cases.push(
  { scenarioId: chestPain.id, actions: [
    { kind: "manualMode", enabled: true }, approval("operator", "MED-214"),
    { kind: "manualMode", enabled: false }, rejection("operator", "  "),
    rejection("supervisor", "  Synthetic evidence needs another review.  "),
    approval("operator", "MED-214")
  ] },
  { scenarioId: chestPain.id, actions: [
    review([], description), review(proposed.record!.unconfirmedFields, "ok"),
    review(proposed.record!.unconfirmedFields, description),
    { kind: "manualTranscript", text: "Not available in automatic mode." },
    { kind: "operatorNote", text: "  Synthetic record needs a second look.  " },
    { kind: "editRecord", role: "operator", fields: [["summary", "  Human-written synthetic summary.  "]] },
    { kind: "editRecord", role: "quality", fields: [["summary", "Unauthorised edit."]] },
    { kind: "fallback", action: "request-repeat" },
    { kind: "manualTranscript", text: "  Clarified synthetic details.  " },
    { kind: "fallback", action: "interpreter" },
    { kind: "fallback", action: "text-channel" }
  ] },
  { scenarioId: chestPain.id, actions: [
    { kind: "confirmFact", role: "operator", key: "incident", value: "Synthetic evidence confirmed", expected: "stale" },
    { kind: "confirmFact", role: "operator", key: "incident", value: "Synthetic evidence confirmed" },
    { kind: "verifyLocation", role: "operator", id: proposed.locations[0].id },
    approval("operator", "MED-214")
  ] }
);
const ambiguous = getScenario("ru-ambiguous-location")!;
const ambiguousSession = prepared(ambiguous);
cases.push({ scenarioId: ambiguous.id, actions: [
  approval("operator", "MED-214"),
  { kind: "verifyLocation", role: "operator", id: "missing" },
  { kind: "verifyLocation", role: "operator", id: ambiguousSession.locations[0].id },
  approval("operator", "MED-214"),
  { kind: "verifyLocation", role: "operator", id: ambiguousSession.locations[1].id }
] });

const apply = (session: SimulationSession, action: Action): SimulationSession => {
  switch (action.kind) {
    case "approveDispatch": return approveDispatch(session, action.role, action.unit, action.reason);
    case "rejectDispatch": return rejectDispatch(session, action.reason, action.role);
    case "approveRecord": return approveRecord(session, { role: action.role, acknowledgedFields: action.acknowledged, note: action.note });
    case "verifyLocation": return verifyLocation(session, action.id, action.role);
    case "editRecord": return updateRecord(session, Object.fromEntries(action.fields), action.role);
    case "confirmFact": return confirmFact(session, action.key, action.value, action.role, { expectedSourceLineId: action.expected });
    case "manualMode": return setManualMode(session, action.enabled);
    case "manualTranscript": return addManualTranscript(session, action.text);
    case "operatorNote": return addOperatorNote(session, action.text);
    case "fallback": return recordFallbackAction(session, action.action);
  }
};

const binary = process.argv[2];
if (!binary) throw new Error("Usage: decisions.ts <rust replay binary>");
const run = spawnSync(binary, ["--decisions"], { input: JSON.stringify(cases), encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
if (run.error) throw run.error;
strictEqual(run.status, 0, run.stderr);
const frames: Frame[] = run.stdout.trim().split("\n").map(line => JSON.parse(line));
let compared = 0;
for (const testCase of cases) {
  const scenario = getScenario(testCase.scenarioId)!;
  let session = prepared(scenario);
  for (const action of testCase.actions) {
    let error: Frame["error"] = null;
    try {
      session = apply(session, action);
    } catch (failure) {
      if (!(failure instanceof SimulationError)) throw failure;
      error = [failure.statusCode, failure.message];
    }
    const actual = frames[compared++];
    try {
      deepStrictEqual(actual.error, error);
      deepStrictEqual(normalizeReplay(actual.session), normalizeReplay(session));
    } catch (failure) {
      throw new Error(`Decision differs: ${scenario.id}, ${JSON.stringify(action)}`, { cause: failure });
    }
  }
}
strictEqual(compared, frames.length);
console.log(`Rust and TypeScript match for all ${compared} synthetic decision outcomes.`);
