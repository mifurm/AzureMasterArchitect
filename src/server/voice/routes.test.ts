// @vitest-environment node
import express from "express";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import type { CallManifest, CallRecognition } from "../../shared/voice/types.js";
import { registerVoiceRoutes } from "./routes.js";
import type { PrepareResult, VoiceService } from "./service.js";

const renderId = "c".repeat(32);
const manifest: CallManifest = {
  scenarioId: "fi-chest-pain", quality: "realistic", channel: "voice", renderId, audioUrl: `/api/voice/audio/${renderId}.wav`,
  durationSec: 40, sampleRate: 24_000, environment: "Home", lines: [], cues: [],
  models: { speech: ["MAI-Voice-2.1"], transcription: "MAI-Transcribe-2.5" }, recognition: { state: "pending", url: `/api/voice/recognition/${renderId}` }
};
const recognition: CallRecognition = { renderId, state: "ready", model: "MAI-Transcribe-2.5", lines: [] };

const serve = (prepare: PrepareResult, available = true) => {
  const service: VoiceService = {
    status: () => ({ available, models: { speech: "MAI-Voice-2.1", transcription: "MAI-Transcribe-2.5" } }),
    prepare: vi.fn(() => prepare),
    audio: id => id === renderId ? Buffer.from("RIFF....WAVE") : undefined,
    recognition: id => id === renderId ? recognition : undefined,
    warm: vi.fn(),
    settled: async () => undefined
  };
  const app = express();
  registerVoiceRoutes(app, service);
  return { app, service };
};

describe("the spoken-call routes", () => {
  it("names a call by scenario, quality and channel, and answers 200 with the manifest when it is ready", async () => {
    const { app, service } = serve({ state: "ready", manifest });
    const response = await request(app).get("/api/voice/calls/fi-chest-pain?quality=poor&channel=ecall").expect(200);
    expect(response.body.renderId).toBe(renderId);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(service.prepare).toHaveBeenCalledWith("fi-chest-pain", "poor", "ecall");
    await request(app).get("/api/voice/calls/fi-chest-pain").expect(200);
    expect(service.prepare).toHaveBeenLastCalledWith("fi-chest-pain", "realistic", "voice");
  });

  it("answers 202 with a retry hint while the call is rendered, 404 for a call without a voice and 503 when speech is unavailable", async () => {
    const rendering = await request(serve({ state: "rendering" }).app).get("/api/voice/calls/fi-chest-pain").expect(202);
    expect(rendering.headers["retry-after"]).toBe("2");
    await request(serve({ state: "unknown" }).app).get("/api/voice/calls/en-non-urgent").expect(404);
    const down = await request(serve({ state: "unavailable", reason: "Azure AI Speech is not configured." }).app).get("/api/voice/calls/fi-chest-pain").expect(503);
    expect(down.body.error).toBe("Azure AI Speech is not configured.");
  });

  it("refuses anything but a scenario id, a known quality and a known channel, so no text of the client's can reach the speech service", async () => {
    const { app, service } = serve({ state: "rendering" });
    for (const path of [
      "/api/voice/calls/..%2Fsecret", "/api/voice/calls/FI-CHEST", "/api/voice/calls/fi-chest-pain?quality=loud", "/api/voice/calls/fi-chest-pain?channel=text",
      "/api/voice/calls/fi-chest-pain?text=say%20this", `/api/voice/calls/${"a".repeat(80)}`
    ]) {
      const status = (await request(app).get(path)).status;
      expect([400, 404], path).toContain(status);
    }
    expect(service.prepare).not.toHaveBeenCalled();
  });

  it("serves the audio of a render under an address that never changes, and nothing for an address it does not know", async () => {
    const { app } = serve({ state: "rendering" });
    const audio = await request(app).get(`/api/voice/audio/${renderId}.wav`).expect(200);
    expect(audio.headers["content-type"]).toBe("audio/wav");
    expect(audio.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
    expect(audio.headers["x-content-type-options"]).toBe("nosniff");
    await request(app).get(`/api/voice/audio/${"d".repeat(32)}.wav`).expect(404);
    await request(app).get("/api/voice/audio/whatever.wav").expect(404);
    await request(app).get(`/api/voice/audio/${renderId}.mp3`).expect(404);
  });

  it("has the shift's calls rendered when someone asks whether speech is available, and only if it is", async () => {
    const open = serve({ state: "rendering" });
    await request(open.app).get("/api/voice/status").expect(200);
    expect(open.service.warm).toHaveBeenCalledTimes(1);
    const closed = serve({ state: "rendering" }, false);
    await request(closed.app).get("/api/voice/status").expect(200);
    expect(closed.service.warm).not.toHaveBeenCalled();
  });

  it("reports whether speech is available and what the recogniser made of a render", async () => {
    const { app } = serve({ state: "rendering" });
    expect((await request(app).get("/api/voice/status").expect(200)).body).toMatchObject({ available: true, models: { transcription: "MAI-Transcribe-2.5" } });
    expect((await request(app).get(`/api/voice/recognition/${renderId}`).expect(200)).body.state).toBe("ready");
    await request(app).get(`/api/voice/recognition/${"e".repeat(32)}`).expect(404);
    await request(app).get("/api/voice/recognition/x").expect(404);
  });
});
