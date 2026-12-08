import express from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { DefaultAzureCredential } from "@azure/identity";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import type {
  DatabaseStartResult,
  DatabaseStatus,
  HealthResponse,
  SpeechTokenResponse
} from "../shared/types.js";
import { evaluationScenarios, getScenario, scenarios } from "./data/scenarios.js";
import { buildExecutiveReport } from "./data/reporting.js";
import { registerResilienceRoutes } from "./ministry/resilience/routes.js";
import { evaluateScenarios } from "./domain/evaluation.js";
import type { SessionStore } from "./data/session-store.js";
import { StoreUnavailableError, isTransientStoreError } from "./data/resilient-store.js";
import { DatabaseControlError, loadDatabaseControl, type DatabaseControl } from "./database-control.js";
import {
  SimulationError,
  addManualTranscript,
  addOperatorNote,
  advanceSession,
  approveDispatch,
  approveRecord,
  confirmFact,
  createSession,
  rejectDispatch,
  recordFallbackAction,
  reviewDispatchUpdates,
  setManualMode,
  updateRecord,
  verifyLocation
} from "./domain/simulation.js";
import { addShadowReview, beginLiveCall, closeLiveCall, ingestLiveTurn, reassessLiveCall, reportLiveFailure } from "./domain/live-call.js";
import { applyProtocolCatalog, loadProtocolCatalog } from "./domain/protocols.js";
import { createMapsService, loadFleetConfiguration } from "./maps.js";
import { loadFabricConfiguration } from "./fabric.js";
import { fleetForResources, verifiedDestination } from "../shared/fleet.js";
import { loadLocalFoundryConfig, reviewWithLocalFoundry } from "./local-foundry.js";
import { assertRoleAuthorized, issueDevToken, loadAuthConfig, requireAuth } from "./auth.js";
import { createResilienceRegistry } from "./resilience.js";
import { createSpeechClient, loadSpeechConfig } from "./voice/azure.js";
import { registerVoiceRoutes } from "./voice/routes.js";
import { createVoiceService, speechCallerDefaults, type VoiceService } from "./voice/service.js";
import { createBoundedQueue } from "./queue.js";
import { cached, createMemoryCache } from "./cache.js";
import {
  classifyIncident,
  createIncidentRegister,
  recordMilestone,
  updateIncidentStatus,
  type IncidentCategory,
  type IncidentSeverity,
  type MilestoneKey
} from "./domain/operational-incidents.js";

const createSessionSchema = z.object({
  scenarioId: z.string().min(1),
  mode: z.enum(["scenario", "live"]).default("scenario"),
  syntheticOnly: z.literal(true).optional(),
  assistanceMode: z.enum(["demonstration", "shadow"]).optional()
}).refine(input => input.mode !== "live" || input.syntheticOnly === true, {
  message: "Live microphone calls require explicit synthetic-only consent.",
  path: ["syntheticOnly"]
}).refine(input => input.mode === "live" || input.assistanceMode === undefined, {
  message: "An assistance mode can only be selected for a live synthetic capture.",
  path: ["assistanceMode"]
});

const dispatchSchema = z.object({
  unitId: z.string().min(1),
  overrideReason: z.string().trim().min(1).max(500).optional(),
  expectedAuditId: z.string().min(1).max(200).optional(),
  role: z.enum([
    "caller",
    "operator",
    "dispatcher",
    "supervisor",
    "quality",
    "hospital-clinician",
    "executive",
    "protocol-owner",
    "governance",
    "administrator",
    "language-specialist",
    "employee-representative"
  ])
});

const rejectSchema = z.object({
  reason: z.string().trim().min(1).max(500),
  role: dispatchSchema.shape.role,
  expectedAuditId: dispatchSchema.shape.expectedAuditId
});

const recordFields = z.object({
  classification: z.string().trim().min(1).max(500).optional(),
  summary: z.string().trim().min(1).max(4000).optional(),
  location: z.string().trim().min(1).max(500).optional(),
  caller: z.string().trim().min(1).max(500).optional(),
  people: z.string().trim().min(1).max(500).optional(),
  hazards: z.string().trim().min(1).max(500).optional(),
  response: z.string().trim().min(1).max(500).optional()
}).strict().refine(fields => Object.keys(fields).length > 0, "At least one edited field is required.");

const reviewSchema = z.object({
  role: dispatchSchema.shape.role,
  acknowledgedFields: z.array(z.string().min(1).max(200)).max(100),
  note: z.string().trim().max(2000),
  expectedRevision: z.number().int().min(0)
});

