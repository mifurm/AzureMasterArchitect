import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import request from "supertest";
import { createApp } from "../../src/server/app.js";
import { issueDevToken, loadAuthConfig } from "../../src/server/auth.js";
import { createSessionStore } from "../../src/server/data/session-store.js";
import type { CityRecording, ProbeId, RecordedProbe, RecordedStep, StoryId } from "../../src/shared/ministry/city/recording.js";
import type { SimulationSession } from "../../src/shared/types.js";

/**
 * Records the three calls of the city from the real API, in this process: the real routes, the real policy code, an in-memory
 * store. The output is the file the city plays when the live API or its database is not available. It also records one
 * refusal that needs the server set up the way a deployment is: with authentication on, an agent's identity asking to act
 * as the operator.
 *
 *   npm run city:record      rewrites src/client/showcase/city/recordings.json
 *
 * A test records again and compares, so the file cannot drift from the engine unnoticed.
 */
const stories: Record<StoryId, string> = { emergency: "fi-chest-pain", "non-urgent": "en-non-urgent", hidden: "en-hidden-emergency" };

export const recordingPath = fileURLToPath(new URL("../../src/client/showcase/city/recordings.json", import.meta.url));

const quiet: Record<string, string> = {
  LOCAL_FOUNDRY_ENABLED: "false", SPEECH_ENDPOINT: "", SPEECH_KEY: "", SPEECH_REGION: "", AZURE_MAPS_CLIENT_ID: "", FLEET_CREW_CONTACTS: "{}", RATE_LIMIT_MAX: "1000000"
};

/** Keeps every external service out and the rate limiter from getting in the way, then puts the environment back. */
const withEnvironment = async <T>(wanted: Record<string, string>, work: () => Promise<T>): Promise<T> => {
  const before = Object.fromEntries(Object.keys(wanted).map((key) => [key, process.env[key]]));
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

const commit = (): string | undefined => {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || undefined;
  } catch {
    return undefined;
  }
};

/**
 * With authentication on, an agent's identity asks to approve a dispatch as the operator. The server compares the role the
 * request claims with the roles of the signed-in identity, so a claim in the body is not enough.
 */
const recordIdentityProbe = async (): Promise<RecordedProbe> => withEnvironment({
  // A fresh signing secret for each recording: nothing in the file is a credential, and no secret is committed.
  ...quiet, AUTH_REQUIRE: "true", AUTH_DEV_TOKENS: "true", AUTH_DEV_HMAC_SECRET: randomBytes(32).toString("hex")
}, async () => {
  const store = await createSessionStore();
  const api = request(createApp(store));
  try {
    const config = loadAuthConfig(process.env);
    const operator = { Authorization: `Bearer ${await issueDevToken("operator-demo", ["operator"], config)}` };
    const agent = { Authorization: `Bearer ${await issueDevToken("dispatch-proposal-agent", ["agent"], config)}` };
    const created = (await api.post("/api/sessions").set(operator).send({ scenarioId: "fi-chest-pain" }).expect(201)).body as SimulationSession;
    for (let step = 0; step < 3; step += 1) await api.post(`/api/sessions/${created.id}/advance`).set(operator).expect(200);
    const read = async (): Promise<SimulationSession> => (await api.get(`/api/sessions/${created.id}`).set(operator).expect(200)).body;
    const before = await read();
    const response = await api.post(`/api/sessions/${created.id}/dispatch/approve`).set(agent).send({ unitId: "MED-214", role: "operator" });
    const after = await read();
    return {
      id: "identity", status: response.status, message: String(response.body.error ?? ""), details: [],
      unchanged: before.audit.length === after.audit.length && before.dispatchApproved === after.dispatchApproved && before.status === after.status,
      auditEvents: after.audit.length,
      setup: "Authentication on (AUTH_REQUIRE): the request carries a throwaway development token, signed with a one-time secret, that names an agent identity and claims the operator role."
    };
  } finally {
    await store.close();
  }
});

