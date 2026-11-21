import type { LangCode } from "../core/languages.js";
import type { RevealKind } from "../core/scripts.js";
import type { FailureModeId } from "./failure-modes.js";
import type { SessionCounts } from "./session-continuity.js";
import type { SovereignRouteId } from "./sovereignty.js";
import type { CentreId, DependencyMode, DependencyName, HubId, OperationalPlane, Speaker } from "./topology.js";

/** Wire types shared by the resilience routes (server) and the "Pull the plug" lab (client). */

export const resilienceApiPaths = {
  state: "/api/ministry/resilience/state",
  chaos: "/api/ministry/resilience/chaos",
  turn: "/api/ministry/resilience/turn",
  transfer: "/api/ministry/resilience/transfer",
  correction: "/api/ministry/resilience/correction"
} as const;

export type CircuitState = "closed" | "open" | "half-open";

/** The real circuit-breaker snapshot plus the countdown derived from it. */
export interface BreakerView {
  state: CircuitState;
  consecutiveFailures: number;
  openedAt: string | null;
  lastFailureAt: string | null;
  lastSuccessAt: string | null;
  /** Milliseconds until the real layer lets a half-open probe through. Null unless the circuit is open. */
  cooldownRemainingMs: number | null;
}

export interface DependencyState {
  hub: HubId;
  dependency: DependencyName;
  /** The fault the presenter injected. The system itself only learns about it through failing calls. */
  mode: DependencyMode;
  breaker: BreakerView;
}

/** The demo-tuned options handed to the real resilience layer, shown in the UI as explicit assumptions. */
export interface DemoOptions {
  timeoutMs: number;
  retries: number;
  backoffMs: number;
  breakerThreshold: number;
  breakerCooldownMs: number;
  slowExtraMs: number;
  flakyFailureRate: number;
  defaultReplicationLagMs: number;
}

export interface SessionSummary extends SessionCounts {
  callId: string;
  centre: CentreId;
  ownerHub: HubId;
  replicatedUpTo: number;
  replicationLagMs: number;
  handoffs: number;
}

export interface ResilienceState {
  synthetic: true;
  /** Server clock, epoch milliseconds, at the moment the state was read. */
  at: number;
  wan: "up" | "down";
  routing: SovereignRouteId;
  /** Central governance link: "cut" while the WAN is down, "manual" on the route that has no link by design. */
  governance: "connected" | "cut" | "manual";
  dependencies: DependencyState[];
  options: DemoOptions;
  assignment: Record<CentreId, HubId>;
  sessions: SessionSummary[];
  operationalPlane: OperationalPlane;
}

export type ChaosAction =
  | { dependency: DependencyName | "all"; hub: HubId | "both"; mode: DependencyMode }
  | { wan: "up" | "down" }
  | { routing: SovereignRouteId }
  | { reset: true };

export interface TurnRequest {
  callId: string;
  centre: CentreId;
  text: string;
  lang: LangCode;
  speaker?: Speaker;
}

export type StageStatus = "ok" | "degraded" | "failed" | "skipped";

export interface StageResult {
  name: DependencyName;
  /** The hub that served the stage; the home hub when every hub failed; null when the stage did not run. */
  hub: HubId | null;
  status: StageStatus;
  latencyMs: number;
  /** State of the real circuit breaker of `hub` after the stage. */
  breakerState: CircuitState | null;
  /** Endpoint invocations including retries and failover. */
  attempts: number;
  failedOverFrom: HubId | null;
  finishedAt: number;
  message: string;
}

export type NoticeId = FailureModeId | "geocoder-unavailable" | "language-unsupported" | "failover";

export interface Notice {
  id: NoticeId;
  tone: "info" | "warn" | "bad";
  text: string;
}

export interface DraftFact {
  kind: RevealKind;
  value: string;
  /** The exact words of the call that support the fact. */
  evidence: string;
  turnIndex: number;
}

export interface FlaggedFact extends DraftFact {
  reason: "unsupported-evidence" | "contradicts-earlier-fact" | "contradicts-handset-position";
  detail: string;
}

export interface LocationCheck {
  status: "consistent" | "inconsistent" | "unverified";
  address: string | null;
  distanceMeters: number | null;
  toleranceMeters: number | null;
  detail: string;
}

export interface EricaContext {
  label: string;
  lat: number;
  lon: number;
  accuracyMeters: number;
}

export interface TurnResult {
  callId: string;
  turnIndex: number;
  centre: CentreId;
  speaker: Speaker;
  lang: LangCode;
  homeHub: HubId;
  /** Set when at least one stage was served by the other hub. */
  failedOverTo: HubId | null;
  /** True when at least one AI stage (not the ERICA read) produced output for this turn. */
  aiAvailable: boolean;
  /** Headline text for the operator; null when everything is nominal. */
  banner: string | null;
  notices: Notice[];
  stages: StageResult[];
  startedAt: number;
  completedAt: number;
  transcript: string | null;
  translation: string | null;
  facts: DraftFact[];
  flagged: FlaggedFact[];
  location: LocationCheck | null;
  ericaContext: EricaContext | null;
  operationalPlane: OperationalPlane;
}

export interface TransferRequest {
  callId: string;
  toCentre: CentreId;
  replicationLagMs?: number;
  /** Models complete loss of replication: nothing reaches the receiving hub. */
  replicationLost?: boolean;
}

export interface TransferResponse {
  at: number;
  callId: string;
  from: { centre: CentreId; hub: HubId };
  to: { centre: CentreId; hub: HubId };
  crossHub: boolean;
  replicationLagMs: number;
  replicationLost: boolean;
  before: SessionCounts;
  carried: SessionCounts;
  missingContext: string[];
  /** The failure-table message to show the receiving operator when context is missing. */
  notice: string | null;
  session: SessionSummary;
  operationalPlane: OperationalPlane;
}

export const maxCorrectionLength = 200;

/** A human decision: the operator replaces an AI draft fact. It outranks the AI from then on. */
export interface CorrectionRequest {
  callId: string;
  kind: RevealKind;
  value: string;
}

export interface CorrectionResponse {
  at: number;
  callId: string;
  kind: RevealKind;
  from: string | null;
  to: string;
  session: SessionSummary;
  operationalPlane: OperationalPlane;
}

export interface ApiErrorBody {
  error: string;
  details?: string[];
}
