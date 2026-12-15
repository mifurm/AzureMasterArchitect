import { illustrativeCentreWeights } from "../core/baseline.js";
import { createRng, type Rng } from "../core/rng.js";
import { centreIds, DAY_SECONDS, generateDay, normalDay, type NetworkModel, type Scenario } from "../capacity/queue-sim.js";
import { archetypeProfiles, assertArchetype, assertGenuine, assertOperations, defaultGenuine, defaultOperations } from "./profiles.js";
import {
  callerKinds, positions,
  type ArchetypeId, type ArchetypeProfile, type CallerKind, type GenuineProfile, type OperationsProfile, type Position, type Wave
} from "./types.js";

/**
 * Every random input of one simulated day with a flood in it, drawn once and reused by every defence.
 *
 * Nothing in here depends on what the network does: not an arrival, not a call's length, not whether a caller hangs up after
 * ten seconds or ninety, not whether the call carries the campaign's signature. A defence can therefore change *when* a call
 * is answered, never *which* calls exist, so the difference between two defences on the same draws is caused by the defences
 * alone (common random numbers, as in the surge twin).
 *
 * Persons are sorted by the time of their first attempt. Each person owns `attemptCount` consecutive slots in the flat
 * attempt arrays, starting at `attemptBase`: the first call and the tries that follow a hang-up.
 */
export interface FloodDraws {
  persons: number;
  attempts: number;
  /** Index into `callerKinds`. */
  kind: Uint8Array;
  /** Index of the wave a rogue caller belongs to; -1 for ordinary callers. */
  wave: Int16Array;
  /** Index into `centreIds`. */
  home: Uint8Array;
  /** Index into `positions`. */
  position: Uint8Array;
  signature: Int32Array;
  /** Seconds since 00:00, ascending. */
  firstArrival: Float64Array;
  /** Operator seconds on an unflagged call and on a flagged one. For an ordinary caller the two are equal. */
  serviceSeconds: Float32Array;
  flaggedSeconds: Float32Array;
  needsUnit: Uint8Array;
  /** A genuine caller who cannot speak. */
  silent: Uint8Array;
  claimsAddress: Uint8Array;
  /** Uniform: an operator releases a flagged silent genuine caller when this is below the release bias. */
  releaseU: Float32Array;
  attemptBase: Int32Array;
  attemptCount: Uint8Array;
  /** Per attempt: seconds the caller waits before hanging up (Infinity: never). */
  patience: Float32Array;
  /** Per attempt: 1 when the caller tries again after hanging up, 0 when the caller gives up. */
  tryAgain: Uint8Array;
  /** Per attempt: seconds between hanging up and the next try. */
  retryDelay: Float32Array;
  /** Per attempt: a carrier throttle removes the attempt when this is below its efficacy. */
  throttleU: Float32Array;
  /** The signature each wave carries. */
  waveSignature: Int32Array;
  /** Uniform per centre and hour: unbiased rounding of the seats lost to sick leave, from the surge twin's draws. */
  seatRounding: Float64Array;
}

export interface FloodScenario {
  /** The ordinary day under the flood: sick leave, a Midsummer-style surge, an FI-Alert spike. */
  baseline: Scenario;
  waves: readonly Wave[];
}

export interface FloodProfiles {
  genuine: GenuineProfile;
  archetypes: Readonly<Record<ArchetypeId, ArchetypeProfile>>;
  operations: OperationsProfile;
}

export const defaultProfiles: FloodProfiles = { genuine: defaultGenuine, archetypes: archetypeProfiles, operations: defaultOperations };

/** The most persons one day may hold. It bounds memory and run time whatever a slider asks for. */
export const MAX_PERSONS = 400_000;

const kindIndex = Object.fromEntries(callerKinds.map((kind, index) => [kind, index])) as Record<CallerKind, number>;
const positionIndex = Object.fromEntries(positions.map((position, index) => [position, index])) as Record<Position, number>;
const centreCount = centreIds.length;

export const noPosition = positionIndex.none;
export const handsetPosition = positionIndex.handset;
export const genuineKind = kindIndex.genuine;
export const nuisanceKind = kindIndex.nuisance;

