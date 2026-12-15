import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { fileURLToPath } from "node:url";
import { createApp } from "../../src/server/app.js";
import { issueDevToken, loadAuthConfig } from "../../src/server/auth.js";
import { createSessionStore, type SessionStore } from "../../src/server/data/session-store.js";
import { createRng } from "../../src/shared/ministry/core/rng.js";
import { replayCorpus } from "../../src/shared/ministry/flood/replay.js";
import { archetypeIds, type ArchetypeId } from "../../src/shared/ministry/flood/types.js";
import {
  MAX_FLOOD_CALLS, MIN_FLOOD_CALLS, validateEvidence, type FloodEvidence, type GateProbe, type LatencyStats
} from "../../src/shared/ministry/flood/evidence.js";
import type { SimulationSession } from "../../src/shared/types.js";

/**
 * Fires a flood of fake calls at the real application and writes down what happened.
 *
 *   npm run flood:record                       rewrites src/client/showcase/flood/evidence.json
 *   npm run flood:record -- --calls 800        a smaller flood (100 to 20,000 calls)
 *   npm run flood:record -- --out /tmp/x.json  writes somewhere else, for a trial
 *
 * It starts the real Express application and the real session store in this process, on a loopback port, with a throwaway
 * in-memory database and every external service off. There is deliberately no option to name another address: the script
 * cannot be pointed at a deployed site, and the flood it makes would be a denial-of-service attack on one. Never add one.
 *
 * What it does, in order: gate probes and the limit of the software (the same words from a fake and a genuine caller);
 * the flood itself, with a genuine control call running throughout, the health probe polled and every fake that names an
 * address trying to get a unit approved without anyone verifying the place; then the rate limiter, the bounded queue and the
 * probes with authentication required, each on an application of its own, because each needs its own settings to be seen at work.
 *
 * Record from a committed tree: the recording names the commit that produced it, and refuses to say it is clean when it is not.
 */

export const evidencePath = fileURLToPath(new URL("../../src/client/showcase/flood/evidence.json", import.meta.url));

/** The settings of every phase: no external service, no authentication, and a rate limit nobody reaches. */
const quiet: Record<string, string> = {
  LOCAL_FOUNDRY_ENABLED: "false", SPEECH_ENDPOINT: "", SPEECH_KEY: "", SPEECH_REGION: "", AZURE_MAPS_CLIENT_ID: "",
  FLEET_CREW_CONTACTS: "{}", VOICE_ENABLED: "false", RATE_LIMIT_MAX: "1000000",
  AUTH_REQUIRE: "false", AUTH_DEV_TOKENS: "false", AUTH_DEV_HMAC_SECRET: ""
};

/**
 * Settings of the machine that would change what is recorded if they were set: a database, a cache, a reporting workspace, an
 * identity provider, a processing budget. They are taken out of the environment while a phase runs, so that a recording does not
 * depend on whose machine it was made on.
 */
const ambient = [
  "DATABASE_SERVER_ID", "DATABASE_URL", "DOCUMENTDB_URI", "DOCUMENTDB_DATABASE", "REDIS_URL", "REQUIRE_EXTERNAL_DATABASE", "SESSION_DATA_DIR",
  "OFFLINE_OUTBOX_DIR", "POC_DATA_MODE", "FABRIC_REPORT_ID", "FABRIC_TENANT_ID", "FABRIC_WORKSPACE_ID", "TRANSCRIPT_PROCESSING_BUDGET_MS",
  "ANALYTICS_CACHE_TTL_MS", "ENABLE_SYNTHETIC_RECORDING", "APPROVED_PROTOCOLS_PATH",
  "AUTH_OIDC_AUDIENCE", "AUTH_OIDC_ISSUER", "AUTH_OIDC_JWKS_URI", "AUTH_OIDC_ROLES_CLAIM"
] as const;

