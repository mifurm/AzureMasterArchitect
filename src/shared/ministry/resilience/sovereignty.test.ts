// @vitest-environment node

import { describe, expect, it } from "vitest";
import {
  aiSurvivesWanCut, callContentCrossesWan, capacityTightFrom, computeHubCapacity, concurrentCalls, defaultCallVolume,
  defaultLatencyAssumptions, lossOfOneHub, modelLatency, naiveSizingHeadroom, requiredPerHubCapacity, sovereignRouteIds,
  sovereignRouteList, sovereignRoutes, type LatencyAssumptions
} from "./sovereignty.js";

describe("sovereign routing options", () => {
  it("offers exactly the three routing options", () => {
    expect(sovereignRouteList.map((route) => route.label)).toEqual([
      "EU cloud region",
      "Azure Local hub (Finland, on-prem GPU)",
      "Disconnected on-prem only"
    ]);
    expect(sovereignRouteList.map((route) => route.id)).toEqual([...sovereignRouteIds]);
  });

  it("derives from the data flow whether call content crosses the wide-area network", () => {
    expect(callContentCrossesWan(sovereignRoutes["eu-cloud"])).toBe(true);
    expect(callContentCrossesWan(sovereignRoutes["azure-local-hub"])).toBe(false);
    expect(callContentCrossesWan(sovereignRoutes.disconnected)).toBe(false);
  });

  it("states what still works when the WAN is cut, and never lets the operational plane depend on it", () => {
    expect(aiSurvivesWanCut(sovereignRoutes["eu-cloud"])).toBe(false);
    expect(aiSurvivesWanCut(sovereignRoutes["azure-local-hub"])).toBe(true);
    expect(aiSurvivesWanCut(sovereignRoutes.disconnected)).toBe(true);
    expect(sovereignRoutes["azure-local-hub"].whenWanCut["live-asr"].state).toBe("bounded");
    expect(sovereignRoutes["azure-local-hub"].whenWanCut.governance.state).toBe("stops");
    expect(sovereignRoutes.disconnected.whenWanCut.governance.state).toBe("manual");
    for (const route of sovereignRouteList) {
      for (const capability of ["telephony", "erica", "dispatch"] as const) {
        expect(route.whenWanCut[capability].state, `${route.id} ${capability}`).toBe("works");
      }
    }
  });

  it("describes every hop of the data flow and flags unconfirmed support", () => {
    for (const route of sovereignRouteList) {
      expect(route.dataFlow.length, route.id).toBeGreaterThanOrEqual(3);
      expect(route.dataFlow.every((hop) => hop.carries.length > 10), route.id).toBe(true);
      expect(route.caveats.length, route.id).toBeGreaterThan(0);
    }
    expect(sovereignRoutes.disconnected.caveats.join(" ")).toContain("written support confirmation");
  });
});

describe("modelled latency", () => {
  const cloud = sovereignRoutes["eu-cloud"].latency;
  const analyticMean = (a: LatencyAssumptions) =>
    (a.networkRttMs.min + a.networkRttMs.mode + a.networkRttMs.max) / 3 + a.inferenceMs.mean + a.queueingMs.mean;

  it("is reproducible and orders the quantiles", () => {
    const first = modelLatency(cloud);
    expect(modelLatency(cloud)).toEqual(first);
    expect(first.p50).toBeLessThan(first.p95);
    expect(first.p95).toBeLessThan(first.p99);
    expect(modelLatency(cloud, { seed: "another" }).p50).not.toBe(first.p50);
  });

  it("agrees with the analytic mean of the three components", () => {
    for (const route of sovereignRouteList) {
      const summary = modelLatency(route.latency, { samples: 40_000 });
      expect(summary.mean / analyticMean(route.latency), route.id).toBeGreaterThan(0.97);
      expect(summary.mean / analyticMean(route.latency), route.id).toBeLessThan(1.03);
    }
  });

  it("puts the on-prem hub ahead of the cloud and shows the cloud's heavier tail", () => {
    const cloudSummary = modelLatency(sovereignRoutes["eu-cloud"].latency);
    const hub = modelLatency(sovereignRoutes["azure-local-hub"].latency);
    expect(hub.p50).toBeLessThan(cloudSummary.p50);
    expect(cloudSummary.p99 - cloudSummary.p50).toBeGreaterThan(hub.p99 - hub.p50);
  });

  it("responds to edited assumptions and returns an independent copy of the defaults", () => {
    const edited = defaultLatencyAssumptions("eu-cloud");
    edited.networkRttMs = { min: 100, mode: 150, max: 300 };
    expect(modelLatency(edited).p50).toBeGreaterThan(modelLatency(cloud).p50 + 100);
    expect(defaultLatencyAssumptions("eu-cloud").networkRttMs.mode).toBe(32);
  });

  it("rejects impossible assumptions", () => {
    expect(() => modelLatency({ ...cloud, networkRttMs: { min: 50, mode: 10, max: 20 } })).toThrow(RangeError);
    expect(() => modelLatency({ ...cloud, inferenceMs: { mean: 0, cv: 0.3 } })).toThrow(RangeError);
    expect(() => modelLatency({ ...cloud, queueingMs: { mean: -1 } })).toThrow(RangeError);
    expect(() => modelLatency(cloud, { samples: 0 })).toThrow(RangeError);
  });

  it("handles degenerate distributions", () => {
    const fixed = modelLatency({ networkRttMs: { min: 5, mode: 5, max: 5 }, inferenceMs: { mean: 100, cv: 0 }, queueingMs: { mean: 0 } }, { samples: 10 });
    expect(fixed.p50).toBeCloseTo(105, 6);
    expect(fixed.p99).toBeCloseTo(105, 6);
  });
});

