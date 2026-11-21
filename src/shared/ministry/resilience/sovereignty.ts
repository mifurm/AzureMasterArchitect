import { actualH12026, operatorSecondsPerNotification } from "../core/baseline.js";
import { createRng, mean, percentile } from "../core/rng.js";

export type SovereignRouteId = "eu-cloud" | "azure-local-hub" | "disconnected";
export const sovereignRouteIds = ["eu-cloud", "azure-local-hub", "disconnected"] as const satisfies readonly SovereignRouteId[];

/**
 * Latency assumptions for one routing option. Every number is an ASSUMPTION (MODELLED), to be replaced by
 * measurements from an Azure Local pilot. They are plain constants so that the UI can show and edit them.
 */
export interface LatencyAssumptions {
  /** Network round trip between the centre and the inference endpoint, triangular(min, mode, max). */
  networkRttMs: { min: number; mode: number; max: number };
  /** Inference time for one finalised speech segment, log-normal(mean, coefficient of variation). */
  inferenceMs: { mean: number; cv: number };
  /** Queueing before inference starts, exponential(mean). */
  queueingMs: { mean: number };
}

export type DataNodeId = "centre" | "gateway" | "eu-region" | "hub" | "local-node" | "governance";

export interface DataHop {
  from: DataNodeId;
  to: DataNodeId;
  carries: string;
  carriesCallContent: boolean;
  /** Leaves the Agency's estate over the wide-area network (to the cloud or to Azure governance). */
  crossesWan: boolean;
}

export type CapabilityId = "telephony" | "erica" | "dispatch" | "live-asr" | "translation" | "extraction" | "governance";
export type CapabilityState = "works" | "bounded" | "stops" | "manual";

export interface CapabilityOutcome {
  state: CapabilityState;
  note: string;
}

export interface SovereignRoute {
  id: SovereignRouteId;
  label: string;
  tagline: string;
  inferenceLocation: string;
  dataFlow: readonly DataHop[];
  /** What each capability does while the wide-area network (Agency estate to cloud/Azure) is cut. */
  whenWanCut: Record<CapabilityId, CapabilityOutcome>;
  caveats: readonly string[];
  latency: LatencyAssumptions;
}

export const capabilityLabels: Record<CapabilityId, string> = {
  telephony: "Telephony",
  erica: "ERICA",
  dispatch: "Dispatch",
  "live-asr": "Live transcription",
  translation: "Translation",
  extraction: "Fact extraction",
  governance: "Central governance (evaluation, model updates, policy)"
};

export const dataNodeLabels: Record<DataNodeId, string> = {
  centre: "Emergency response centre",
  gateway: "Isolated audio gateway",
  "eu-region": "EU cloud region",
  hub: "Azure Local hub (on-prem GPU)",
  "local-node": "On-prem inference node",
  governance: "Central governance"
};

const operationalPlaneUnaffected = (route: string): Pick<SovereignRoute["whenWanCut"], "telephony" | "erica" | "dispatch"> => ({
  telephony: { state: "works", note: `Never depended on the ${route} AI route.` },
  erica: { state: "works", note: `Never depended on the ${route} AI route.` },
  dispatch: { state: "works", note: `Never depended on the ${route} AI route.` }
});