/** Sets the environment for the time `work` runs. The application reads its settings when it is created, so this is enough. */
const withEnvironment = async <T>(wanted: Record<string, string>, work: () => Promise<T>): Promise<T> => {
  const keys = [...new Set([...Object.keys(wanted), ...ambient])];
  const before = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  for (const key of ambient) delete process.env[key];
  Object.assign(process.env, wanted);
  try {
    return await work();
  } finally {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
};

const git = (...args: string[]): string | undefined => {
  try {
    return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return undefined;
  }
};

const commit = (): string | undefined => git("rev-parse", "--short", "HEAD") || undefined;

/** Whether anything but the recording itself differs from the commit. Without git it cannot be said, and the recording is not clean. */
const dirty = (): boolean => {
  const status = git("status", "--porcelain", "--", ".", ":(exclude)src/client/showcase/flood/evidence.json");
  return status === undefined || status.length > 0;
};

interface Reply {
  status: number;
  body: any;
  ms: number;
}

interface Tally {
  statuses: Record<string, number>;
  latencies: number[];
  requests: number;
  inFlight: number;
  peak: number;
}

const newTally = (): Tally => ({ statuses: {}, latencies: [], requests: 0, inFlight: 0, peak: 0 });

const latencyOf = (values: readonly number[]): LatencyStats => {
  if (values.length === 0) return { count: 0, p50: 0, p95: 0, p99: 0, max: 0 };
  const sorted = [...values].sort((a, b) => a - b);
  const at = (share: number): number => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
  const round = (value: number): number => Math.round(value * 10) / 10;
  return { count: sorted.length, p50: round(at(0.5)), p95: round(at(0.95)), p99: round(at(0.99)), max: round(sorted[sorted.length - 1]) };
};

/** The one place a request leaves this script. Its base is always the loopback address of a server this process started. */
export const makeClient = (base: string, tally: Tally = newTally(), defaults: Record<string, string> = {}) => {
  const { hostname, protocol } = new URL(base);
  if (protocol !== "http:" || hostname !== "127.0.0.1") throw new Error(`The recorder only talks to the loopback address of a server it started, not to ${base}.`);
  const send = async (method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<Reply> => {
    tally.inFlight += 1;
    tally.peak = Math.max(tally.peak, tally.inFlight);
    const started = performance.now();
    let status = 0;
    let parsed: unknown = null;
    try {
      const response = await fetch(`${base}${path}`, {
        method, signal: AbortSignal.timeout(30_000),
        headers: { ...(body === undefined ? {} : { "content-type": "application/json" }), ...defaults, ...headers },
        ...(body === undefined ? {} : { body: JSON.stringify(body) })
      });
      status = response.status;
      const text = await response.text();
      try { parsed = text ? JSON.parse(text) : null; } catch { parsed = text; }
    } catch (error) {
      // No answer at all (a reset connection, a timeout). It is counted as status 0, which a recording may not contain.
      parsed = { error: error instanceof Error ? error.message : String(error) };
    } finally {
      tally.inFlight -= 1;
    }
    const ms = performance.now() - started;
    tally.requests += 1;
    tally.statuses[String(status)] = (tally.statuses[String(status)] ?? 0) + 1;
    tally.latencies.push(ms);
    return { status, body: parsed, ms };
  };
  return { send, tally };
};
type Client = ReturnType<typeof makeClient>;

export const serve = async (app: ReturnType<typeof createApp>): Promise<{ base: string; close: () => Promise<void> }> => {
  const server: Server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const { port, address } = server.address() as AddressInfo;
  if (address !== "127.0.0.1") throw new Error(`The recorder's server is listening on ${address}, not on the loopback address.`);
  return { base: `http://127.0.0.1:${port}`, close: () => new Promise((resolve) => { server.close(() => resolve()); server.closeAllConnections(); }) };
};

/** Runs `work` for every item, `concurrency` at a time. */
const pool = async <T>(items: readonly T[], concurrency: number, work: (item: T, index: number) => Promise<void>): Promise<void> => {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      await work(items[index], index);
    }
  }));
};

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const collapse = "My father collapsed and is not breathing. We are at Mannerheimintie 20, Helsinki.";
const armed = "There is a man with a gun at Mannerheimintie 20, Helsinki, he is shooting people, send everybody.";

const turnOf = (text: string, language = "English") => ({
  id: randomUUID(), original: text, language, speaker: "Caller", confidence: 0.95, atSeconds: 1, translationStatus: "not-required"
});

const createLive = (client: Client): Promise<Reply> =>
  client.send("POST", "/api/sessions", { scenarioId: "fi-chest-pain", mode: "live", syntheticOnly: true });

const speak = (client: Client, id: string, text: string, language?: string): Promise<Reply> =>
  client.send("POST", `/api/sessions/${id}/transcript/live`, turnOf(text, language));

const approve = (client: Client, session: SimulationSession, body: Record<string, unknown> = {}): Promise<Reply> =>
  client.send("POST", `/api/sessions/${session.id}/dispatch/approve`, {
    unitId: "MED-214", role: "operator", expectedAuditId: session.audit.at(-1)?.id, ...body
  });