describe("hub capacity", () => {
  it("doubles utilisation when one of two hubs is lost", () => {
    const both = computeHubCapacity({ callsInProgress: 80, perHubCapacity: 100, hubsUp: 2 });
    const one = computeHubCapacity({ callsInProgress: 80, perHubCapacity: 100, hubsUp: 1 });
    expect(both).toMatchObject({ totalCapacity: 200, utilisation: 0.4, callsPerHub: 40, status: "ok", unassistedCalls: 0 });
    expect(one).toMatchObject({ totalCapacity: 100, utilisation: 0.8, callsPerHub: 80, status: "tight", unassistedCalls: 0 });
    expect(capacityTightFrom).toBe(0.8);
  });

  it("sheds load that the surviving hub cannot carry", () => {
    const one = computeHubCapacity({ callsInProgress: 150, perHubCapacity: 100, hubsUp: 1 });
    expect(one).toMatchObject({ utilisation: 1.5, status: "overloaded", unassistedCalls: 50, headroomCalls: -50 });
  });

  it("continues without AI when no hub is up", () => {
    expect(computeHubCapacity({ callsInProgress: 10, perHubCapacity: 100, hubsUp: 0 })).toMatchObject({
      status: "no-hubs", utilisation: Number.POSITIVE_INFINITY, unassistedCalls: 10, callsPerHub: 0
    });
    expect(computeHubCapacity({ callsInProgress: 0, perHubCapacity: 100, hubsUp: 0 }).utilisation).toBe(0);
  });

  it("rejects invalid inputs", () => {
    expect(() => computeHubCapacity({ callsInProgress: -1, perHubCapacity: 100, hubsUp: 2 })).toThrow(RangeError);
    expect(() => computeHubCapacity({ callsInProgress: 1, perHubCapacity: 0, hubsUp: 2 })).toThrow(RangeError);
    expect(() => computeHubCapacity({ callsInProgress: 1, perHubCapacity: 10, hubsUp: 1.5 })).toThrow(RangeError);
    expect(() => computeHubCapacity({ callsInProgress: Number.NaN, perHubCapacity: 10, hubsUp: 1 })).toThrow(RangeError);
  });

  it("checks sizing against the loss of one hub, not against average demand", () => {
    expect(lossOfOneHub({ callsInProgress: 100, perHubCapacity: 100 }).sizedForLossOfOne).toBe(true);
    const naive = lossOfOneHub({ callsInProgress: 100, perHubCapacity: 70 });
    expect(naive.normal.status).toBe("ok");
    expect(naive.afterLoss.status).toBe("overloaded");
    expect(naive.sizedForLossOfOne).toBe(false);
    expect(requiredPerHubCapacity(241)).toBe(241);
    expect(requiredPerHubCapacity(241, 3)).toBe(121);
    expect(() => requiredPerHubCapacity(10, 1)).toThrow(RangeError);
    expect(() => lossOfOneHub({ callsInProgress: 1, perHubCapacity: 1, hubsTotal: 1 })).toThrow(RangeError);
  });

  it("derives the default peak from published volumes with Little's law", () => {
    expect(concurrentCalls({ callsPerDay: 86_400, handlingSeconds: 100, intradayPeakFactor: 1 })).toBe(100);
    expect(concurrentCalls(defaultCallVolume)).toBeCloseTo(240.7, 1);
    expect(Math.ceil((concurrentCalls(defaultCallVolume) / 2) * naiveSizingHeadroom)).toBe(145);
    expect(() => concurrentCalls({ callsPerDay: 1, handlingSeconds: 1, intradayPeakFactor: 0.5 })).toThrow(RangeError);
  });
});
