// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createRng } from "../core/rng.js";
import { calibratedModel, normalDay, plannedSeats, simulateBaseline, type NetworkModel } from "../capacity/queue-sim.js";
import { HORIZON_SECONDS, TIMELINE_STEPS, runFlood, type FloodRun } from "./engine.js";
import { archetypeProfiles, defaultGenuine, defaultOperations } from "./profiles.js";
import { defaultProfiles, genuineKind, generateFloodDay, type FloodDraws, type FloodProfiles, type FloodScenario } from "./traffic.js";
import { callerKinds, type DefenceSet, type Wave } from "./types.js";

const model = calibratedModel();
const off: DefenceSet = { callIn: false, assist: false, signatureLane: false, unlocatableLane: false, throttle: false };
const only = (...ids: (keyof DefenceSet)[]): DefenceSet => ({ ...off, ...Object.fromEntries(ids.map((id) => [id, true])) });
const everything = only("callIn", "assist", "signatureLane", "unlocatableLane", "throttle");

const wave = (overrides: Partial<Wave> = {}): Wave => ({
  archetype: "silent-bot", startHour: 14, durationMinutes: 180, initiationsPerHour: 3_000, rampMinutes: 2, ...overrides
});
const scenarioOf = (...waves: Wave[]): FloodScenario => ({ baseline: normalDay, waves });

const run = (
  scenario: FloodScenario, defences: DefenceSet, options: { seed?: string; aiPlaneUp?: boolean; profiles?: FloodProfiles; timeline?: boolean } = {}
): FloodRun => {
  const profiles = options.profiles ?? defaultProfiles;
  const draws = generateFloodDay(options.seed ?? "engine", model, scenario, profiles);
  return runFlood({ draws, model, profiles, scenario, defences, aiPlaneUp: options.aiPlaneUp ?? true, timeline: options.timeline });
};

const share = (part: number, whole: number): number => (whole === 0 ? 0 : part / whole);

