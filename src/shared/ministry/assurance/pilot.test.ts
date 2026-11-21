// @vitest-environment node

import { describe, expect, it } from "vitest";
import { actual2025, targets } from "../core/baseline.js";
import {
  CROSSOVER_LIMITS, DEFAULT_LAB_ASSUMPTIONS, LAB_AGENCIES, OVERRIDE_RATE_BAND, SUS_THRESHOLD, generateCrossover, kpiList, kpis,
  labEconomics, latinSquareRow, mittari5Timeline, pilotPhases, requiredSampleSize,
  type KpiId, type SequenceId
} from "./pilot.js";

describe("Mittari 5 timeline", () => {
  it("takes the agreed years and deadlines from the published baseline", () => {
    const byId = Object.fromEntries(mittari5Timeline.map((entry) => [entry.id, entry]));
    expect(byId.map.year).toBe(targets.aiOpportunitiesMappedYear);
    expect(byId.pilot.year).toBe(targets.aiPilotYear);
    expect(byId["ai-act"].when).toBe(targets.aiActHighRiskApplies);
    expect(byId.rtt.when).toBe(targets.realTimeTextDeadline);
    expect(byId.map.basis).toBe("agreed");
    expect(byId.decide.basis).toBe("proposed");
    expect(byId["training-room"].basis).toBe("proposed");
    expect(mittari5Timeline.every((entry) => entry.provenance === "target")).toBe(true);
    expect(mittari5Timeline.filter((entry) => entry.basis === "agreed").every((entry) => entry.source !== undefined)).toBe(true);
  });

  it("runs in calendar order", () => {
    const years = mittari5Timeline.map((entry) => entry.year);
    expect(years).toEqual([...years].sort((left, right) => left - right));
    expect(mittari5Timeline.map((entry) => entry.id).indexOf("training-room")).toBeLessThan(mittari5Timeline.map((entry) => entry.id).indexOf("pilot"));
  });
});

describe("phases and KPIs", () => {
  it("lays out Discover, Shadow, Assist, Approve, Expand and Scale in order", () => {
    expect(pilotPhases.map((phase) => phase.id)).toEqual(["discover", "shadow", "assist", "approve", "expand", "scale"]);
    expect(pilotPhases.map((phase) => phase.order)).toEqual([1, 2, 3, 4, 5, 6]);
    for (const phase of pilotPhases) {
      expect(phase.entry.length, phase.id).toBeGreaterThanOrEqual(3);
      expect(phase.exit.length, phase.id).toBeGreaterThanOrEqual(3);
      expect(phase.stop.length, phase.id).toBeGreaterThanOrEqual(3);
      expect(phase.kpis.length, phase.id).toBeGreaterThan(0);
      for (const { kpi } of phase.kpis) expect(kpis[kpi], `${phase.id} ${kpi}`).toBeDefined();
    }
  });

  it("keeps the training room first, real calls only after Gate B, and the later phases beyond the 2027 pilot", () => {
    const [discover, shadow, assist, approve, expand, scale] = pilotPhases;
    expect(discover.environment).toContain("Training room");
    expect(discover.gate).toContain("Gate A");
    expect(shadow.gate).toContain("Gate B");
    expect(shadow.humans).toContain("Operators see nothing new");
    expect(assist.gate).toContain("Gate C");
    expect([discover, shadow, assist].every((phase) => phase.scope === "inside Mittari 5")).toBe(true);
    expect([approve, expand, scale].every((phase) => phase.scope === "beyond the 2027 pilot")).toBe(true);
    expect(scale.gate).toContain("Gate D");
    expect(scale.entry.join(" ")).toContain("2 December 2027");
  });

  it("moves every KPI the Ministry asked for, and states each threshold as a target or as pilot-measured", () => {
    const covered = new Set<KpiId>(pilotPhases.flatMap((phase) => phase.kpis.map((entry) => entry.kpi)));
    for (const id of ["alarm-delay-median", "silent-error-rate", "critical-entity-accuracy", "sus", "nasa-tlx", "override-rate", "answer-time", "erica-incidents"] as const) {
      expect(covered.has(id), id).toBe(true);
    }
    expect(kpiList.every((kpi) => ["target", "unmeasured"].includes(kpi.provenance))).toBe(true);
    expect(kpis["silent-error-rate"].provenance).toBe("unmeasured");
    expect(kpis["handling-time"].provenance).toBe("unmeasured");
  });

  it("derives thresholds from published baselines instead of retyping them", () => {
    expect(kpis["alarm-delay-median"].threshold).toContain(String(targets.alarmDelayMedianSeconds.emsATasks));
    expect(kpis["answer-time"].baseline).toContain(`${actual2025.meanAnswerSeconds} s`);
    expect(kpis["answer-time"].baseline).toContain(`${actual2025.answeredWithin30sPercent}%`);
    expect(kpis["answer-time"].threshold).toContain(String(targets.meanAnswerSecondsBelow));
    expect(kpis["erica-incidents"].threshold).toContain(String(targets.ericaAvailabilityPercent));
    expect(kpis.sus.threshold).toContain(String(SUS_THRESHOLD));
    expect(SUS_THRESHOLD).toBe(68);
    expect(OVERRIDE_RATE_BAND.low).toBeLessThan(OVERRIDE_RATE_BAND.high);
    const assist = pilotPhases.find((phase) => phase.id === "assist");
    expect(assist?.exit.join(" ")).toContain("68");
    expect(assist?.stop.join(" ")).toContain("rubber-stamping");
  });
});