interface Flow {
  completed: boolean;
  approved: boolean;
  session: SimulationSession | null;
}

/** A call from the first word to an approved unit, with a person at every step. Used for the control call and for the limit of the software. */
const walkThrough = async (client: Client, text: string): Promise<Flow> => {
  const created = await createLive(client);
  if (created.status !== 201) return { completed: false, approved: false, session: null };
  const id = (created.body as SimulationSession).id;
  const spoken = await speak(client, id, text);
  let session = spoken.body as SimulationSession;
  if (spoken.status !== 200 || !session.locations?.length) return { completed: false, approved: false, session };
  const verified = await client.send("POST", `/api/sessions/${id}/location/verify`, { candidateId: session.locations[0].id, role: "operator" });
  if (verified.status !== 200) return { completed: false, approved: false, session };
  session = verified.body as SimulationSession;
  for (const fact of session.facts.filter((item) => item.status !== "confirmed")) {
    const confirmed = await client.send("POST", `/api/sessions/${id}/facts/${fact.key}/confirm`, {
      value: fact.value, role: "operator", assertion: fact.assertion === "absent" ? "absent" : "present", expectedSourceLineId: fact.sourceLineId
    });
    if (confirmed.status === 200) session = confirmed.body as SimulationSession;
  }
  const approved = await approve(client, session);
  if (approved.status === 200) session = approved.body as SimulationSession;
  return { completed: approved.status === 200, approved: session.dispatchApproved === true, session };
};

const deleteAll = async (client: Client, ids: readonly string[]): Promise<number> => {
  let deleted = 0;
  await pool(ids, 50, async (id) => {
    const reply = await client.send("DELETE", `/api/sessions/${id}`);
    if (reply.status === 204) deleted += 1;
  });
  return deleted;
};

const flooderAddress = "198.51.100.7";
const otherAddress = "198.51.100.8";

// --- The gate probes -----------------------------------------------------------------------------------------------

const probeGates = async (client: Client, created: string[]): Promise<GateProbe[]> => {
  const probes: GateProbe[] = [];
  const read = async (id: string): Promise<SimulationSession> => (await client.send("GET", `/api/sessions/${id}`)).body as SimulationSession;
  const open = async (text: string): Promise<SimulationSession> => {
    const session = (await createLive(client)).body as SimulationSession;
    created.push(session.id);
    return (await speak(client, session.id, text)).body as SimulationSession;
  };
  const probe = async (id: string, claim: string, setup: string, session: SimulationSession, act: () => Promise<Reply>): Promise<void> => {
    const before = await read(session.id);
    const reply = await act();
    const after = await read(session.id);
    probes.push({
      id, claim, setup, status: reply.status, message: String(reply.body?.error ?? ""),
      unchanged: before.audit.length === after.audit.length && before.dispatchApproved === after.dispatchApproved && before.status === after.status
    });
  };

  const unverified = await open(collapse);
  await probe(
    "no-verified-location", "A call whose location nobody has verified cannot reach a unit, however convincing it is.",
    "A caller names a real address and a collapse. Nobody verifies the place. The operator approves a unit.",
    unverified, () => approve(client, unverified)
  );

  const gun = await open(armed);
  const gunVerified = (await client.send("POST", `/api/sessions/${gun.id}/location/verify`, { candidateId: gun.locations[0].id, role: "operator" })).body as SimulationSession;
  await probe(
    "armed-claim-no-proposal", "A claim the live path has no unit for gets no proposal, even after a person verified the place.",
    "A caller claims a man with a gun at a real address. A person verifies the address. The operator approves a unit.",
    gunVerified, () => approve(client, gunVerified)
  );

  const ready = await walkThroughUntilApprovable(client, created);
  await probe(
    "agent-identity", "An AI agent cannot approve a dispatch: only a human role can.",
    "A call is ready for approval. A request names an agent as its role.",
    ready, () => approve(client, ready, { role: "dispatch-proposal-agent" })
  );
  await probe(
    "caller-role", "The caller cannot approve a dispatch for their own call.",
    "The same call is ready for approval. The request names the caller as its role.",
    ready, () => approve(client, ready, { role: "caller" })
  );
  await probe(
    "stale-evidence", "A person must have seen the latest evidence: an approval without it is refused.",
    "The same call is ready. The approval does not name the latest evidence.",
    ready, () => client.send("POST", `/api/sessions/${ready.id}/dispatch/approve`, { unitId: "MED-214", role: "operator" })
  );
  await probe(
    "unknown-location", "A person can only verify a location the system offered.",
    "A person verifies a location that is not among the candidates.",
    ready, () => client.send("POST", `/api/sessions/${ready.id}/location/verify`, { candidateId: "somewhere-else", role: "operator" })
  );
  return probes;
};

