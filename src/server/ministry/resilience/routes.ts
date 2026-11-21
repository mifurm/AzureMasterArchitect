import type { Express, Response } from "express";
import { z } from "zod";
import { maxCorrectionLength, resilienceApiPaths, type ApiErrorBody, type ChaosAction } from "../../../shared/ministry/resilience/contract.js";
import { sovereignRouteIds } from "../../../shared/ministry/resilience/sovereignty.js";
import {
  centreIds, dependencyModes, dependencyNames, hubIds, langCodes, modesFor, revealKinds, speakers
} from "../../../shared/ministry/resilience/topology.js";
import { createAiPlane, type AiPlane } from "./pipeline.js";

const callIdSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/, "callId must be 1-64 characters: letters, digits, '-' or '_'.");
const centreSchema = z.enum(centreIds);

/** Longest utterance accepted. The API is synthetic-only: scripted text, no audio, no personal data. */
export const maxTurnTextLength = 500;
const maxReplicationLagMs = 3_600_000;

const turnSchema = z.strictObject({
  callId: callIdSchema,
  centre: centreSchema,
  text: z.string().trim().min(1).max(maxTurnTextLength),
  lang: z.enum(langCodes),
  speaker: z.enum(speakers).optional()
});

const transferSchema = z.strictObject({
  callId: callIdSchema,
  toCentre: centreSchema,
  replicationLagMs: z.number().min(0).max(maxReplicationLagMs).optional(),
  replicationLost: z.boolean().optional()
});

const correctionSchema = z.strictObject({
  callId: callIdSchema,
  kind: z.enum(revealKinds),
  value: z.string().trim().min(1).max(maxCorrectionLength)
});

const chaosBranches = {
  reset: z.strictObject({ reset: z.literal(true) }),
  wan: z.strictObject({ wan: z.enum(["up", "down"]) }),
  routing: z.strictObject({ routing: z.enum(sovereignRouteIds) }),
  mode: z
    .strictObject({
      dependency: z.enum([...dependencyNames, "all"]),
      hub: z.enum([...hubIds, "both"]),
      mode: z.enum(dependencyModes)
    })
    .refine(({ dependency, mode }) => (dependency === "all" ? mode !== "contradict" : modesFor(dependency).includes(mode)), {
      message: "The mode does not apply to this dependency.",
      path: ["mode"]
    })
} satisfies Record<string, z.ZodType<ChaosAction>>;

const chaosBranchFor = (body: unknown): z.ZodType<ChaosAction> => {
  if (body !== null && typeof body === "object") {
    if ("reset" in body) return chaosBranches.reset;
    if ("wan" in body) return chaosBranches.wan;
    if ("routing" in body) return chaosBranches.routing;
  }
  return chaosBranches.mode;
};

const sendError = (response: Response, status: number, error: string, details?: string[]): void => {
  const body: ApiErrorBody = details ? { error, details } : { error };
  response.status(status).set("Cache-Control", "no-store").json(body);
};

const sendInvalid = (response: Response, error: z.ZodError): void =>
  sendError(response, 400, "Invalid request.", error.issues.map((issue) => (issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message)));

/**
 * Registers the "Pull the plug" routes. Call it after the `/api` middleware and before the static-file fallback and
 * the error handler. Returns the AI plane so that the caller can inspect it or share it with other modules.
 *
 *   GET  /api/ministry/resilience/state     current faults, real circuit snapshots, sessions
 *   POST /api/ministry/resilience/chaos     {dependency, hub, mode} | {wan} | {routing} | {reset: true}
 *   POST /api/ministry/resilience/turn      {callId, centre, text, lang, speaker?}
 *   POST /api/ministry/resilience/transfer  {callId, toCentre, replicationLagMs?, replicationLost?}
 *   POST /api/ministry/resilience/correction {callId, kind, value}  an operator correction of a draft fact
 */
export const registerResilienceRoutes = (app: Express, aiPlane: AiPlane = createAiPlane()): AiPlane => {
  app.get(resilienceApiPaths.state, (_request, response) => {
    response.set("Cache-Control", "no-store").json(aiPlane.state());
  });

  app.post(resilienceApiPaths.chaos, (request, response) => {
    const parsed = chaosBranchFor(request.body).safeParse(request.body);
    if (!parsed.success) {
      sendInvalid(response, parsed.error);
      return;
    }
    const action = parsed.data;
    if ("reset" in action) aiPlane.reset();
    else if ("wan" in action) aiPlane.setWan(action.wan);
    else if ("routing" in action) aiPlane.setRouting(action.routing);
    else aiPlane.setMode(action.dependency, action.hub, action.mode);
    response.set("Cache-Control", "no-store").json(aiPlane.state());
  });

  app.post(resilienceApiPaths.turn, async (request, response) => {
    const parsed = turnSchema.safeParse(request.body);
    if (!parsed.success) {
      sendInvalid(response, parsed.error);
      return;
    }
    const turn = parsed.data;
    const existing = aiPlane.sessions.get(turn.callId);
    if (existing && existing.centre !== turn.centre) {
      sendError(response, 409, `Call ${turn.callId} is handled at ${existing.centre}. Transfer it before sending turns from ${turn.centre}.`);
      return;
    }
    if (aiPlane.sessions.isFull(turn.callId)) {
      sendError(response, 409, `Call ${turn.callId} reached the synthetic turn limit. Start a new call.`);
      return;
    }
    response.set("Cache-Control", "no-store").json(await aiPlane.processTurn(turn));
  });

  app.post(resilienceApiPaths.transfer, (request, response) => {
    const parsed = transferSchema.safeParse(request.body);
    if (!parsed.success) {
      sendInvalid(response, parsed.error);
      return;
    }
    const { callId, toCentre, replicationLagMs, replicationLost } = parsed.data;
    const session = aiPlane.sessions.get(callId);
    if (!session) {
      sendError(response, 404, `Unknown call ${callId}. Send at least one turn first.`);
      return;
    }
    if (session.centre === toCentre) {
      sendError(response, 409, `Call ${callId} is already at ${toCentre}.`);
      return;
    }
    const result = aiPlane.transferCall(callId, toCentre, { replicationLagMs, replicationLost });
    if (!result) {
      sendError(response, 404, `Unknown call ${callId}. Send at least one turn first.`);
      return;
    }
    response.set("Cache-Control", "no-store").json(result);
  });

  app.post(resilienceApiPaths.correction, (request, response) => {
    const parsed = correctionSchema.safeParse(request.body);
    if (!parsed.success) {
      sendInvalid(response, parsed.error);
      return;
    }
    const result = aiPlane.correct(parsed.data);
    if (!result) {
      sendError(response, 404, `Unknown call ${parsed.data.callId}. Send at least one turn first.`);
      return;
    }
    response.set("Cache-Control", "no-store").json(result);
  });

  return aiPlane;
};
