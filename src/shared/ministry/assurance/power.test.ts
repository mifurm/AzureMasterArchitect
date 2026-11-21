// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  achievedPower, detectableEffect, logGamma, normalQuantile, regularizedIncompleteBeta, requiredSampleSize, tCdf, tQuantile
} from "./power.js";

describe("distribution functions", () => {
  it("evaluates the log-gamma function", () => {
    expect(logGamma(1)).toBeCloseTo(0, 12);
    expect(logGamma(5)).toBeCloseTo(Math.log(24), 12);
    expect(logGamma(0.5)).toBeCloseTo(Math.log(Math.sqrt(Math.PI)), 12);
    expect(logGamma(0.25)).toBeCloseTo(Math.log(3.6256099082219083), 12);
  });

  it("evaluates the regularised incomplete beta function", () => {
    expect(regularizedIncompleteBeta(0.5, 2, 2)).toBeCloseTo(0.5, 12);
    expect(regularizedIncompleteBeta(0.25, 1, 1)).toBeCloseTo(0.25, 12);
    expect(regularizedIncompleteBeta(0.3, 2, 5)).toBeCloseTo(0.579825, 6);
    expect(regularizedIncompleteBeta(0, 2, 3)).toBe(0);
    expect(regularizedIncompleteBeta(1, 2, 3)).toBe(1);
  });

  it("returns normal quantiles to textbook precision", () => {
    expect(normalQuantile(0.5)).toBeCloseTo(0, 9);
    expect(normalQuantile(0.975)).toBeCloseTo(1.959963984540054, 7);
    expect(normalQuantile(0.8)).toBeCloseTo(0.8416212335729143, 7);
    expect(normalQuantile(0.9)).toBeCloseTo(1.2815515655446004, 7);
    expect(normalQuantile(0.995)).toBeCloseTo(2.5758293035489, 7);
    expect(normalQuantile(0.025)).toBeCloseTo(-1.959963984540054, 7);
    expect(normalQuantile(0.001)).toBeCloseTo(-3.090232306167813, 7);
    expect(() => normalQuantile(0)).toThrow(RangeError);
    expect(() => normalQuantile(1)).toThrow(RangeError);
  });

  it("evaluates Student's t distribution function and quantiles", () => {
    expect(tCdf(0, 7)).toBe(0.5);
    expect(tCdf(2.228138851964938, 10)).toBeCloseTo(0.975, 10);
    expect(tCdf(-2.228138851964938, 10)).toBeCloseTo(0.025, 10);
    expect(tCdf(1, 1)).toBeCloseTo(0.75, 10);
    expect(tQuantile(0.975, 1)).toBeCloseTo(12.706204736432095, 6);
    expect(tQuantile(0.975, 5)).toBeCloseTo(2.5705818366147395, 8);
    expect(tQuantile(0.975, 10)).toBeCloseTo(2.2281388519649385, 8);
    expect(tQuantile(0.975, 30)).toBeCloseTo(2.0422724563012373, 8);
    expect(tQuantile(0.95, 20)).toBeCloseTo(1.7247182429207857, 8);
    expect(tQuantile(0.8, 126)).toBeCloseTo(0.8446, 3);
    expect(tQuantile(0.025, 10)).toBeCloseTo(-2.2281388519649385, 8);
    expect(tQuantile(0.975, 1_000_000)).toBeCloseTo(1.959963984540054, 5);
    expect(tQuantile(0.5, 4)).toBe(0);
    expect(() => tQuantile(0.9, 0)).toThrow(RangeError);
  });
});

