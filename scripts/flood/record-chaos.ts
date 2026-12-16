import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { createApp } from "../../src/server/app.js";
import { StoreUnavailableError } from "../../src/server/data/resilient-store.js";
import { createSessionStore, type SessionStore } from "../../src/server/data/session-store.js";
import { CHAOS_EVIDENCE_SCHEMA, validateChaosEvidence, type ChaosExperimentResult, type DistributedChaosEvidence } from "../../src/shared/ministry/flood/chaos-evidence.js";
import { commitOf, isDirty } from "./record.js";

export const chaosEvidencePath = fileURLToPath(new URL("../../src/client/showcase/flood/chaos-evidence.json", import.meta.url));
const repositoryRoot = fileURLToPath(new URL("../..", import.meta.url));

const quietEnv: Record<string, string> = {
  LOCAL_FOUNDRY_ENABLED: "false", SPEECH_ENDPOINT: "", SPEECH_KEY: "", SPEECH_REGION: "", AZURE_MAPS_CLIENT_ID: "",
  FLEET_CREW_CONTACTS: "{}", VOICE_ENABLED: "false", RATE_LIMIT_MAX: "1000000",
  AUTH_REQUIRE: "false", AUTH_DEV_TOKENS: "false", AUTH_DEV_HMAC_SECRET: ""
};

const listen = async (app: ReturnType<typeof createApp>): Promise<{ server: Server; baseUrl: string }> => {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  return { server, baseUrl: `http://127.0.0.1:${port}` };
};

const close = (server: Server): Promise<void> =>
  new Promise((resolveClose) => server.close(() => resolveClose()));

const runWorkerProcess = (baseUrl: string, workerId: number, requests: number): Promise<{ accepted: number; rateLimited: number; serverErrors: number; latenciesMs: number[] }> =>
  new Promise((resolveWorker, rejectWorker) => {
    const code = `
      const baseUrl = process.env.TARGET_URL;
      const workerId = Number(process.env.WORKER_ID);
      const count = Number(process.env.REQ_COUNT);
      let accepted = 0, rateLimited = 0, serverErrors = 0;
      const latenciesMs = [];
      for (let i = 0; i < count; i += 1) {
        const origin = \`198.51.100.\${1 + ((workerId * 2 + (i % 2)) % 8)}\`;
        const started = performance.now();
        const res = await fetch(\`\${baseUrl}/api/sessions\`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Forwarded-For": origin },
          body: JSON.stringify({ scenarioId: "fi-chest-pain", mode: "live", syntheticOnly: true })
        });
        latenciesMs.push(performance.now() - started);
        if (res.status >= 500) serverErrors += 1;
        else if (res.status === 429) rateLimited += 1;
        else if (res.status === 200 || res.status === 201) {
          accepted += 1;
          const body = await res.json();
          if (body?.id) await fetch(\`\${baseUrl}/api/sessions/\${body.id}\`, { method: "DELETE" });
        }
      }
      process.stdout.write(JSON.stringify({ accepted, rateLimited, serverErrors, latenciesMs }));
    `;
    const child = spawn(process.execPath, ["--input-type=module", "-e", code], {
      env: { ...process.env, TARGET_URL: baseUrl, WORKER_ID: String(workerId), REQ_COUNT: String(requests) },
      stdio: ["ignore", "pipe", "pipe"]
    });
    let out = "";
    let err = "";
    child.stdout.on("data", (chunk) => { out += String(chunk); });
    child.stderr.on("data", (chunk) => { err += String(chunk); });
    child.on("close", (status) => {
      if (status !== 0) rejectWorker(new Error(`worker ${workerId} exited ${status}: ${err}`));
      else resolveWorker(JSON.parse(out));
    });
  });

const quantile = (sorted: number[], p: number): number => {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.floor(sorted.length * p));
  return Math.round(sorted[idx] * 10) / 10;
};