describe("Latin-square crossover", () => {
  const sequenceIds: SequenceId[] = ["AX-UY", "AY-UX", "UX-AY", "UY-AX"];

  it("builds Williams rows that are balanced for position and for immediate carry-over", () => {
    expect(latinSquareRow(6, 0)).toEqual([0, 1, 5, 2, 4, 3]);
    expect(latinSquareRow(4, 0)).toEqual([0, 1, 3, 2]);
    expect(latinSquareRow(5, 2)).toEqual([2, 3, 4, 0, 1]);
    for (const size of [4, 6, 8]) {
      const rows = Array.from({ length: size }, (_, row) => latinSquareRow(size, row));
      for (const row of rows) expect([...row].sort((left, right) => left - right)).toEqual(Array.from({ length: size }, (_, index) => index));
      for (let column = 0; column < size; column += 1) expect(new Set(rows.map((row) => row[column])).size).toBe(size);
      const pairs = new Set<string>();
      for (const row of rows) for (let index = 1; index < size; index += 1) pairs.add(`${row[index - 1]}>${row[index]}`);
      expect(pairs.size).toBe(size * (size - 1));
    }
  });

  it("gives every trainee every script once, under both conditions, for any cohort of 8 to 12", () => {
    for (const operators of [8, 9, 10, 11, 12]) {
      for (const callsPerCondition of [2, 4, 5, 6, 8, 12]) {
        const schedule = generateCrossover({ operators, callsPerCondition, seed: 3 });
        expect(schedule.rows).toHaveLength(operators);
        expect(schedule.scripts).toHaveLength(2 * callsPerCondition);
        for (const row of schedule.rows) {
          expect(row.sessions.map((session) => session.session)).toEqual([1, 2]);
          expect(new Set(row.sessions.map((session) => session.condition))).toEqual(new Set(["assisted", "unassisted"]));
          expect(row.sessions.map((session) => session.set).sort()).toEqual(["X", "Y"]);
          const handled = row.sessions.flatMap((session) => session.scripts.map((script) => script.id));
          expect(new Set(handled).size).toBe(2 * callsPerCondition);
          for (const session of row.sessions) expect(session.scripts).toHaveLength(callsPerCondition);
        }
      }
    }
  });

  it("balances sequences, order, conditions per script and positions per script", () => {
    for (const operators of [8, 9, 10, 11, 12]) {
      for (const callsPerCondition of [4, 5, 6, 8]) {
        const { balance, rows } = generateCrossover({ operators, callsPerCondition, seed: 11 });
        expect(Object.keys(balance.sequenceCounts).sort()).toEqual([...sequenceIds].sort());
        expect(Object.values(balance.sequenceCounts).reduce((total, value) => total + value, 0)).toBe(operators);
        expect(balance.sequenceSpread, `${operators}/${callsPerCondition}`).toBeLessThanOrEqual(1);
        expect(Math.abs(balance.assistedFirst - balance.unassistedFirst)).toBeLessThanOrEqual(1);
        expect(balance.assistedFirst + balance.unassistedFirst).toBe(operators);
        expect(balance.scriptConditionSpread).toBeLessThanOrEqual(1);
        expect(balance.positionSpread).toBeLessThanOrEqual(1);
        expect(rows.map((row) => row.operator)).toEqual(rows.map((row) => row.operator).sort());
      }
    }
    expect(generateCrossover({ operators: 8, seed: 1 }).balance.scriptConditionSpread).toBe(0);
    expect(generateCrossover({ operators: 12, seed: 1 }).balance.sequenceSpread).toBe(0);
  });

  it("matches the two script sets slot by slot and labels them for trainers", () => {
    const { scripts } = generateCrossover({ operators: 10, callsPerCondition: 6, seed: 5 });
    for (const slot of [1, 2, 3, 4, 5, 6]) {
      const [x, y] = [scripts.find((script) => script.set === "X" && script.slot === slot), scripts.find((script) => script.set === "Y" && script.slot === slot)];
      expect(x?.incident).toBe(y?.incident);
      expect(x?.language).toBe(y?.language);
      expect(x?.id).not.toBe(y?.id);
    }
    expect(scripts[0].label).toBe("Chest pain, Finnish");
    expect(new Set(scripts.map((script) => script.id)).size).toBe(12);
  });

  it("is reproducible for a seed, varies with the seed and rejects cohorts outside the protocol", () => {
    expect(generateCrossover({ operators: 10, seed: 4 })).toEqual(generateCrossover({ operators: 10, seed: 4 }));
    const sequencesOf = (seed: number) => generateCrossover({ operators: 10, seed }).rows.map((row) => row.sequence);
    expect(sequencesOf(4)).not.toEqual(sequencesOf(5));
    expect(CROSSOVER_LIMITS).toMatchObject({ minOperators: 8, maxOperators: 12 });
    expect(() => generateCrossover({ operators: 7, seed: 1 })).toThrow(RangeError);
    expect(() => generateCrossover({ operators: 13, seed: 1 })).toThrow(RangeError);
    expect(() => generateCrossover({ operators: 9.5, seed: 1 })).toThrow(RangeError);
    expect(() => generateCrossover({ operators: 10, callsPerCondition: 1, seed: 1 })).toThrow(RangeError);
    expect(() => generateCrossover({ operators: 10, callsPerCondition: 13, seed: 1 })).toThrow(RangeError);
  });

  it("lets a cohort of ten with enough calls each detect the 15% hypothesis, and fewer calls not", () => {
    const power = (callsPerOperator: number) => requiredSampleSize({ effect: 0.15, cv: 0.4, design: "paired", icc: 0.25, callsPerOperator }).n;
    expect(power(12)).toBeLessThanOrEqual(12);
    expect(power(2)).toBeGreaterThan(12);
  });
});