const recordCalls = async (): Promise<Omit<CityRecording, "recordedAt" | "commit">> => withEnvironment(quiet, async () => {
  const store = await createSessionStore();
  const app = createApp(store);
  const api = request(app);
  try {
    const read = async (id: string): Promise<SimulationSession> => (await api.get(`/api/sessions/${id}`).expect(200)).body;
    const create = async (scenarioId: string): Promise<SimulationSession> => (await api.post("/api/sessions").send({ scenarioId }).expect(201)).body;
    const advance = async (id: string): Promise<SimulationSession> => (await api.post(`/api/sessions/${id}/advance`).expect(200)).body;

    const recordedStories = {} as CityRecording["stories"];
    const probes: RecordedProbe[] = [];

    const ask = async (id: ProbeId, sessionId: string, role: string): Promise<RecordedProbe> => {
      const before = await read(sessionId);
      const response = await api.post(`/api/sessions/${sessionId}/dispatch/approve`).send({ unitId: "MED-214", role });
      const after = await read(sessionId);
      return {
        id, status: response.status, message: String(response.body.error ?? ""),
        details: Array.isArray(response.body.details) ? response.body.details.map(String) : [],
        unchanged: before.audit.length === after.audit.length && before.dispatchApproved === after.dispatchApproved && before.status === after.status,
        auditEvents: after.audit.length
      };
    };

    for (const [story, scenarioId] of Object.entries(stories) as [StoryId, string][]) {
      const created = await create(scenarioId);
      const steps: RecordedStep[] = [];
      let session = created;
      while (!["awaiting-approval", "completed", "escalated", "manual"].includes(session.status)) {
        session = await advance(created.id);
        steps.push({ label: `Step ${session.stepIndex + 1}`, by: "advance", session });
        // While nothing is proposed yet, ask the server to approve anyway.
        if (story === "emergency" && session.stepIndex === 0) probes.push(await ask("no-proposal", created.id, "operator"));
      }
      if (story === "emergency") {
        probes.push(await ask("agent-role", created.id, "dispatch-proposal-agent"));
        probes.push(await ask("wrong-role", created.id, "executive"));
        const unit = session.resources.find((candidate) => candidate.recommended)!;
        session = (await api.post(`/api/sessions/${created.id}/dispatch/approve`).send({ unitId: unit.id, role: "operator" }).expect(200)).body;
        steps.push({ label: "Approved by a person", by: "approve-unit", session });
      }
      // The two calls a person takes part in end with the record they accepted. The contained contact needed nobody in the call,
      // but the record its agent drafted waits for a person all the same; the hidden emergency ends at the handover.
      if (story === "emergency" || story === "non-urgent") {
        session = (await api.post(`/api/sessions/${created.id}/record/approve`).send({
          role: "operator", acknowledgedFields: session.record!.unconfirmedFields, note: "Reviewed against the call.", expectedRevision: session.record!.revision ?? 0
        }).expect(200)).body;
        steps.push({ label: "Record accepted by a person", by: "accept-record", session });
      }
      // The verdict on the call that has just ended, whichever call it was: what the drawer says about a chain is about the call on the stage.
      const verified = (await api.get(`/api/sessions/${created.id}/audit/verify`).expect(200)).body;
      recordedStories[story] = { scenarioId, steps, audit: { verified: verified.verified, eventCount: verified.eventCount, storedHead: verified.storedHead } };
    }
    return { stories: recordedStories, probes };
  } finally {
    await store.close();
  }
});

export const recordCity = async (): Promise<CityRecording> => {
  const calls = await recordCalls();
  return { recordedAt: new Date().toISOString(), commit: commit(), ...calls, probes: [...calls.probes, await recordIdentityProbe()] };
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const recording = await recordCity();
  writeFileSync(recordingPath, `${JSON.stringify(recording, null, 1)}\n`);
  console.log(`Recorded ${Object.values(recording.stories).reduce((sum, story) => sum + story.steps.length, 0)} steps and ${recording.probes.length} refusals to ${recordingPath}`);
}
