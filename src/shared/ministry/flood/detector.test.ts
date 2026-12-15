// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createRng } from "../core/rng.js";
import { calibratedModel, generateDay, normalDay } from "../capacity/queue-sim.js";
import { createDetector } from "./detector.js";
import { defaultOperations } from "./profiles.js";

const options = { buckets: 400, windowSeconds: 300, minMatches: 12, quietSeconds: 600 };

describe("campaign detector", () => {
  it("finds a signature when enough calls carrying it arrive close together, and says when", () => {
    const detector = createDetector(options);
    let found = null;
    for (let call = 0; call < 15 && !found; call += 1) found = detector.observe(1_000 + call, 7);
    expect(found).not.toBeNull();
    expect(found).toMatchObject({ signature: 7 });
    expect((found as unknown as { at: number }).at).toBeGreaterThanOrEqual(1_011);
    expect((found as unknown as { at: number }).at).toBeLessThanOrEqual(1_014);
    expect(detector.detections).toHaveLength(1);
    expect(detector.active(7, 1_100)).toBe(true);
    expect(detector.active(8, 1_100)).toBe(false);
  });

  it("does not find calls that arrive too slowly, however many there are", () => {
    const detector = createDetector(options);
    // One call every 30 s settles at a decayed count of about 10.5, below the twelve it takes.
    for (let call = 0; call < 500; call += 1) detector.observe(call * 30, 7);
    expect(detector.detections).toHaveLength(0);
  });

  it("does not mix signatures: eleven calls on each of two signatures are no campaign", () => {
    const detector = createDetector(options);
    for (let call = 0; call < 11; call += 1) {
      detector.observe(call, 1);
      detector.observe(call + 0.5, 2);
    }
    expect(detector.detections).toHaveLength(0);
  });

  it("lets a campaign lapse after it has been quiet and finds it again when it returns", () => {
    const detector = createDetector(options);
    for (let call = 0; call < 15; call += 1) detector.observe(call, 3);
    expect(detector.active(3, 100)).toBe(true);
    expect(detector.active(3, 14 + options.quietSeconds + 1)).toBe(false);
    for (let call = 0; call < 15; call += 1) detector.observe(5_000 + call, 3);
    expect(detector.detections.map((item) => item.signature)).toEqual([3, 3]);
  });

  it("keeps a campaign alive while its calls keep coming", () => {
    const detector = createDetector(options);
    for (let call = 0; call < 200; call += 1) detector.observe(call * 20, 9);
    expect(detector.detections).toHaveLength(1);
    expect(detector.active(9, 200 * 20)).toBe(true);
  });

  it("finds a bigger flood sooner: the detection delay falls as the rate rises", () => {
    const delay = (callsPerHour: number): number | null => {
      const detector = createDetector(options);
      const rng = createRng(`delay:${callsPerHour}`);
      const gap = 3_600 / callsPerHour;
      for (let time = rng.exponential(gap); time < 7_200; time += rng.exponential(gap)) {
        const found = detector.observe(time, 11);
        if (found) return found.at;
      }
      return null;
    };
    const slow = delay(300);
    const fast = delay(3_000);
    expect(fast).not.toBeNull();
    expect(slow).not.toBeNull();
    expect(fast as number).toBeLessThan(40);
    expect(slow as number).toBeGreaterThan((fast as number) * 4);
    // A trickle of one call in three minutes never reaches a decayed count of twelve.
    expect(delay(20)).toBeNull();
  });

  it("raises no alarm on thirty ordinary days: the thresholds sit far above normal traffic in one bucket", () => {
    const model = calibratedModel();
    const detector = createDetector({ ...options, buckets: defaultOperations.signatureBuckets });
    for (let day = 0; day < 30; day += 1) {
      const draws = generateDay(`false-alarm:${day}`, model, normalDay);
      const rng = createRng(`false-alarm-signatures:${day}`);
      // Each day starts again at 00:00, so a later day is given a later clock.
      const offset = day * 86_400;
      for (let call = 0; call < draws.count; call += 1) {
        detector.observe(offset + draws.time[call], rng.int(0, defaultOperations.signatureBuckets - 1));
      }
    }
    expect(detector.detections).toHaveLength(0);
  });

  it("takes a signature that always carries a large share of ordinary traffic for a campaign: the weakness a pilot has to remove", () => {
    // The 30-day test above draws every call's signature evenly, which is the model's own assumption. Real traffic is skewed:
    // one large carrier is one large bucket. A detector that compares a bucket with the others finds such a bucket busy every
    // day, and this is the known limit of the lab: every bucket needs its own baseline before this could run on a centre.
    const model = calibratedModel();
    const detector = createDetector({ ...options, buckets: defaultOperations.signatureBuckets });
    const rng = createRng("skewed-signatures");
    const draws = generateDay("skewed", model, normalDay);
    for (let call = 0; call < draws.count; call += 1) {
      detector.observe(draws.time[call], rng.next() < 0.3 ? 3 : rng.int(0, defaultOperations.signatureBuckets - 1));
    }
    expect(detector.detections.length).toBeGreaterThan(0);
    expect(detector.detections.every((item) => item.signature === 3)).toBe(true);
  });

  it("takes the diffuse part of a very large flood for noise, and still finds the one concentrated signature inside it", () => {
    const detector = createDetector(options);
    const rng = createRng("diffuse");
    // Twenty calls a second spread evenly over every signature: each bucket sees fifteen at any moment, far above twelve.
    let time = 0;
    for (; time < 600; time += rng.exponential(1 / 20)) detector.observe(time, rng.int(0, options.buckets - 1));
    expect(detector.detections).toHaveLength(0);
    // Two calls a second on one signature on top of that noise.
    let foundAt: number | null = null;
    for (const end = time + 60; time < end; time += rng.exponential(1 / 22)) {
      const found = detector.observe(time, rng.next() < 2 / 22 ? 5 : rng.int(0, options.buckets - 1));
      if (found) foundAt = found.at;
    }
    expect(foundAt).not.toBeNull();
    expect(detector.detections.map((item) => item.signature)).toEqual([5]);
  });

  it("rejects settings that cannot work", () => {
    expect(() => createDetector({ ...options, minMatches: 1 })).toThrow(RangeError);
    expect(() => createDetector({ ...options, buckets: 1 })).toThrow(RangeError);
    expect(() => createDetector(options).observe(0, 400)).toThrow(RangeError);
  });
});