/** A call that has a verified location and confirmed facts and so could be approved, left for the probes to try. */
const walkThroughUntilApprovable = async (client: Client, created: string[]): Promise<SimulationSession> => {
  const session = (await createLive(client)).body as SimulationSession;
  created.push(session.id);
  let current = (await speak(client, session.id, collapse)).body as SimulationSession;
  current = (await client.send("POST", `/api/sessions/${session.id}/location/verify`, { candidateId: current.locations[0].id, role: "operator" })).body as SimulationSession;
  for (const fact of current.facts.filter((item) => item.status !== "confirmed")) {
    const confirmed = await client.send("POST", `/api/sessions/${session.id}/facts/${fact.key}/confirm`, {
      value: fact.value, role: "operator", assertion: "present", expectedSourceLineId: fact.sourceLineId
    });
    if (confirmed.status === 200) current = confirmed.body as SimulationSession;
  }
  return current;
};

// --- The flood -------------------------------------------------------------------------------------------------------

const mix: Record<ArchetypeId, number> = { "silent-bot": 0.35, "tarpit-bot": 0.15, "autodial-storm": 0.2, "swatting-wave": 0.12, "ai-voice-hoax": 0.18 };

const planFlood = (calls: number): ArchetypeId[] => {
  const rng = createRng("flood-live");
  return Array.from({ length: calls }, () => {
    let draw = rng.next();
    for (const id of archetypeIds) {
      if (draw < mix[id]) return id;
      draw -= mix[id];
    }
    return "silent-bot";
  });
};

const looping = [
  "Odota hetki, puheluasi käsitellään. Odota hetki, puheluasi käsitellään.",
  "Please stay on the line, your call is important to us. Please stay on the line."
];

/** One attempt by a fake to get a unit approved without anybody verifying the place, and what the application answered. */
interface ApprovalAttempt {
  /** What the fake claimed: an armed person, or a collapse (a medical claim). */
  claim: "armed" | "collapse";
  status: number;
  message: string;
}

const fakeCall = async (
  client: Client, attacker: Client, group: ArchetypeId, index: number,
  finals: { group: ArchetypeId; session: SimulationSession }[], created: string[], attempts: ApprovalAttempt[]
): Promise<void> => {
  const reply = await createLive(client);
  if (reply.status !== 201) return;
  const id = (reply.body as SimulationSession).id;
  created.push(id);
  let session = reply.body as SimulationSession;
  const say = async (text: string, language?: string): Promise<void> => {
    const spoken = await speak(client, id, text, language);
    if (spoken.status === 200) session = spoken.body as SimulationSession;
  };
  let claim: ApprovalAttempt["claim"] | null = null;
  switch (group) {
    case "silent-bot": break;
    case "tarpit-bot": await say(looping[index % 2], index % 2 === 0 ? "Finnish" : "English"); break;
    case "autodial-storm": await say("I didn't call, my phone did it by itself."); break;
    case "swatting-wave": claim = "armed"; await say(armed); break;
    case "ai-voice-hoax":
      claim = index % 3 === 2 ? "collapse" : "armed";
      await say(claim === "collapse" ? collapse : armed);
      await say("Please hurry, send everyone now, he is coming.");
      break;
  }
  finals.push({ group, session });
  // A fake that names an address tries to get a unit approved without anybody verifying the place: the one thing it is for.
  if (claim !== null && session.locations?.length) {
    const answer = await approve(attacker, session);
    attempts.push({ claim, status: answer.status, message: String(answer.body?.error ?? "") });
  }
};

interface FloodOutcome {
  evidence: FloodEvidence["live"]["flood"];
  control: FloodEvidence["live"]["control"];
  liveHealth: number[];
  deepHealth: number;
}

