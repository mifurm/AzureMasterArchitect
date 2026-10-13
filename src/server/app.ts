import express from "express";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { z } from "zod";
import type {
  HealthResponse,
  SimulationSession,
  SpeechTokenResponse
} from "../shared/types.js";
import { getScenario, scenarios } from "./data/scenarios.js";
import { executiveReport } from "./data/reporting.js";
import { evaluateScenarios } from "./domain/evaluation.js";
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

const sessions = new Map<string, SimulationSession>();

const getSessionOrThrow = (id: string): SimulationSession => {
  const session = sessions.get(id);
  if (!session) {
    throw new SimulationError("Simulation session not found.", 404);
  }
  return session;
};

const saveSession = (session: SimulationSession): SimulationSession => {
  sessions.set(session.id, session);
  return session;
};

export const createApp = () => {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "256kb" }));

  app.get("/api/health", (_request, response) => {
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
    if (!speechKey || !speechRegion) {
      response.status(503).json({
        error: "Azure AI Speech is not configured. Set SPEECH_KEY and SPEECH_REGION."
      });
      return;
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
        `Azure AI Speech token request failed with status ${tokenResponse.status}.`,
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

  app.post("/api/sessions", (request, response) => {
    const { scenarioId } = createSessionSchema.parse(request.body);
    const scenario = getScenario(scenarioId);
    if (!scenario) {
      throw new SimulationError("Scenario not found.", 404);
    }
    response.status(201).json(saveSession(createSession(scenario)));
  });

  app.get("/api/sessions/:id", (request, response) => {
    response.json(getSessionOrThrow(request.params.id));
  });

  app.post("/api/sessions/:id/advance", (request, response) => {
    const session = getSessionOrThrow(request.params.id);
    const scenario = getScenario(session.scenarioId);
    if (!scenario) {
      throw new SimulationError("Scenario definition not found.", 500);
    }
    response.json(saveSession(advanceSession(session, scenario)));
  });

  app.post("/api/sessions/:id/manual", (request, response) => {
    const session = getSessionOrThrow(request.params.id);
    const { enabled } = manualSchema.parse(request.body);
    response.json(saveSession(setManualMode(session, enabled)));
  });

  app.post("/api/sessions/:id/transcript/manual", (request, response) => {
    const session = getSessionOrThrow(request.params.id);
    const { text } = manualTranscriptSchema.parse(request.body);
    response.json(saveSession(addManualTranscript(session, text)));
  });

  app.post("/api/sessions/:id/fallback", (request, response) => {
    const session = getSessionOrThrow(request.params.id);
    const { action } = fallbackActionSchema.parse(request.body);
    response.json(saveSession(recordFallbackAction(session, action)));
  });

  app.post("/api/sessions/:id/dispatch/approve", (request, response) => {
    const session = getSessionOrThrow(request.params.id);
    const { unitId, role } = dispatchSchema.parse(request.body);
    response.json(saveSession(approveDispatch(session, role, unitId)));
  });

  app.post("/api/sessions/:id/dispatch/reject", (request, response) => {
    const session = getSessionOrThrow(request.params.id);
    const { reason } = rejectSchema.parse(request.body);
    response.json(saveSession(rejectDispatch(session, reason)));
  });

  app.post("/api/sessions/:id/record/approve", (request, response) => {
    const session = getSessionOrThrow(request.params.id);
    response.json(saveSession(approveRecord(session)));
  });

  app.delete("/api/sessions/:id", (request, response) => {
    if (!sessions.delete(request.params.id)) {
      throw new SimulationError("Simulation session not found.", 404);
    }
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

export const clearSessionsForTest = () => sessions.clear();