describe("required sample size", () => {
  // Textbook values (Cohen; G*Power 3, two-sided alpha 0.05): two-sample t-test and paired t-test.
  const independent = (effect: number, power = 0.8) => requiredSampleSize({ effect, cv: 1, design: "independent", power }).n;
  const paired = (effect: number, power = 0.8) => requiredSampleSize({ effect, cv: 1, design: "paired", icc: 0.5, power }).n;

  it("reproduces the textbook sample sizes for two independent groups", () => {
    expect(independent(0.5)).toBe(64);
    expect(independent(0.8)).toBe(26);
    expect(independent(0.2)).toBe(394);
    expect(independent(0.5, 0.9)).toBe(86);
  });

  it("reproduces the textbook sample sizes for a paired comparison", () => {
    // With ICC 0.5 and one call per condition the standard deviation of a difference equals σ, so d_z = effect ÷ cv.
    expect(paired(0.5)).toBe(34);
    expect(paired(0.8)).toBe(15);
    expect(paired(0.2)).toBe(199);
  });

  it("reports calls, standardised effect and design effect", () => {
    const answer = requiredSampleSize({ effect: 0.15, cv: 0.4, design: "paired", icc: 0.25, callsPerOperator: 8 });
    expect(answer.standardisedEffect).toBeCloseTo(0.375, 12);
    expect(answer.designEffect).toBeCloseTo(0.75, 12);
    expect(answer.callsPerCondition).toBe(answer.n * 8);
    expect(answer.totalCalls).toBe(answer.n * 16);
    expect(answer.degreesOfFreedom).toBe(answer.n - 1);
    expect(requiredSampleSize({ effect: 0.15, cv: 0.4, design: "independent" }).degreesOfFreedom).toBe(2 * requiredSampleSize({ effect: 0.15, cv: 0.4, design: "independent" }).n - 2);
  });

  it("inflates independent arms by the design effect for clustering by operator", () => {
    const flat = requiredSampleSize({ effect: 0.1, cv: 0.5, design: "independent" });
    const clustered = requiredSampleSize({ effect: 0.1, cv: 0.5, design: "independent", icc: 0.05, callsPerOperator: 10 });
    expect(clustered.designEffect).toBeCloseTo(1.45, 12);
    expect(clustered.callsPerCondition / flat.callsPerCondition).toBeGreaterThan(1.4);
    expect(clustered.callsPerCondition / flat.callsPerCondition).toBeLessThan(1.65);
    expect(clustered.n).toBeLessThan(flat.n);
  });

  it("rewards a crossover when operators differ, and not when they do not", () => {
    const base = { effect: 0.15, cv: 0.4, callsPerOperator: 8 } as const;
    const crossover = requiredSampleSize({ ...base, design: "paired", icc: 0.4 });
    const parallel = requiredSampleSize({ ...base, design: "independent", icc: 0.4 });
    expect(crossover.totalCalls).toBeLessThan(parallel.totalCalls / 2);
    const noOperatorEffect = requiredSampleSize({ ...base, design: "paired", icc: 0 });
    expect(noOperatorEffect.n).toBeGreaterThanOrEqual(requiredSampleSize({ ...base, design: "independent", icc: 0 }).n - 1);
    expect(requiredSampleSize({ ...base, design: "paired", icc: 0.5 }).n).toBeLessThan(requiredSampleSize({ ...base, design: "paired", icc: 0.2 }).n);
  });

  it("needs fewer operators when each handles more calls", () => {
    const operators = [1, 2, 4, 8, 16].map((callsPerOperator) => requiredSampleSize({ effect: 0.15, cv: 0.4, design: "paired", icc: 0.25, callsPerOperator }).n);
    expect([...operators].sort((left, right) => right - left)).toEqual(operators);
    expect(operators[0]).toBeGreaterThan(operators[4]);
  });

  it("grows with a smaller effect, more variable handling times and higher power", () => {
    const base = { effect: 0.15, cv: 0.4, design: "paired", icc: 0.25, callsPerOperator: 8 } as const;
    const n = requiredSampleSize(base).n;
    expect(requiredSampleSize({ ...base, effect: 0.1 }).n).toBeGreaterThan(n);
    expect(requiredSampleSize({ ...base, cv: 0.6 }).n).toBeGreaterThan(n);
    expect(requiredSampleSize({ ...base, power: 0.9 }).n).toBeGreaterThan(n);
    expect(requiredSampleSize({ ...base, alpha: 0.01 }).n).toBeGreaterThan(n);
  });

  it("rejects impossible inputs", () => {
    const base = { effect: 0.15, cv: 0.4, design: "paired" } as const;
    expect(() => requiredSampleSize({ ...base, effect: 0 })).toThrow(RangeError);
    expect(() => requiredSampleSize({ ...base, effect: 1 })).toThrow(RangeError);
    expect(() => requiredSampleSize({ ...base, cv: 0 })).toThrow(RangeError);
    expect(() => requiredSampleSize({ ...base, alpha: 0 })).toThrow(RangeError);
    expect(() => requiredSampleSize({ ...base, power: 1 })).toThrow(RangeError);
    expect(() => requiredSampleSize({ ...base, icc: 1 })).toThrow(RangeError);
    expect(() => requiredSampleSize({ ...base, callsPerOperator: 2.5 })).toThrow(RangeError);
  });
});

describe("detectable effect and power", () => {
  it("is the inverse of the sample-size rule", () => {
    for (const design of ["paired", "independent"] as const) {
      const options = { cv: 0.4, design, icc: 0.25, callsPerOperator: 6 } as const;
      const { n } = requiredSampleSize({ ...options, effect: 0.15 });
      expect(detectableEffect(n, options)).toBeLessThanOrEqual(0.15 + 1e-9);
      expect(detectableEffect(n - 1, options)).toBeGreaterThan(0.15);
    }
  });

  it("recovers Cohen's effect sizes for the textbook cases", () => {
    expect(detectableEffect(64, { cv: 1, design: "independent" })).toBeCloseTo(0.5, 2);
    expect(detectableEffect(34, { cv: 1, design: "paired", icc: 0.5 })).toBeCloseTo(0.5, 2);
  });

  it("shrinks as the cohort grows and reports effects above 100% as undetectable", () => {
    const options = { cv: 0.8, design: "paired", icc: 0.2, callsPerOperator: 2 } as const;
    expect(detectableEffect(12, options)).toBeLessThan(detectableEffect(8, options));
    expect(detectableEffect(2, options)).toBeGreaterThan(1);
  });

  it("reaches the target power at the required size and not one operator earlier", () => {
    const input = { effect: 0.15, cv: 0.4, design: "paired", icc: 0.25, callsPerOperator: 8, alpha: 0.05 } as const;
    const { n } = requiredSampleSize({ ...input, power: 0.8 });
    expect(achievedPower(n, input)).toBeGreaterThanOrEqual(0.8 - 1e-9);
    expect(achievedPower(n - 1, input)).toBeLessThan(0.8);
    expect(achievedPower(200, input)).toBeGreaterThan(0.999);
    expect(achievedPower(2, input)).toBeLessThan(0.2);
    expect(() => achievedPower(1, input)).toThrow(RangeError);
  });
});
