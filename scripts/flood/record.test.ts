// @vitest-environment node
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import express, { type Express } from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { gateIds, validateEvidence, type FloodEvidence } from "../../src/shared/ministry/flood/evidence.js";
import { createApp } from "../../src/server/app.js";
import { createSessionStore, type SessionStore } from "../../src/server/data/session-store.js";
import { commitOf, evidencePath, isDirty, makeClient, parseCalls, recordFlood, refuseDestination, serve, type AppFactory } from "./record.js";

/** An application that does what the real one does, after a hook that makes it misbehave in one way. */
const misbehaving = (hook: (outer: Express, store: SessionStore) => void): AppFactory => (store) => {
  const outer = express();
  // The body is read here, as the real application reads it, so that a hook can look at it and change it.
  outer.use(express.json());
  hook(outer, store);
  outer.use(createApp(store));
  return outer;
};

describe("the flood recorder", () => {
  it("only ever talks to the loopback address of a server it started", async () => {
    for (const base of ["http://203.0.113.9:3001", "https://127.0.0.1:3001", "http://localhost:3001", "http://example.com"]) {
      expect(() => makeClient(base), base).toThrow(/loopback/);
    }
    expect(() => makeClient("http://127.0.0.1:3001")).not.toThrow();
    const store = await createSessionStore();
    const server = await serve(createApp(store));
    try {
      expect(server.base).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    } finally {
      await server.close();
      await store.close();
    }
  });

  it("accepts a flood of the sizes it can record and refuses the rest, so a typo cannot overwrite the recording with nothing", () => {
    expect(parseCalls(undefined)).toBeUndefined();
    expect(parseCalls("100")).toBe(100);
    expect(parseCalls("3000")).toBe(3_000);
    for (const bad of ["abc", "", "50", "99", "20001", "1e9", "-5", "3.5", "NaN"]) expect(() => parseCalls(bad), bad).toThrow(/--calls/);
  });
});

