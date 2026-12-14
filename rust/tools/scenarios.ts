import { deepStrictEqual, strictEqual } from "node:assert";
import { createInterface } from "node:readline";
import { expandedScenarioRecipes } from "../../src/server/data/expanded-scenarios.js";
import { accidentScenarios, evaluationScenarios, polishScenarios, scenarios } from "../../src/server/data/scenarios.js";
import { advanceSession, createSession, SimulationError } from "../../src/server/domain/simulation.js";
import type { SimulationSession } from "../../src/shared/types.js";

const authored = [...evaluationScenarios, ...polishScenarios, ...accidentScenarios];

const verify = async (port: string) => {
  const origin = `http://127.0.0.1:${port}`;
  const get = async (path: string, status = 200): Promise<unknown> => {
    const response = await fetch(`${origin}${path}`, { signal: AbortSignal.timeout(5000) });
    strictEqual(response.status, status, path);
    return response.json();
  };
  deepStrictEqual(await get("/api/scenarios"), scenarios.map(({ steps, ...summary }) => ({
    ...JSON.parse(JSON.stringify(summary)),
    stepCount: steps.length
  })));
  for (let index = 0; index < scenarios.length; index += 20) {
    await Promise.all(scenarios.slice(index, index + 20).map(async (scenario) => {
      try {
        deepStrictEqual(await get(`/api/scenarios/${encodeURIComponent(scenario.id)}`), JSON.parse(JSON.stringify(scenario)));
      } catch (error) {
        throw new Error(`Scenario differs: ${scenario.id}`, { cause: error });
      }
    }));
  }
  deepStrictEqual(await get("/api/scenarios/not-a-scenario", 404), { error: "Scenario not found." });
  console.log(`Rust and TypeScript catalogues match for all ${scenarios.length} scenarios.`);
};

const normalizeReplay = ({ id, createdAt, updatedAt, audit, record, ...session }: SimulationSession) => {
  const generatedRecordId = `INC-DRAFT-${id.slice(0, 4).toUpperCase()}`;
  return JSON.parse(JSON.stringify({
    ...session,
    record: record && { ...record, id: record.id === generatedRecordId ? "generated-draft" : record.id },
    audit: audit.map(({ id: _id, timestamp: _timestamp, ...event }) => event)
  }));
};

function* legacyFrames() {
  for (const scenario of scenarios) {
    let session = createSession(scenario);
    yield session;
    for (const _ of scenario.steps) {
      try {
        session = advanceSession(session, scenario);
      } catch (error) {
        if (error instanceof SimulationError && (
          error.message === "Scenario advancement is paused in live, manual, or escalated workflows." ||
          error.message === "The simulation has already completed."
        )) break;
        throw error;
      }
      yield session;
    }
  }
}

const verifyReplay = async () => {
  const expected = legacyFrames();
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  let frames = 0;
  for await (const line of input) {
    const current = expected.next();
    if (current.done) throw new Error("Rust output has unexpected extra replay frames.");
    const actual: SimulationSession = JSON.parse(line);
    try {
      deepStrictEqual(normalizeReplay(actual), normalizeReplay(current.value));
    } catch (error) {
      throw new Error(`Replay differs: ${current.value.scenarioId} at step ${current.value.stepIndex}`, { cause: error });
    }
    frames += 1;
  }
  strictEqual(expected.next().done, true, "Rust output is missing replay frames.");
  console.log(`Rust and TypeScript match for all ${frames} replay frames.`);
};

const [action, port] = process.argv.slice(2);
if (action === "export" && port === undefined) {
  console.log(JSON.stringify({ authored, ...expandedScenarioRecipes }, null, 2));
} else if (action === "verify" && port && /^[0-9]{1,5}$/.test(port) && Number(port) > 0 && Number(port) <= 65535) {
  await verify(port);
} else if (action === "verify-replay" && port === undefined) {
  await verifyReplay();
} else {
  throw new Error("Usage: scenarios.ts export | verify <port> | verify-replay");
}
