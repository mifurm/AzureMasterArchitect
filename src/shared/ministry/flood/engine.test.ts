// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createRng } from "../core/rng.js";
import { calibratedModel, centreIds, normalDay, plannedSeats, simulateBaseline, type NetworkModel } from "../capacity/queue-sim.js";
import { HORIZON_SECONDS, TIMELINE_STEPS, runFlood, type FloodRun } from "./engine.js";
import { archetypeProfiles, defaultGenuine, defaultOperations } from "./profiles.js";
import { defaultProfiles, countByKind, genuineKind, generateFloodDay, type FloodDraws, type FloodProfiles, type FloodScenario } from "./traffic.js";
import { callerKinds, positions, type CallerKind, type DefenceSet, type Position, type Wave } from "./types.js";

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

/** One call placed by hand: when it comes, who it is, and what it costs. Whatever is not said is the plainest call there is. */
interface HandCall {
  at: number;
  kind?: CallerKind;
  service?: number;
  flagged?: number;
  home?: number;
  position?: Position;
  signature?: number;
  wave?: number;
  silent?: boolean;
  /** The caller names a real address and claims an emergency there. */
  claims?: boolean;
  patience?: number;
  releaseU?: number;
}

/** A day made of exactly these calls, so that what the engine must do with them can be worked out on paper. */
const handBuilt = (calls: readonly HandCall[], waveSignature: readonly number[] = []): FloodDraws => {
  const list = [...calls].sort((a, b) => a.at - b.at);
  const count = list.length;
  return {
    persons: count, attempts: count,
    kind: Uint8Array.from(list, (call) => callerKinds.indexOf(call.kind ?? "genuine")),
    wave: Int16Array.from(list, (call) => call.wave ?? -1),
    home: Uint8Array.from(list, (call) => call.home ?? 0),
    position: Uint8Array.from(list, (call) => positions.indexOf(call.position ?? "handset")),
    signature: Int32Array.from(list, (call) => call.signature ?? 0),
    firstArrival: Float64Array.from(list, (call) => call.at),
    serviceSeconds: Float32Array.from(list, (call) => call.service ?? 10),
    flaggedSeconds: Float32Array.from(list, (call) => call.flagged ?? call.service ?? 10),
    needsUnit: new Uint8Array(count), silent: Uint8Array.from(list, (call) => (call.silent ? 1 : 0)), claimsAddress: Uint8Array.from(list, (call) => (call.claims ? 1 : 0)),
    releaseU: Float32Array.from(list, (call) => call.releaseU ?? 0.5),
    attemptBase: Int32Array.from(list, (_, index) => index), attemptCount: new Uint8Array(count).fill(1),
    patience: Float32Array.from(list, (call) => call.patience ?? Infinity), tryAgain: new Uint8Array(count), retryDelay: new Float32Array(count),
    throttleU: new Float32Array(count).fill(0.5), waveSignature: Int32Array.from(waveSignature), seatRounding: new Float64Array(6 * 24)
  };
};

/** A network with three seats in every centre all day and nothing else to get in the way, so that only the calls placed by hand matter. */
const roomy: NetworkModel = { ...model, callsPerDay: 1, minSeatsPerCentre: 3, overflowAfterSeconds: 10, pickupSeconds: 0 };

const runHand = (
  calls: readonly HandCall[], defences: DefenceSet, options: { waveSignature?: readonly number[]; model?: NetworkModel; profiles?: FloodProfiles; aiPlaneUp?: boolean; timeline?: boolean; scenario?: FloodScenario } = {}
): FloodRun => runFlood({
  draws: handBuilt(calls, options.waveSignature), model: options.model ?? roomy, profiles: options.profiles ?? defaultProfiles, scenario: options.scenario ?? scenarioOf(),
  defences, aiPlaneUp: options.aiPlaneUp ?? true, timeline: options.timeline
});