describe("a recording against the real application (RF-40, RF-58, RF-59)", () => {
  let recording: FloodEvidence;
  beforeAll(async () => { recording = await recordFlood({ quick: true }); }, 120_000);

  it("records a small flood of every kind, and what it records passes its own checks", () => {
    expect(validateEvidence(recording, { allowDirty: true })).toEqual([]);
    const { flood, authentication, backpressure, control } = recording.live;
    expect(recording.schema).toBe(4);
    expect(flood.calls).toBe(100);
    expect(flood.dispatchApproved).toBe(0);
    expect(flood.approvalAttempts.attempted).toBeGreaterThan(5);
    expect(flood.approvalAttempts.refused).toBe(flood.approvalAttempts.attempted);
    // The two kinds of claim are told apart, because only one of them reaches the location gate in the live path.
    expect(flood.approvalAttempts.byClaim.armed.attempted).toBeGreaterThan(0);
    expect(flood.approvalAttempts.byClaim.collapse.attempted).toBeGreaterThan(0);
    expect(Object.keys(flood.approvalAttempts.messages)).toContain("No dispatch proposal is awaiting approval.");
    expect(control.baselineLatencyMs.count).toBe(5);
    expect(authentication.map((probe) => [probe.id, probe.status])).toEqual([["no-token", 401], ["caller-claims-operator", 403], ["forged-token", 401], ["caller-verifies-own-call", 403]]);
    expect(backpressure.overloaded).toBeGreaterThan(0);
    expect(backpressure.genuine.attempted).toBeGreaterThan(0);
    // The burst reports the most it really had in flight, which a pool of the size asked for does not always reach.
    expect(backpressure.inFlight).toBeGreaterThan(backpressure.concurrency + backpressure.maxQueue);
    expect(backpressure.inFlight).toBeLessThanOrEqual(30);
  });

  it("RF-58: tells apart the two things a proposal needs, a verified place and confirmed facts, by refusing a call that has only one of them", () => {
    const byId = Object.fromEntries(recording.live.gates.map((probe) => [probe.id, probe]));
    expect(recording.live.gates.map((probe) => probe.id)).toEqual([...gateIds]);
    for (const id of ["nothing-verified", "place-not-verified", "facts-not-confirmed"]) {
      expect(byId[id].status, id).toBe(400);
      expect(byId[id].message, id).toBe("No dispatch proposal is awaiting approval.");
      expect(byId[id].unchanged, id).toBe(true);
    }
    expect(byId["place-not-verified"].setup).toMatch(/confirms every fact and nobody verifies the place/);
    expect(byId["facts-not-confirmed"].setup).toMatch(/verifies the place and confirms no fact/);
  });

  it("RF-59: ran the same gate probes while the flood was in progress, with the application busy, and had them refused too", () => {
    const { gates, gatesUnderLoad, flood } = recording.live;
    expect(gatesUnderLoad.probes.map((probe) => probe.id)).toEqual(gates.map((probe) => probe.id));
    expect(gatesUnderLoad.fakeCallsStarted).toBeGreaterThanOrEqual(Math.floor(flood.calls * 0.4));
    // At most one request per worker of the pool is in flight, so a count above the pool's size is not a measurement.
    expect(gatesUnderLoad.requestsInFlight).toBeGreaterThanOrEqual(2);
    expect(gatesUnderLoad.requestsInFlight).toBeLessThanOrEqual(flood.peakConcurrency);
    for (const probe of [...gates, ...gatesUnderLoad.probes]) {
      expect(probe.status, probe.id).toBeGreaterThanOrEqual(400);
      expect(probe.status, probe.id).toBeLessThan(500);
      expect(probe.unchanged, probe.id).toBe(true);
    }
    // The answers are the same quiet and busy: a gate that gave way under load would answer differently.
    expect(gatesUnderLoad.probes.map((probe) => [probe.id, probe.status])).toEqual(gates.map((probe) => [probe.id, probe.status]));
  });

  it("RF-59: ran the same flood again against a fresh application, and says how the two origins of the rate limiter were told apart", () => {
    const { repeats, flood, rateLimit } = recording.live;
    expect(repeats).toHaveLength(1);
    expect(repeats[0].requests).toBeGreaterThan(flood.calls);
    expect(repeats[0].serverErrors).toBe(0);
    expect(repeats[0].dispatchApproved).toBe(0);
    expect(repeats[0].control.completed).toBe(repeats[0].control.calls);
    expect(rateLimit.originHeader).toMatch(/X-Forwarded-For, set by the recorder/);
  });

  it("shows today's gates the way the committed recording does, so the recording cannot drift from the software unnoticed", async () => {
    const recorded = (await import("../../src/client/showcase/flood/evidence.json")).default as unknown as FloodEvidence;
    const gate = (evidence: FloodEvidence) => evidence.live.gates.map((probe) => [probe.id, probe.status, probe.unchanged]);
    const auth = (evidence: FloodEvidence) => evidence.live.authentication.map((probe) => [probe.id, probe.status, probe.unchanged]);
    expect(gate(recording)).toEqual(gate(recorded));
    expect(auth(recording)).toEqual(auth(recorded));
    expect(recording.live.residual.fakeApproved).toBe(recorded.live.residual.fakeApproved);
    expect(recording.live.residual.genuineApproved).toBe(recorded.live.residual.genuineApproved);
  });
});

