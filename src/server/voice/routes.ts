import express from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { voiceQualities, type VoiceChannel, type VoiceQuality } from "../../shared/voice/types.js";
import type { VoiceService } from "./service.js";

const scenarioId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/);
const renderId = z.string().regex(/^[a-f0-9]{32}$/);
const callQuery = z.object({
  quality: z.enum(voiceQualities as [VoiceQuality, ...VoiceQuality[]]).default("realistic"),
  channel: z.enum(["voice", "ecall"] satisfies VoiceChannel[]).default("voice")
}).strict();

/**
 * The spoken calls. Nothing here takes text from the caller of the API: a call is named by a scenario the server already has,
 * so these routes cannot be used to make the speech service say or recognise something of the client's choosing.
 */
export const registerVoiceRoutes = (app: express.Express, voice: VoiceService): void => {
  app.use("/api/voice", rateLimit({
    windowMs: 60_000,
    limit: 240,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (_request, response) => { response.status(429).json({ error: "Too many requests. Try again later." }); }
  }));

  app.get("/api/voice/status", (_request, response) => {
    const status = voice.status();
    // Whoever asks is about to want calls: the first ask has the shift's calls rendered while the screen loads.
    if (status.available) voice.warm();
    response.set("Cache-Control", "no-store").json(status);
  });

  app.get("/api/voice/calls/:scenarioId", (request, response) => {
    response.set("Cache-Control", "no-store");
    const id = scenarioId.safeParse(request.params.scenarioId);
    const query = callQuery.safeParse(request.query);
    if (!id.success || !query.success) {
      response.status(400).json({ error: "Invalid request." });
      return;
    }
    const result = voice.prepare(id.data, query.data.quality, query.data.channel);
    switch (result.state) {
      case "ready": response.json(result.manifest); return;
      case "rendering": response.status(202).set("Retry-After", "2").json({ state: "rendering", retryAfterSec: 2 }); return;
      case "unknown": response.status(404).json({ error: "This call has no voice." }); return;
      case "unavailable": response.status(503).set("Retry-After", "30").json({ error: result.reason }); return;
    }
  });

  app.get("/api/voice/audio/:file", (request, response) => {
    const id = renderId.safeParse(/^([a-f0-9]{32})\.wav$/.exec(request.params.file)?.[1]);
    const wav = id.success ? voice.audio(id.data) : undefined;
    if (!wav) {
      response.status(404).json({ error: "This audio is not available. Ask for the call again." });
      return;
    }
    // The address holds a hash of the audio, so what it serves never changes.
    response.set({
      "Content-Type": "audio/wav",
      "Content-Length": String(wav.length),
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff"
    }).send(wav);
  });

  app.get("/api/voice/recognition/:renderId", (request, response) => {
    response.set("Cache-Control", "no-store");
    const id = renderId.safeParse(request.params.renderId);
    const recognition = id.success ? voice.recognition(id.data) : undefined;
    if (!recognition) {
      response.status(404).json({ error: "This call is not available. Ask for the call again." });
      return;
    }
    response.json(recognition);
  });
};