export const sovereignRoutes: Record<SovereignRouteId, SovereignRoute> = {
  "eu-cloud": {
    id: "eu-cloud",
    label: "EU cloud region",
    tagline: "Pooled cloud GPUs behind the wide-area network. Simplest to operate, but audio leaves the Agency's estate.",
    inferenceLocation: "A cloud region inside the EU (region to be chosen; data residency to be agreed with the authorities).",
    dataFlow: [
      { from: "centre", to: "gateway", carries: "Audio fork and call identifier on the Agency network.", carriesCallContent: true, crossesWan: false },
      { from: "gateway", to: "eu-region", carries: "Call audio streamed to cloud speech, translation and extraction.", carriesCallContent: true, crossesWan: true },
      { from: "eu-region", to: "centre", carries: "Transcript, translation and draft facts returned to the operator screen.", carriesCallContent: true, crossesWan: true },
      { from: "eu-region", to: "governance", carries: "Telemetry and evaluation data inside the cloud estate.", carriesCallContent: false, crossesWan: false }
    ],
    whenWanCut: {
      ...operationalPlaneUnaffected("EU cloud"),
      "live-asr": { state: "stops", note: "Audio cannot reach the cloud region. The call continues without a transcript." },
      translation: { state: "stops", note: "No translation. Established interpreter procedures apply." },
      extraction: { state: "stops", note: "No draft facts. The operator records facts as today." },
      governance: { state: "stops", note: "Not reachable from the estate until the link returns." }
    },
    caveats: [
      "Every call's availability inherits the wide-area link and the cloud region.",
      "Audio and transcripts leave the Agency's controlled estate: lawful basis, retention and residency need written agreement."
    ],
    latency: {
      networkRttMs: { min: 18, mode: 32, max: 140 },
      inferenceMs: { mean: 330, cv: 0.35 },
      queueingMs: { mean: 25 }
    }
  },
  "azure-local-hub": {
    id: "azure-local-hub",
    label: "Azure Local hub (Finland, on-prem GPU)",
    tagline: "Two regional hubs on Agency-controlled hardware. Audio stays on the private network; governance stays central.",
    inferenceLocation: "On-prem GPUs in two geographically separated hubs inside the Agency's estate in Finland.",
    dataFlow: [
      { from: "centre", to: "gateway", carries: "Audio fork and call identifier on the Agency network.", carriesCallContent: true, crossesWan: false },
      { from: "gateway", to: "hub", carries: "Call audio over private connectivity to the home hub (failover: the other hub).", carriesCallContent: true, crossesWan: false },
      { from: "hub", to: "centre", carries: "Transcript, translation and draft facts returned to the operator screen.", carriesCallContent: true, crossesWan: false },
      { from: "hub", to: "governance", carries: "Metrics, evaluation results, model and policy packages. No call audio by default (to be confirmed).", carriesCallContent: false, crossesWan: true }
    ],
    whenWanCut: {
      ...operationalPlaneUnaffected("Azure Local hub"),
      "live-asr": { state: "bounded", note: "Runs on hub GPUs inside the estate and continues for a bounded period. Support for prolonged disconnection must be confirmed in writing." },
      translation: { state: "bounded", note: "Same as live transcription." },
      extraction: { state: "bounded", note: "Same as live transcription." },
      governance: { state: "stops", note: "Evaluation, model updates and policy sync pause; the hubs keep the last approved model." }
    },
    caveats: [
      "A centre isolated from both hubs loses AI assistance (PPT/112.md section 4).",
      "A workload that survives a brief WAN interruption is not automatically a supported fully disconnected deployment."
    ],
    latency: {
      networkRttMs: { min: 3, mode: 8, max: 30 },
      inferenceMs: { mean: 300, cv: 0.3 },
      queueingMs: { mean: 12 }
    }
  },
  disconnected: {
    id: "disconnected",
    label: "Disconnected on-prem only",
    tagline: "Inference on site with no cloud link at all. Survives any WAN loss, at the price of smaller models and manual lifecycle.",
    inferenceLocation: "On-prem inference nodes with no external connectivity.",
    dataFlow: [
      { from: "centre", to: "gateway", carries: "Audio fork and call identifier on the site network.", carriesCallContent: true, crossesWan: false },
      { from: "gateway", to: "local-node", carries: "Call audio on the site network to the on-prem inference node.", carriesCallContent: true, crossesWan: false },
      { from: "local-node", to: "centre", carries: "Transcript, translation and draft facts returned to the operator screen.", carriesCallContent: true, crossesWan: false }
    ],
    whenWanCut: {
      ...operationalPlaneUnaffected("disconnected"),
      "live-asr": { state: "works", note: "The WAN is not on the path." },
      translation: { state: "works", note: "The WAN is not on the path." },
      extraction: { state: "works", note: "The WAN is not on the path." },
      governance: { state: "manual", note: "Models, policy and audit evidence move by controlled manual transfer." }
    },
    caveats: [
      "GPU-backed disconnected operation needs written support confirmation for the exact configuration (PPT/112.md section 4).",
      "Smaller on-site models are likely; accuracy must be re-evaluated for this route."
    ],
    latency: {
      networkRttMs: { min: 1, mode: 3, max: 12 },
      inferenceMs: { mean: 420, cv: 0.35 },
      queueingMs: { mean: 30 }
    }
  }
};

