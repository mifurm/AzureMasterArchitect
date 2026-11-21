import { languages } from "../../../shared/ministry/core/languages.js";
import { createRng } from "../../../shared/ministry/core/rng.js";
import type {
  BreakerView, CircuitState, DemoOptions, DependencyState, DraftFact, EricaContext, FlaggedFact, LocationCheck, Notice,
  CorrectionRequest, CorrectionResponse, ResilienceState, StageResult, TransferRequest, TransferResponse, TurnRequest, TurnResult
} from "../../../shared/ministry/resilience/contract.js";
import { failureModeById } from "../../../shared/ministry/resilience/failure-modes.js";
import { addFact, appendTurn, effectiveFacts, recordCorrection, sessionCounts, skipTurn } from "../../../shared/ministry/resilience/session-continuity.js";
import { aiSurvivesWanCut, sovereignRoutes, type SovereignRouteId } from "../../../shared/ministry/resilience/sovereignty.js";
import {
  dependencyNames, hubIds, hubPreference, illustrativeHubAssignment, modesFor, operationalPlaneUp, otherHub,
  type CentreId, type DependencyMode, type DependencyName, type HubId
} from "../../../shared/ministry/resilience/topology.js";
import { CircuitOpenError, createResilienceRegistry, type CircuitSnapshot, type ResilientCaller } from "../../resilience.js";
import {
  checkAgainstHandset, extractCandidates, geocode, readEricaContext, transcribe, translateToFinnish, validateCandidates, type GeoPoint
} from "./models.js";
import { createSessionDirectory, summariseSession, type SessionDirectory } from "./sessions.js";

/**
 * A simulated AI plane: two hubs, each hosting five named model endpoints. Every call to an endpoint goes through
 * the REAL circuit-breaker / timeout / retry layer in src/server/resilience.ts. The endpoints are simulated and
 * accept injected faults; what the demo shows is how the real layer, failover and degradation behave.
 */

export interface EndpointLatency {
  baseMs: number;
  jitterMs: number;
}

export interface AiPlaneOptions {
  seed?: number | string;
  /** Options handed to the real resilience layer, demo-tuned so that an outage is visible within seconds. */
  timeoutMs?: number;
  retries?: number;
  backoffMs?: number;
  breakerThreshold?: number;
  breakerCooldownMs?: number;
  /** How long a refused connection or an injected error takes to come back. */
  failFastMs?: number;
  /** Extra latency of a "slow" endpoint. Defaults to 1.5 x the timeout, so slow calls time out. */
  slowExtraMs?: number;
  /** A successful stage slower than this is reported as degraded. Defaults to 0.6 x the timeout. */
  slowThresholdMs?: number;
  flakyFailureRate?: number;
  latency?: Partial<Record<DependencyName, EndpointLatency>>;
  defaultReplicationLagMs?: number;
  maxSessions?: number;
  maxTurnsPerSession?: number;
}

export const defaultEndpointLatency: Record<DependencyName, EndpointLatency> = {
  asr: { baseMs: 120, jitterMs: 60 },
  translation: { baseMs: 90, jitterMs: 50 },
  extraction: { baseMs: 160, jitterMs: 80 },
  geocoder: { baseMs: 40, jitterMs: 30 },
  "erica-adapter": { baseMs: 30, jitterMs: 20 }
};

interface ResolvedOptions {
  seed: number | string;
  timeoutMs: number;
  retries: number;
  backoffMs: number;
  breakerThreshold: number;
  breakerCooldownMs: number;
  failFastMs: number;
  slowExtraMs: number;
  slowThresholdMs: number;
  flakyFailureRate: number;
  latency: Record<DependencyName, EndpointLatency>;
  defaultReplicationLagMs: number;
  maxSessions: number;
  maxTurnsPerSession: number;
}

