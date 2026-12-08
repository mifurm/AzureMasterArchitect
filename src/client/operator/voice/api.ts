import type { CallManifest, CallRecognition, VoiceChannel, VoiceQuality, VoiceStatus } from "../../../shared/voice/types";

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** How long a call may take to be rendered before the shift goes on without its voice. */
const renderWaitMs = 25_000;
const pollMs = 1_500;

/** The spoken calls, as the server renders them. Every failure is an answer of "no voice": a call without sound is still a call. */
export const voiceApi = {
  async status(): Promise<VoiceStatus | undefined> {
    try {
      const response = await fetch("/api/voice/status", { signal: AbortSignal.timeout(8_000) });
      return response.ok ? await response.json() as VoiceStatus : undefined;
    } catch {
      return undefined;
    }
  },

  /** Asks for the call until it is rendered. */
  async call(scenarioId: string, quality: VoiceQuality, channel: VoiceChannel): Promise<CallManifest | undefined> {
    const until = Date.now() + renderWaitMs;
    const url = `/api/voice/calls/${encodeURIComponent(scenarioId)}?quality=${quality}&channel=${channel}`;
    try {
      while (Date.now() < until) {
        const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
        if (response.status === 200) return await response.json() as CallManifest;
        if (response.status !== 202) return undefined;
        await sleep(pollMs);
      }
    } catch {
      return undefined;
    }
    return undefined;
  },

  async audio(url: string): Promise<Blob | undefined> {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
      return response.ok ? await response.blob() : undefined;
    } catch {
      return undefined;
    }
  },

  /** Waits for what the recogniser heard in the call, which is ready a little after the call is. */
  async recognition(url: string, attempts = 30): Promise<CallRecognition | undefined> {
    try {
      for (let attempt = 0; attempt < attempts; attempt += 1) {
        const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
        if (!response.ok) return undefined;
        const body = await response.json() as CallRecognition;
        if (body.state !== "pending") return body;
        await sleep(pollMs);
      }
    } catch {
      return undefined;
    }
    return undefined;
  }
};