export const recordChaos = async (outPath: string = chaosEvidencePath): Promise<DistributedChaosEvidence> => {
  const prev = new Map<string, string | undefined>();
  for (const [k, v] of Object.entries(quietEnv)) { prev.set(k, process.env[k]); process.env[k] = v; }
  try {
    // 1. Distributed multi-process worker load
    const baseStore = await createSessionStore();
    const { server, baseUrl } = await listen(createApp(baseStore));
    const started = performance.now();
    const workerResults = await Promise.all([0, 1, 2, 3].map((id) => runWorkerProcess(baseUrl, id, 60)));
    const controlRes = await fetch(`${baseUrl}/api/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenarioId: "fi-chest-pain", mode: "live", syntheticOnly: true })
    });
    const controlOk = controlRes.status === 201;
    if (controlOk) {
      const body = await controlRes.json() as { id?: string };
      if (body.id) await fetch(`${baseUrl}/api/sessions/${body.id}`, { method: "DELETE" });
    }
    await close(server);
    const wallSeconds = Math.round(((performance.now() - started) / 1000) * 10) / 10;
    const allLatencies = workerResults.flatMap((w) => w.latenciesMs).sort((a, b) => a - b);
    const distributedLoad = {
      workerProcesses: 4,
      origins: 8,
      requests: workerResults.reduce((s, w) => s + w.accepted + w.rateLimited + w.serverErrors, 0),
      accepted: workerResults.reduce((s, w) => s + w.accepted, 0),
      rateLimited: workerResults.reduce((s, w) => s + w.rateLimited, 0),
      serverErrors: workerResults.reduce((s, w) => s + w.serverErrors, 0),
      wallSeconds,
      latencyMs: { p50: quantile(allLatencies, 0.5), p95: quantile(allLatencies, 0.95), max: quantile(allLatencies, 1) },
      controlCallOk: controlOk
    };

    // 2. Chaos experiment 1: DB outage & automatic recovery
    let failDb = true;
    const rawStore = await createSessionStore();
    const faultStore = new Proxy(rawStore, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver);
        if (typeof value !== "function") return value;
        if (prop === "close" || prop === "driver") return (...args: unknown[]) => (value as (...a: unknown[]) => unknown).apply(target, args);
        return async (...args: unknown[]) => {
          if (failDb) throw new StoreUnavailableError(5, "chaos: db outage");
          return (value as (...a: unknown[]) => unknown).apply(target, args);
        };
      }
    });
    const dbServer = await listen(createApp(faultStore));
    const duringOutage = await fetch(`${dbServer.baseUrl}/api/sessions`);
    const liveDuringDb = await fetch(`${dbServer.baseUrl}/api/health/live`);
    const deepDuringDb = await fetch(`${dbServer.baseUrl}/api/health`);
    failDb = false;
    const afterRecovery = await fetch(`${dbServer.baseUrl}/api/sessions`);
    await close(dbServer.server);
    const dbExp: ChaosExperimentResult = {
      id: "db-outage-recovery",
      title: "Database outage and automatic recovery",
      faultInjected: "StoreUnavailableError on all store reads/writes",
      expectedOutcome: "503 on /api/sessions, 200 on /api/health/live, 503 degraded on /api/health, then 200 on recovery",
      observedOutcome: `outage=${duringOutage.status}, deep=${deepDuringDb.status}, recovered=${afterRecovery.status}`,
      livenessStatusDuringFault: liveDuringDb.status,
      passed: duringOutage.status === 503 && deepDuringDb.status === 503 && liveDuringDb.status === 200 && afterRecovery.status === 200
    };

    // 3. Chaos experiment 2: Bounded-queue burst under multi-worker load
    process.env.LIVE_TURN_QUEUE_CONCURRENCY = "1";
    process.env.LIVE_TURN_QUEUE_MAX_LENGTH = "2";
    const slowStore = new Proxy(rawStore, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver);
        if (typeof value !== "function") return value;
        if (prop === "close" || prop === "driver" || prop === "ping") return value.bind(target);
        return async (...args: unknown[]) => {
          await new Promise((r) => setTimeout(r, 40));
          return (value as (...a: unknown[]) => unknown).apply(target, args);
        };
      }
    });
    const qServer = await listen(createApp(slowStore));
    const qSessionRes = await fetch(`${qServer.baseUrl}/api/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenarioId: "fi-chest-pain", mode: "live", syntheticOnly: true })
    });
    const qSession = await qSessionRes.json() as { id: string };
    const burst = await Promise.all(Array.from({ length: 24 }, (_, idx) =>
      fetch(`${qServer.baseUrl}/api/sessions/${qSession.id}/transcript/live`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: randomUUID(), original: `turn ${idx}`, language: "English", speaker: "Caller", confidence: 0.95, atSeconds: 1, translationStatus: "not-required"
        })
      }).then((r) => r.status)
    ));
    const liveDuringBurst = await fetch(`${qServer.baseUrl}/api/health/live`);
    const shedCount = burst.filter((s) => s === 503).length;
    await close(qServer.server);
    delete process.env.LIVE_TURN_QUEUE_CONCURRENCY;
    delete process.env.LIVE_TURN_QUEUE_MAX_LENGTH;
    const queueExp: ChaosExperimentResult = {
      id: "bounded-queue-burst",
      title: "Bounded live-turn queue shedding",
      faultInjected: "24 concurrent turns against 1-running / 2-waiting limit (40 ms store delay)",
      expectedOutcome: "503 load shedding while /api/health/live returns 200",
      observedOutcome: `${shedCount} of 24 shed with 503`,
      livenessStatusDuringFault: liveDuringBurst.status,
      passed: shedCount > 0 && liveDuringBurst.status === 200
    };

    // 4. Chaos experiment 3: AI-plane dependency failure isolation
    process.env.SPEECH_ENDPOINT = "http://127.0.0.1:1/unreachable";
    const aiServer = await listen(createApp(rawStore));
    const liveDuringAi = await fetch(`${aiServer.baseUrl}/api/health/live`);
    const createDuringAi = await fetch(`${aiServer.baseUrl}/api/sessions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenarioId: "fi-chest-pain", mode: "live", syntheticOnly: true })
    });
    await close(aiServer.server);
    const aiExp: ChaosExperimentResult = {
      id: "ai-circuit-breaker",
      title: "AI-plane dependency isolation",
      faultInjected: "Unreachable Speech endpoint",
      expectedOutcome: "Call creation and /api/health/live continue returning 201 and 200",
      observedOutcome: `create=${createDuringAi.status}, live=${liveDuringAi.status}`,
      livenessStatusDuringFault: liveDuringAi.status,
      passed: createDuringAi.status === 201 && liveDuringAi.status === 200
    };

    const evidence: DistributedChaosEvidence = {
      schema: CHAOS_EVIDENCE_SCHEMA,
      recordedAt: new Date().toISOString(),
      commit: commitOf(repositoryRoot) ?? "unknown",
      dirty: isDirty(repositoryRoot),
      distributedLoad,
      experiments: [dbExp, queueExp, aiExp]
    };
    const problems = validateChaosEvidence(evidence);
    if (problems.length > 0 && !evidence.dirty) {
      throw new Error(`Chaos evidence failed validation: ${problems.join("; ")}`);
    }
    writeFileSync(outPath, `${JSON.stringify(evidence, null, 2)}\n`);
    return evidence;
  } finally {
    for (const [k, v] of prev.entries()) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
};

if (process.argv[1] && process.argv[1].endsWith("record-chaos.ts")) {
  recordChaos().then((ev) => {
    console.log(`Chaos evidence recorded: ${ev.distributedLoad.requests} requests across ${ev.distributedLoad.workerProcesses} workers, ${ev.experiments.filter((e) => e.passed).length}/3 drills passed (commit ${ev.commit}, dirty=${ev.dirty})`);
  }).catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
