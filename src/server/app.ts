import express from "express";
import { DefaultAzureCredential } from "@azure/identity";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import type {
  HealthResponse,
  SpeechTokenResponse
} from "../shared/types.js";
import { getScenario, scenarios } from "./data/scenarios.js";
import { executiveReport } from "./data/reporting.js";
import { evaluateScenarios } from "./domain/evaluation.js";
import type { SessionStore } from "./data/session-store.js";
import {
  SimulationError,
  addManualTranscript,
  advanceSession,
  approveDispatch,
  approveRecord,
  createSession,
  rejectDispatch,
  recordFallbackAction,
  setManualMode
} from "./domain/simulation.js";

const createSessionSchema = z.object({
  scenarioId: z.string().min(1)
});

const dispatchSchema = z.object({
  unitId: z.string().min(1),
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
  reason: z.string().min(1).max(500)
});

const manualSchema = z.object({
  enabled: z.boolean()
});

const manualTranscriptSchema = z.object({
  text: z.string().min(1).max(1000)
});

const fallbackActionSchema = z.object({
  action: z.enum(["request-repeat", "interpreter", "text-channel"])
});

export const createApp = (sessions: SessionStore) => {
  const speechCredential = new DefaultAzureCredential();
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "256kb" }));
  app.use("/api/sessions", (_request, response, next) => {
    response.set("Cache-Control", "no-store");
    next();
  });

  app.get("/api/health", async (_request, response) => {
    await sessions.ping();
    const body: HealthResponse = {
      status: "ok",
      service: "northstar-112-poc",
      version: "0.1.0",
      mode: "simulation",
      timestamp: new Date().toISOString()
    };
    response.json(body);
  });

  app.get("/api/scenarios", (_request, response) => {
    response.json(
      scenarios.map(({ steps, ...scenario }) => ({
        ...scenario,
        stepCount: steps.length
      }))
    );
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
      const accessToken = await speechCredential.getToken(
        "https://cognitiveservices.azure.com/.default"
      ).catch((error: unknown) => {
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

    const tokenResponse = await fetch(
      `https://${encodeURIComponent(speechRegion)}.api.cognitive.microsoft.com/sts/v1.0/issueToken`,
      {
        method: "POST",
        headers: {
          "Ocp-Apim-Subscription-Key": speechKey,
          "Content-Type": "application/x-www-form-urlencoded"
        },
        signal: AbortSignal.timeout(5000)
      }
    );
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

  app.get("/api/scenarios/:id", (request, response) => {
    const scenario = getScenario(request.params.id);
    if (!scenario) {
      response.status(404).json({ error: "Scenario not found." });
      return;
    }
    response.json(scenario);
  });

  app.post("/api/sessions", async (request, response) => {
    const { scenarioId } = createSessionSchema.parse(request.body);
    const scenario = getScenario(scenarioId);
    if (!scenario) {
      throw new SimulationError("Scenario not found.", 404);
    }
    response.status(201).json(await sessions.create(createSession(scenario)));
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

  app.post("/api/sessions/:id/fallback", async (request, response) => {
    const { action } = fallbackActionSchema.parse(request.body);
    response.json(await sessions.update(request.params.id, (session) =>
      recordFallbackAction(session, action)));
  });

  app.post("/api/sessions/:id/dispatch/approve", async (request, response) => {
    const { unitId, role } = dispatchSchema.parse(request.body);
    response.json(await sessions.update(request.params.id, (session) =>
      approveDispatch(session, role, unitId)));
  });

  app.post("/api/sessions/:id/dispatch/reject", async (request, response) => {
    const { reason } = rejectSchema.parse(request.body);
    response.json(await sessions.update(request.params.id, (session) =>
      rejectDispatch(session, reason)));
  });

  app.post("/api/sessions/:id/record/approve", async (request, response) => {
    response.json(await sessions.update(request.params.id, approveRecord));
  });

  app.delete("/api/sessions/:id", async (request, response) => {
    await sessions.delete(request.params.id);
    response.status(204).send();
  });

  app.get("/api/evaluation", (_request, response) => {
    response.json(evaluateScenarios(scenarios));
  });

  app.get("/api/reporting/executive", (_request, response) => {
    response.json(executiveReport);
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
      if (error instanceof z.ZodError) {
        response.status(400).json({
          error: "Invalid request.",
          details: error.issues.map((issue) => issue.message)
        });
        return;
      }
      if (error instanceof SimulationError) {
        response.status(error.statusCode).json({ error: error.message });
        return;
      }
      console.error(error);
      response.status(500).json({ error: "Unexpected server error." });
    }
  );

  return app;
};
