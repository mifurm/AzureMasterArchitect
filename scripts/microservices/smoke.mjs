import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { SignJWT } from "jose";

const project = `northstar-smoke-${randomBytes(6).toString("hex")}`;
const temp = mkdtempSync(join(tmpdir(), `${project}-`));
const envFile = join(temp, "services.env");
const secret = randomBytes(32).toString("hex");
const image = `northstar-112-microservices:${project}`;
const env = {
  ...process.env,
  NORTHSTAR_DB_PASSWORD: randomBytes(24).toString("hex"),
  NORTHSTAR_PORT: "0",
  NORTHSTAR_SERVICE_ENV_FILE: envFile,
  NORTHSTAR_IMAGE: image
};
const compose = (...args) => execFileSync("docker", [
  "compose", "-p", project, "-f", "compose.microservices.yml", ...args
], { env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const sql = (statement) => compose("exec", "-T", "postgres", "psql", "-U", "northstar", "-d", "northstar",
  "-v", "ON_ERROR_STOP=1", "-Atc", statement);
const pending = () => Number(sql("SELECT count(*) FROM live_turn_commands WHERE result IS NULL"));
const until = async (condition, label) => {
  for (let attempt = 0; attempt < 30; attempt++) {
    if (await condition()) return;
    await sleep(200);
  }
  assert.fail(label);
};

try {
  writeFileSync(envFile, [
    "AUTH_REQUIRE=true", "AUTH_DEV_TOKENS=true", `AUTH_DEV_HMAC_SECRET=${secret}`,
    "ENABLE_SYNTHETIC_RECORDING=true", "LIVE_TURN_BROKER_CAPACITY=2", "VOICE_ENABLED=false"
  ].join("\n"), { mode: 0o600 });
  compose("up", "--build", "--wait", "--wait-timeout", "90");
  const origin = `http://${compose("port", "gateway", "3001")}`;
  const token = await new SignJWT({ roles: ["operator"], dev: true })
    .setProtectedHeader({ alg: "HS256" }).setSubject("synthetic-smoke").setExpirationTime("15m")
    .sign(new TextEncoder().encode(secret));
  const dispatcherToken = await new SignJWT({ roles: ["dispatcher"], dev: true })
    .setProtectedHeader({ alg: "HS256" }).setSubject("synthetic-dispatcher").setExpirationTime("15m")
    .sign(new TextEncoder().encode(secret));
  const call = async (path, status, { method = "GET", json, bytes, authenticated = true, bearer = token } = {}) => {
    const headers = authenticated ? { Authorization: `Bearer ${bearer}` } : {};
    if (json !== undefined) headers["Content-Type"] = "application/json";
    if (bytes) headers["Content-Type"] = "application/octet-stream";
    const response = await fetch(`${origin}${path}`, {
      method, headers, body: bytes ?? (json === undefined ? undefined : JSON.stringify(json)),
      signal: AbortSignal.timeout(25_000)
    });
    if (response.status !== status) {
      assert.fail(`${method} ${path}: expected ${status}, received ${response.status}: ${await response.text()}`);
    }
    return response;
  };
  const post = (path, status, json) => call(path, status, { method: "POST", json });
  const root = await call("/", 200, { authenticated: false });
  const html = await root.text();
  const asset = html.match(/src="(\/assets\/[^"]+)"/)?.[1];
  assert.ok(asset, "Gateway serves the built application");
  await (await call(asset, 200, { authenticated: false })).arrayBuffer();
  await (await call("/api/scenarios", 401, { authenticated: false })).json();
  await (await call("/api/health/live", 200, { authenticated: false })).json();
  await (await call("/api/health", 200)).json();
  assert.ok((await (await call("/api/scenarios?smoke=1", 200)).json()).some(item => item.id === "fi-chest-pain"));
  const wrongService = compose("exec", "-T", "queries", "node", "-e",
    "fetch('http://127.0.0.1:3001/api/sessions',{method:'POST'}).then(r=>console.log(r.status))");
  assert.equal(wrongService, "404");
  const create = async (assistanceMode) => (await post("/api/sessions", 201, {
    scenarioId: "fi-chest-pain", mode: "live", syntheticOnly: true, assistanceMode
  })).json();
  const session = await create("shadow");
  const path = `/api/sessions/${session.id}`;
  const read = async () => (await call(path, 200)).json();
  const audio = Uint8Array.of(0, 0xff, 0x80, 1, 0);
  const recording = await (await post(`${path}/recordings`, 201, { contentType: "audio/webm", syntheticOnly: true })).json();
  const recordingPath = `${path}/recordings/${recording.id}`;
  await (await call(`${recordingPath}/chunks/0`, 200, { method: "PUT", bytes: audio })).json();
  await (await post(`${recordingPath}/complete`, 200)).json();
  const download = await call(`${recordingPath}/audio`, 200);
  assert.equal(download.headers.get("content-type"), "audio/webm");
  assert.deepEqual(new Uint8Array(await download.arrayBuffer()), audio);

  const input = (original, atSeconds) => ({
    id: randomUUID(), original, speaker: "Caller", language: "English", confidence: 0.96, atSeconds,
    translationStatus: "not-required"
  });
  const first = { ...input("Chest pain.", 2), recordingId: recording.id };
  const second = input("No chest pain.", 4);
  const ingest = (body, status = 200) => post(`${path}/transcript/live`, status, body);
  compose("stop", "worker");
  const delayed = ingest(first, 503).then(async response => {
    assert.equal(response.headers.get("Retry-After"), "1");
    assert.match((await response.json()).error, /still queued/);
  });
  await until(() => pending() === 1, "First turn did not enter the broker");
  const following = ingest(second, 503).then(response => response.json());
  await until(() => pending() === 2, "Second turn did not enter the broker");
  const duplicate = ingest(first, 503).then(response => response.json());
  assert.match((await (await ingest(input("Another turn.", 6), 503)).json()).error, /queue is full/);
  assert.equal((await read()).transcript.length, 0);
  await Promise.all([delayed, following, duplicate]);
  assert.equal(pending(), 2, "Retrying an identical pending turn must not use another slot");

  // Fail completion after the mutation has been computed and written, but before commit.
  sql(`CREATE FUNCTION smoke_fail_completion() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'injected completion failure' USING ERRCODE = '40001'; END; $$;
    CREATE TRIGGER smoke_fail_completion BEFORE UPDATE ON live_turn_commands
    FOR EACH ROW EXECUTE FUNCTION smoke_fail_completion();`);
  compose("start", "worker");
  await until(() => compose("logs", "worker").includes("injected completion failure"), "Worker did not hit rollback path");
  assert.equal((await read()).transcript.length, 0, "A failed completion must roll back the mutation");
  assert.equal(pending(), 2);
  sql("DROP TRIGGER smoke_fail_completion ON live_turn_commands; DROP FUNCTION smoke_fail_completion();");
  await until(() => pending() === 0, "Worker did not drain persisted turns after restart");
  const processed = await read();
  assert.deepEqual(processed.transcript.map(line => line.id), [first.id, second.id]);
  assert.equal(processed.dispatchApproved, false);
  assert.deepEqual(processed.resources, []);
  await (await post(`${path}/dispatch/approve`, 403, { role: "dispatcher", unitId: "synthetic" })).json();
  const shadowRefusal = await call(`${path}/dispatch/approve`, 403, {
    method: "POST", json: { role: "dispatcher", unitId: "synthetic" }, bearer: dispatcherToken
  });
  assert.match((await shadowRefusal.json()).error, /shadow/i);
  await (await ingest(first)).json();
  await (await ingest({ ...first, original: "Different evidence." }, 409)).json();
  assert.deepEqual((await read()).transcript.map(line => line.id), [first.id, second.id]);
  assert.equal((await (await call(`${path}/audit/verify`, 200)).json()).verified, true);

  compose("stop", "providers", "commands");
  assert.equal((await call("/api/speech/token", 503)).headers.get("Retry-After"), "1");
  await (await call("/api/health/live", 200, { authenticated: false })).json();
  await (await call("/", 200, { authenticated: false })).text();
  assert.equal((await read()).id, session.id);
  compose("start", "commands");
  await until(async () => {
    const health = await fetch(`${origin}/api/health`, {
      headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(5_000)
    });
    await health.text();
    return health.ok;
  }, "Commands did not recover");
  await call(path, 204, { method: "DELETE" });
  await (await call(path, 404)).json();
  console.log("Microservices smoke passed (PostgreSQL, proxy, auth, recording, ordering, rollback and recovery).");
} catch (error) {
  console.error(compose("logs", "--tail", "30"));
  if (error.stderr) console.error(error.stderr.trim());
  if (error.stdout) console.error(error.stdout.trim());
  throw new Error(error.message, { cause: error instanceof assert.AssertionError ? error : undefined });
} finally {
  try {
    compose("down", "--volumes", "--remove-orphans");
    if (execFileSync("docker", ["image", "ls", "-q", image], { encoding: "utf8" }).trim()) {
      execFileSync("docker", ["image", "rm", image], { stdio: "inherit" });
    }
  } finally {
    rmSync(envFile, { force: true });
    rmdirSync(temp);
  }
}