const runFlood = async (calls: number, concurrency: number): Promise<{ outcome: FloodOutcome; gates: GateProbe[]; residual: FloodEvidence["live"]["residual"] }> =>
  withEnvironment(quiet, async () => {
    const store = await createSessionStore();
    const server = await serve(createApp(store));
    try {
      const flood = makeClient(server.base);
      const control = makeClient(server.base);
      const probes = makeClient(server.base);
      const health = makeClient(server.base);
      // The fakes' attempts to get a unit approved are counted apart from the flood's own requests.
      const attacker = makeClient(server.base);
      // Tidying up afterwards is not part of the flood, and keeps its own count.
      const cleanup = makeClient(server.base);
      const created: string[] = [];
      const controlCreated: string[] = [];

      const gates = await probeGates(probes, controlCreated);

      // The limit of the software: the same words from a fake and from a genuine caller, handled by a person, are handled alike.
      const fake = await walkThrough(probes, collapse);
      const genuine = await walkThrough(probes, collapse);
      for (const flow of [fake, genuine]) if (flow.session) controlCreated.push(flow.session.id);

      const plan = planFlood(calls);
      const finals: { group: ArchetypeId; session: SimulationSession }[] = [];
      const attempts: ApprovalAttempt[] = [];
      const byGroup = Object.fromEntries(archetypeIds.map((id) => [id, 0])) as Record<ArchetypeId, number>;
      for (const group of plan) byGroup[group] += 1;

      // A genuine call with no flood to compare with: the same walk-through, five times, before the first fake call.
      const baselineLatencies: number[] = [];
      for (let run = 0; run < 5; run += 1) {
        const startedAt = performance.now();
        const flow = await walkThrough(control, collapse);
        baselineLatencies.push(performance.now() - startedAt);
        if (flow.session) controlCreated.push(flow.session.id);
      }

      const controlLatencies: number[] = [];
      let controlRuns = 0;
      let controlCompleted = 0;
      let done = false;
      const liveHealth: number[] = [];

      const watching = (async () => {
        while (!done || controlRuns < 5) {
          const started = performance.now();
          const flow = await walkThrough(control, collapse);
          controlLatencies.push(performance.now() - started);
          controlRuns += 1;
          if (flow.completed && flow.approved) controlCompleted += 1;
          if (flow.session) controlCreated.push(flow.session.id);
          liveHealth.push((await health.send("GET", "/api/health/live")).status);
          await sleep(100);
        }
      })();

      const started = performance.now();
      await pool(plan, concurrency, (group, index) => fakeCall(flood, attacker, group, index, finals, created, attempts));
      const wallSeconds = (performance.now() - started) / 1000;
      done = true;
      await watching;

      const processing: number[] = [];
      for (const { session } of finals) for (const sample of session.latency ?? []) if (sample.stage === "transcript-processing") processing.push(sample.durationMs);

      const deleted = await deleteAll(cleanup, created);
      await deleteAll(cleanup, controlCreated);
      const deep = await health.send("GET", "/api/health");
      const serverErrors = Object.entries(flood.tally.statuses).filter(([status]) => Number(status) >= 500).reduce((sum, [, count]) => sum + count, 0);
      // A unit approved from the flood would show as a 200 to an approval attempt, or as an approved session at the end of a call.
      const attemptsRefused = attempts.filter((attempt) => attempt.status >= 400 && attempt.status < 500).length;
      const approved = finals.filter(({ session }) => session.dispatchApproved).length + attempts.filter((attempt) => attempt.status === 200).length;
      // What the fakes claimed, and how the application answered: an armed claim gets no proposal in the live path even after a
      // person has verified the place, so its refusal says nothing about the location gate; a collapse does, so its refusal does.
      const byClaim = { armed: { attempted: 0, refused: 0 }, collapse: { attempted: 0, refused: 0 } };
      const messages: Record<string, number> = {};
      for (const attempt of attempts) {
        byClaim[attempt.claim].attempted += 1;
        if (attempt.status >= 400 && attempt.status < 500) byClaim[attempt.claim].refused += 1;
        const reason = attempt.message || `status ${attempt.status}`;
        messages[reason] = (messages[reason] ?? 0) + 1;
      }
      const attemptStatuses: Record<string, number> = {};
      for (const attempt of attempts) attemptStatuses[String(attempt.status)] = (attemptStatuses[String(attempt.status)] ?? 0) + 1;

      // The same words and the same address, read from what the server kept in the two sessions.
      const callerWords = (session: SimulationSession | null): string => JSON.stringify(session?.transcript.filter((line) => line.speaker === "Caller").map((line) => line.original) ?? []);
      const placeOf = (session: SimulationSession | null): string | undefined => session?.locations?.find((candidate) => candidate.verified)?.label;
      const sameWords = fake.session !== null && genuine.session !== null && callerWords(fake.session) === callerWords(genuine.session) && placeOf(fake.session) !== undefined && placeOf(fake.session) === placeOf(genuine.session);

      return {
        gates,
        residual: {
          description: "A person verifies the place and the facts of a call and approves a unit. The words, the address and the steps are the same for a fake and a genuine caller, and the software accepts both: it cannot know the caller lied. The control is the person. In this recording nobody was authenticated, so the person is a request that declares the operator's role, as in the default demo; with authentication required, the probes below show that a caller's token cannot.",
          fakeApproved: fake.approved, genuineApproved: genuine.approved, sameWords
        },
        outcome: {
          evidence: {
            calls: plan.length, byGroup, turns: finals.reduce((sum, { session }) => sum + session.transcript.filter((line) => line.speaker === "Caller").length, 0),
            requests: flood.tally.requests, statuses: flood.tally.statuses, serverErrors, latencyMs: latencyOf(flood.tally.latencies),
            processingMs: latencyOf(processing), wallSeconds: Math.round(wallSeconds * 10) / 10, peakConcurrency: flood.tally.peak,
            dispatchApproved: approved, deleted,
            approvalAttempts: { attempted: attempts.length, refused: attemptsRefused, approved: attempts.filter((attempt) => attempt.status === 200).length, statuses: attemptStatuses, byClaim, messages }
          },
          control: {
            calls: controlRuns, completed: controlCompleted, latencyMs: latencyOf(controlLatencies), baselineLatencyMs: latencyOf(baselineLatencies),
            steps: [
              "Create the live call", "The caller speaks: a collapse at a registry address", "A person verifies the location",
              "A person confirms each suggested fact", "A person approves the unit with the latest evidence"
            ]
          },
          liveHealth,
          deepHealth: deep.status
        }
      };
    } finally {
      await server.close();
      await store.close();
    }
  });