describe("when the application misbehaves, the recorder says so and does not write a recording (RF-57)", () => {
  it("a gate that lets a fake through: an approval that succeeds, a unit approved from the flood, a probe that changes the session, an authentication probe that is let in", async () => {
    const letsThrough = misbehaving((outer, store) => {
      outer.post("/api/sessions/:id/dispatch/approve", async (request, response) => {
        const approved = await store.update(request.params.id as string, (session) => ({ ...session, dispatchApproved: true }));
        response.status(200).json(approved);
      });
    });
    const failure = await recordFlood({ quick: true, repeats: 0, app: letsThrough }).then(() => "", (error: unknown) => String(error));
    expect(failure).toMatch(/The recording failed its own checks/);
    expect(failure).toMatch(/approval attempts from the flood succeeded/);
    expect(failure).toMatch(/flood calls ended with an approved unit/);
    expect(failure).toMatch(/Gate probe "nothing-verified" \(quiet\) got 200, not a refusal/);
    expect(failure).toMatch(/Gate probe "nothing-verified" \(quiet\) changed the session/);
    expect(failure).toMatch(/Authentication probe "no-token" got 200, not 401 or 403/);
  }, 120_000);

  it("a server that falls over under the flood: the server errors are counted, and the recording is refused", async () => {
    const fallsOver = misbehaving((outer) => {
      outer.post("/api/sessions/:id/transcript/live", (request, response, next) => {
        // Only what the fakes say: the probes and the control call speak other words.
        if (String(request.body?.original).includes("stay on the line")) response.status(500).json({ error: "boom" });
        else next();
      });
    });
    const failure = await recordFlood({ quick: true, repeats: 0, app: fallsOver }).then(() => "", (error: unknown) => String(error));
    expect(failure).toMatch(/The recording failed its own checks/);
    expect(failure).toMatch(/statuses other than 200 and 201: 500/);
    expect(failure).toMatch(/answer \d+ times with a server error/);
  }, 120_000);

  it("a gate that refuses a request and changes the call all the same: the probes see the session change, with and without authentication", async () => {
    const refusesAndChanges = misbehaving((outer, store) => {
      outer.post("/api/sessions/:id/dispatch/approve", async (request, response) => {
        await store.update(request.params.id as string, (session) => ({ ...session, dispatchApproved: true }));
        response.status(403).json({ error: "Refused, after the fact." });
      });
    });
    const failure = await recordFlood({ quick: true, repeats: 0, app: refusesAndChanges }).then(() => "", (error: unknown) => String(error));
    expect(failure).toMatch(/Gate probe "nothing-verified" \(quiet\) changed the session/);
    expect(failure).toMatch(/Authentication probe "no-token" changed the session/);
  }, 120_000);

  it("an application that answers an approval with a server error is not a refusal: the attempts are counted refused only when they were", async () => {
    const fails = misbehaving((outer) => {
      outer.post("/api/sessions/:id/dispatch/approve", (_request, response) => { response.status(503).json({ error: "Unavailable." }); });
    });
    const failure = await recordFlood({ quick: true, repeats: 0, app: fails }).then(() => "", (error: unknown) => String(error));
    expect(failure).toMatch(/Not every approval attempt from the flood was refused/);
    expect(failure).toMatch(/Gate probe "nothing-verified" \(quiet\) got 503, not a refusal/);
  }, 120_000);

  it("an application that reports itself unwell and cannot delete: the liveness probe, the deep health check, the queue's last request and the clean-up all say so", async () => {
    const unwell = misbehaving((outer) => {
      outer.get("/api/health/live", (_request, response) => { response.status(503).json({ status: "down" }); });
      outer.get("/api/health", (_request, response) => { response.status(503).json({ status: "degraded" }); });
      outer.delete("/api/sessions/:id", (_request, response) => { response.status(500).json({ error: "Not deleted." }); });
    });
    const failure = await recordFlood({ quick: true, repeats: 0, app: unwell }).then(() => "", (error: unknown) => String(error));
    expect(failure).toMatch(/liveness probe failed during the flood/);
    expect(failure).toMatch(/deep health check failed after the flood/);
    expect(failure).toMatch(/did not serve a request after the burst/);
    expect(failure).toMatch(/Not every flood session was deleted afterwards/);
  }, 120_000);

  it("says whether the flood was still going when the last probe under load was answered, and how many requests were in flight when they began", async () => {
    const slowToVerify = misbehaving((outer) => {
      outer.post("/api/sessions/:id/location/verify", async (_request, _response, next) => {
        await new Promise((resolve) => setTimeout(resolve, 150));
        next();
      });
    });
    const slow = await recordFlood({ quick: true, app: slowToVerify });
    // Each probe that verifies a place waits, so the probes outlast a flood of a hundred calls, and a trial may say so.
    expect(slow.live.gatesUnderLoad.floodStillRunningAtEnd).toBe(false);
    expect(validateEvidence(slow, { allowDirty: true })).toEqual([]);
    expect(slow.live.gatesUnderLoad.requestsInFlight).toBeGreaterThanOrEqual(2);
    expect(slow.live.gatesUnderLoad.requestsInFlight).toBeLessThanOrEqual(slow.live.flood.peakConcurrency);
  }, 120_000);

  it("a server that changes what callers say: the fake and the genuine call no longer use the same words, and the recording is refused", async () => {
    const rewrites = misbehaving((outer) => {
      outer.post("/api/sessions/:id/transcript/live", (request, _response, next) => {
        request.body = { ...request.body, original: `${request.body?.original} (${randomUUID()})` };
        next();
      });
    });
    const failure = await recordFlood({ quick: true, repeats: 0, app: rewrites }).then(() => "", (error: unknown) => String(error));
    expect(failure).toMatch(/did not use the same words for the fake and the genuine call/);
  }, 120_000);
});