export const sovereignRouteList: readonly SovereignRoute[] = sovereignRouteIds.map((id) => sovereignRoutes[id]);

/** True when call audio or transcripts cross the wide-area network on this route. */
export const callContentCrossesWan = (route: SovereignRoute): boolean =>
  route.dataFlow.some((hop) => hop.carriesCallContent && hop.crossesWan);

/** Whether live AI stages still run when the wide-area network is cut. */
export const aiSurvivesWanCut = (route: SovereignRoute): boolean => route.whenWanCut["live-asr"].state !== "stops";

export interface LatencySummary {
  samples: number;
  mean: number;
  p50: number;
  p95: number;
  p99: number;
}

export const sovereigntyLatencySeed = "sovereignty-latency";
export const defaultLatencySamples = 4_000;

const assertLatencyAssumptions = ({ networkRttMs, inferenceMs, queueingMs }: LatencyAssumptions): void => {
  if (!(networkRttMs.min >= 0 && networkRttMs.min <= networkRttMs.mode && networkRttMs.mode <= networkRttMs.max)) {
    throw new RangeError("networkRttMs must satisfy 0 <= min <= mode <= max");
  }
  if (!(inferenceMs.mean > 0 && inferenceMs.cv >= 0)) throw new RangeError("inferenceMs needs a positive mean and a non-negative cv");
  if (!(queueingMs.mean >= 0)) throw new RangeError("queueingMs.mean must be non-negative");
};

/**
 * Monte-Carlo end-to-end latency (network + queueing + inference) for one routing option.
 * Seeded, so the same assumptions always give the same answer; the output is a MODELLED figure.
 */
export const modelLatency = (
  assumptions: LatencyAssumptions,
  options: { samples?: number; seed?: number | string } = {}
): LatencySummary => {
  assertLatencyAssumptions(assumptions);
  const { samples = defaultLatencySamples, seed = sovereigntyLatencySeed } = options;
  if (!Number.isInteger(samples) || samples < 1) throw new RangeError("samples must be a positive integer");
  const rng = createRng(seed);
  const { networkRttMs, inferenceMs, queueingMs } = assumptions;
  const totals = Array.from({ length: samples }, () => {
    const network = networkRttMs.max === networkRttMs.min ? networkRttMs.min : rng.triangular(networkRttMs.min, networkRttMs.mode, networkRttMs.max);
    const inference = rng.lognormal(inferenceMs.mean, inferenceMs.cv);
    const queueing = queueingMs.mean === 0 ? 0 : rng.exponential(queueingMs.mean);
    return network + inference + queueing;
  });
  return { samples, mean: mean(totals), p50: percentile(totals, 50), p95: percentile(totals, 95), p99: percentile(totals, 99) };
};

export const defaultLatencyAssumptions = (id: SovereignRouteId): LatencyAssumptions => {
  const { networkRttMs, inferenceMs, queueingMs } = sovereignRoutes[id].latency;
  return { networkRttMs: { ...networkRttMs }, inferenceMs: { ...inferenceMs }, queueingMs: { ...queueingMs } };
};

// --- Hub capacity ---------------------------------------------------------------------------------

/** Utilisation from which a hub pool is called "tight". An assumption, not a published limit. */
export const capacityTightFrom = 0.8;

export interface HubCapacityInput {
  callsInProgress: number;
  perHubCapacity: number;
  hubsUp: number;
}

export type HubCapacityStatus = "ok" | "tight" | "overloaded" | "no-hubs";

export interface HubCapacity {
  hubsUp: number;
  totalCapacity: number;
  /** Calls in progress divided by pooled capacity. Greater than 1 means some calls cannot be AI-assisted. */
  utilisation: number;
  callsPerHub: number;
  headroomCalls: number;
  /** Calls that proceed without AI because the surviving hubs are full (load shedding). */
  unassistedCalls: number;
  status: HubCapacityStatus;
}