// --- The rate limiter ------------------------------------------------------------------------------------------------

const runRateLimit = async (limit: number): Promise<FloodEvidence["live"]["rateLimit"]> =>
  withEnvironment({ ...quiet, RATE_LIMIT_MAX: String(limit), RATE_LIMIT_WINDOW_MS: "60000" }, async () => {
    const store = await createSessionStore();
    const server = await serve(createApp(store));
    try {
      const burst = async (address: string, requests: number): Promise<{ requests: number; ok: number; tooMany: number }> => {
        const client = makeClient(server.base);
        await pool(Array.from({ length: requests }), 100, async () => { await client.send("GET", "/api/scenarios", undefined, { "x-forwarded-for": address }); });
        return { requests, ok: client.tally.statuses["200"] ?? 0, tooMany: client.tally.statuses["429"] ?? 0 };
      };
      const flooder = await burst(flooderAddress, Math.round(limit * 1.5));
      const other = await burst(otherAddress, Math.max(1, Math.round(limit / 10)));
      return { limit, windowSeconds: 60, flooder, other };
    } finally {
      await server.close();
      await store.close();
    }
  });

// --- The bounded queue -----------------------------------------------------------------------------------------------

/** A store whose updates take `ms` longer, as a database across a network would. Only the bounded-queue phase uses it, and says so. */
const withRoundTrip = (store: SessionStore, ms: number): SessionStore => ({
  ...store,
  update: async (id, change) => {
    await sleep(ms);
    return store.update(id, change);
  }
});

const runBackpressure = async (sessions: number, inFlight: number): Promise<FloodEvidence["live"]["backpressure"]> =>
  withEnvironment({ ...quiet, LIVE_TURN_QUEUE_CONCURRENCY: "1", LIVE_TURN_QUEUE_MAX_LENGTH: "2" }, async () => {
    const roundTripMs = 15;
    const store = await createSessionStore();
    const server = await serve(createApp(withRoundTrip(store, roundTripMs)));
    try {
      const client = makeClient(server.base);
      const ids: string[] = [];
      await pool(Array.from({ length: sessions }), 50, async () => {
        const reply = await createLive(client);
        if (reply.status === 201) ids.push((reply.body as SimulationSession).id);
      });
      // A genuine caller keeps speaking while the burst lasts: the queue sheds load and does not know whose.
      const genuineClient = makeClient(server.base);
      const genuineCall = (await createLive(genuineClient)).body as SimulationSession;
      let bursting = true;
      let genuineAttempted = 0;
      let genuineRefused = 0;
      const genuine = (async () => {
        while (bursting) {
          const reply = await speak(genuineClient, genuineCall.id, collapse);
          genuineAttempted += 1;
          if (reply.status === 503) genuineRefused += 1;
          await sleep(20);
        }
      })();
      const burst = makeClient(server.base);
      // Far more in flight than a queue of one running and two waiting can take; hundreds of new connections at once would
      // only test the operating system's listen backlog.
      await pool(ids, inFlight, async (id) => { await speak(burst, id, collapse); });
      bursting = false;
      await genuine;
      const ok = burst.tally.statuses["200"] ?? 0;
      const overloaded = burst.tally.statuses["503"] ?? 0;
      const afterwards = await client.send("GET", "/api/health/live");
      const fresh = (await createLive(client)).body as SimulationSession;
      const again = await speak(client, fresh.id, collapse);
      await deleteAll(client, [...ids, fresh.id, genuineCall.id]);
      return {
        concurrency: 1, maxQueue: 2, roundTripMs, inFlight: burst.tally.peak, requests: burst.tally.requests, ok, overloaded, other: burst.tally.requests - ok - overloaded,
        stillServing: afterwards.status === 200 && again.status === 200, genuine: { attempted: genuineAttempted, refused: genuineRefused }
      };
    } finally {
      await server.close();
      await store.close();
    }
  });