const assertWave = (wave: Wave): void => {
  if (!Number.isFinite(wave.startHour) || wave.startHour < 0 || wave.startHour >= 24) throw new RangeError("wave startHour must be an hour in [0, 24)");
  if (!Number.isFinite(wave.durationMinutes) || wave.durationMinutes <= 0) throw new RangeError("wave durationMinutes must be > 0");
  if (!Number.isFinite(wave.initiationsPerHour) || wave.initiationsPerHour < 0) throw new RangeError("wave initiationsPerHour must be >= 0");
  if (!Number.isFinite(wave.rampMinutes) || wave.rampMinutes < 0) throw new RangeError("wave rampMinutes must be >= 0");
  if (wave.noPositionShare !== undefined && (!Number.isFinite(wave.noPositionShare) || wave.noPositionShare < 0 || wave.noPositionShare > 1)) {
    throw new RangeError("wave noPositionShare must be between 0 and 1");
  }
  if (wave.focusCentre !== undefined && !(centreIds as readonly string[]).includes(wave.focusCentre)) throw new RangeError("wave focusCentre must be one of the six centres");
};

/** The position shares of a wave: the archetype's own, or with the share that cannot be placed replaced and the rest kept in proportion. */
export const positionShares = (profile: ArchetypeProfile, noneShare?: number): Record<Position, number> => {
  if (noneShare === undefined) return profile.position;
  const placed = profile.position.handset + profile.position.network;
  const handsetShare = placed > 0 ? profile.position.handset / placed : 0.5;
  return { handset: (1 - noneShare) * handsetShare, network: (1 - noneShare) * (1 - handsetShare), none: noneShare };
};

const pickPosition = (rng: Rng, shares: Record<Position, number>): number => {
  const draw = rng.next();
  if (draw < shares.handset) return positionIndex.handset;
  if (draw < shares.handset + shares.network) return positionIndex.network;
  return positionIndex.none;
};

const pickCentre = (rng: Rng): number => {
  let draw = rng.next();
  for (let centre = 0; centre < centreCount - 1; centre += 1) {
    const share = illustrativeCentreWeights[centreIds[centre]];
    if (draw < share) return centre;
    draw -= share;
  }
  return centreCount - 1;
};

const waveSignatures = (seed: number | string, waves: number, buckets: number): Int32Array => {
  const out = new Int32Array(waves);
  const taken = new Set<number>();
  for (let wave = 0; wave < waves; wave += 1) {
    let signature = createRng(`${seed}:wave-signature:${wave}`).int(0, buckets - 1);
    while (taken.has(signature) && taken.size < buckets) signature = (signature + 1) % buckets;
    taken.add(signature);
    out[wave] = signature;
  }
  return out;
};

/** One group of persons drawn together (the ordinary callers, or one wave), before the groups are merged by time. */
interface Segment {
  count: number;
  /** Attempt slots per person. */
  slots: number;
  kind: Uint8Array;
  wave: Int16Array;
  home: Uint8Array;
  position: Uint8Array;
  signature: Int32Array;
  time: Float64Array;
  service: Float32Array;
  flagged: Float32Array;
  needsUnit: Uint8Array;
  silent: Uint8Array;
  claimsAddress: Uint8Array;
  releaseU: Float32Array;
  patience: Float32Array;
  tryAgain: Uint8Array;
  retryDelay: Float32Array;
  throttleU: Float32Array;
}

const newSegment = (count: number, slots: number): Segment => ({
  count, slots,
  kind: new Uint8Array(count), wave: new Int16Array(count), home: new Uint8Array(count), position: new Uint8Array(count),
  signature: new Int32Array(count), time: new Float64Array(count), service: new Float32Array(count), flagged: new Float32Array(count),
  needsUnit: new Uint8Array(count), silent: new Uint8Array(count), claimsAddress: new Uint8Array(count), releaseU: new Float32Array(count),
  patience: new Float32Array(count * slots), tryAgain: new Uint8Array(count * slots),
  retryDelay: new Float32Array(count * slots), throttleU: new Float32Array(count * slots)
});

/**
 * Draws one day: the ordinary callers of the surge twin's own arrival process, then each wave of rogue callers. The ordinary
 * arrivals are the twin's, so a day without a flood is the day the model was fitted to the published answer times on.
 */