const liveTurnSchema = z.object({
  id: z.string().uuid(),
  original: z.string().min(1).max(2000).refine(value => value.trim().length > 0),
  translated: z.string().min(1).max(2000).optional(),
  translationLanguage: z.enum(["Finnish", "Swedish", "English", "Polish", "Russian", "Ukrainian", "Arabic", "Sámi", "Unsupported"]).optional(),
  language: z.enum(["Finnish", "Swedish", "English", "Polish", "Russian", "Ukrainian", "Arabic", "Sámi", "Unsupported"]),
  speaker: z.enum(["Caller", "Operator"]),
  confidence: z.number().min(0).max(1),
  atSeconds: z.number().min(0).max(86400),
  durationSeconds: z.number().min(0).max(86400).optional(),
  recordingId: z.string().uuid().optional(),
  translationStatus: z.enum(["translated", "not-required", "unavailable"])
}).strict();

const manualSchema = z.object({
  enabled: z.boolean()
});

const manualTranscriptSchema = z.object({
  text: z.string().min(1).max(2000)
});

const operatorNoteSchema = z.object({
  text: z.string().min(1).max(500)
});

const fallbackActionSchema = z.object({
  action: z.enum(["request-repeat", "interpreter", "text-channel"])
});

// PostgreSQL cannot store a NUL character or an unpaired UTF-16 surrogate, whether it sits in the JSON snapshot of a
// session (a spoken turn) or in a bound parameter (a session id in the path), so either one would fail the whole
// statement as a server error. Reject it at the boundary instead.
const UNSTORABLE_TEXT = /\u0000|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

const hasUnstorableText = (value: unknown, depth = 0): boolean => {
  if (typeof value === "string") return UNSTORABLE_TEXT.test(value);
  if (depth > 12 || value === null || typeof value !== "object") return false;
  return Object.entries(value).some(([key, child]) => UNSTORABLE_TEXT.test(key) || hasUnstorableText(child, depth + 1));
};

const hasUnstorablePath = (path: string): boolean => {
  try {
    return UNSTORABLE_TEXT.test(decodeURIComponent(path));
  } catch {
    return false; // a malformed percent-encoding is answered with a 400 by the router
  }
};

export interface AppOptions {
  /** Starts the environment's database server; by default the one DATABASE_SERVER_ID names, if any. */
  databaseControl?: DatabaseControl;
  /** Speaks the simulated calls; by default Azure AI Speech when SPEECH_REGION and SPEECH_ENDPOINT (or SPEECH_KEY) are set. */
  voice?: VoiceService;
}