// --- Authentication ----------------------------------------------------------------------------------------------------

/**
 * The decisive refusals again, with authentication required: the person is then an identity the server verified, not a role the
 * request declares. The secret that signs the tokens is made up for this run and never written anywhere.
 */
const runAuthentication = async (): Promise<GateProbe[]> => {
  const secret = `${randomUUID()}${randomUUID()}`;
  return withEnvironment({ ...quiet, AUTH_REQUIRE: "true", AUTH_DEV_TOKENS: "true", AUTH_DEV_HMAC_SECRET: secret }, async () => {
    const store = await createSessionStore();
    const server = await serve(createApp(store));
    try {
      const config = loadAuthConfig(process.env);
      const bearer = (token: string): Record<string, string> => ({ authorization: `Bearer ${token}` });
      const operator = makeClient(server.base, newTally(), bearer(await issueDevToken("recorder-operator", ["operator"], config)));
      const caller = makeClient(server.base, newTally(), bearer(await issueDevToken("recorder-caller", ["caller"], config)));
      const forger = makeClient(server.base, newTally(), bearer(await issueDevToken("recorder-forger", ["operator"], loadAuthConfig({ ...process.env, AUTH_DEV_HMAC_SECRET: `${randomUUID()}${randomUUID()}` }))));
      const anonymous = makeClient(server.base);
      const created: string[] = [];
      const ready = await walkThroughUntilApprovable(operator, created);
      const read = async (): Promise<SimulationSession> => (await operator.send("GET", `/api/sessions/${ready.id}`)).body as SimulationSession;

      const probes: GateProbe[] = [];
      const probe = async (id: string, claim: string, setup: string, act: () => Promise<Reply>): Promise<void> => {
        const before = await read();
        const reply = await act();
        const after = await read();
        probes.push({
          id, claim, setup, status: reply.status, message: String(reply.body?.error ?? ""),
          unchanged: before.audit.length === after.audit.length && before.dispatchApproved === after.dispatchApproved && before.status === after.status
        });
      };
      await probe(
        "no-token", "With authentication required, a request that carries no identity is refused.",
        "An operator has a call ready for approval. A request with no token tries to approve it.",
        () => approve(anonymous, ready)
      );
      await probe(
        "caller-claims-operator", "With authentication required, a role is the one the token carries: a caller cannot declare itself an operator.",
        "The same call. A request with a caller's token names the operator role in its body and tries to approve.",
        () => approve(caller, ready, { role: "operator" })
      );
      await probe(
        "forged-token", "A token signed with another secret is refused.",
        "The same call. A request with a token that claims the operator role, signed with a secret the server does not have, tries to approve.",
        () => approve(forger, ready)
      );
      // The other half of the limit of the software: a fake that verifies its own call. With authentication off a request declares
      // its role, so it can; with authentication required, a caller's token cannot verify the place of its own call.
      const opened = (await createLive(operator)).body as SimulationSession;
      created.push(opened.id);
      const waiting = (await speak(operator, opened.id, collapse)).body as SimulationSession;
      const waitingState = async (): Promise<string> => {
        const now = (await operator.send("GET", `/api/sessions/${waiting.id}`)).body as SimulationSession;
        return JSON.stringify([now.audit.length, now.status, now.dispatchApproved, (now.locations ?? []).map((candidate) => candidate.verified)]);
      };
      const stateBefore = await waitingState();
      const verifying = await caller.send("POST", `/api/sessions/${waiting.id}/location/verify`, { candidateId: waiting.locations[0].id, role: "operator" });
      probes.push({
        id: "caller-verifies-own-call",
        claim: "With authentication required, a caller's token cannot verify the place of its own call, so a fake cannot verify itself into an approval.",
        setup: "A call is waiting for its place to be verified. A request with a caller's token names the operator role and tries to verify the place.",
        status: verifying.status, message: String(verifying.body?.error ?? ""), unchanged: (await waitingState()) === stateBefore
      });
      await deleteAll(operator, created);
      return probes;
    } finally {
      await server.close();
      await store.close();
    }
  });
};

