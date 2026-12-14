/**
 * Finds a campaign of rogue calls from call metadata alone, as the calls arrive.
 *
 * What it sees of a call is a signature: a bucket that stands for where the call comes from (the carrier, the number range,
 * the audio fingerprint of a looped recording). It never sees the audio or the words, it cannot end, block or reorder a call,
 * and it decides nothing: a detection is a card for a supervisor and a flag for the operator, and every lane it leads to has
 * to be approved by a person.
 *
 * Rule. Every bucket keeps an exponentially decayed count of its calls (a call counts one and fades with time constant
 * `windowSeconds`), and so does the whole network. A signature is a campaign when its count reaches both
 *
 *   - `minMatches`, so that a handful of calls is never a campaign, and
 *   - what the other buckets would be expected to show, plus `SURPRISE` standard deviations,
 *
 * so that the diffuse part of a very large flood, which raises the count of every bucket, cannot make a random bucket look
 * like a campaign. One call costs a few arithmetic operations and the memory is three numbers per bucket. A campaign that stays
 * quiet for `quietSeconds` lapses and can be found again.
 *
 * What it cannot do, by construction: find a flood whose calls spread over many signatures (rotating numbers, several
 * carriers), or one too slow to put `minMatches` calls into one window. Both follow from the rule, the lab shows them, and the
 * thresholds sit far above what a normal day produces in one bucket (see the false-alarm test). Real signature traffic is
 * skewed (a large carrier is a large bucket), which this rule does not model: a pilot has to give every bucket its own baseline.
 */
export interface DetectorOptions {
  buckets: number;
  /** The time constant of the decayed count: roughly how far back a call still counts. */
  windowSeconds: number;
  minMatches: number;
  quietSeconds: number;
}

/** How many standard deviations above the other buckets' traffic a bucket must be (Poisson noise: the count's variance is at most its mean). */
export const SURPRISE = 6;

export interface Detection {
  signature: number;
  /** The time of the call that completed the pattern. */
  at: number;
}

export interface Detector {
  /** Feed one call attempt, in time order. Returns a detection when this call completes a campaign. */
  observe(time: number, signature: number): Detection | null;
  /** Whether the signature is a campaign at this moment: found, and not quiet for longer than `quietSeconds`. */
  active(signature: number, time: number): boolean;
  readonly detections: readonly Detection[];
}

export const createDetector = (options: DetectorOptions): Detector => {
  const { buckets, windowSeconds, minMatches, quietSeconds } = options;
  if (!Number.isInteger(buckets) || buckets < 2) throw new RangeError("buckets must be a whole number >= 2");
  if (!Number.isInteger(minMatches) || minMatches < 2) throw new RangeError("minMatches must be a whole number >= 2");
  if (!(windowSeconds > 0) || !(quietSeconds >= 0)) throw new RangeError("windowSeconds must be > 0 and quietSeconds >= 0");

  const count = new Float64Array(buckets);
  const last = new Float64Array(buckets);
  /** When the campaign in a bucket goes quiet; 0 while the bucket is not a campaign. */
  const quietAt = new Float64Array(buckets);
  let total = 0;
  let lastTotal = 0;
  const detections: Detection[] = [];

  return {
    detections,
    observe(time, signature) {
      if (signature < 0 || signature >= buckets) throw new RangeError("signature is outside the buckets");
      total = total * Math.exp(-(time - lastTotal) / windowSeconds) + 1;
      lastTotal = time;
      if (quietAt[signature] > 0 && time > quietAt[signature]) {
        quietAt[signature] = 0;
        count[signature] = 0;
      }
      count[signature] = count[signature] * Math.exp(-(time - last[signature]) / windowSeconds) + 1;
      last[signature] = time;
      if (quietAt[signature] > 0) {
        quietAt[signature] = time + quietSeconds;
        return null;
      }
      const others = Math.max(0, total - count[signature]) / (buckets - 1);
      if (count[signature] >= Math.max(minMatches, others + SURPRISE * Math.sqrt(others))) {
        quietAt[signature] = time + quietSeconds;
        const detection: Detection = { signature, at: time };
        detections.push(detection);
        return detection;
      }
      return null;
    },
    active(signature, time) {
      return quietAt[signature] > 0 && time <= quietAt[signature];
    }
  };
};