const resolveOptions = (overrides: AiPlaneOptions): ResolvedOptions => {
  const timeoutMs = overrides.timeoutMs ?? 800;
  const resolved: ResolvedOptions = {
    seed: overrides.seed ?? "ai-plane",
    timeoutMs,
    retries: overrides.retries ?? 1,
    backoffMs: overrides.backoffMs ?? 40,
    breakerThreshold: overrides.breakerThreshold ?? 3,
    breakerCooldownMs: overrides.breakerCooldownMs ?? 6_000,
    failFastMs: overrides.failFastMs ?? 3,
    slowExtraMs: overrides.slowExtraMs ?? Math.ceil(timeoutMs * 1.5),
    slowThresholdMs: overrides.slowThresholdMs ?? Math.round(timeoutMs * 0.6),
    flakyFailureRate: overrides.flakyFailureRate ?? 0.55,
    latency: { ...defaultEndpointLatency, ...overrides.latency },
    defaultReplicationLagMs: overrides.defaultReplicationLagMs ?? 400,
    maxSessions: overrides.maxSessions ?? 200,
    maxTurnsPerSession: overrides.maxTurnsPerSession ?? 300
  };
  const positive: (keyof ResolvedOptions)[] = ["timeoutMs", "breakerThreshold", "breakerCooldownMs", "maxSessions", "maxTurnsPerSession"];
  for (const key of positive) {
    const value = resolved[key];
    if (typeof value !== "number" || !(value > 0)) throw new RangeError(`${key} must be a positive number`);
  }
  if (!(resolved.flakyFailureRate >= 0 && resolved.flakyFailureRate <= 1)) throw new RangeError("flakyFailureRate must be within [0, 1]");
  return resolved;
};

export type TransferOptions = Pick<TransferRequest, "replicationLagMs" | "replicationLost">;

export interface AiPlane {
  readonly options: DemoOptions;
  readonly sessions: SessionDirectory;
  setMode(dependency: DependencyName | "all", hub: HubId | "both", mode: DependencyMode): void;
  setWan(state: "up" | "down"): void;
  setRouting(route: SovereignRouteId): void;
  /** Clears every injected fault and forces every circuit closed. The routing choice and the sessions are kept. */
  reset(): void;
  /** The real circuit snapshots of all ten endpoints. */
  snapshots(): CircuitSnapshot[];
  state(): ResilienceState;
  /** Never rejects and always reports the operational plane up: AI failures degrade the AI, nothing else. */
  processTurn(input: TurnRequest): Promise<TurnResult>;
  transferCall(callId: string, toCentre: CentreId, request?: TransferOptions): TransferResponse | undefined;
  /** Records an operator correction in the call's AI session. Undefined for an unknown call. */
  correct(request: CorrectionRequest): CorrectionResponse | undefined;
}

interface Attempt {
  hub: HubId;
  outcome: "ok" | "timeout" | "circuit-open" | "error";
  breakerBefore: CircuitState;
}

type StageRun<T> =
  | { ok: true; value: T; hub: HubId; attempts: Attempt[]; endpointCalls: number; ms: number }
  | { ok: false; attempts: Attempt[]; endpointCalls: number; ms: number };

const outcomeText: Record<Attempt["outcome"], string> = {
  ok: "ok",
  timeout: "timed out",
  "circuit-open": "circuit open",
  error: "service error"
};

const callerName = (hub: HubId, dependency: DependencyName): string => `ai-hub-${hub}/${dependency}`;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const classify = (error: unknown): Attempt["outcome"] => {
  if (error instanceof CircuitOpenError) return "circuit-open";
  return error instanceof Error && /timed out/i.test(error.message) ? "timeout" : "error";
};

const elapsedMs = (since: number): number => Math.round((performance.now() - since) * 10) / 10;

const trail = (attempts: readonly Attempt[]): string =>
  attempts.map((attempt) => `hub ${attempt.hub} ${outcomeText[attempt.outcome]}`).join(", ");

const perHubDependency = <T>(make: (hub: HubId, dependency: DependencyName) => T): Record<HubId, Record<DependencyName, T>> =>
  Object.fromEntries(
    hubIds.map((hub) => [hub, Object.fromEntries(dependencyNames.map((dependency) => [dependency, make(hub, dependency)]))])
  ) as Record<HubId, Record<DependencyName, T>>;

