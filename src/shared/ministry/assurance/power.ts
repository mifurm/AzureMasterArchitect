/**
 * Sample-size and power calculations for the training-room and pilot designs.
 *
 * Normal approximation with a small-sample correction: the critical values are Student-t quantiles at
 * the degrees of freedom the analysis would really have, found by iterating on the number of operators.
 * Handling times are clustered by operator, so the variance carries a variance-components term:
 *
 *   independent arms  Var(difference of arm means) = 2 σ² (1 + (k − 1) ICC) / (k N)
 *   paired crossover  Var(operator mean difference) = 2 σ² (1 − ICC) / k / N
 *
 * σ is the standard deviation of one call's handling time (cv × baseline mean), k the calls each
 * operator handles per condition, ICC the share of that variance that lies between operators. The
 * paired design removes the between-operator part, which is why a crossover needs far fewer calls
 * when operators differ. The model assumes the standard deviation does not shrink with the mean,
 * which is conservative; analysing log handling time usually needs fewer calls.
 */

export type DesignKind = "paired" | "independent";

const LANCZOS = [
  0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
  12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7
];

/** Natural log of the gamma function (Lanczos approximation, about 15 significant digits). */
export const logGamma = (x: number): number => {
  if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - logGamma(1 - x);
  const shifted = x - 1;
  let series = LANCZOS[0];
  for (let index = 1; index < LANCZOS.length; index += 1) series += LANCZOS[index] / (shifted + index);
  const t = shifted + 7.5;
  return 0.5 * Math.log(2 * Math.PI) + (shifted + 0.5) * Math.log(t) - t + Math.log(series);
};

const betaContinuedFraction = (a: number, b: number, x: number): number => {
  const tiny = 1e-300;
  const sumAB = a + b;
  const plusOne = a + 1;
  const minusOne = a - 1;
  let c = 1;
  let d = 1 - (sumAB * x) / plusOne;
  if (Math.abs(d) < tiny) d = tiny;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 400; m += 1) {
    const twice = 2 * m;
    let term = (m * (b - m) * x) / ((minusOne + twice) * (a + twice));
    d = 1 + term * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + term / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    h *= d * c;
    term = (-(a + m) * (sumAB + m) * x) / ((a + twice) * (plusOne + twice));
    d = 1 + term * d;
    if (Math.abs(d) < tiny) d = tiny;
    c = 1 + term / c;
    if (Math.abs(c) < tiny) c = tiny;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 3e-16) break;
  }
  return h;
};

/** Regularised incomplete beta function I_x(a, b). */
export const regularizedIncompleteBeta = (x: number, a: number, b: number): number => {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2)
    ? (front * betaContinuedFraction(a, b, x)) / a
    : 1 - (front * betaContinuedFraction(b, a, 1 - x)) / b;
};

/** Cumulative distribution of Student's t with `df` degrees of freedom. */
export const tCdf = (t: number, df: number): number => {
  if (!(df > 0)) throw new RangeError("degrees of freedom must be positive");
  if (t === 0) return 0.5;
  const tail = 0.5 * regularizedIncompleteBeta(df / (df + t * t), df / 2, 0.5);
  return t > 0 ? 1 - tail : tail;
};