export const createApp = (sessions: SessionStore, options: AppOptions = {}) => {
  if (process.env.POC_DATA_MODE && process.env.POC_DATA_MODE !== "synthetic-only") {
    throw new Error("This application only supports POC_DATA_MODE=synthetic-only. Operational use is not enabled.");
  }
  const protocols = loadProtocolCatalog();
  const azureCredential = new DefaultAzureCredential();
  const databaseControl = options.databaseControl ?? loadDatabaseControl(process.env, azureCredential);
  const fleetConfiguration = loadFleetConfiguration();
  const fabric = loadFabricConfiguration();
  const localFoundry = loadLocalFoundryConfig(process.env);
  const maps = createMapsService(fleetConfiguration.clientId);
  const budgetValue = process.env.TRANSCRIPT_PROCESSING_BUDGET_MS;
  const processingBudget = budgetValue === undefined ? undefined : Number(budgetValue);
  if (processingBudget !== undefined && (!Number.isFinite(processingBudget) || processingBudget <= 0)) {
    throw new Error("TRANSCRIPT_PROCESSING_BUDGET_MS must be a positive number when configured.");
  }
  const authConfig = loadAuthConfig(process.env);
  const resilience = createResilienceRegistry();
  const incidents = createIncidentRegister();
  const speechConfig = loadSpeechConfig(process.env);
  const voice = options.voice ?? createVoiceService({
    client: speechConfig ? createSpeechClient(speechConfig, azureCredential) : undefined,
    unavailableReason: process.env.VOICE_ENABLED === "false"
      ? "Spoken calls are switched off (VOICE_ENABLED=false)."
      : "Azure AI Speech is not configured. Set SPEECH_REGION and SPEECH_ENDPOINT, or SPEECH_KEY.",
    scenarioLines: id => getScenario(id)?.steps.flatMap(step => step.transcript.map(({ id: lineId, atSeconds, speaker, original, language }) =>
      ({ id: lineId, atSeconds, speaker, original, language }))),
    breakers: {
      synthesis: resilience.get("azure-voice", speechCallerDefaults),
      transcription: resilience.get("azure-transcribe", speechCallerDefaults)
    }
  });
  const liveTurnQueue = createBoundedQueue("live-turn", {
    concurrency: Number(process.env.LIVE_TURN_QUEUE_CONCURRENCY ?? 200),
    maxQueueLength: Number(process.env.LIVE_TURN_QUEUE_MAX_LENGTH ?? 2000)
  });
  const analyticsCacheTtlMs = Number(process.env.ANALYTICS_CACHE_TTL_MS ?? 0);
  if (!Number.isFinite(analyticsCacheTtlMs) || analyticsCacheTtlMs < 0) {
    throw new Error("ANALYTICS_CACHE_TTL_MS must be a non-negative number when configured.");
  }
  // Default (0) effectively disables caching, preserving today's real-time
  // executive-dashboard behavior. Set a positive value only when accepting
  // slightly stale activity data in exchange for reduced database load
  // under high per-instance request volume.
  const cachedAnalytics = cached(createMemoryCache(), "activity-analytics", analyticsCacheTtlMs, () => sessions.analytics());
  const rateLimitWindowMs = Number(process.env.RATE_LIMIT_WINDOW_MS ?? 60_000);
  const rateLimitMax = Number(process.env.RATE_LIMIT_MAX ?? 600);
  if (!Number.isFinite(rateLimitWindowMs) || rateLimitWindowMs <= 0) {
    throw new Error("RATE_LIMIT_WINDOW_MS must be a positive number when configured.");
  }
  if (!Number.isFinite(rateLimitMax) || rateLimitMax <= 0) {
    throw new Error("RATE_LIMIT_MAX must be a positive number when configured.");
  }
  const app = express();
  app.disable("x-powered-by");
  // One proxy, the Container Apps ingress, stands between a visitor and this process. Without this every visitor has the
  // ingress's address, and the rate limits (600 requests a minute, six database starts a minute) would be one bucket for everybody.
  app.set("trust proxy", 1);
  // The content security and cross-origin-embedder policies are left to the
  // operator: the client loads Azure Speech (WebSocket) and Azure Maps
  // (tiles, routing) directly from the browser, and a default-restrictive
  // policy here would silently break those features without a tuned
  // allow-list. See docs/resilience-scale-roadmap.md (observability/ops
  // maturity) for the remaining work to add one.
  app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
  // Liveness and readiness for the platform probes. It checks no dependency on purpose: a stopped or
  // restarting database must not get the replica restarted or pulled from rotation, because the showcase
  // and most views work without it. GET /api/health is the deep check that reports the database.
  app.get("/api/health/live", (_request, response) => {
    response.set("Cache-Control", "no-store").json({
      status: "ok",
      service: "northstar-112-poc",
      timestamp: new Date().toISOString()
    });
  });
  app.use(express.json({ limit: "256kb" }));
  app.use((request, response, next) => {
    if (hasUnstorablePath(request.path) || hasUnstorableText(request.query) || hasUnstorableText(request.body)) {
      response.status(400).json({ error: "Invalid request.", details: ["Text must not contain NUL characters or unpaired surrogates."] });
      return;
    }
    next();
  });
  app.use(
    "/api",
    rateLimit({
      windowMs: rateLimitWindowMs,
      limit: rateLimitMax,
      standardHeaders: true,
      legacyHeaders: false,
      // The spoken calls have a limit of their own, so they neither spend nor wait for the one that protects the operator's actions.
      skip: (request) => request.path === "/health" || request.path.startsWith("/voice/"),
      handler: (_request, response) => {
        response.status(429).json({ error: "Too many requests. Try again later." });
      }
    })
  );
  app.use("/api", requireAuth(authConfig));
  app.use("/api/sessions", (_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });

  // Whether saved calls can be stored. A known outage is a state to report; a failure nobody expected stays a 500 with a log line.
  const databaseReachable = async (): Promise<boolean> => {
    try {
      await sessions.ping();
      return true;
    } catch (error) {
      if (!(error instanceof StoreUnavailableError) && !isTransientStoreError(error)) throw error;
      return false;
    }
  };

  app.get("/api/health", async (_request, response) => {
    const databaseAvailable = await databaseReachable();
    const body: Omit<HealthResponse, "status"> & {
      status: HealthResponse["status"] | "degraded";
      database: { status: "ok" | "unavailable" };
      dependencies: ReturnType<typeof resilience.snapshots>;
      liveTurnQueue: { inFlight: number; waiting: number };
    } = {
      status: databaseAvailable ? "ok" : "degraded",
      service: "northstar-112-poc",
      version: "0.1.0",
      mode: "simulation",
      timestamp: new Date().toISOString(),
      database: { status: databaseAvailable ? "ok" : "unavailable" },
      dependencies: resilience.snapshots(),
      liveTurnQueue: { inFlight: liveTurnQueue.inFlight, waiting: liveTurnQueue.waiting }
    };
    response.status(databaseAvailable ? 200 : 503).json(body);
  });

  // The state of saved-call storage, and whether this application can start the server behind it. Always a 200: this is for
  // a person's screen, not a probe. Azure is asked only while the database is unreachable.
  app.get("/api/database", async (_request, response, next) => {
    try {
      const reachable = await databaseReachable();
      const control: DatabaseStatus["control"] = { configured: databaseControl !== undefined };
      if (databaseControl) {
        if (reachable) {
          control.state = "Ready";
        } else {
          try {
            control.state = await databaseControl.state();
          } catch (error) {
            control.problem = error instanceof DatabaseControlError && error.problem !== "busy" ? error.problem : "unreachable";
          }
        }
      }
      const body: DatabaseStatus = { database: { status: reachable ? "ok" : "unavailable" }, control };
      response.set("Cache-Control", "no-store").json(body);
    } catch (error) {
      next(error);
    }
  });

  // Starts the stopped server, and nothing else: there is no way to stop, restart or change it from here. The server is the one
  // DATABASE_SERVER_ID names, so nothing in a request chooses it. On a public demo anyone may press it, hence the tight limit.
  // Requests that could never start anything do not spend the limit: a page on another site cannot send JSON without a preflight,
  // which this server never answers, and an environment without a server has nothing to start.
  const startDatabaseChecks: express.RequestHandler = (request, response, next) => {
    if (!request.is("application/json")) {
      response.status(415).json({ error: "Send the request as application/json." });
      return;
    }
    if (!databaseControl) {
      response.status(501).json({ error: "This environment cannot start its database from the application." });
      return;
    }
    next();
  };
  const startDatabaseLimit = rateLimit({
    windowMs: 60_000,
    limit: 6,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_request, response) => {
      response.status(429).json({ error: "Too many requests to start the database. Try again in a minute." });
    }
  });
  app.post("/api/database/start", startDatabaseChecks, startDatabaseLimit, async (request, response, next) => {
    try {
      assertRoleAuthorized(request, "administrator");
      const state = await databaseControl!.start();
      console.info(`Database start requested${request.auth ? ` by ${request.auth.subject}` : ""}; the server is ${state}.`);
      const body: DatabaseStartResult = { state };
      response.status(state === "Ready" ? 200 : 202).set("Cache-Control", "no-store").json(body);
    } catch (error) {
      if (!(error instanceof DatabaseControlError)) {
        next(error);
        return;
      }
      const status = error.problem === "not-permitted" ? 403 : error.problem === "busy" ? 409 : 502;
      response.status(status).set("Cache-Control", "no-store").json({
        error: error.message,
        ...(error.problem === "busy" ? { state: error.state } : { problem: error.problem })
      });
    }
  });

  app.post("/api/auth/dev-token", async (request, response) => {
    const { subject, roles } = z.object({
      subject: z.string().trim().min(1).max(200),
      roles: z.array(z.string().trim().min(1).max(100)).min(1).max(20)
    }).parse(request.body);
    response.json({ token: await issueDevToken(subject, roles, authConfig) });
  });

  app.post("/api/incidents", (request, response) => {
    const body = z.object({
      category: z.enum(["security", "privacy", "ai-safety", "availability", "other"]),
      severity: z.enum(["low", "moderate", "significant", "critical"]),
      summary: z.string().trim().min(1).max(2000),
      reportedBy: z.string().trim().min(1).max(200),
      detectedAt: z.string().datetime().optional()
    }).parse(request.body);
    response.status(201).json(incidents.create(body as { category: IncidentCategory; severity: IncidentSeverity; summary: string; reportedBy: string; detectedAt?: string }));
  });

  app.get("/api/incidents", (_request, response) => {
    response.json(incidents.list());
  });

  app.get("/api/incidents/:id", (request, response) => {
    try {
      response.json(incidents.get(request.params.id));
    } catch {
      response.status(404).json({ error: "Operational incident not found." });
    }
  });

  app.post("/api/incidents/:id/milestones/:milestone", (request, response) => {
    const { actor, note, completedAt } = z.object({
      actor: z.string().trim().min(1).max(200),
      note: z.string().trim().min(1).max(2000),
      completedAt: z.string().datetime().optional()
    }).parse(request.body);
    const milestoneKey = z.enum(["earlyWarning", "notification", "finalReport"]).parse(request.params.milestone);
    try {
      response.json(incidents.recordMilestone(request.params.id, milestoneKey as MilestoneKey, actor, note, completedAt));
    } catch (error) {
      response.status(error instanceof Error && error.message.includes("not found") ? 404 : 409)
        .json({ error: error instanceof Error ? error.message : "Unable to record the milestone." });
    }
  });

  app.post("/api/incidents/:id/status", (request, response) => {
    const { status, actor, note } = z.object({
      status: z.enum(["open", "contained", "closed"]),
      actor: z.string().trim().min(1).max(200),
      note: z.string().trim().max(2000).default("")
    }).parse(request.body);
    try {
      response.json(incidents.updateStatus(request.params.id, status, actor, note));
    } catch {
      response.status(404).json({ error: "Operational incident not found." });
    }
  });

  app.get("/api/sessions/:id/audit/verify", async (request, response) => {
    response.set("Cache-Control", "no-store").json(await sessions.verifyIntegrity(request.params.id));
  });

  app.post("/api/sessions/:id/local-foundry-review", async (request, response) => {
    const session = await sessions.get(request.params.id);
    response.json(await resilience.get("local-foundry").run(() => reviewWithLocalFoundry(localFoundry, session)));
  });

  app.get("/api/scenarios", (_request, response) => {
    response.json(
      scenarios.map(({ steps, ...scenario }) => ({
        ...scenario,
        stepCount: steps.length
      }))
    );
  });

  app.get("/api/fleet/config", (_request, response) => {
    response.set("Cache-Control", "no-store").json(fleetConfiguration);
  });

  app.get("/api/analytics", async (_request, response) => {
    response.set("Cache-Control", "no-store").json({ fabric, activity: await cachedAnalytics() });
  });

  app.get("/api/maps/token", async (_request, response) => {
    response.set("Cache-Control", "no-store");
    const access = await resilience.get("azure-maps").run(() => maps.token());
    response.json({ token: access.token });
  });

  app.get("/api/sessions/:id/fleet/:unitId/route", async (request, response) => {
    const session = await sessions.get(request.params.id);
    if (session.assistanceMode === "shadow") throw new SimulationError("Synthetic shadow evaluation has no response routes.", 403);
    const vehicle = fleetForResources(session.resources).find(unit => unit.id === request.params.unitId);
    if (!vehicle) throw new SimulationError("Fleet vehicle not found.", 404);
    if (vehicle.status !== "available") throw new SimulationError("This vehicle is unavailable for a route preview.", 409);
    const destination = verifiedDestination(session.locations);
    if (!destination) throw new SimulationError("Route previews require exactly one verified incident location.", 409);
    response.json(await resilience.get("azure-maps").run(() => maps.route(vehicle.position, destination)));
  });

  app.get("/api/speech/token", async (_request, response) => {
    const speechKey = process.env.SPEECH_KEY;
    const speechRegion = process.env.SPEECH_REGION;
    const speechEndpoint = process.env.SPEECH_ENDPOINT;
    response.set("Cache-Control", "no-store");
    if (!speechRegion) {
      response.status(503).json({
        error: "Azure AI Speech is not configured. Set SPEECH_REGION and either SPEECH_ENDPOINT for Microsoft Entra authentication or SPEECH_KEY for key authentication."
      });
      return;
    }

    if (speechEndpoint) {
      const accessToken = await resilience.get("azure-speech").run(() =>
        azureCredential.getToken("https://cognitiveservices.azure.com/.default")
      ).catch((error: unknown) => {
        if (error instanceof SimulationError) throw error;
        console.error("Azure AI Speech Microsoft Entra authentication failed.", error);
        throw new SimulationError(
          "Azure AI Speech Microsoft Entra authentication failed. Check the server identity and its Cognitive Services Speech User role.",
          503
        );
      });
      const expiresInSeconds = Math.floor((accessToken.expiresOnTimestamp - Date.now()) / 1000) - 30;
      if (!accessToken.token || expiresInSeconds <= 0) {
        throw new SimulationError("Azure AI Speech returned an empty or expired Microsoft Entra token.", 502);
      }
      const body: SpeechTokenResponse = {
        token: accessToken.token,
        region: speechRegion,
        endpoint: speechEndpoint,
        expiresInSeconds
      };
      response.json(body);
      return;
    }

    if (!speechKey) {
      throw new SimulationError(
        "Azure AI Speech is not configured. Set SPEECH_ENDPOINT for Microsoft Entra authentication or SPEECH_KEY for key authentication.",
        503
      );
    }

    const tokenResponse = await resilience.get("azure-speech").run(() => fetch(
      `https://${encodeURIComponent(speechRegion)}.api.cognitive.microsoft.com/sts/v1.0/issueToken`,
      {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": speechKey,
          "Content-Type": "application/x-www-form-urlencoded"
        },
        signal: AbortSignal.timeout(5000)
      }
    ));
    if (!tokenResponse.ok) {
      throw new SimulationError(
        tokenResponse.status === 401 || tokenResponse.status === 403
          ? `Azure AI Speech token request failed with status ${tokenResponse.status}. Verify the key and region, or configure SPEECH_ENDPOINT and Microsoft Entra authentication if key authentication is disabled.`
          : `Azure AI Speech token request failed with status ${tokenResponse.status}.`,
        502
      );
    }

    const token = await tokenResponse.text();
    if (!token) {
      throw new SimulationError("Azure AI Speech returned an empty token.", 502);
    }
    const body: SpeechTokenResponse = {
      token,
      region: speechRegion,
      expiresInSeconds: 540
    };
    response.set("Cache-Control", "no-store").json(body);
  });

  registerVoiceRoutes(app, voice);

  app.get("/api/scenarios/:id", (request, response) => {
    const scenario = getScenario(request.params.id);
    if (!scenario) {
      response.status(404).json({ error: "Scenario not found." });
      return;
    }
    response.json(scenario);
  });

  app.post("/api/sessions", async (request, response) => {
    const { scenarioId, mode, assistanceMode } = createSessionSchema.parse(request.body);
    const scenario = getScenario(scenarioId);
    if (!scenario) {
      throw new SimulationError("Scenario not found.", 404);
    }
    response.status(201).json(await sessions.create(mode === "live" ? beginLiveCall(scenario, assistanceMode) : createSession(scenario)));
  });

  app.get("/api/sessions", async (request, response) => {
    const { limit, offset } = z.object({
      limit: z.coerce.number().int().min(1).max(100).default(50),
      offset: z.coerce.number().int().min(0).max(1_000_000).default(0)
    }).parse(request.query);
    response.json(await sessions.list(limit, offset));
  });

  app.get("/api/sessions/:id", async (request, response) => {
    response.json(await sessions.get(request.params.id));
  });

  app.get("/api/sessions/:id/export", async (request, response) => {
    const body = await sessions.export(request.params.id);
    response.attachment(`session-${body.session.id}.json`).json(body);
  });

  app.post("/api/sessions/:id/advance", async (request, response) => {
    response.json(await sessions.update(request.params.id, (session) => {
      const scenario = getScenario(session.scenarioId);
      if (!scenario) throw new SimulationError("Scenario definition not found.", 500);
      return advanceSession(session, scenario);
    }));
  });

  app.post("/api/sessions/:id/manual", async (request, response) => {
    const { enabled } = manualSchema.parse(request.body);
    response.json(await sessions.update(request.params.id, (session) =>
      setManualMode(session, enabled)));
  });

  app.post("/api/sessions/:id/transcript/manual", async (request, response) => {
    const { text } = manualTranscriptSchema.parse(request.body);
    response.json(await sessions.update(request.params.id, (session) =>
      addManualTranscript(session, text)));
  });

  app.post("/api/sessions/:id/transcript/note", async (request, response) => {
    const { text } = operatorNoteSchema.parse(request.body);
    response.json(await sessions.update(request.params.id, (session) =>
      addOperatorNote(session, text)));
  });

  app.post("/api/sessions/:id/fallback", async (request, response) => {
    const { action } = fallbackActionSchema.parse(request.body);
    response.json(await sessions.update(request.params.id, (session) =>
      recordFallbackAction(session, action)));
  });

  app.post("/api/sessions/:id/transcript/live", async (request, response) => {
    const input = liveTurnSchema.parse(request.body);
    if (input.recordingId) {
      const recordings = await sessions.listRecordings(request.params.id);
      if (!recordings.some(recording => recording.id === input.recordingId)) {
        throw new SimulationError("The recording does not belong to this call.", 404);
      }
    }
    response.json(await liveTurnQueue.run(() => sessions.update(request.params.id, session =>
      applyProtocolCatalog(ingestLiveTurn(session, input, processingBudget), protocols))));
  });

  app.post("/api/sessions/:id/live/close", async (request, response) => {
    const recordings = await sessions.listRecordings(request.params.id);
    response.json(await sessions.update(request.params.id, session => closeLiveCall(
      recordings.some(recording => recording.status === "active") && !session.callClosed
        ? reportLiveFailure(session, "The call has an incomplete synthetic recording. Missing audio is not recovered or treated as complete.")
        : session
    )));
  });

  app.post("/api/sessions/:id/live/failure", async (request, response) => {
    const { reason } = z.object({ reason: z.string().trim().min(1).max(1000) }).parse(request.body);
    response.json(await sessions.update(request.params.id, session => reportLiveFailure(session, reason)));
  });

  app.post("/api/sessions/:id/live/reassess", async (request, response) => {
    const { role, note } = z.object({
      role: dispatchSchema.shape.role, note: z.string().trim().min(1).max(2000)
    }).parse(request.body);
    assertRoleAuthorized(request, role);
    response.json(await sessions.update(request.params.id, session => reassessLiveCall(session, role, note)));
  });

  app.post("/api/sessions/:id/shadow/reviews", async (request, response) => {
    const { role, ...review } = z.object({
      id: z.string().uuid(),
      referenceId: z.string().trim().min(1).max(200),
      referenceLanguage: z.enum(["Finnish", "Swedish", "English", "Polish", "Russian", "Ukrainian", "Arabic", "Sámi", "Unsupported"]),
      sourceLineId: z.string().min(1).max(200).optional(),
      area: z.enum(["transcript", "translation", "facts", "draft"]),
      finding: z.string().trim().min(1).max(200),
      outcome: z.enum(["match", "omitted", "meaning-changed", "uncertain"]),
      note: z.string().trim().min(1).max(2000),
      supersedesId: z.string().uuid().optional(),
      role: z.enum(["operator", "dispatcher", "supervisor", "quality", "language-specialist"])
    }).strict().parse(request.body);
    assertRoleAuthorized(request, role);
    response.json(await sessions.update(request.params.id, session => addShadowReview(session, role, review)));
  });

  app.post("/api/sessions/:id/latency", async (request, response) => {
    const { id, durationMs } = z.object({
      id: z.string().uuid(), durationMs: z.number().min(0).max(3_600_000)
    }).parse(request.body);
    response.json(await sessions.update(request.params.id, session => {
      if ((session.latency ?? []).some(sample => sample.id === id && sample.stage === "transcript-roundtrip")) return session;
      return {
        ...session,
        latency: [...(session.latency ?? []), {
          id, stage: "transcript-roundtrip" as const, durationMs,
          timestamp: new Date().toISOString(), exceeded: false
        }].slice(-1000)
      };
    }));
  });

  app.post("/api/sessions/:id/facts/:key/confirm", async (request, response) => {
    const { value, role, ...review } = z.object({
      value: z.string().trim().min(1).max(1000), role: dispatchSchema.shape.role,
      assertion: z.enum(["present", "absent"]).optional(),
      expectedSourceLineId: z.string().min(1).max(200).optional()
    }).parse(request.body);
    assertRoleAuthorized(request, role);
    response.json(await sessions.update(request.params.id, session =>
      applyProtocolCatalog(confirmFact(session, request.params.key, value, role, review), protocols)));
  });

  app.post("/api/sessions/:id/location/verify", async (request, response) => {
    const { candidateId, role } = z.object({
      candidateId: z.string().min(1).max(200), role: dispatchSchema.shape.role
    }).parse(request.body);
    assertRoleAuthorized(request, role);
    response.json(await sessions.update(request.params.id, session => verifyLocation(session, candidateId, role)));
  });

  app.patch("/api/sessions/:id/record", async (request, response) => {
    const { changes, role, expectedRevision } = z.object({
      changes: recordFields, role: dispatchSchema.shape.role,
      expectedRevision: z.number().int().min(0)
    }).parse(request.body);
    assertRoleAuthorized(request, role);
    response.json(await sessions.update(request.params.id, session => {
      if ((session.record?.revision ?? 0) !== expectedRevision) throw new SimulationError("The draft changed. Review the latest revision before saving.", 409);
      return updateRecord(session, changes, role);
    }));
  });

  app.post("/api/sessions/:id/dispatch/approve", async (request, response) => {
    const { unitId, role, overrideReason, expectedAuditId } = dispatchSchema.parse(request.body);
    assertRoleAuthorized(request, role);
    response.json(await sessions.update(request.params.id, (session) =>
      approveDispatch(session, role, unitId, overrideReason, expectedAuditId)));
  });

  app.post("/api/sessions/:id/dispatch/reject", async (request, response) => {
    const { reason, role, expectedAuditId } = rejectSchema.parse(request.body);
    assertRoleAuthorized(request, role);
    response.json(await sessions.update(request.params.id, (session) =>
      rejectDispatch(session, reason, role, expectedAuditId)));
  });

  app.post("/api/sessions/:id/dispatch/review-updates", async (request, response) => {
    const { role, note, expectedSourceLineId } = z.object({
      role: dispatchSchema.shape.role,
      note: z.string().trim().min(1).max(2000),
      expectedSourceLineId: z.string().min(1).max(200)
    }).parse(request.body);
    assertRoleAuthorized(request, role);
    response.json(await sessions.update(request.params.id, session =>
      reviewDispatchUpdates(session, role, note, expectedSourceLineId)));
  });

  app.post("/api/sessions/:id/record/approve", async (request, response) => {
    const review = reviewSchema.parse(request.body);
    assertRoleAuthorized(request, review.role);
    response.json(await sessions.update(request.params.id, session => {
      if ((session.record?.revision ?? 0) !== review.expectedRevision) throw new SimulationError("The draft changed. Review the latest revision before approval.", 409);
      return approveRecord(session, review);
    }));
  });

  app.get("/api/sessions/:id/recordings", async (request, response) => {
    response.json(await sessions.listRecordings(request.params.id));
  });

  app.post("/api/sessions/:id/recordings", async (request, response) => {
    const { contentType } = z.object({
      contentType: z.string().min(1).max(100), syntheticOnly: z.literal(true)
    }).parse(request.body);
    if (process.env.ENABLE_SYNTHETIC_RECORDING !== "true") {
      throw new SimulationError("Synthetic recording is disabled. Configure ENABLE_SYNTHETIC_RECORDING=true only in an approved synthetic demo environment.", 503);
    }
    response.status(201).json(await sessions.createRecording(request.params.id, contentType));
  });

  app.put("/api/sessions/:id/recordings/:recordingId/chunks/:sequence",
    express.raw({ type: "application/octet-stream", limit: "1mb" }),
    async (request, response) => {
      if (!Buffer.isBuffer(request.body)) throw new SimulationError("An audio byte chunk is required.");
      const sequence = z.coerce.number().int().min(0).max(999).parse(request.params.sequence);
      response.json(await sessions.appendRecording(request.params.id, request.params.recordingId, sequence, request.body));
    });

  app.post("/api/sessions/:id/recordings/:recordingId/complete", async (request, response) => {
    response.json(await sessions.completeRecording(request.params.id, request.params.recordingId));
  });

  app.get("/api/sessions/:id/recordings/:recordingId/audio", async (request, response) => {
    const recording = await sessions.readRecording(request.params.id, request.params.recordingId);
    response.set("Content-Type", recording.summary.contentType)
      .set("X-Content-Type-Options", "nosniff")
      .send(Buffer.from(recording.data));
  });

  app.delete("/api/sessions/:id", async (request, response) => {
    await sessions.delete(request.params.id);
    response.status(204).send();
  });

  registerResilienceRoutes(app);

  app.get("/api/evaluation", (_request, response) => {
    response.json(evaluateScenarios(evaluationScenarios));
  });

  app.get("/api/reporting/executive", (_request, response) => {
    response.json(buildExecutiveReport(evaluateScenarios(evaluationScenarios)));
  });

  const moduleDirectory = path.dirname(fileURLToPath(import.meta.url));
  const clientDirectory = path.resolve(moduleDirectory, "../../client");
  app.use(express.static(clientDirectory));
  app.use((request, response, next) => {
    if (request.method === "GET" && !request.path.startsWith("/api/")) {
      response.sendFile(path.join(clientDirectory, "index.html"));
      return;
    }
    next();
  });

  app.use(
    (
      error: unknown,
      _request: express.Request,
      response: express.Response,
      _next: express.NextFunction
    ) => {
      if (error && typeof error === "object" && "type" in error &&
          error.type === "entity.too.large" && "status" in error && error.status === 413) {
        response.status(413).json({ error: "The request body exceeds the allowed size." });
        return;
      }
      // Malformed JSON, a null body or a bad percent-encoding in the path: the client's mistake, not a server error.
      if (error && typeof error === "object" && "status" in error && typeof error.status === "number" &&
          error.status >= 400 && error.status < 500) {
        response.status(error.status).json({ error: "The request could not be read." });
        return;
      }
      if (error instanceof z.ZodError) {
        response.status(400).json({
          error: "Invalid request.",
          details: error.issues.map((issue) => issue.message)
        });
        return;
      }
      if (error instanceof SimulationError) {
        if (error instanceof StoreUnavailableError) response.set("Retry-After", String(error.retryAfterSeconds));
        response.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error(error);
      response.status(500).json({ error: "Unexpected server error." });
    }
  );

  return app;
};