describe("flood engine: validity", () => {
  it("reproduces the published answer times on a day without a flood, like the surge twin it is fitted to", () => {
    const reps = 8;
    let answered = 0;
    let within30 = 0;
    let waitSum = 0;
    let reached = 0;
    for (let rep = 0; rep < reps; rep += 1) {
      const result = run(scenarioOf(), off, { seed: `parity:rep${rep}` });
      for (const kind of ["genuine", "nuisance"] as const) {
        answered += result.byKind[kind].answeredAttempts;
        within30 += result.byKind[kind].answeredWithin30;
        waitSum += result.byKind[kind].timeToReach.mean * result.byKind[kind].reached;
        reached += result.byKind[kind].reached;
      }
    }
    const meanAnswer = waitSum / reached;
    const within30Percent = (100 * within30) / answered;
    const twin = simulateBaseline({ seed: "parity", reps, model });
    // Published 2025: a mean answer time of 6 s and 98 % answered within 30 s.
    expect(meanAnswer).toBeGreaterThan(5);
    expect(meanAnswer).toBeLessThan(8);
    expect(within30Percent).toBeGreaterThan(96.5);
    // And within a small distance of the twin the same model was fitted with.
    expect(Math.abs(meanAnswer - twin.meanAnswerSeconds.mean)).toBeLessThan(1.5);
    expect(Math.abs(within30Percent - twin.within30Percent.mean)).toBeLessThan(2.5);
  });

  it("agrees with the Erlang C formula for a queue whose answer is known in closed form", () => {
    const servers = 4;
    const arrivalRate = 0.3;
    const serviceMean = 10;
    const a = arrivalRate * serviceMean;
    let sum = 0;
    let term = 1;
    for (let k = 0; k < servers; k += 1) { sum += term; term *= a / (k + 1); }
    const rho = a / servers;
    const tail = term / (1 - rho);
    const expectedWait = (tail / (sum + tail)) * (serviceMean / (servers * (1 - rho)));

    // One centre, four seats all day, nobody ever hangs up, no overflow: an M/M/4 queue.
    const controlled: NetworkModel = { ...model, callsPerDay: 100, minSeatsPerCentre: servers, overflowAfterSeconds: 1e12, pickupSeconds: 0 };
    expect(plannedSeats(controlled)[0].every((seats) => seats === servers)).toBe(true);
    let waitSum = 0;
    let served = 0;
    let busySeconds = 0;
    for (let replication = 0; replication < 4; replication += 1) {
      const rng = createRng(`erlang:${replication}`);
      const times: number[] = [];
      for (let time = rng.exponential(1 / arrivalRate); time < 85_000; time += rng.exponential(1 / arrivalRate)) times.push(time);
      const count = times.length;
      const draws: FloodDraws = {
        persons: count, attempts: count,
        kind: new Uint8Array(count).fill(genuineKind), wave: new Int16Array(count).fill(-1), home: new Uint8Array(count),
        position: new Uint8Array(count), signature: new Int32Array(count), firstArrival: Float64Array.from(times),
        serviceSeconds: Float32Array.from(times, () => rng.exponential(serviceMean)), flaggedSeconds: new Float32Array(count),
        needsUnit: new Uint8Array(count), silent: new Uint8Array(count), claimsAddress: new Uint8Array(count), releaseU: new Float32Array(count).fill(0.5),
        attemptBase: Int32Array.from(times, (_, index) => index), attemptCount: new Uint8Array(count).fill(1),
        patience: new Float32Array(count).fill(Infinity), tryAgain: new Uint8Array(count), retryDelay: new Float32Array(count),
        throttleU: new Float32Array(count).fill(0.5), waveSignature: new Int32Array(0), seatRounding: new Float64Array(6 * 24)
      };
      draws.flaggedSeconds.set(draws.serviceSeconds);
      const result = runFlood({ draws, model: controlled, profiles: defaultProfiles, scenario: scenarioOf(), defences: off, aiPlaneUp: false });
      waitSum += result.byKind.genuine.timeToReach.mean * result.byKind.genuine.reached;
      served += result.byKind.genuine.reached;
      busySeconds += result.operator.seconds.genuine;
      expect(result.byKind.genuine.stillWaiting).toBe(0);
    }
    expect(waitSum / served).toBeGreaterThan(expectedWait * 0.9);
    expect(waitSum / served).toBeLessThan(expectedWait * 1.1);
    // The seats were busy about three quarters of the time, as rho says.
    const busyShare = busySeconds / (4 * servers * 85_000);
    expect(busyShare).toBeGreaterThan(0.7);
    expect(busyShare).toBeLessThan(0.8);
  });

  it("accounts for every call: each call dialled ends one way, each caller ends one way, nothing is dropped", () => {
    const scenario = scenarioOf(wave(), wave({ archetype: "ai-voice-hoax", startHour: 15, initiationsPerHour: 600 }));
    const draws = generateFloodDay("books", model, scenario);
    for (const defences of [off, only("callIn"), only("assist", "signatureLane"), only("unlocatableLane"), everything]) {
      for (const aiPlaneUp of [true, false]) {
        const result = runFlood({ draws, model, profiles: defaultProfiles, scenario, defences, aiPlaneUp });
        const { attempts } = result;
        expect(attempts.dialled).toBe(attempts.started + attempts.abandoned + attempts.throttled + attempts.waitingAtEnd);
        let persons = 0;
        let started = 0;
        for (const kind of callerKinds) {
          const stats = result.byKind[kind];
          expect(stats.reached + stats.gaveUp + stats.stillWaiting + stats.releasedWrongly).toBe(stats.persons);
          persons += stats.persons;
          started += stats.answeredAttempts;
        }
        expect(persons).toBe(draws.persons);
        expect(started).toBe(attempts.started);
        expect(result.droppedBySystem).toBe(0);
      }
    }
  });

  it("is deterministic: the same draws and the same defences give the same run, and another defence gives another", () => {
    const scenario = scenarioOf(wave());
    const first = run(scenario, everything, { timeline: true });
    const second = run(scenario, everything, { timeline: true });
    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(JSON.stringify(run(scenario, off))).not.toBe(JSON.stringify(first));
  });

  it("compares defences on the same calls: who dials, and when, is identical whatever the network does", () => {
    const scenario = scenarioOf(wave());
    const a = run(scenario, off);
    const b = run(scenario, everything);
    for (const kind of callerKinds) expect(a.byKind[kind].persons).toBe(b.byKind[kind].persons);
    expect(a.attempts.slots).toBe(b.attempts.slots);
    expect(a.window).toEqual(b.window);
  });

  it("gets worse for genuine callers as the flood gets bigger, when nothing is done", () => {
    const within30 = (rate: number) => {
      const result = run(scenarioOf(wave({ initiationsPerHour: rate })), off);
      return share(result.genuine.window.reachedWithin30, result.genuine.window.persons);
    };
    expect(within30(0)).toBeGreaterThan(0.95);
    expect(within30(1_500)).toBeLessThan(within30(0));
    expect(within30(4_000)).toBeLessThan(within30(1_500));
  });

  it("shortens nothing but the cost of a call the detector has flagged: a convincing hoax costs what it cost", () => {
    const secondsPerCall = (result: FloodRun, kind: (typeof callerKinds)[number]) =>
      result.operator.seconds[kind] / Math.max(1, result.byKind[kind].answeredAttempts);
    const silent = scenarioOf(wave());
    expect(secondsPerCall(run(silent, only("assist")), "silent-bot")).toBeLessThan(secondsPerCall(run(silent, off), "silent-bot") * 0.6);
    const hoax = scenarioOf(wave({ archetype: "swatting-wave", initiationsPerHour: 600, rampMinutes: 0 }));
    const flagged = secondsPerCall(run(hoax, only("assist")), "swatting-wave");
    const unflagged = secondsPerCall(run(hoax, off), "swatting-wave");
    expect(flagged).toBeGreaterThan(unflagged * 0.7);
    expect(flagged).toBeLessThan(unflagged * 1.3);
  });
});

