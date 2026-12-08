import { createHash } from "node:crypto";
import { decodeWav, resampleTo, SAMPLE_RATE } from "./dsp/index.js";

export class SpeechHttpError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = "SpeechHttpError";
  }
}

export interface SpeechConfig {
  /** `https://<resource>.cognitiveservices.azure.com/`: Microsoft Entra authentication, no key. */
  endpoint?: string;
  region: string;
  key?: string;
}

/** Microsoft Entra authentication when the resource has an endpoint (as the deployment does), a key for a local one. */
export const loadSpeechConfig = (env: NodeJS.ProcessEnv): SpeechConfig | undefined => {
  if (env.VOICE_ENABLED === "false") return undefined;
  const region = env.SPEECH_REGION?.trim();
  if (!region) return undefined;
  const endpoint = env.SPEECH_ENDPOINT?.trim();
  if (endpoint) return { region, endpoint: endpoint.endsWith("/") ? endpoint : `${endpoint}/` };
  const key = env.SPEECH_KEY?.trim();
  return key ? { region, key } : undefined;
};

export interface TokenSource {
  getToken(scope: string): Promise<{ token: string; expiresOnTimestamp: number } | null>;
}

export interface SpeechClient {
  /** 24 kHz mono PCM of the SSML. */
  synthesize(ssml: string): Promise<Float32Array>;
  transcribe(wav: Buffer, locale: string, model: string): Promise<{ text: string; model: string }>;
}

const apiVersion = "2025-10-15";
const standardLocales: Record<string, string> = { en: "en-US", fi: "fi-FI", sv: "sv-SE", pl: "pl-PL", uk: "uk-UA", ru: "ru-RU" };

const refuse = async (response: Response, what: string): Promise<never> => {
  const detail = (await response.text().catch(() => "")).slice(0, 200);
  console.error(`${what} answered ${response.status}${detail ? `: ${detail}` : ""}`);
  throw new SpeechHttpError(response.status, `${what} answered ${response.status}.`);
};

const phrasesOf = (body: unknown): string => {
  const parsed = body as { combinedPhrases?: { text?: string }[]; phrases?: { text?: string }[] } | null;
  const combined = parsed?.combinedPhrases?.map(phrase => phrase.text ?? "").join(" ").trim();
  if (combined) return combined;
  return parsed?.phrases?.map(phrase => phrase.text ?? "").join(" ").trim() ?? "";
};

export const createSpeechClient = (config: SpeechConfig, credential: TokenSource, fetchImpl: typeof fetch = fetch): SpeechClient => {
  let cached: { token: string; expiresAt: number } | undefined;
  const authorise = async (): Promise<Record<string, string>> => {
    if (config.endpoint) {
      if (!cached || cached.expiresAt - Date.now() < 120_000) {
        const access = await credential.getToken("https://cognitiveservices.azure.com/.default");
        if (!access?.token) throw new Error("Microsoft Entra returned no token for Azure AI Speech.");
        cached = { token: access.token, expiresAt: access.expiresOnTimestamp };
      }
      return { Authorization: `Bearer ${cached.token}` };
    }
    return { "Ocp-Apim-Subscription-Key": config.key ?? "" };
  };
  const speechUrl = config.endpoint ? new URL("tts/cognitiveservices/v1", config.endpoint).href
    : `https://${config.region}.tts.speech.microsoft.com/cognitiveservices/v1`;
  const transcribeUrl = `${config.endpoint
    ? new URL("speechtotext/transcriptions:transcribe", config.endpoint).href
    : `https://${config.region}.api.cognitive.microsoft.com/speechtotext/transcriptions:transcribe`}?api-version=${apiVersion}`;

  const transcribeOnce = async (wav: Buffer, definition: unknown): Promise<string> => {
    const form = new FormData();
    form.append("audio", new Blob([new Uint8Array(wav)], { type: "audio/wav" }), "line.wav");
    form.append("definition", JSON.stringify(definition));
    const response = await fetchImpl(transcribeUrl, { method: "POST", headers: await authorise(), body: form, signal: AbortSignal.timeout(30_000) });
    if (!response.ok) return refuse(response, "Azure AI Speech transcription");
    return phrasesOf(await response.json());
  };

  return {
    async synthesize(ssml) {
      const response = await fetchImpl(speechUrl, {
        method: "POST",
        headers: {
          ...await authorise(),
          "Content-Type": "application/ssml+xml",
          "X-Microsoft-OutputFormat": "riff-24khz-16bit-mono-pcm",
          "User-Agent": "northstar-112-voice"
        },
        body: ssml,
        signal: AbortSignal.timeout(20_000)
      });
      if (!response.ok) return refuse(response, "Azure AI Speech synthesis");
      const { pcm, sampleRate } = decodeWav(Buffer.from(await response.arrayBuffer()));
      return sampleRate === SAMPLE_RATE ? pcm : resampleTo(pcm, sampleRate, SAMPLE_RATE);
    },

    async transcribe(wav, locale, model) {
      try {
        return { text: await transcribeOnce(wav, { locales: [locale], enhancedMode: { enabled: true, model } }), model };
      } catch (error) {
        // A model the resource cannot run falls back to the standard recogniser, and the answer says which one spoke.
        if (!(error instanceof SpeechHttpError) || ![400, 404, 422].includes(error.status)) throw error;
        return { text: await transcribeOnce(wav, { locales: [standardLocales[locale] ?? locale] }), model: "Azure AI Speech" };
      }
    }
  };
};

export const hashOf = (...parts: (string | Buffer)[]): string => {
  const hash = createHash("sha256");
  for (const part of parts) hash.update(part).update("\u0000");
  return hash.digest("hex");
};