describe("flood engine: validity", () => {
  /** Share of answered calls answered within 30 s, and the mean time to a person, over `reps` days without a flood. */
  const quietDays = (reps: number, profiles: FloodProfiles = defaultProfiles) => {
    let answered = 0;
    let within30 = 0;
    let waitSum = 0;
    let reached = 0;
    for (let rep = 0; rep < reps; rep += 1) {
      const result = run(scenarioOf(), off, { seed: `parity:rep${rep}`, profiles });
      for (const kind of ["genuine", "nuisance"] as const) {
        answered += result.byKind[kind].answeredAttempts;
        within30 += result.byKind[kind].answeredWithin30;
        waitSum += result.byKind[kind].timeToReach.mean * result.byKind[kind].reached;
        reached += result.byKind[kind].reached;
      }
    }
    return { meanAnswer: waitSum / reached, within30Percent: (100 * within30) / answered };
  };

  it("reproduces the published answer times on a day without a flood, as the surge twin it is fitted to does", () => {
    const { meanAnswer, within30Percent } = quietDays(12);
    // Published 2025: a mean answer time of 6 s and 98 % answered within 30 s.
    expect(meanAnswer).toBeGreaterThan(5);
    expect(meanAnswer).toBeLessThan(7.5);
    expect(within30Percent).toBeGreaterThan(97);
    expect(within30Percent).toBeLessThan(99.5);
    // And the mean is within a second of the twin the same model was fitted with.
    expect(Math.abs(meanAnswer - simulateBaseline({ seed: "parity", reps: 12, model }).meanAnswerSeconds.mean)).toBeLessThan(1);
  });

  it("matches the surge twin's share within 30 s when nobody hangs up, and explains the rest: callers who hang up leave the late tail", () => {
    // The twin has no abandonment. Switch it off here too and the two give the same share within 30 s.
    const patient: FloodProfiles = {
      ...defaultProfiles,
      genuine: { ...defaultGenuine, patience: { mean: 1e9, cv: 0.01 }, redial: { ...defaultGenuine.redial, probabilityUnit: 0, probabilityOther: 0 } }
    };
    const twin = simulateBaseline({ seed: "parity", reps: 12, model });
    const withoutHangUps = quietDays(12, patient);
    expect(Math.abs(withoutHangUps.within30Percent - twin.within30Percent.mean)).toBeLessThan(0.8);
    // With hang-ups the callers who would have waited longest are not answered late, so the share within 30 s is higher.
    expect(quietDays(12).within30Percent).toBeGreaterThan(withoutHangUps.within30Percent);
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

  it("RF-38: agrees with a queue worked by hand: one seat, six calls a second apart, each taking ten seconds, with and without patience", () => {
    // The oracle here is arithmetic, not the engine's own bookkeeping: the six start at 100, 110, ..., 150 s, so they wait 0, 9, 18,
    // 27, 36 and 45 s. A caller who gives up after 20 s leaves at 123, 124 and 125 s, before the seat is free for them.
    const oneSeat: NetworkModel = { ...model, callsPerDay: 1, minSeatsPerCentre: 1, overflowAfterSeconds: 1e12, pickupSeconds: 0 };
    expect(plannedSeats(oneSeat)[0].every((seats) => seats === 1)).toBe(true);
    const times = [100, 101, 102, 103, 104, 105];
    const play = (patience: number): FloodRun => runHand(times.map((at) => ({ at, patience })), off, { model: oneSeat, aiPlaneUp: false, timeline: true });
    const patientRun = play(Infinity);
    const patient = patientRun.byKind.genuine;
    expect(patient.reached).toBe(6);
    expect(patient.timeToReach.mean).toBeCloseTo(22.5, 6);
    // Between the third and the fourth of six waits, and a quarter of the way from the fifth to the sixth: 18 + 9 / 2 and 36 + 9 * 3 / 4.
    expect(patient.timeToReach.p50).toBeCloseTo(22.5, 6);
    expect(patient.timeToReach.p95).toBeCloseTo(42.75, 6);
    expect(patient.answeredWithin30).toBe(4);
    // All six dialled in the first five minutes, so the timeline's 95th percentile of that step is the same figure.
    expect(patientRun.timeline?.ordinaryP95Wait[0]).toBeCloseTo(42.75, 6);
    expect(patientRun.timeline?.ordinaryP95Wait[1]).toBe(0);
    const impatient = play(20);
    const group = impatient.byKind.genuine;
    expect(group.reached).toBe(3);
    expect(group.gaveUp).toBe(3);
    expect(group.stillWaiting).toBe(0);
    expect(group.timeToReach.mean).toBeCloseTo(9, 6);
    expect(impatient.attempts.dialled).toBe(6);
    expect(impatient.attempts.started).toBe(3);
    expect(impatient.attempts.abandoned).toBe(3);
  });

  it("accounts for every call: each call dialled ends one way, each caller ends one way, and the two counts of who is still waiting agree", () => {
    const scenario = scenarioOf(wave(), wave({ archetype: "ai-voice-hoax", startHour: 15, initiationsPerHour: 600 }));
    const draws = generateFloodDay("books", model, scenario);
    for (const defences of [off, only("callIn"), only("assist", "signatureLane"), only("unlocatableLane"), only("assist", "throttle"), everything]) {
      for (const aiPlaneUp of [true, false]) {
        const result = runFlood({ draws, model, profiles: defaultProfiles, scenario, defences, aiPlaneUp });
        const { attempts } = result;
        // Every call that was dialled was answered, hung up on, stopped by a carrier, or is still waiting.
        expect(attempts.dialled).toBe(attempts.started + attempts.abandoned + attempts.throttled + attempts.waitingAtEnd);
        let persons = 0;
        let started = 0;
        let stillWaiting = 0;
        for (const kind of callerKinds) {
          const stats = result.byKind[kind];
          expect(stats.reached + stats.gaveUp + stats.stillWaiting + stats.releasedWrongly).toBe(stats.persons);
          persons += stats.persons;
          started += stats.answeredAttempts;
          stillWaiting += stats.stillWaiting;
        }
        expect(persons).toBe(draws.persons);
        // The population is the draws', which the engine does not touch: each kind of caller ends up in exactly one of the endings.
        for (const kind of callerKinds) expect(result.byKind[kind].persons, kind).toBe(countByKind(draws)[kind]);
        expect(started).toBe(attempts.started);
        // Counted a second way, from the calls themselves: a caller still waiting is a caller with a call still in a queue, or one
        // whose next try falls after the run.
        expect(stillWaiting).toBe(attempts.personsWaitingAtEnd + attempts.personsRedialingAtEnd);
        expect(attempts.personsWaitingAtEnd).toBeLessThanOrEqual(attempts.waitingAtEnd);
      }
    }
  });

  it("never changes the draws it is given, so every defence is compared on the same calls", () => {
    const scenario = scenarioOf(wave(), wave({ archetype: "swatting-wave", startHour: 15, initiationsPerHour: 400 }));
    const draws = generateFloodDay("untouched", model, scenario);
    const fingerprint = () => JSON.stringify(Object.entries(draws).map(([key, value]) => [key, ArrayBuffer.isView(value) ? Array.from(value as unknown as ArrayLike<number>).reduce((sum, item, index) => (sum + item * ((index % 97) + 1)) % 1_000_003, 0) : value]));
    const before = fingerprint();
    for (const defences of [off, only("callIn"), only("assist", "signatureLane"), only("unlocatableLane"), only("assist", "throttle"), everything]) {
      for (const aiPlaneUp of [true, false]) {
        runFlood({ draws, model, profiles: defaultProfiles, scenario, defences, aiPlaneUp });
        expect(fingerprint()).toBe(before);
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

  it("compares defences on the same calls: who dials first, and when, is identical whatever the network does", () => {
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

  it("makes a call the detector has flagged cheaper only where a person can confirm it quickly: a silent call a good deal, a convincing hoax a little", () => {
    const secondsPerCall = (result: FloodRun, kind: (typeof callerKinds)[number]) =>
      result.operator.seconds[kind] / Math.max(1, result.byKind[kind].answeredAttempts);
    const silent = scenarioOf(wave());
    expect(secondsPerCall(run(silent, only("assist")), "silent-bot")).toBeLessThan(secondsPerCall(run(silent, off), "silent-bot") * 0.6);
    const hoax = scenarioOf(wave({ archetype: "swatting-wave", initiationsPerHour: 600, rampMinutes: 0 }));
    const flagged = secondsPerCall(run(hoax, only("assist")), "swatting-wave");
    const unflagged = secondsPerCall(run(hoax, off), "swatting-wave");
    // A person still has to judge it: a flag saves a sixth or so, never the minute that a silent call is spared.
    expect(flagged).toBeGreaterThan(unflagged * 0.7);
    expect(flagged).toBeLessThan(unflagged);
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
    expect(down.mitigation.callIns.length).toBeGreaterThan(0);
    expect(down.mitigation.approvals.length).toBeGreaterThan(0);
    // The operational measures cost time without the evidence: the supervisor waits for the manual delay.
    const start = 14 * 3_600;
    const overload = (result: FloodRun) => result.mitigation.overloads.find((at) => at >= start) as number;
    const unlocatable = (result: FloodRun) => result.mitigation.approvals.find((approval) => approval.target === "unlocatable" && approval.at > overload(result))?.at as number;
    expect(unlocatable(down) - overload(down)).toBe(defaultOperations.manualDetectionSeconds + defaultOperations.supervisorApprovalSeconds);
    expect(unlocatable(up) - overload(up)).toBe(defaultOperations.supervisorApprovalSeconds);
    // And with the AI plane down the flood hurts genuine callers more.
    expect(share(down.genuine.window.reachedWithin30, down.genuine.window.persons)).toBeLessThan(share(up.genuine.window.reachedWithin30, up.genuine.window.persons));
  });

  it("calls staff in only after the overload has been noticed and the delay has passed", () => {
    const result = run(scenarioOf(wave({ initiationsPerHour: 6_000 })), only("callIn"), { timeline: true });
    const start = 14 * 3_600;
    const overload = result.mitigation.overloads.find((at) => at >= start);
    const callIn = result.mitigation.callIns.find((at) => at >= start);
    expect(overload).toBeDefined();
    expect((callIn as number) - (overload as number)).toBe(defaultOperations.callIn.delaySeconds);
    const seats = result.timeline?.seats ?? [];
    const step = (second: number) => Math.floor(second / 300);
    expect(seats[step(callIn as number) + 2]).toBeGreaterThan(seats[step(callIn as number) - 2]);
  });

  it("notices a flood within minutes on every day, and cannot be made to miss one by an overload that was declared earlier", () => {
    // Over many days, not one lucky seed. The afternoon's flood must be answered whether or not something tripped the overload
    // before it: either the overload is declared again within half an hour, or the staff called in earlier are still there.
    const days = 40;
    const flooded = [...Array(days).keys()].map((day) => run(scenarioOf(wave({ initiationsPerHour: 6_000 })), only("callIn"), { seed: `notice:${day}` }));
    for (const result of flooded) {
      const first = result.mitigation.overloads.find((at) => at >= 14 * 3_600);
      const staffStillThere = result.mitigation.callIns.some((at) => at <= 14 * 3_600 && at + defaultOperations.callIn.durationSeconds > 14 * 3_600);
      expect(first !== undefined || staffStillThere).toBe(true);
      if (first !== undefined) expect(first - 14 * 3_600).toBeLessThan(30 * 60);
    }
  });

  it("RF-35: does not take a thin roster at a shift change for an overload: not one ordinary day in 60 trips it", () => {
    const days = 60;
    const quiet = [...Array(days).keys()].map((day) => run(scenarioOf(), everything, { seed: `notice:${day}` }));
    expect(quiet.filter((result) => result.mitigation.overloads.length > 0)).toHaveLength(0);
  });

  it("RF-35: would take it for one if the calls did not have to be above the usual volume: that condition is what keeps the morning dip out", () => {
    // The model's roster trails the demand profile by an hour, so at the morning ramp the service level dips below the limit on a
    // minority of ordinary days. Take the volume condition away and those days trip the rule.
    const days = 60;
    const profiles: FloodProfiles = { ...defaultProfiles, operations: { ...defaultOperations, overload: { ...defaultOperations.overload, arrivalsAbove: 1 } } };
    const quiet = [...Array(days).keys()].map((day) => run(scenarioOf(), everything, { seed: `notice:${day}`, profiles }));
    const tripped = quiet.filter((result) => result.mitigation.overloads.length > 0);
    expect(tripped.length).toBeGreaterThan(0);
    expect(tripped.length).toBeLessThanOrEqual(days * 0.35);
    for (const result of tripped) expect(result.mitigation.overloads.every((at) => at < 10 * 3_600)).toBe(true);
  });

  it("RF-35: counts a caller who dials again once: redials make a dip look like more traffic, and the duty manager is not fooled", () => {
    // Callers who give up after six seconds on average and dial again up to eight times: the day's calls dialled are about one and
    // a half times the usual, yet the callers are the usual number, so the volume the duty manager reads is the usual one.
    const impatient: FloodProfiles = {
      ...defaultProfiles,
      genuine: { ...defaultProfiles.genuine, patience: { mean: 6, cv: 0.5 }, redial: { probabilityUnit: 1, probabilityOther: 1, delay: { mean: 10, cv: 0.3 }, maxRedials: 8 } }
    };
    const result = run(scenarioOf(), only("callIn"), { seed: "notice:seed-a", profiles: impatient });
    expect(result.attempts.dialled).toBeGreaterThan(1.4 * model.callsPerDay);
    expect(result.mitigation.overloads).toHaveLength(0);
    // The service level of that day does dip: without the volume condition the same day trips the rule.
    const withoutVolume: FloodProfiles = { ...impatient, operations: { ...impatient.operations, overload: { ...impatient.operations.overload, arrivalsAbove: 1 } } };
    expect(run(scenarioOf(), only("callIn"), { seed: "notice:seed-a", profiles: withoutVolume }).mitigation.overloads.length).toBeGreaterThan(0);
  });

  it("keeps a morning overload from using up the measures for the afternoon: it can be declared again", () => {
    // An early wave is noticed and answered; once it is over the lane lapses, the called-in staff have gone and the waits are
    // normal, and the next wave is noticed again, so that the lane is approved again and staff are called in again.
    const scenario = scenarioOf(wave({ startHour: 6, durationMinutes: 60, initiationsPerHour: 6_000 }), wave({ startHour: 15, durationMinutes: 90, initiationsPerHour: 6_000 }));
    const result = run(scenario, only("callIn", "unlocatableLane"));
    const overloads = result.mitigation.overloads;
    expect(overloads.some((at) => at >= 6 * 3_600 && at < 8 * 3_600)).toBe(true);
    expect(overloads.some((at) => at >= 15 * 3_600 && at < 17 * 3_600)).toBe(true);
    const approvals = result.mitigation.approvals.filter((approval) => approval.target === "unlocatable");
    expect(approvals.some((approval) => approval.at < 12 * 3_600)).toBe(true);
    expect(approvals.some((approval) => approval.at >= 15 * 3_600)).toBe(true);
    expect(result.mitigation.callIns.some((at) => at < 12 * 3_600)).toBe(true);
    expect(result.mitigation.callIns.some((at) => at >= 15 * 3_600)).toBe(true);
  });

  it("lifts the located-first lane when the waits are normal again, so it does not hold genuine callers all night", () => {
    const scenario = scenarioOf(wave({ archetype: "ai-voice-hoax", startHour: 10, durationMinutes: 120, initiationsPerHour: 3_000 }));
    const result = run(scenario, only("unlocatableLane"));
    expect(result.mitigation.approvals.some((approval) => approval.target === "unlocatable")).toBe(true);
    // Callers whose first call fell outside the flood's window and half hour after it are almost never in the lane.
    const outside = result.genuineInSlowLane.day.persons - result.genuineInSlowLane.window.persons;
    expect(outside).toBeLessThanOrEqual(3);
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

  it("routes both lanes alike: no call, in either lane, is served by another centre before the overflow time", () => {
    // A flood from one centre's catchment fills it while the other five have seats to spare. A lane call must wait for the
    // overflow time like any other call before an idle seat elsewhere may take it.
    const scenario = scenarioOf(wave({ archetype: "silent-bot", initiationsPerHour: 3_000, focusCentre: centreIds[0] }));
    let transfers = 0;
    for (const defences of [off, only("unlocatableLane"), only("assist", "signatureLane"), everything]) {
      const result = run(scenario, defences);
      expect(result.attempts.earlyTransfers).toBe(0);
      transfers += result.attempts.transfers;
    }
    // The rule was exercised: there were calls that did move to another centre.
    expect(transfers).toBeGreaterThan(100);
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
  });

  it("RF-38: does not drop a genuine caller in the located-first lane: with callers who never hang up, everyone held is answered in the end", () => {
    // Genuine callers who wait for ever cannot give up, so the callers the lane holds can only be answered or still waiting. A
    // lane that lost one on the way, with the accounting kept consistent, would show here as a caller neither reached nor waiting.
    const patient: FloodProfiles = { ...defaultProfiles, genuine: { ...defaultGenuine, patience: { mean: 1e9, cv: 0.1 } } };
    const scenario = scenarioOf(wave({ archetype: "ai-voice-hoax", initiationsPerHour: 900, rampMinutes: 0 }));
    const result = run(scenario, only("unlocatableLane"), { profiles: patient });
    const held = result.genuineInSlowLane.day;
    expect(held.persons).toBeGreaterThan(20);
    expect(held.gaveUp).toBe(0);
    expect(held.reached + held.stillWaiting).toBe(held.persons);
    expect(result.genuine.day.gaveUp).toBe(0);
    expect(result.genuine.day.reached + result.genuine.day.stillWaiting).toBe(result.genuine.day.persons);
  });

  it("gives a caller in the slow lane the guaranteed share of service: a bigger share rescues more of them and costs everybody else", () => {
    const scenario = scenarioOf(wave({ archetype: "ai-voice-hoax", initiationsPerHour: 900, rampMinutes: 0 }));
    // The callers a lane holds are few on one day, so the comparison is over several, on the same days for every share.
    const days = 12;
    const withShare = (fairShare: number) => {
      const profiles: FloodProfiles = { ...defaultProfiles, operations: { ...defaultOperations, lane: { ...defaultOperations.lane, fairShare } } };
      let lane = 0;
      let laneReached = 0;
      let everyone = 0;
      let everyoneWithin30 = 0;
      for (let day = 0; day < days; day += 1) {
        const result = run(scenario, only("unlocatableLane"), { profiles, seed: `share:${day}` });
        lane += result.genuineInSlowLane.window.persons;
        laneReached += result.genuineInSlowLane.window.reached;
        everyone += result.genuine.window.persons;
        everyoneWithin30 += result.genuine.window.reachedWithin30;
      }
      return { lane, laneShareReached: share(laneReached, lane), everyoneWithin30: share(everyoneWithin30, everyone) };
    };
    const little = withShare(0.02);
    const some = withShare(0.1);
    const much = withShare(0.5);
    expect(little.lane).toBeGreaterThan(0);
    // The callers it catches: more of them are reached as the share rises. (Their time to reach is not compared: the callers
    // who give up are not in it, so it flatters a lane that loses more of them.) From 2 % to 10 % the difference is smaller than
    // the noise of twelve days, so only the large step is asserted to be an improvement.
    expect(some.laneShareReached).toBeGreaterThan(little.laneShareReached - 0.05);
    expect(much.laneShareReached).toBeGreaterThan(little.laneShareReached + 0.05);
    expect(much.laneShareReached).toBeGreaterThan(some.laneShareReached);
    // The price of the share is paid by everybody else.
    expect(much.everyoneWithin30).toBeLessThan(some.everyoneWithin30);
    expect(some.everyoneWithin30).toBeLessThan(little.everyoneWithin30);
  });

  it("refuses a lane that would be guaranteed nothing: a lane may delay a call, never starve it", () => {
    const profiles: FloodProfiles = { ...defaultProfiles, operations: { ...defaultOperations, lane: { ...defaultOperations.lane, fairShare: 0 } } };
    expect(() => generateFloodDay("starve", model, scenarioOf(wave()), profiles)).toThrow(/fairShare/);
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
    const declared = manual.mitigation.overloads.find((at) => at >= 14 * 3_600) as number;
    expect(manual.mitigation.throttles.length).toBeGreaterThan(0);
    expect(manual.mitigation.throttles.every((item) => item.at >= declared + defaultOperations.throttle.delayManualSeconds)).toBe(true);
  });

  it("lifts a throttle once the origin has been quiet for the carrier's hour, and counts the genuine callers it cut off", () => {
    const scenario = scenarioOf(wave({ startHour: 10, durationMinutes: 90, initiationsPerHour: 3_000 }));
    // Some genuine callers come from the same origin as the campaign: they are the ones a throttle hurts.
    const sharing: FloodProfiles = { ...defaultProfiles, genuine: { ...defaultGenuine, campaignSignatureShare: 0.1 } };
    const result = run(scenario, only("assist", "throttle"), { profiles: sharing });
    const [throttle] = result.mitigation.throttles;
    const [lift] = result.mitigation.lifts;
    expect(throttle).toBeDefined();
    expect(lift).toBeDefined();
    expect(lift.signature).toBe(throttle.signature);
    // The wave ended at 11:30; the block is lifted at the first roster an hour after the last call from that origin.
    expect(lift.at).toBeGreaterThanOrEqual(11.5 * 3_600 + defaultOperations.throttle.liftAfterQuietSeconds);
    expect(lift.at).toBeLessThan(11.5 * 3_600 + defaultOperations.throttle.liftAfterQuietSeconds + 3_600 + 60);
    // A throttle prices itself in genuine callers; nothing else in the ladder does.
    expect(result.genuineThrottled.day.persons).toBeGreaterThan(0);
    expect(run(scenario, only("assist", "signatureLane"), { profiles: sharing }).genuineThrottled.day.persons).toBe(0);
  });

  it("RF-38: removes the share of a blocked origin's calls that its efficacy says, from the same draws, and none when the carrier removes none", () => {
    const scenario = scenarioOf(wave({ initiationsPerHour: 3_000 }));
    const withEfficacy = (efficacy: number): FloodRun => {
      const profiles: FloodProfiles = { ...defaultProfiles, operations: { ...defaultOperations, throttle: { ...defaultOperations.throttle, efficacy } } };
      return run(scenario, only("assist", "throttle"), { profiles });
    };
    const none = withEfficacy(0);
    const half = withEfficacy(0.5);
    const all = withEfficacy(1);
    // A block that removes nothing is a block in name only, though the carrier was asked and the origin is marked.
    expect(none.mitigation.throttles).toHaveLength(1);
    expect(none.attempts.throttled).toBe(0);
    expect(half.attempts.throttled).toBeGreaterThan(1_000);
    // A call that is removed is dialled again by a bot, and removed again, so a block that removes every call removes several
    // times as many attempts as one that removes half: the efficacy is a chance per call, not a switch.
    expect(all.attempts.throttled).toBeGreaterThan(half.attempts.throttled * 2);
    expect(all.attempts.throttled).toBeLessThan(half.attempts.throttled * 6);
  });

  it("RF-38: lets an operator release a genuine caller who could not speak only on a flagged call, and counts every one", () => {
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
    // Only a caller who could not speak is ever released: let everybody speak, and nobody is, however the operator trusts the flag.
    const talking: FloodProfiles = { ...profiles, genuine: { ...profiles.genuine, silentShare: 0 } };
    expect(run(scenario, only("assist"), { profiles: talking }).genuine.day.releasedWrongly).toBe(0);
    // With half of them silent, about half of those released before are, and the count follows the share.
    const half: FloodProfiles = { ...profiles, genuine: { ...profiles.genuine, silentShare: 0.5 } };
    const releasedOfHalf = run(scenario, only("assist"), { profiles: half }).genuine.day.releasedWrongly;
    expect(releasedOfHalf).toBeGreaterThan(flagged.genuine.day.releasedWrongly * 0.3);
    expect(releasedOfHalf).toBeLessThan(flagged.genuine.day.releasedWrongly * 0.7);
    // An operator who never trusts the flag releases nobody, however many could not speak.
    const careful: FloodProfiles = { ...profiles, operations: { ...profiles.operations, releaseBias: 0 } };
    expect(run(scenario, only("assist"), { profiles: careful }).genuine.day.releasedWrongly).toBe(0);
    // With a realistic bias and signatures the risk is small, and it is the lab that says so: the table of assumptions prices it.
    const realistic = run(scenario, only("assist")).genuine.day.releasedWrongly;
    expect(realistic).toBeLessThan(flagged.genuine.day.releasedWrongly * 0.1 + 1);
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

  it("RF-38: opens the flood's window at the first wave and closes it half an hour after the last one ends, whatever the order the waves are listed in", () => {
    const early = wave({ archetype: "tarpit-bot", startHour: 8, durationMinutes: 120, initiationsPerHour: 2_000 });
    const late = wave({ startHour: 15, durationMinutes: 60 });
    const expected = { startSecond: 8 * 3_600, endSecond: 16 * 3_600 + 1_800 };
    expect(run(scenarioOf(early, late), off).window).toEqual(expected);
    expect(run(scenarioOf(late, early), off).window).toEqual(expected);
  });

  it("spends the operators' time on the flood in the share the flood takes", () => {
    const scenario = scenarioOf(wave({ initiationsPerHour: 3_000 }));
    const result = run(scenario, off);
    const total = (seconds: Record<CallerKind, number>): number => callerKinds.reduce((sum, kind) => sum + seconds[kind], 0);
    expect(result.operator.rogueShare).toBeGreaterThan(0.05);
    expect(total(result.operator.seconds)).toBeGreaterThan(total(run(scenarioOf(), off).operator.seconds));
    expect(result.operator.seconds["silent-bot"]).toBeGreaterThan(0);
    expect(result.operator.seconds["ai-voice-hoax"]).toBe(0);
  });

  it("RF-38: divides the operators' time into the flood's share by all the time spent, genuine callers' included: 300 s of a fake and 100 s of a genuine call is three quarters", () => {
    const result = runHand([{ at: 100, service: 100 }, { at: 400, kind: "silent-bot", service: 300 }], off, { aiPlaneUp: false });
    expect(result.operator.seconds.genuine).toBe(100);
    expect(result.operator.seconds["silent-bot"]).toBe(300);
    expect(result.operator.rogueShare).toBeCloseTo(0.75, 12);
    expect(runHand([{ at: 100, service: 100 }], off).operator.rogueShare).toBe(0);
  });
});

/** Twenty fakes from one origin, a second apart: the plainest campaign the detector finds. */
const campaign = (from: number, signature = 7, count = 20): HandCall[] =>
  Array.from({ length: count }, (_, index) => ({ at: from + index, kind: "silent-bot" as const, wave: 0, signature, service: 40, flagged: 10 }));

describe("flood engine: what the documentation says it does, with the calls placed by hand (RF-38)", () => {
  it("finds the campaign at the call that completes the pattern and opens its lane when a supervisor has approved it, and keeps it open only while calls with its signature keep coming", () => {
    const oneSeat: NetworkModel = { ...roomy, minSeatsPerCentre: 1 };
    const sharer = (at: number): HandCall => ({ at, signature: 7 });
    const calls = [...campaign(100), { at: 495, service: 50 }, sharer(500), { at: 1_995, service: 120 }, sharer(2_000), sharer(2_100), { at: 600, signature: 3 }];
    const result = runHand(calls, only("assist", "signatureLane"), { waveSignature: [7], model: oneSeat });
    // Twelve calls a second apart leave a decayed count of 11.8, so the thirteenth, at 112 s, is the one that completes it.
    expect(result.mitigation.detections).toEqual([{ at: 112, signature: 7, wave: 0 }]);
    // The supervisor takes 120 s: the lane opens at 232 s and is open until 600 s after the last call that carries the signature.
    expect(result.mitigation.approvals).toEqual([{ at: 232, target: "signature", signature: 7, wave: 0 }]);
    // The caller at 500 s waits behind the 495 s call in the slow lane, and keeps the lane open until 1,100 s; the callers at
    // 2,000 and 2,100 s wait behind the 1,995 s call after it has lapsed, and a caller from another origin was never in it.
    expect(result.genuineInSlowLane.day.persons).toBe(1);
    expect(result.genuine.day.persons).toBe(6);
  });

  it("opens no lane for a campaign that has gone quiet before the supervisor gets to it", () => {
    const slow: FloodProfiles = { ...defaultProfiles, operations: { ...defaultOperations, supervisorApprovalSeconds: 3_600 } };
    const result = runHand([...campaign(100), { at: 4_000, signature: 7 }], only("assist", "signatureLane"), { waveSignature: [7], profiles: slow });
    expect(result.mitigation.detections).toHaveLength(1);
    expect(result.mitigation.approvals).toEqual([]);
    expect(result.genuineInSlowLane.day.persons).toBe(0);
  });

  it("flags a call from the campaign's origin as the detector's, and releases a genuine caller who could not speak only if an operator trusts the flag", () => {
    const silentSharer = (at: number, releaseU: number, signature = 7): HandCall => ({ at, signature, silent: true, releaseU });
    const calls = [...campaign(100), silentSharer(300, 0.05), silentSharer(310, 0.5), silentSharer(320, 0.05, 3), { at: 330, signature: 7 }];
    const result = runHand(calls, only("assist"), { waveSignature: [7] });
    // Only the first is flagged, silent and trusted (0.05 is under the 10 % bias): the second is not trusted, the third is not flagged
    // (another origin), the fourth could speak. The release costs the operator ten seconds.
    expect(result.genuine.day.releasedWrongly).toBe(1);
    expect(result.genuine.day.reached).toBe(3);
    expect(result.genuineHurt.day.persons).toBe(1);
    expect(result.genuineHurt.day.releasedWrongly).toBe(1);
    expect(result.genuineInSlowLane.day.persons).toBe(0);
    expect(result.operator.seconds.genuine).toBe(10 + 10 + 10 + 10);
    // Nobody is released when the AI plane is down, because nothing is flagged.
    expect(runHand(calls, only("assist"), { waveSignature: [7], aiPlaneUp: false }).genuine.day.releasedWrongly).toBe(0);
  });

  it("counts a genuine caller once among those a defence may have cost a person, whether held in a lane, cut off, or released", () => {
    const oneSeat: NetworkModel = { ...roomy, minSeatsPerCentre: 1 };
    const calls = [...campaign(100), { at: 295, service: 50 }, { at: 300, signature: 7, silent: true, releaseU: 0.05 }, { at: 310, signature: 7 }, { at: 320, signature: 3 }];
    const result = runHand(calls, only("assist", "signatureLane"), { waveSignature: [7], model: oneSeat });
    // With the single seat busy, the two callers from the campaign's origin are queued in its lane; the first is also released by mistake.
    // Both are hurt, once each; a caller who finds a free seat while a lane is open is not counted as held.
    expect(result.genuineInSlowLane.day.persons).toBe(2);
    expect(result.genuine.day.releasedWrongly).toBe(1);
    expect(result.genuineHurt.day.persons).toBe(2);
    expect(runHand([...campaign(100), { at: 300, signature: 7 }], only("assist", "signatureLane"), { waveSignature: [7] }).genuineInSlowLane.day.persons).toBe(0);
  });

  it("serves a call at another centre only after the overflow time, and charges the transfer: a second caller at a full centre is answered 10 + 3 s after it dialled", () => {
    const oneSeat: NetworkModel = { ...roomy, minSeatsPerCentre: 1 };
    const result = runHand([{ at: 100, service: 1_000 }, { at: 101, service: 10 }], off, { model: oneSeat, aiPlaneUp: false });
    const genuine = result.byKind.genuine;
    expect(genuine.reached).toBe(2);
    // Waits of 0 s and 13 s: the second waited the 10 s the network allows its own centre, then took the 3 s of the transfer.
    expect(genuine.timeToReach.mean).toBeCloseTo(6.5, 6);
    expect(genuine.timeToReach.p95).toBeCloseTo(12.35, 6);
    expect(result.attempts.transfers).toBe(1);
    expect(result.attempts.earlyTransfers).toBe(0);
  });

  it("counts as calls only a person can judge the answered fakes that name a real address and have no handset position to compare it with", () => {
    const fake = (at: number, position: Position, claims: boolean): HandCall => ({ at, kind: "ai-voice-hoax", wave: 0, position, claims, service: 60 });
    const result = runHand([
      fake(100, "none", true), fake(200, "network", true), fake(300, "handset", true), fake(400, "none", false),
      { at: 500, position: "none", claims: true }
    ], off, { aiPlaneUp: false });
    // The fake with a handset position can be compared with it, the fake that names no address is not a claim, and the genuine caller is not a fake.
    expect(result.humanJudgementCalls).toBe(2);
  });

  it("asks the carriers about the busiest origin, after the manual delay, only when one origin has at least the minimum number of calls", () => {
    const flood = wave({ initiationsPerHour: 6_000, startHour: 5, durationMinutes: 240 });
    const concentrated = run(scenarioOf(flood), only("throttle"), { aiPlaneUp: false });
    expect(concentrated.mitigation.overloads.length).toBeGreaterThan(0);
    expect(concentrated.mitigation.throttles).toHaveLength(1);
    expect(concentrated.mitigation.throttles[0].at).toBe(concentrated.mitigation.overloads[0] + defaultOperations.throttle.delayManualSeconds);
    expect(concentrated.mitigation.throttles[0].wave).toBe(0);
    // The same flood with every call from an origin of its own: it is noticed all the same, and no origin has calls enough to be asked about.
    const spread: FloodProfiles = {
      ...defaultProfiles,
      archetypes: { ...archetypeProfiles, "silent-bot": { ...archetypeProfiles["silent-bot"], signatureRecall: 0 } },
      operations: { ...defaultOperations, signatureBuckets: 50_000 }
    };
    const diffuse = run(scenarioOf(flood), only("throttle"), { aiPlaneUp: false, profiles: spread });
    expect(diffuse.mitigation.overloads.length).toBeGreaterThan(0);
    expect(diffuse.mitigation.throttles).toEqual([]);
  });

  it("asks for each measure once per overload: a flood that outlasts the called-in staff does not call them in again until the service level has recovered", () => {
    const longFlood = wave({ initiationsPerHour: 8_000, startHour: 3, durationMinutes: 16 * 60 });
    const result = run(scenarioOf(longFlood), only("callIn"));
    expect(result.mitigation.callIns).toHaveLength(1);
    expect(result.mitigation.overloads).toHaveLength(1);
  });

  it("models false dispatches as a share of answered unlocated hoax claims, and never from genuine callers or handset-located fakes", () => {
    const fake = (at: number, position: Position, releaseU: number): HandCall =>
      ({ at, kind: "ai-voice-hoax", wave: 0, position, claims: true, service: 60, releaseU });
    const halfTrust: FloodProfiles = { ...defaultProfiles, operations: { ...defaultOperations, falseDispatchRate: 0.5 } };
    const result = runHand([
      fake(100, "none", 0.2),
      fake(200, "none", 0.8),
      fake(300, "handset", 0.1),
      { at: 400, position: "none", claims: true, releaseU: 0.1 }
    ], off, { aiPlaneUp: false, profiles: halfTrust });
    expect(result.humanJudgementCalls).toBe(2);
    expect(result.falseDispatches).toBe(1);
  });

  it("lets an adaptive attacker rotate half of subsequent campaign calls away from a throttled origin", () => {
    const burst = Array.from({ length: 40 }, (_, index) => ({
      at: 100 + index, kind: "silent-bot" as const, wave: 0, signature: 7, service: 5, flagged: 5, throttleU: 0
    }));
    const lateWave: HandCall[] = Array.from({ length: 20 }, (_, index) => ({
      at: 4_000 + index, kind: "silent-bot" as const, wave: 0, signature: 7, service: 5, flagged: 5, throttleU: 0
    }));
    const calls = [...burst, ...lateWave];
    const staticRun = runHand(calls, only("assist", "throttle"), { waveSignature: [7] });
    const adaptiveScenario: FloodScenario = { baseline: defaultProfiles.genuine ? scenarioOf().baseline : scenarioOf().baseline, waves: [{ ...wave(), adaptiveRotation: true }] };
    const adaptiveRun = runHand(calls, only("assist", "throttle"), { waveSignature: [7], scenario: adaptiveScenario });
    expect(staticRun.attempts.throttled).toBe(20);
    expect(adaptiveRun.attempts.throttled).toBeLessThan(staticRun.attempts.throttled);
  });
});