describe("flood engine: what the defences may and may not do", () => {
  it("keeps the AI plane's load at the seats, not at the flood: its sessions are bounded by the seats on duty", () => {
    const scenario = scenarioOf(wave({ initiationsPerHour: 6_000 }));
    const result = run(scenario, everything);
    const planned = plannedSeats(model);
    const mostSeats = planned.reduce((sum, hours) => sum + Math.max(...hours) + Math.ceil(Math.max(...hours) * defaultOperations.callIn.extraShare) + 1, 0);
    expect(result.peakAssistedSessions).toBe(result.operator.peakBusySeats);
    expect(result.peakAssistedSessions).toBeLessThanOrEqual(mostSeats);
    expect(result.attempts.dialled).toBeGreaterThan(result.peakAssistedSessions * 100);
    // Without the assistant it has no sessions at all.
    expect(run(scenario, off).peakAssistedSessions).toBe(0);
  });

  it("finds nothing and flags nothing when the AI plane is down, yet call-in and the unlocatable lane still work", () => {
    const scenario = scenarioOf(wave({ initiationsPerHour: 6_000 }));
    const up = run(scenario, everything, { aiPlaneUp: true });
    const down = run(scenario, everything, { aiPlaneUp: false });
    expect(up.mitigation.detections.length).toBeGreaterThan(0);
    expect(down.mitigation.detections).toHaveLength(0);
    expect(down.peakAssistedSessions).toBe(0);
    expect(down.mitigation.approvals.every((approval) => approval.target === "unlocatable")).toBe(true);
    expect(down.mitigation.callInAt).not.toBeNull();
    expect(down.mitigation.approvals.length).toBeGreaterThan(0);
    // The operational measures cost time without the evidence: the supervisor waits for the manual delay.
    const unlocatable = (result: FloodRun) => result.mitigation.approvals.find((approval) => approval.target === "unlocatable")?.at as number;
    expect(unlocatable(down) - (down.mitigation.overloadDeclaredAt as number)).toBe(
      defaultOperations.manualDetectionSeconds + defaultOperations.supervisorApprovalSeconds
    );
    expect(unlocatable(up) - (up.mitigation.overloadDeclaredAt as number)).toBe(defaultOperations.supervisorApprovalSeconds);
    // And with the AI plane down the flood hurts genuine callers more.
    expect(share(down.genuine.window.reachedWithin30, down.genuine.window.persons)).toBeLessThan(share(up.genuine.window.reachedWithin30, up.genuine.window.persons));
  });

  it("calls staff in only after the overload has been noticed and the delay has passed", () => {
    const result = run(scenarioOf(wave({ initiationsPerHour: 6_000 })), only("callIn"), { timeline: true });
    const { overloadDeclaredAt, callInAt } = result.mitigation;
    expect(overloadDeclaredAt).not.toBeNull();
    expect((callInAt as number) - (overloadDeclaredAt as number)).toBe(defaultOperations.callIn.delaySeconds);
    expect((overloadDeclaredAt as number)).toBeGreaterThan(14 * 3_600);
    const seats = result.timeline?.seats ?? [];
    const step = (second: number) => Math.floor(second / 300);
    expect(seats[step(callInAt as number) + 2]).toBeGreaterThan(seats[step(callInAt as number) - 2]);
    // Nothing is called in on a quiet day.
    expect(run(scenarioOf(), only("callIn")).mitigation.callInAt).toBeNull();
  });

  it("puts only the calls with no position into the unlocatable lane, so it delays the genuine callers who cannot be found", () => {
    const scenario = scenarioOf(wave({ archetype: "ai-voice-hoax", initiationsPerHour: 900, rampMinutes: 0 }));
    const result = run(scenario, only("unlocatableLane"));
    const lane = result.genuineInSlowLane.window;
    expect(lane.persons).toBeGreaterThan(0);
    expect(lane.persons).toBeLessThanOrEqual(result.genuineNoPosition.window.persons);
    // A lane that only the unlocatable take cannot touch a genuine caller who can be placed.
    const located = result.genuine.window.persons - result.genuineNoPosition.window.persons;
    expect(located).toBeGreaterThan(0);
    expect(run(scenario, only("signatureLane")).genuineInSlowLane.window.persons).toBeLessThan(lane.persons);
  });

  it("answers every call in the slow lane in the end: a lane delays a caller who is patient, it does not drop one", () => {
    // Tarpit calls never hang up, so every one of them that is put in the slow lane has to be answered by a person.
    const scenario = scenarioOf(wave({ archetype: "tarpit-bot", initiationsPerHour: 4_000, durationMinutes: 120 }));
    const result = run(scenario, only("assist", "signatureLane"));
    expect(result.mitigation.approvals.some((approval) => approval.target === "signature")).toBe(true);
    const tarpit = result.byKind["tarpit-bot"];
    expect(tarpit.persons).toBeGreaterThan(7_000);
    expect(tarpit.reached).toBe(tarpit.persons);
    expect(result.attempts.waitingAtEnd).toBe(0);
    expect(result.droppedBySystem).toBe(0);
  });

  it("gives a caller in the slow lane the guaranteed share of service: a bigger share rescues more of them and costs everybody else", () => {
    const scenario = scenarioOf(wave({ archetype: "ai-voice-hoax", initiationsPerHour: 900, rampMinutes: 0 }));
    const withShare = (fairShare: number) => {
      const profiles: FloodProfiles = { ...defaultProfiles, operations: { ...defaultOperations, lane: { ...defaultOperations.lane, fairShare } } };
      const result = run(scenario, only("unlocatableLane"), { profiles });
      return { lane: result.genuineInSlowLane.window, everyone: result.genuine.window };
    };
    const none = withShare(0);
    const some = withShare(0.1);
    const much = withShare(0.5);
    expect(none.lane.persons).toBeGreaterThan(0);
    // The callers it catches: more of them are reached as the share rises. (Their time to reach is not compared: the callers
    // who give up are not in it, so it flatters a lane that loses more of them.)
    expect(some.lane.reached).toBeGreaterThanOrEqual(none.lane.reached);
    expect(much.lane.reached).toBeGreaterThan(none.lane.reached);
    // The price of the share is paid by everybody else.
    const within30 = (group: { reachedWithin30: number; persons: number }) => share(group.reachedWithin30, group.persons);
    expect(within30(much.everyone)).toBeLessThan(within30(some.everyone));
    expect(within30(some.everyone)).toBeLessThan(within30(none.everyone));
  });

  it("throttles only the calls of the signature the carrier was told about, and only after its delay", () => {
    const scenario = scenarioOf(wave({ initiationsPerHour: 3_000 }));
    const result = run(scenario, only("assist", "throttle"));
    expect(result.mitigation.throttles).toHaveLength(1);
    const [throttle] = result.mitigation.throttles;
    const [detection] = result.mitigation.detections;
    expect(throttle.at - detection.at).toBe(defaultOperations.throttle.delayWithEvidenceSeconds);
    expect(throttle.wave).toBe(0);
    expect(result.attempts.throttled).toBeGreaterThan(1_000);
    expect(run(scenario, only("assist")).attempts.throttled).toBe(0);
    // Without the AI plane there is no evidence to give the carrier, and the manual path is slower still.
    const manual = run(scenario, only("throttle"), { aiPlaneUp: false });
    expect(manual.mitigation.throttles.every((item) => item.at >= (manual.mitigation.overloadDeclaredAt as number) + defaultOperations.throttle.delayManualSeconds)).toBe(true);
  });

  it("lets an operator release a genuine caller who could not speak only on a flagged call, and counts every one", () => {
    // Worst case on purpose: every genuine caller is silent, the operator always trusts the flag, and signatures are so coarse
    // that a quarter of genuine callers share the campaign's.
    const profiles: FloodProfiles = {
      genuine: { ...defaultGenuine, silentShare: 1 },
      archetypes: archetypeProfiles,
      operations: { ...defaultOperations, releaseBias: 1, signatureBuckets: 4 }
    };
    const scenario = scenarioOf(wave());
    const flagged = run(scenario, only("assist"), { profiles });
    expect(flagged.genuine.day.releasedWrongly).toBeGreaterThan(0);
    expect(flagged.genuine.day.releasedWrongly).toBeLessThan(flagged.genuine.day.persons);
    expect(run(scenario, off, { profiles }).genuine.day.releasedWrongly).toBe(0);
    // With a realistic bias and signatures the risk is small but it is reported, not hidden.
    expect(run(scenario, only("assist")).genuine.day.releasedWrongly).toBeGreaterThanOrEqual(0);
  });

  it("counts the answered calls that name a real address and claim an emergency: nothing in the software can tell them apart", () => {
    const hoax = run(scenarioOf(wave({ archetype: "swatting-wave", initiationsPerHour: 300 })), everything);
    expect(hoax.humanJudgementCalls).toBeGreaterThan(300);
    expect(hoax.humanJudgementCalls).toBeLessThanOrEqual(hoax.byKind["swatting-wave"].answeredAttempts);
    expect(run(scenarioOf(wave()), everything).humanJudgementCalls).toBe(0);
  });

  it("takes seats away with sick leave", () => {
    const sick: FloodScenario = { baseline: { ...normalDay, sickLeave: 0.3 }, waves: [] };
    const healthy = run(scenarioOf(), off);
    const short = run(sick, off);
    expect(short.operator.capacitySeconds).toBeLessThan(healthy.operator.capacitySeconds * 0.85);
    expect(short.genuine.day.timeToReach.mean).toBeGreaterThan(healthy.genuine.day.timeToReach.mean);
  });
});

