// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { createSpeechClient, loadSpeechConfig, SpeechHttpError } from "./azure.js";
import { encodeWav } from "./dsp/index.js";

const tone = (seconds: number, rate = 24_000) => encodeWav(new Float32Array(Math.round(seconds * rate)).fill(0.25), rate);
const credential = () => ({ getToken: vi.fn(async () => ({ token: "entra-token", expiresOnTimestamp: Date.now() + 3_600_000 })) });
const entra = { region: "swedencentral", endpoint: "https://speech.cognitiveservices.azure.com/" };

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the speech configuration", () => {
  it("uses Microsoft Entra with an endpoint, a key without one, and nothing when it is missing or switched off", () => {
    expect(loadSpeechConfig({ SPEECH_REGION: "swedencentral", SPEECH_ENDPOINT: "https://a.cognitiveservices.azure.com", SPEECH_KEY: "unused" }))
      .toEqual({ region: "swedencentral", endpoint: "https://a.cognitiveservices.azure.com/" });
    expect(loadSpeechConfig({ SPEECH_REGION: "northeurope", SPEECH_KEY: "key" })).toEqual({ region: "northeurope", key: "key" });
    expect(loadSpeechConfig({ SPEECH_REGION: "northeurope" })).toBeUndefined();
    expect(loadSpeechConfig({ SPEECH_ENDPOINT: "https://a.cognitiveservices.azure.com/" })).toBeUndefined();
    expect(loadSpeechConfig({ SPEECH_REGION: "northeurope", SPEECH_KEY: "key", VOICE_ENABLED: "false" })).toBeUndefined();
  });
});

describe("the speech client", () => {
  it("synthesises with a bearer token at the resource's endpoint and returns 24 kHz samples, whatever rate came back", async () => {
    const fetchMock = vi.fn(async () => new Response(new Uint8Array(tone(1, 16_000)), { status: 200 }));
    const source = credential();
    const client = createSpeechClient(entra, source, fetchMock);
    const pcm = await client.synthesize("<speak/>");
    expect(pcm.length).toBe(24_000);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://speech.cognitiveservices.azure.com/tts/cognitiveservices/v1");
    expect(init.headers).toMatchObject({ Authorization: "Bearer entra-token", "Content-Type": "application/ssml+xml", "X-Microsoft-OutputFormat": "riff-24khz-16bit-mono-pcm" });
    expect(init.body).toBe("<speak/>");
    await client.synthesize("<speak/>");
    expect(source.getToken).toHaveBeenCalledTimes(1);
    expect(source.getToken).toHaveBeenCalledWith("https://cognitiveservices.azure.com/.default");
  });

  it("uses the key and the regional address when there is no endpoint, and never sends a token", async () => {
    const fetchMock = vi.fn(async () => new Response(new Uint8Array(tone(0.5)), { status: 200 }));
    const source = credential();
    await createSpeechClient({ region: "northeurope", key: "local-key" }, source, fetchMock).synthesize("<speak/>");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://northeurope.tts.speech.microsoft.com/cognitiveservices/v1");
    expect(init.headers).toMatchObject({ "Ocp-Apim-Subscription-Key": "local-key" });
    expect(init.headers).not.toHaveProperty("Authorization");
    expect(source.getToken).not.toHaveBeenCalled();
  });

  it("reports the status the service refused with, without putting its answer in the error", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const client = createSpeechClient(entra, credential(), vi.fn(async () => new Response("The style is not supported for this voice", { status: 400 })));
    const failure = await client.synthesize("<speak/>").catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(SpeechHttpError);
    expect(failure).toMatchObject({ status: 400 });
    expect((failure as Error).message).not.toContain("style");
  });

  it("recognises with the MAI-Transcribe model and the locale it is told", async () => {
    const fetchMock = vi.fn(async () => Response.json({ combinedPhrases: [{ text: "Rintaani sattuu kovasti." }], phrases: [] }));
    const client = createSpeechClient(entra, credential(), fetchMock);
    const heard = await client.transcribe(tone(2, 16_000), "fi", "MAI-Transcribe-2.5");
    expect(heard).toEqual({ text: "Rintaani sattuu kovasti.", model: "MAI-Transcribe-2.5" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://speech.cognitiveservices.azure.com/speechtotext/transcriptions:transcribe?api-version=2025-10-15");
    const form = init.body as FormData;
    expect(JSON.parse(form.get("definition") as string)).toEqual({ locales: ["fi"], enhancedMode: { enabled: true, model: "MAI-Transcribe-2.5" } });
    expect((form.get("audio") as Blob).type).toBe("audio/wav");
  });

  it("falls back to the standard recogniser when the resource cannot run the model, and says which one answered", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("no such model", { status: 400 }))
      .mockResolvedValueOnce(Response.json({ phrases: [{ text: "Hej" }, { text: "då" }] }));
    const heard = await createSpeechClient(entra, credential(), fetchMock).transcribe(tone(1, 16_000), "sv", "MAI-Transcribe-2.5");
    expect(heard).toEqual({ text: "Hej då", model: "Azure AI Speech" });
    const standard = JSON.parse(((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body as FormData).get("definition") as string);
    expect(standard).toEqual({ locales: ["sv-SE"] });
  });

  it("does not fall back on a server error, which another recogniser would hit as well", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const fetchMock = vi.fn(async () => new Response("busy", { status: 503 }));
    await expect(createSpeechClient(entra, credential(), fetchMock).transcribe(tone(1, 16_000), "pl", "MAI-Transcribe-2.5")).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