const severity: Record<Notice["tone"], number> = { bad: 0, warn: 1, info: 2 };
const aiStages: readonly DependencyName[] = ["asr", "translation", "extraction", "geocoder"];

export const createAiPlane = (overrides: AiPlaneOptions = {}): AiPlane => {
  const options = resolveOptions(overrides);
  const registry = createResilienceRegistry();
  const root = createRng(options.seed);
  const callers: Record<HubId, Record<DependencyName, ResilientCaller>> = perHubDependency((hub, dependency) =>
    registry.get(callerName(hub, dependency), {
      timeoutMs: options.timeoutMs,
      retries: options.retries,
      backoffMs: options.backoffMs,
      breakerThreshold: options.breakerThreshold,
      breakerCooldownMs: options.breakerCooldownMs
    })
  );
  const streams = perHubDependency((hub, dependency) => root.fork(`${hub}/${dependency}`));
  const faults = perHubDependency<DependencyMode>(() => "ok");
  let wan: "up" | "down" = "up";
  let routing: SovereignRouteId = "azure-local-hub";
  const sessions = createSessionDirectory({
    maxSessions: options.maxSessions,
    maxTurnsPerSession: options.maxTurnsPerSession,
    defaultReplicationLagMs: options.defaultReplicationLagMs
  });

  const demoOptions: DemoOptions = {
    timeoutMs: options.timeoutMs,
    retries: options.retries,
    backoffMs: options.backoffMs,
    breakerThreshold: options.breakerThreshold,
    breakerCooldownMs: options.breakerCooldownMs,
    slowExtraMs: options.slowExtraMs,
    flakyFailureRate: options.flakyFailureRate,
    defaultReplicationLagMs: options.defaultReplicationLagMs
  };

  /** One simulated model endpoint invocation: latency, jitter and the injected fault. */
  const invoke = async <T>(dependency: DependencyName, hub: HubId, produce: (mode: DependencyMode) => T): Promise<T> => {
    if (wan === "down" && !aiSurvivesWanCut(sovereignRoutes[routing])) {
      await sleep(options.failFastMs);
      throw new Error(`hub ${hub} ${dependency}: connection refused, the WAN is down and the ${sovereignRoutes[routing].label} route needs it`);
    }
    const mode = faults[hub][dependency];
    const stream = streams[hub][dependency];
    const { baseMs, jitterMs } = options.latency[dependency];
    const serviceMs = baseMs + stream.next() * jitterMs;
    if (mode === "fail" || (mode === "flaky" && stream.chance(options.flakyFailureRate))) {
      await sleep(options.failFastMs);
      throw new Error(`hub ${hub} ${dependency}: service unavailable (${mode === "fail" ? "injected fault" : "transient error"})`);
    }
    await sleep(mode === "slow" ? serviceMs + options.slowExtraMs : serviceMs);
    return produce(mode);
  };

  /** Tries the hubs in order through the real resilience layer. An endpoint failure is reported in the result, not thrown. */
  const callStage = async <T>(dependency: DependencyName, hubs: readonly HubId[], produce: (mode: DependencyMode) => T): Promise<StageRun<T>> => {
    const started = performance.now();
    const attempts: Attempt[] = [];
    let endpointCalls = 0;
    for (const hub of hubs) {
      const caller = callers[hub][dependency];
      const breakerBefore = caller.snapshot().state;
      try {
        const value = await caller.run(() => {
          endpointCalls += 1;
          return invoke(dependency, hub, produce);
        });
        attempts.push({ hub, outcome: "ok", breakerBefore });
        return { ok: true, value, hub, attempts, endpointCalls, ms: elapsedMs(started) };
      } catch (error) {
        attempts.push({ hub, outcome: classify(error), breakerBefore });
      }
    }
    return { ok: false, attempts, endpointCalls, ms: elapsedMs(started) };
  };

  const toStage = <T>(name: DependencyName, run: StageRun<T>, home: HubId, detail = ""): StageResult => {
    const finishedAt = Date.now();
    const suffix = detail ? ` ${detail}` : "";
    if (!run.ok) {
      return {
        name, hub: home, status: "failed", latencyMs: run.ms, breakerState: callers[home][name].snapshot().state,
        attempts: run.endpointCalls, failedOverFrom: null, finishedAt, message: `No hub could serve ${name}: ${trail(run.attempts)}.${suffix}`
      };
    }
    const base = { name, hub: run.hub, latencyMs: run.ms, breakerState: callers[run.hub][name].snapshot().state, attempts: run.endpointCalls, finishedAt };
    const failedOverFrom = run.hub === home ? null : home;
    if (failedOverFrom) {
      const failed = run.attempts.find((attempt) => attempt.hub === failedOverFrom);
      return { ...base, status: "degraded", failedOverFrom, message: `Hub ${failedOverFrom} failed (${failed ? outcomeText[failed.outcome] : "unavailable"}); served by hub ${run.hub}.${suffix}` };
    }
    if (run.endpointCalls > 1) {
      return { ...base, status: "degraded", failedOverFrom, message: `Hub ${run.hub} succeeded on retry after a transient error.${suffix}` };
    }
    if (run.ms > options.slowThresholdMs) {
      return { ...base, status: "degraded", failedOverFrom, message: `Hub ${run.hub} answered slowly (${Math.round(run.ms)} ms).${suffix}` };
    }
    const served = run.attempts[run.attempts.length - 1];
    const recovered = served.breakerBefore !== "closed";
    return {
      ...base, status: "ok", failedOverFrom,
      message: `${recovered ? `Circuit was ${served.breakerBefore}; the probe succeeded and hub ${run.hub} serves again.` : `Served by hub ${run.hub}.`}${suffix}`
    };
  };

  const skipped = (name: DependencyName, message: string): StageResult => ({
    name, hub: null, status: "skipped", latencyMs: 0, breakerState: null, attempts: 0, failedOverFrom: null, finishedAt: Date.now(), message
  });

  const plural = (count: number, noun: string) => `${count} ${noun}${count === 1 ? "" : "s"}`;

  const executeTurn = async (input: TurnRequest): Promise<TurnResult> => {
    const startedAt = Date.now();
    const session = sessions.open(input.callId, input.centre);
    const home = session.ownerHub;
    const hubs = hubPreference(home);
    const turnIndex = session.nextTurnIndex;
    const speaker = input.speaker ?? "caller";
    const language = languages[input.lang];

    // The ERICA read does not depend on the transcript, so it runs alongside the ASR -> extraction chain.
    const adapterRun = callStage("erica-adapter", hubs, () => readEricaContext(input.text));
    // If the chain below throws before this is awaited, the rejection must still count as handled.
    adapterRun.catch(() => undefined);

    let transcript: string | null = null;
    let translation: string | null = null;
    let accepted: DraftFact[] = [];
    let flagged: FlaggedFact[] = [];
    let point: GeoPoint | null = null;
    let asrFailed = false;
    let translationMissing = false;
    let extractionFailed = false;
    let geocoderUnresolved = false;

    let asrStage: StageResult;
    if (language.azure.speechToText) {
      const run = await callStage("asr", hubs, () => transcribe(input.text));
      asrStage = toStage("asr", run, home);
      if (run.ok) transcript = run.value;
      else asrFailed = true;
    } else {
      asrStage = skipped("asr", `${language.englishName} is not offered by Azure Speech: no transcript is produced.`);
    }

    let translationStage: StageResult;
    if (input.lang === "fi") {
      translationStage = skipped("translation", "Finnish call: no translation needed.");
    } else if (transcript === null) {
      translationStage = skipped("translation", "Skipped: there is no transcript to translate.");
    } else {
      const spoken = transcript;
      const run = await callStage("translation", hubs, () => translateToFinnish(spoken, input.lang));
      translationStage = toStage("translation", run, home);
      if (!run.ok) {
        translationMissing = true;
      } else if (run.value === null) {
        translationMissing = true;
        translationStage = { ...translationStage, status: "degraded", message: "No Finnish rendering exists for this utterance in the synthetic phrase table." };
      } else {
        translation = run.value;
      }
    }

    let extractionStage: StageResult;
    if (transcript === null) {
      extractionStage = skipped("extraction", "Skipped: there is no transcript to extract from.");
    } else {
      const spoken = transcript;
      const run = await callStage("extraction", hubs, (mode) => extractCandidates(spoken, mode));
      if (run.ok) {
        ({ accepted, flagged } = validateCandidates({ candidates: run.value, transcript: spoken, turnIndex, existing: effectiveFacts(session) }));
        const detail = `${plural(accepted.length, "draft fact")} accepted${flagged.length ? `, ${flagged.length} flagged and not written` : ""}.`;
        extractionStage = toStage("extraction", run, home, detail);
        if (flagged.length && extractionStage.status === "ok") extractionStage = { ...extractionStage, status: "degraded" };
      } else {
        extractionStage = toStage("extraction", run, home);
        extractionFailed = true;
      }
    }

    const spokenLocation = accepted.find((fact) => fact.kind === "location");
    let geocoderStage: StageResult;
    if (!spokenLocation) {
      geocoderStage = skipped("geocoder", "No address in this utterance.");
    } else {
      const run = await callStage("geocoder", hubs, (mode) => geocode(spokenLocation.value, mode));
      geocoderStage = toStage("geocoder", run, home);
      if (!run.ok) {
        geocoderUnresolved = true;
      } else if (run.value === null) {
        geocoderUnresolved = true;
        geocoderStage = { ...geocoderStage, status: "degraded", message: "The address is not in the synthetic gazetteer." };
      } else {
        point = run.value;
      }
    }

    const adapter = await adapterRun;
    const ericaContext: EricaContext | null = adapter.ok ? adapter.value : null;
    const adapterStage = toStage("erica-adapter", adapter, home, adapter.ok && !ericaContext ? "ERICA holds no handset position for this call yet." : "");

    let location: LocationCheck | null = null;
    if (spokenLocation) {
      if (point && ericaContext) {
        const check = checkAgainstHandset(point, ericaContext);
        const measured = `The spoken address is ${Math.round(check.distanceMeters)} m from the handset position (accuracy \u00b1${check.toleranceMeters} m)`;
        location = {
          status: check.consistent ? "consistent" : "inconsistent",
          address: spokenLocation.value,
          distanceMeters: Math.round(check.distanceMeters),
          toleranceMeters: check.toleranceMeters,
          detail: check.consistent ? `${measured}: consistent.` : `${measured}: the two disagree.`
        };
        if (!check.consistent) {
          accepted = accepted.filter((fact) => fact !== spokenLocation);
          flagged = [...flagged, { ...spokenLocation, reason: "contradicts-handset-position", detail: location.detail }];
          geocoderStage = { ...geocoderStage, status: "degraded", message: "The resolved address disagrees with the handset position; flagged for the operator." };
        }
      } else {
        location = {
          status: "unverified", address: spokenLocation.value, distanceMeters: null, toleranceMeters: null,
          detail: point ? "ERICA handset position unavailable: the address could not be cross-checked." : "The address could not be resolved on the map."
        };
      }
    }

    const stages = [asrStage, translationStage, extractionStage, geocoderStage, adapterStage];
    const failedOverTo = stages.some((result) => result.failedOverFrom !== null) ? otherHub(home) : null;
    const aiAvailable = stages.some((result) => aiStages.includes(result.name) && (result.status === "ok" || result.status === "degraded"));
    const adapterFailed = !adapter.ok;

    const notices: Notice[] = [];
    if (asrFailed && adapterFailed) {
      notices.push({ id: "hub-or-wan-unavailable", tone: "bad", text: failureModeById("hub-or-wan-unavailable").operatorMessage });
    } else {
      if (asrFailed) notices.push({ id: "asr-unavailable", tone: "warn", text: failureModeById("asr-unavailable").operatorMessage });
      if (!language.azure.speechToText) {
        notices.push({
          id: "language-unsupported", tone: "warn",
          text: `${language.englishName} is not supported by speech recognition. Request a human interpreter; no transcript is fabricated.`
        });
      }
      if (translationMissing) notices.push({ id: "translation-unavailable", tone: "warn", text: failureModeById("translation-unavailable").operatorMessage });
      if (extractionFailed) {
        notices.push({ id: "output-unsupported", tone: "warn", text: "Draft facts unavailable. Record facts as usual; AI suggestions are never written automatically." });
      }
      if (flagged.length) notices.push({ id: "output-unsupported", tone: "warn", text: failureModeById("output-unsupported").operatorMessage });
      if (geocoderUnresolved) notices.push({ id: "geocoder-unavailable", tone: "warn", text: "Address could not be checked on the map. Confirm the location with the caller." });
      if (adapterFailed) notices.push({ id: "erica-adapter-unavailable", tone: "warn", text: failureModeById("erica-adapter-unavailable").operatorMessage });
      if (failedOverTo) notices.push({ id: "failover", tone: "info", text: `AI failed over from hub ${home} to hub ${failedOverTo}.` });
    }
    notices.sort((a, b) => severity[a.tone] - severity[b.tone]);

    const recordedAt = Date.now();
    sessions.update(input.callId, (current) => {
      if (transcript === null) return skipTurn(current);
      let next = appendTurn(current, { speaker, lang: input.lang, text: transcript, ...(translation ? { translation } : {}) }, recordedAt);
      for (const fact of accepted) {
        if (!current.facts.some((known) => known.kind === fact.kind && known.value === fact.value)) {
          next = addFact(next, { kind: fact.kind, value: fact.value, evidenceTurn: turnIndex }, recordedAt);
        }
      }
      return next;
    });

    return {
      callId: input.callId, turnIndex, centre: input.centre, speaker, lang: input.lang, homeHub: home, failedOverTo, aiAvailable,
      banner: notices[0]?.text ?? null, notices, stages, startedAt, completedAt: Date.now(), transcript, translation,
      facts: accepted, flagged, location, ericaContext, operationalPlane: { ...operationalPlaneUp }
    };
  };

  /** The last line of defence: whatever goes wrong inside the AI plane, the caller of processTurn gets an answer. */
  const containedFailure = (input: TurnRequest, startedAt: number, cause: unknown): TurnResult => {
    console.error("The AI plane contained an unexpected error; the operational plane is unaffected.", cause);
    const home = illustrativeHubAssignment[input.centre] ?? "A";
    const text = failureModeById("hub-or-wan-unavailable").operatorMessage;
    const failedStage = (name: DependencyName): StageResult => ({
      name, hub: home, status: "failed", latencyMs: 0, breakerState: null, attempts: 0, failedOverFrom: null, finishedAt: Date.now(),
      message: "Unexpected AI-plane error, contained."
    });
    return {
      callId: input.callId, turnIndex: sessions.get(input.callId)?.nextTurnIndex ?? 0, centre: input.centre, speaker: input.speaker ?? "caller",
      lang: input.lang, homeHub: home, failedOverTo: null, aiAvailable: false, banner: text,
      notices: [{ id: "hub-or-wan-unavailable", tone: "bad", text }], stages: dependencyNames.map(failedStage), startedAt, completedAt: Date.now(),
      transcript: null, translation: null, facts: [], flagged: [], location: null, ericaContext: null, operationalPlane: { ...operationalPlaneUp }
    };
  };

  /** Turns of one call are handled one at a time, so a call's session is never written concurrently. */
  const inFlight = new Map<string, Promise<unknown>>();

  const processTurn = (input: TurnRequest): Promise<TurnResult> => {
    const startedAt = Date.now();
    const previous = inFlight.get(input.callId) ?? Promise.resolve();
    const result = previous.then(() => executeTurn(input)).catch((cause: unknown) => containedFailure(input, startedAt, cause));
    inFlight.set(input.callId, result);
    void result.finally(() => {
      if (inFlight.get(input.callId) === result) inFlight.delete(input.callId);
    });
    return result;
  };

  const breakerView = (snapshot: CircuitSnapshot): BreakerView => ({
    state: snapshot.state,
    consecutiveFailures: snapshot.consecutiveFailures,
    openedAt: snapshot.openedAt ?? null,
    lastFailureAt: snapshot.lastFailureAt ?? null,
    lastSuccessAt: snapshot.lastSuccessAt ?? null,
    cooldownRemainingMs:
      snapshot.state === "open" && snapshot.openedAt
        ? Math.max(0, Date.parse(snapshot.openedAt) + options.breakerCooldownMs - Date.now())
        : null
  });

  const dependencyStates = (): DependencyState[] => {
    const byName = new Map(registry.snapshots().map((snapshot) => [snapshot.name, snapshot]));
    return hubIds.flatMap((hub) =>
      dependencyNames.map((dependency) => {
        const snapshot = byName.get(callerName(hub, dependency)) ?? callers[hub][dependency].snapshot();
        return { hub, dependency, mode: faults[hub][dependency], breaker: breakerView(snapshot) };
      })
    );
  };

  return {
    options: demoOptions,
    sessions,
    setMode: (dependency, hub, mode) => {
      const targets = dependency === "all" ? dependencyNames : [dependency];
      for (const target of targets) {
        if (!modesFor(target).includes(mode)) throw new RangeError(`Mode "${mode}" does not apply to ${target}.`);
      }
      for (const targetHub of hub === "both" ? hubIds : [hub]) {
        for (const target of targets) faults[targetHub][target] = mode;
      }
    },
    setWan: (next) => {
      wan = next;
    },
    setRouting: (route) => {
      routing = route;
    },
    reset: () => {
      for (const hub of hubIds) {
        for (const dependency of dependencyNames) {
          faults[hub][dependency] = "ok";
          callers[hub][dependency].reset();
        }
      }
      wan = "up";
    },
    snapshots: () => registry.snapshots(),
    state: () => ({
      synthetic: true,
      at: Date.now(),
      wan,
      routing,
      governance: routing === "disconnected" ? "manual" : wan === "up" ? "connected" : "cut",
      dependencies: dependencyStates(),
      options: demoOptions,
      assignment: { ...illustrativeHubAssignment },
      sessions: sessions.list().slice(0, 20).map(summariseSession),
      operationalPlane: { ...operationalPlaneUp }
    }),
    processTurn,
    correct: ({ callId, kind, value }) => {
      const at = Date.now();
      const session = sessions.update(callId, (current) => recordCorrection(current, { kind, to: value }, at));
      const correction = session?.corrections[session.corrections.length - 1];
      return session && correction
        ? { at, callId, kind, from: correction.from, to: correction.to, session: summariseSession(session), operationalPlane: { ...operationalPlaneUp } }
        : undefined;
    },
    transferCall: (callId, toCentre, request = {}) => {
      const before = sessions.get(callId);
      const transfer = sessions.transfer(callId, toCentre, request);
      if (!before || !transfer) return undefined;
      const { session, missingContext } = transfer.outcome;
      return {
        at: Date.now(),
        callId,
        from: { centre: before.centre, hub: before.ownerHub },
        to: { centre: session.centre, hub: session.ownerHub },
        crossHub: before.ownerHub !== session.ownerHub,
        replicationLagMs: transfer.replicationLagMs,
        replicationLost: transfer.replicationLost,
        before: transfer.before,
        carried: sessionCounts(session),
        missingContext,
        notice: missingContext.length ? failureModeById("session-transfer-failed").operatorMessage : null,
        session: summariseSession(session),
        operationalPlane: { ...operationalPlaneUp }
      };
    }
  };
};