describe("flood engine: what it reports", () => {
  it("reports the flood's window and a timeline whose waiting series shows the flood and the mitigation", () => {
    const scenario = scenarioOf(wave({ initiationsPerHour: 6_000 }));
    const none = run(scenario, off, { timeline: true });
    const all = run(scenario, everything, { timeline: true });
    expect(none.window).toEqual({ startSecond: 14 * 3_600, endSecond: 17 * 3_600 + 1_800 });
    expect(none.timeline?.waitingOrdinary).toHaveLength(TIMELINE_STEPS);
    const peak = (values: number[] | undefined) => Math.max(...(values ?? [0]));
    expect(peak(none.timeline?.waitingOrdinary)).toBeGreaterThan(peak(all.timeline?.waitingOrdinary) * 3);
    expect(run(scenarioOf(), off).window).toEqual({ startSecond: 0, endSecond: 86_400 });
    expect(run(scenarioOf(), off).timeline).toBeNull();
    expect(HORIZON_SECONDS).toBeGreaterThan(86_400);
  });

  it("names the wave a detection belongs to, so that the screen can say which campaign it found", () => {
    const result = run(scenarioOf(wave(), wave({ archetype: "tarpit-bot", startHour: 8, initiationsPerHour: 2_000 })), only("assist"));
    expect(result.mitigation.detections.map((detection) => detection.wave).sort()).toEqual([0, 1]);
  });

  it("spends the operators' time on the flood in the share the flood takes", () => {
    const scenario = scenarioOf(wave({ initiationsPerHour: 3_000 }));
    const result = run(scenario, off);
    expect(result.operator.rogueShare).toBeGreaterThan(0.05);
    expect(result.operator.occupancy).toBeGreaterThan(run(scenarioOf(), off).operator.occupancy);
    expect(result.operator.seconds["silent-bot"]).toBeGreaterThan(0);
    expect(result.operator.seconds["ai-voice-hoax"]).toBe(0);
  });
});
