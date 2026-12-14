import { deepStrictEqual, strictEqual } from "node:assert";
import { expandedScenarioRecipes } from "../../src/server/data/expanded-scenarios.js";
import { accidentScenarios, evaluationScenarios, polishScenarios, scenarios } from "../../src/server/data/scenarios.js";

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

const [action, port] = process.argv.slice(2);
if (action === "export" && port === undefined) {
  console.log(JSON.stringify({ authored, ...expandedScenarioRecipes }, null, 2));
} else if (action === "verify" && port && /^[0-9]{1,5}$/.test(port) && Number(port) > 0 && Number(port) <= 65535) {
  await verify(port);
} else {
  throw new Error("Usage: scenarios.ts export | scenarios.ts verify <port>");
}