export const computeHubCapacity = ({ callsInProgress, perHubCapacity, hubsUp }: HubCapacityInput): HubCapacity => {
  if (!(Number.isFinite(callsInProgress) && callsInProgress >= 0)) throw new RangeError("callsInProgress must be a non-negative number");
  if (!(Number.isFinite(perHubCapacity) && perHubCapacity > 0)) throw new RangeError("perHubCapacity must be a positive number");
  if (!Number.isInteger(hubsUp) || hubsUp < 0) throw new RangeError("hubsUp must be a non-negative integer");
  const totalCapacity = perHubCapacity * hubsUp;
  const utilisation = totalCapacity === 0 ? (callsInProgress > 0 ? Number.POSITIVE_INFINITY : 0) : callsInProgress / totalCapacity;
  const status: HubCapacityStatus =
    hubsUp === 0 ? "no-hubs" : utilisation > 1 ? "overloaded" : utilisation >= capacityTightFrom ? "tight" : "ok";
  return {
    hubsUp,
    totalCapacity,
    utilisation,
    callsPerHub: hubsUp === 0 ? 0 : callsInProgress / hubsUp,
    headroomCalls: totalCapacity - callsInProgress,
    unassistedCalls: Math.max(0, callsInProgress - totalCapacity),
    status
  };
};

export interface LossOfOneHub {
  normal: HubCapacity;
  afterLoss: HubCapacity;
  /** True when the surviving hubs can still assist every call in progress. */
  sizedForLossOfOne: boolean;
}

export const lossOfOneHub = (input: Omit<HubCapacityInput, "hubsUp"> & { hubsTotal?: number }): LossOfOneHub => {
  const { hubsTotal = 2, ...rest } = input;
  if (!Number.isInteger(hubsTotal) || hubsTotal < 2) throw new RangeError("hubsTotal must be an integer of at least 2");
  const normal = computeHubCapacity({ ...rest, hubsUp: hubsTotal });
  const afterLoss = computeHubCapacity({ ...rest, hubsUp: hubsTotal - 1 });
  return { normal, afterLoss, sizedForLossOfOne: afterLoss.unassistedCalls === 0 };
};

/** The capacity each hub needs so that the remaining hubs can carry the whole peak after losing one. */
export const requiredPerHubCapacity = (peakCalls: number, hubsTotal = 2): number => {
  if (!(Number.isFinite(peakCalls) && peakCalls >= 0)) throw new RangeError("peakCalls must be a non-negative number");
  if (!Number.isInteger(hubsTotal) || hubsTotal < 2) throw new RangeError("hubsTotal must be an integer of at least 2");
  return Math.ceil(peakCalls / (hubsTotal - 1));
};

// --- Call-volume basis for the capacity defaults --------------------------------------------------------

export interface CallVolumeAssumptions {
  callsPerDay: number;
  /** Seconds a call occupies an AI session. */
  handlingSeconds: number;
  /** Intraday peak relative to the day's average rate. */
  intradayPeakFactor: number;
}

/** Little's law: concurrent sessions = arrival rate x time in system, scaled to the intraday peak. */
export const concurrentCalls = ({ callsPerDay, handlingSeconds, intradayPeakFactor }: CallVolumeAssumptions): number => {
  if (!(callsPerDay >= 0 && handlingSeconds >= 0 && intradayPeakFactor >= 1)) {
    throw new RangeError("callsPerDay and handlingSeconds must be non-negative and intradayPeakFactor at least 1");
  }
  return (callsPerDay / 86_400) * handlingSeconds * intradayPeakFactor;
};

/**
 * Defaults built from published figures: the Midsummer 2026 day volume and the published operator time per
 * notification (all operator work, so an upper bound on call duration). The intraday peak factor is an assumption.
 */
export const defaultCallVolume: CallVolumeAssumptions = {
  callsPerDay: actualH12026.midsummer2026Notifications,
  handlingSeconds: operatorSecondsPerNotification(),
  intradayPeakFactor: 1.5
};

/** Headroom a naive sizing adds on top of "each hub takes half the load". */
export const naiveSizingHeadroom = 1.2;