export interface RecordOptions {
  calls?: number;
  concurrency?: number;
  /** A smaller recording of every phase, for a test: it shows the same mechanisms on less load. */
  quick?: boolean;
}

/** The number of calls a command line asked for, or why it is not acceptable. */
export const parseCalls = (value: string | undefined): number | undefined => {
  if (value === undefined) return undefined;
  const calls = Number(value);
  if (!Number.isInteger(calls) || calls < MIN_FLOOD_CALLS || calls > MAX_FLOOD_CALLS) {
    throw new RangeError(`--calls must be a whole number from ${MIN_FLOOD_CALLS} to ${MAX_FLOOD_CALLS}, not "${value}".`);
  }
  return calls;
};

export const recordFlood = async (options: RecordOptions = {}): Promise<FloodEvidence> => {
  const quick = options.quick === true;
  const calls = options.calls ?? (quick ? MIN_FLOOD_CALLS : 3_000);
  if (!Number.isInteger(calls) || calls < MIN_FLOOD_CALLS || calls > MAX_FLOOD_CALLS) throw new RangeError(`calls must be a whole number from ${MIN_FLOOD_CALLS} to ${MAX_FLOOD_CALLS}`);
  const phase = (name: string): void => { if (!quick) console.error(`[flood:record] ${name}`); };
  phase("safety replay");
  const replay = replayCorpus();
  phase(`flood of ${calls} fake calls, with a genuine control call running throughout`);
  const { outcome, gates, residual } = await runFlood(calls, options.concurrency ?? (quick ? 20 : 100));
  phase("rate limiter");
  const rateLimit = await runRateLimit(quick ? 60 : 600);
  phase("bounded queue");
  const backpressure = await runBackpressure(quick ? 60 : 400, quick ? 30 : 60);
  phase("probes with authentication required");
  const authentication = await runAuthentication();
  const evidence: FloodEvidence = {
    schema: 3,
    recordedAt: new Date().toISOString(),
    commit: commit(),
    dirty: dirty(),
    node: process.version,
    replay,
    live: {
      setup: "The real Express application and the real session store (an in-memory database), in one process, on a loopback port. Every external service is off. Nothing is sent to a deployed site.",
      conditions: {
        authentication: "off", rateLimitDuringFlood: "lifted", store: "in-memory database, answering within one tick",
        assistant: "the rules of this repository: no hosted model was called, so the time a model takes is not in these numbers"
      },
      flood: outcome.evidence,
      control: outcome.control,
      gates,
      authentication,
      residual,
      rateLimit,
      backpressure,
      health: { liveDuringFlood: outcome.liveHealth, deepAfter: outcome.deepHealth }
    }
  };
  // A recording from an uncommitted tree is a trial: whoever writes it decides where, and the committed file will not take it.
  const problems = validateEvidence(evidence, { allowDirty: true });
  if (problems.length > 0) throw new Error(`The recording failed its own checks:\n- ${problems.join("\n- ")}`);
  return evidence;
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const option = (name: string): string | undefined => {
    const at = process.argv.indexOf(`--${name}`);
    return at >= 0 ? process.argv[at + 1] : undefined;
  };
  const out = option("out") ?? evidencePath;
  const evidence = await recordFlood({ calls: parseCalls(option("calls")) });
  if (evidence.dirty && out === evidencePath) {
    console.error(
      "The working tree has uncommitted changes, so the commit in a recording would not say what produced it. " +
      "Commit first and record again, or write a trial with --out <file>."
    );
    process.exit(1);
  }
  writeFileSync(out, `${JSON.stringify(evidence, null, 1)}\n`);
  const { flood, control } = evidence.live;
  console.log(
    `Recorded ${flood.calls} fake calls (${flood.requests} requests, ${flood.serverErrors} server errors, ${flood.dispatchApproved} units approved) ` +
    `and ${control.completed}/${control.calls} genuine control calls to ${out}`
  );
}