const ACKLAM = {
  a: [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239],
  b: [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
  c: [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
  d: [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416]
};

/** Standard normal quantile (Acklam's rational approximation, relative error below 1.2e-9). */
export const normalQuantile = (p: number): number => {
  if (!(p > 0 && p < 1)) throw new RangeError("p must be strictly between 0 and 1");
  const { a, b, c, d } = ACKLAM;
  const lower = 0.02425;
  if (p < lower) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - lower) return -normalQuantile(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
};

/** Quantile of Student's t, found by bisection on the exact distribution function. */
export const tQuantile = (p: number, df: number): number => {
  if (!(p > 0 && p < 1)) throw new RangeError("p must be strictly between 0 and 1");
  if (!(df > 0)) throw new RangeError("degrees of freedom must be positive");
  if (p === 0.5) return 0;
  if (p < 0.5) return -tQuantile(1 - p, df);
  let low = 0;
  let high = Math.max(2, normalQuantile(p) * 2);
  while (tCdf(high, df) < p) high *= 2;
  for (let iteration = 0; iteration < 200; iteration += 1) {
    const middle = (low + high) / 2;
    if (tCdf(middle, df) < p) low = middle;
    else high = middle;
    if (high - low < 1e-13 * Math.max(1, high)) break;
  }
  return (low + high) / 2;
};

export interface PowerOptions {
  /** Coefficient of variation (SD ÷ mean) of one call's handling time. */
  cv: number;
  /** Two-sided significance level. Default 0.05. */
  alpha?: number;
  /** Target power. Default 0.8. */
  power?: number;
  design: DesignKind;
  /** Share of handling-time variance that lies between operators (ICC). Default 0. */
  icc?: number;
  /** Calls each operator handles per condition. Default 1. */
  callsPerOperator?: number;
}

export interface PowerInput extends PowerOptions {
  /** Relative reduction in mean handling time to detect, for example 0.15. */
  effect: number;
}

export interface SampleSize {
  design: DesignKind;
  /** Standardised effect d = effect ÷ cv. */
  standardisedEffect: number;
  /** Operators needed (per arm for the independent design). */
  n: number;
  callsPerCondition: number;
  totalCalls: number;
  /** Variance inflation from clustering: 1 + (k − 1) ICC for independent arms, 1 − ICC for a crossover. */
  designEffect: number;
  degreesOfFreedom: number;
}

interface Resolved {
  alpha: number;
  power: number;
  icc: number;
  calls: number;
  /** Variance of the estimate times N, in units of σ². */
  variance: number;
  designEffect: number;
  degreesOfFreedom: (operators: number) => number;
}

const resolve = (options: PowerOptions): Resolved => {
  const { cv, design } = options;
  const alpha = options.alpha ?? 0.05;
  const power = options.power ?? 0.8;
  const icc = options.icc ?? 0;
  const calls = options.callsPerOperator ?? 1;
  if (!(cv > 0)) throw new RangeError("cv must be positive");
  if (!(alpha > 0 && alpha < 1)) throw new RangeError("alpha must be within (0, 1)");
  if (!(power > 0 && power < 1)) throw new RangeError("power must be within (0, 1)");
  if (!(icc >= 0 && icc < 1)) throw new RangeError("icc must be within [0, 1)");
  if (!Number.isInteger(calls) || calls < 1) throw new RangeError("callsPerOperator must be a positive integer");
  if (design === "independent") {
    const designEffect = 1 + (calls - 1) * icc;
    return { alpha, power, icc, calls, variance: (2 * designEffect) / calls, designEffect, degreesOfFreedom: (operators) => 2 * operators - 2 };
  }
  const designEffect = 1 - icc;
  return { alpha, power, icc, calls, variance: (2 * designEffect) / calls, designEffect, degreesOfFreedom: (operators) => operators - 1 };
};

const criticalSum = (resolved: Resolved, operators: number): number => {
  const df = resolved.degreesOfFreedom(operators);
  return tQuantile(1 - resolved.alpha / 2, df) + tQuantile(resolved.power, df);
};

/** Smallest number of operators (per arm for independent arms) that reaches the target power. */
export const requiredSampleSize = (input: PowerInput): SampleSize => {
  if (!(input.effect > 0 && input.effect < 1)) throw new RangeError("effect must be a relative reduction within (0, 1)");
  const resolved = resolve(input);
  const standardised = input.effect / input.cv;
  const z = normalQuantile(1 - resolved.alpha / 2) + normalQuantile(resolved.power);
  let n = Math.max(2, Math.ceil((z * z * resolved.variance) / (standardised * standardised)));
  while (n < 1_000_000 && n < (criticalSum(resolved, n) ** 2 * resolved.variance) / (standardised * standardised)) n += 1;
  return {
    design: input.design,
    standardisedEffect: standardised,
    n,
    callsPerCondition: n * resolved.calls,
    totalCalls: 2 * n * resolved.calls,
    designEffect: resolved.designEffect,
    degreesOfFreedom: resolved.degreesOfFreedom(n)
  };
};

/** Smallest relative reduction in mean handling time that `n` operators detect with the target power. */
export const detectableEffect = (n: number, options: PowerOptions): number => {
  if (!Number.isInteger(n) || n < 2) throw new RangeError("n must be an integer of at least 2");
  const resolved = resolve(options);
  return criticalSum(resolved, n) * Math.sqrt(resolved.variance / n) * options.cv;
};

/** Power that `n` operators reach for a given relative reduction (inverse of the sample-size rule). */
export const achievedPower = (n: number, input: Omit<PowerInput, "power">): number => {
  if (!Number.isInteger(n) || n < 2) throw new RangeError("n must be an integer of at least 2");
  if (!(input.effect > 0 && input.effect < 1)) throw new RangeError("effect must be a relative reduction within (0, 1)");
  const resolved = resolve(input);
  const df = resolved.degreesOfFreedom(n);
  const signal = (input.effect / input.cv) * Math.sqrt(n / resolved.variance);
  return tCdf(signal - tQuantile(1 - resolved.alpha / 2, df), df);
};