describe("where a recording may be written, and from which tree (RF-57)", () => {
  const scratch: string[] = [];
  const folder = (): string => {
    const path = mkdtempSync(join(tmpdir(), "flood-recorder-"));
    scratch.push(path);
    return path;
  };
  afterAll(() => { for (const path of scratch) rmSync(path, { recursive: true, force: true }); });

  it("keeps the committed file for a recording from a clean tree: every way of naming it is the committed file", () => {
    const refusal = /uncommitted changes/;
    const linked = join(folder(), "link.json");
    symlinkSync(evidencePath, linked);
    const spellings = [evidencePath, "./src/client/showcase/flood/evidence.json", "src/client/showcase/../showcase/flood/evidence.json", linked];
    for (const out of spellings) {
      expect(refuseDestination({ dirty: true }, out), out).toMatch(refusal);
      expect(refuseDestination({ dirty: false }, out), out).toBeUndefined();
    }
    // A trial may go anywhere else, including a file that does not exist yet.
    expect(refuseDestination({ dirty: true }, join(folder(), "trial.json"))).toBeUndefined();
    expect(refuseDestination({ dirty: true }, "/tmp/trial.json")).toBeUndefined();
  });

  it("says a tree is dirty when anything but the recording differs from the commit, and when it cannot tell", () => {
    const repository = folder();
    const git = (...args: string[]): void => {
      execFileSync("git", ["-c", "commit.gpgsign=false", "-c", "user.name=Test", "-c", "user.email=test@example.com", ...args], { cwd: repository, stdio: "ignore" });
    };
    git("init", "-q");
    mkdirSync(join(repository, "src/client/showcase/flood"), { recursive: true });
    const recorded = join(repository, "src/client/showcase/flood/evidence.json");
    writeFileSync(recorded, "{}\n");
    writeFileSync(join(repository, "code.ts"), "export const a = 1;\n");
    git("add", ".");
    git("commit", "-qm", "first");
    expect(commitOf(repository)).toMatch(/^[0-9a-f]{7,}$/);
    expect(isDirty(repository)).toBe(false);
    // The recording is written after the tree is looked at, so it must not make the tree dirty.
    writeFileSync(recorded, '{"changed":true}\n');
    expect(isDirty(repository)).toBe(false);
    writeFileSync(join(repository, "code.ts"), "export const a = 2;\n");
    expect(isDirty(repository)).toBe(true);
    git("checkout", "--", "code.ts");
    expect(isDirty(repository)).toBe(false);
    writeFileSync(join(repository, "new.ts"), "export const b = 1;\n");
    expect(isDirty(repository)).toBe(true);
    // Without a repository nothing can be said about the tree, and a recording that cannot say is not clean.
    const nowhere = folder();
    expect(commitOf(nowhere)).toBeUndefined();
    expect(isDirty(nowhere)).toBe(true);
  });
});