export const generateFloodDay = (
  seed: number | string, model: NetworkModel, scenario: FloodScenario, profiles: FloodProfiles = defaultProfiles
): FloodDraws => {
  assertGenuine(profiles.genuine);
  assertOperations(profiles.operations);
  for (const profile of Object.values(profiles.archetypes)) assertArchetype(profile);
  for (const wave of scenario.waves) assertWave(wave);

  const { genuine, operations } = profiles;
  const day = generateDay(seed, model, scenario.baseline ?? normalDay);
  const expectedRogue = scenario.waves.reduce((total, wave) => total + (wave.initiationsPerHour * wave.durationMinutes) / 60, 0);
  if (day.count + expectedRogue > MAX_PERSONS) {
    throw new RangeError(`the day would hold about ${Math.round(day.count + expectedRogue).toLocaleString("en-GB")} callers; the limit is ${MAX_PERSONS.toLocaleString("en-GB")}`);
  }
  const buckets = operations.signatureBuckets;
  const signatures = waveSignatures(seed, scenario.waves.length, buckets);
  const segments: Segment[] = [];

  // Ordinary callers: the twin's arrivals and handling times, with the attributes the twin has no use for.
  const ordinary = createRng(`${seed}:flood:ordinary`);
  // Some ordinary callers come from the same origin as a campaign and so carry its signature. They are drawn from a stream of
  // their own, so the rest of the day is the same whatever share is asked for.
  const sharedOrigin = createRng(`${seed}:flood:shared-origin`);
  const slots = 1 + genuine.redial.maxRedials;
  const base = newSegment(day.count, slots);
  for (let index = 0; index < day.count; index += 1) {
    const nuisance = day.nonBelonging[index] === 1;
    const needsUnit = !nuisance && ordinary.next() < genuine.needsUnitShare;
    const redialProbability = needsUnit ? genuine.redial.probabilityUnit : genuine.redial.probabilityOther;
    const service = model.meanServiceSeconds * day.service[index];
    base.kind[index] = nuisance ? nuisanceKind : genuineKind;
    base.wave[index] = -1;
    base.home[index] = day.home[index];
    base.position[index] = pickPosition(ordinary, genuine.position);
    base.signature[index] = ordinary.int(0, buckets - 1);
    const shares = sharedOrigin.next() < genuine.campaignSignatureShare;
    const whose = sharedOrigin.next();
    if (shares && signatures.length > 0) base.signature[index] = signatures[Math.min(signatures.length - 1, Math.floor(whose * signatures.length))];
    base.time[index] = day.time[index];
    base.service[index] = service;
    base.flagged[index] = service;
    base.needsUnit[index] = needsUnit ? 1 : 0;
    base.silent[index] = !nuisance && ordinary.next() < genuine.silentShare ? 1 : 0;
    base.releaseU[index] = ordinary.next();
    for (let attempt = 0; attempt < slots; attempt += 1) {
      const slot = index * slots + attempt;
      base.patience[slot] = ordinary.lognormal(genuine.patience.mean, genuine.patience.cv);
      base.tryAgain[slot] = ordinary.next() < redialProbability ? 1 : 0;
      base.retryDelay[slot] = ordinary.lognormal(genuine.redial.delay.mean, genuine.redial.delay.cv);
      base.throttleU[slot] = ordinary.next();
    }
  }
  segments.push(base);

  // Rogue callers: one stream per wave, so that changing one wave never moves another.
  scenario.waves.forEach((wave, waveIndex) => {
    const profile = profiles.archetypes[wave.archetype];
    const rng = createRng(`${seed}:flood:wave:${waveIndex}`);
    const shares = positionShares(profile, wave.noPositionShare);
    const start = wave.startHour * 3_600;
    const end = Math.min(DAY_SECONDS, start + wave.durationMinutes * 60);
    const ramp = wave.rampMinutes * 60;
    const waveSlots = 1 + profile.retry.max;
    const times: number[] = [];
    if (wave.initiationsPerHour > 0) {
      const gap = 3_600 / wave.initiationsPerHour;
      for (let time = start + rng.exponential(gap); time < end; time += rng.exponential(gap)) {
        const intensity = ramp > 0 ? Math.min(1, (time - start) / ramp) : 1;
        if (rng.next() < intensity) times.push(time);
      }
    }
    const segment = newSegment(times.length, waveSlots);
    times.forEach((time, index) => {
      segment.kind[index] = kindIndex[wave.archetype];
      segment.wave[index] = waveIndex;
      segment.home[index] = wave.focusCentre === undefined ? pickCentre(rng) : centreIds.indexOf(wave.focusCentre);
      segment.position[index] = pickPosition(rng, shares);
      segment.signature[index] = rng.next() < profile.signatureRecall ? signatures[waveIndex] : rng.int(0, buckets - 1);
      segment.time[index] = time;
      segment.service[index] = rng.lognormal(profile.operatorSeconds.mean, profile.operatorSeconds.cv);
      segment.flagged[index] = rng.lognormal(profile.flaggedSeconds.mean, profile.flaggedSeconds.cv);
      segment.claimsAddress[index] = rng.next() < profile.claimsAddressShare ? 1 : 0;
      segment.releaseU[index] = rng.next();
      for (let attempt = 0; attempt < waveSlots; attempt += 1) {
        const slot = index * waveSlots + attempt;
        segment.patience[slot] = profile.patienceSeconds === null ? Infinity : profile.patienceSeconds * rng.lognormal(1, 0.25);
        segment.tryAgain[slot] = rng.next() < profile.retry.probability ? 1 : 0;
        segment.retryDelay[slot] = profile.retry.delaySeconds * rng.lognormal(1, 0.4);
        segment.throttleU[slot] = rng.next();
      }
    });
    segments.push(segment);
  });

  // Merge the groups by the time of the first attempt.
  const total = segments.reduce((sum, segment) => sum + segment.count, 0);
  const order = new Int32Array(total);
  const segmentOf = new Uint8Array(total);
  const slotOf = new Int32Array(total);
  let filled = 0;
  segments.forEach((segment, segmentIndex) => {
    for (let slot = 0; slot < segment.count; slot += 1) {
      segmentOf[filled] = segmentIndex;
      slotOf[filled] = slot;
      order[filled] = filled;
      filled += 1;
    }
  });
  const timeOf = (item: number): number => segments[segmentOf[item]].time[slotOf[item]];
  order.sort((a, b) => timeOf(a) - timeOf(b) || a - b);

  let attempts = 0;
  for (let item = 0; item < total; item += 1) attempts += segments[segmentOf[order[item]]].slots;

  const draws: FloodDraws = {
    persons: total, attempts,
    kind: new Uint8Array(total), wave: new Int16Array(total), home: new Uint8Array(total), position: new Uint8Array(total),
    signature: new Int32Array(total), firstArrival: new Float64Array(total),
    serviceSeconds: new Float32Array(total), flaggedSeconds: new Float32Array(total),
    needsUnit: new Uint8Array(total), silent: new Uint8Array(total), claimsAddress: new Uint8Array(total), releaseU: new Float32Array(total),
    attemptBase: new Int32Array(total), attemptCount: new Uint8Array(total),
    patience: new Float32Array(attempts), tryAgain: new Uint8Array(attempts), retryDelay: new Float32Array(attempts), throttleU: new Float32Array(attempts),
    waveSignature: signatures, seatRounding: day.seatRounding
  };
  let cursor = 0;
  for (let person = 0; person < total; person += 1) {
    const item = order[person];
    const segment = segments[segmentOf[item]];
    const slot = slotOf[item];
    draws.kind[person] = segment.kind[slot];
    draws.wave[person] = segment.wave[slot];
    draws.home[person] = segment.home[slot];
    draws.position[person] = segment.position[slot];
    draws.signature[person] = segment.signature[slot];
    draws.firstArrival[person] = segment.time[slot];
    draws.serviceSeconds[person] = segment.service[slot];
    draws.flaggedSeconds[person] = segment.flagged[slot];
    draws.needsUnit[person] = segment.needsUnit[slot];
    draws.silent[person] = segment.silent[slot];
    draws.claimsAddress[person] = segment.claimsAddress[slot];
    draws.releaseU[person] = segment.releaseU[slot];
    draws.attemptBase[person] = cursor;
    draws.attemptCount[person] = segment.slots;
    const from = slot * segment.slots;
    draws.patience.set(segment.patience.subarray(from, from + segment.slots), cursor);
    draws.tryAgain.set(segment.tryAgain.subarray(from, from + segment.slots), cursor);
    draws.retryDelay.set(segment.retryDelay.subarray(from, from + segment.slots), cursor);
    draws.throttleU.set(segment.throttleU.subarray(from, from + segment.slots), cursor);
    cursor += segment.slots;
  }
  return draws;
};

/** How many persons of each kind a day holds: who is in the day, and what the accounting of a run is held to. */
export const countByKind = (draws: FloodDraws): Record<CallerKind, number> => {
  const counts = Object.fromEntries(callerKinds.map((kind) => [kind, 0])) as Record<CallerKind, number>;
  for (let person = 0; person < draws.persons; person += 1) counts[callerKinds[draws.kind[person]]] += 1;
  return counts;
};