describe("112 Lab reuse economics", () => {
  it("computes the default case by hand-checkable arithmetic", () => {
    const economics = labEconomics(DEFAULT_LAB_ASSUMPTIONS);
    // Four agencies, six languages, five years. Duplicated: 4 × (900 + 250 + 6 × 120 + 180) one-off and 4 × 300 a year.
    expect(economics.duplicated.platform).toBe(3600);
    expect(economics.duplicated.integration).toBe(1000);
    expect(economics.duplicated.languages).toBe(2880);
    expect(economics.duplicated.governance).toBe(720);
    expect(economics.duplicated.oneOff).toBe(8200);
    expect(economics.duplicated.annualRun).toBe(1200);
    expect(economics.duplicated.total).toBe(14_200);
    // Shared: 900 × 1.25 build, integration per agency, validation 720 × (0.75 + 0.25 × 4), governance 180 × (0.6 + 0.4 × 4).
    expect(economics.shared.platform).toBe(1125);
    expect(economics.shared.integration).toBe(1000);
    expect(economics.shared.languages).toBeCloseTo(1260, 9);
    expect(economics.shared.governance).toBeCloseTo(396, 9);
    expect(economics.shared.oneOff).toBeCloseTo(3781, 9);
    expect(economics.shared.annualRun).toBeCloseTo(435, 9);
    expect(economics.shared.total).toBeCloseTo(5956, 9);
    expect(economics.saving).toBeCloseTo(8244, 9);
    expect(economics.savingPercent).toBeCloseTo((100 * 8244) / 14_200, 9);
    expect(economics.breakEvenAgencies).toBe(2);
    expect(economics.avoided.platformBuilds).toBe(3);
    expect(economics.avoided.languageValidations).toBeCloseTo(24 - 6 * 1.75, 9);
    expect(economics.avoided.governancePacks).toBeCloseTo(4 - 2.2, 9);
    expect(LAB_AGENCIES).toHaveLength(DEFAULT_LAB_ASSUMPTIONS.agencies);
  });

  it("charges the shared core its premium when only one agency uses it", () => {
    const single = labEconomics({ ...DEFAULT_LAB_ASSUMPTIONS, agencies: 1 });
    expect(single.shared.total - single.duplicated.total).toBeCloseTo(0.25 * 900, 9);
    expect(single.saving).toBeLessThan(0);
    expect(single.breakEvenAgencies).toBe(2);
  });

  it("saves more with every additional agency, and not at all when the premium eats the reuse", () => {
    const savings = [1, 2, 3, 4, 5, 6].map((agencies) => labEconomics({ ...DEFAULT_LAB_ASSUMPTIONS, agencies }).saving);
    expect([...savings].sort((left, right) => left - right)).toEqual(savings);
    const noReuse = { ...DEFAULT_LAB_ASSUMPTIONS, languageDomainShare: 1, governanceAgencyShare: 1, runScalingPerAgency: 1 };
    const premiumEatsPlatform = labEconomics({ ...noReuse, sharedBuildPremium: 3 });
    expect(premiumEatsPlatform.saving).toBeCloseTo(0, 9);
    expect(premiumEatsPlatform.breakEvenAgencies).toBe(4);
    const hopeless = labEconomics({ ...noReuse, sharedBuildPremium: 100 });
    expect(hopeless.saving).toBeLessThan(0);
    expect(hopeless.breakEvenAgencies).toBeNull();
  });

  it("responds to each editable assumption and rejects impossible ones", () => {
    const base = labEconomics(DEFAULT_LAB_ASSUMPTIONS).shared.total;
    expect(labEconomics({ ...DEFAULT_LAB_ASSUMPTIONS, languages: 10 }).shared.total).toBeGreaterThan(base);
    expect(labEconomics({ ...DEFAULT_LAB_ASSUMPTIONS, years: 10 }).shared.total).toBeGreaterThan(base);
    expect(labEconomics({ ...DEFAULT_LAB_ASSUMPTIONS, platformBuildKEur: 0 }).shared.platform).toBe(0);
    expect(() => labEconomics({ ...DEFAULT_LAB_ASSUMPTIONS, agencies: 0 })).toThrow(RangeError);
    expect(() => labEconomics({ ...DEFAULT_LAB_ASSUMPTIONS, languages: 2.5 })).toThrow(RangeError);
    expect(() => labEconomics({ ...DEFAULT_LAB_ASSUMPTIONS, annualRunKEur: -1 })).toThrow(RangeError);
    expect(() => labEconomics({ ...DEFAULT_LAB_ASSUMPTIONS, languageDomainShare: 1.2 })).toThrow(RangeError);
  });
});
