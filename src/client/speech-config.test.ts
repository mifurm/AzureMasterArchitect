import { afterEach, describe, expect, it, vi } from "vitest";
import * as sdk from "microsoft-cognitiveservices-speech-sdk";
import { TranslationConnectionFactory } from "microsoft-cognitiveservices-speech-sdk/distrib/lib/src/common.speech/TranslationConnectionFactory.js";
import { RecognizerConfig } from "microsoft-cognitiveservices-speech-sdk/distrib/lib/src/common.speech/RecognizerConfig.js";
import { Context, OS, SpeechServiceConfig } from "microsoft-cognitiveservices-speech-sdk/distrib/lib/src/common.speech/SpeechServiceConfig.js";
import { AuthInfo } from "microsoft-cognitiveservices-speech-sdk/distrib/lib/src/common.speech/IAuthentication.js";
import { SpeechTranslationConfigImpl } from "microsoft-cognitiveservices-speech-sdk/distrib/lib/src/sdk/SpeechTranslationConfig.js";
import { api } from "./api";
import { createSpeechConfig } from "./speech-config";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe("shared speech credential lifecycle", () => {
  it("passes raw Entra credentials and refreshes near expiry, including the translation endpoint", async () => {
    vi.useFakeTimers();
    vi.spyOn(api, "speechToken")
      .mockResolvedValueOnce({ token: "raw-entra", region: "swedencentral", endpoint: "https://speech.example.com/", expiresInSeconds: 120 })
      .mockResolvedValueOnce({ token: "refreshed-entra", region: "swedencentral", endpoint: "https://speech.example.com/", expiresInSeconds: 120 });
    const factory = vi.spyOn(sdk.SpeechTranslationConfig, "fromEndpoint");
    const auth = await createSpeechConfig(sdk, "sv-SE", "fi");
    expect(factory.mock.calls[0][0].href).toBe("https://speech.example.com/");
    expect(await auth.credential.getToken()).toMatchObject({ token: "raw-entra" });
    await vi.advanceTimersByTimeAsync(61_000);
    expect(await auth.credential.getToken()).toMatchObject({ token: "refreshed-entra" });
    expect(api.speechToken).toHaveBeenCalledTimes(2);
    auth.dispose();
  });

  it.each([
    ["https://custom.cognitiveservices.azure.com", "https://custom.cognitiveservices.azure.com/"],
    ["https://custom.cognitiveservices.azure.com/?deployment=synthetic", "https://custom.cognitiveservices.azure.com/?deployment=synthetic"],
    ["wss://custom.cognitiveservices.azure.com/", "wss://custom.cognitiveservices.azure.com/"],
    ["https://custom.cognitiveservices.azure.com/stt/speech/universal/v2?from=sv-SE", "wss://custom.cognitiveservices.azure.com/stt/speech/universal/v2?from=sv-SE"],
    ["https://custom.cognitiveservices.azure.com/explicit/translation?to=fi&custom=value", "wss://custom.cognitiveservices.azure.com/explicit/translation?to=fi&custom=value"],
    ["wss://custom.cognitiveservices.azure.com/stt/speech/translation/cognitiveservices/v1", "wss://custom.cognitiveservices.azure.com/stt/speech/translation/cognitiveservices/v1"],
    ["http://localhost:8080/explicit/path?test=true", "ws://localhost:8080/explicit/path?test=true"]
  ])("maps translation endpoint %s to %s without replacing explicit paths or queries", async (endpoint, expected) => {
    vi.spyOn(api, "speechToken").mockResolvedValue({
      token: "raw-entra", region: "swedencentral", endpoint, expiresInSeconds: 600
    });
    const factory = vi.spyOn(sdk.SpeechTranslationConfig, "fromEndpoint");
    const auth = await createSpeechConfig(sdk, "fi-FI", "en");
    expect(factory.mock.calls[0][0].href).toBe(expected);
    expect(auth.config.getProperty("SpeechServiceConnection_Endpoint")).toBe(expected);
    expect(auth.config.speechRecognitionLanguage).toBe("fi-FI");
    expect((auth.config as sdk.SpeechTranslationConfig).targetLanguages).toEqual(["en"]);
    expect(await auth.credential.getToken()).toMatchObject({ token: "raw-entra" });
    auth.dispose();
  });

  it("lets the installed translation factory discover the resource redirect before opening its WebSocket", async () => {
    vi.spyOn(api, "speechToken").mockResolvedValue({
      token: "synthetic-token", region: "swedencentral",
      endpoint: "https://custom.cognitiveservices.azure.com/", expiresInSeconds: 600
    });
    const fetchRedirect = vi.fn().mockResolvedValue(new Response(
      "https://swedencentral.stt.speech.microsoft.com/speech/universal/v2?Ocp-Apim-Custom-Domain-Name=custom",
      { status: 200 }
    ));
    vi.stubGlobal("fetch", fetchRedirect);
    const auth = await createSpeechConfig(sdk, "fi-FI", "en");
    const config = new RecognizerConfig(
      new SpeechServiceConfig(new Context(new OS("test", "test", "test"))),
      (auth.config as SpeechTranslationConfigImpl).properties
    );
    const connection = await new TranslationConnectionFactory().create(
      config, new AuthInfo("Authorization", "Bearer synthetic-token"), "synthetic-connection"
    );
    expect(fetchRedirect).toHaveBeenCalledWith(
      "https://custom.cognitiveservices.azure.com/stt/speech/universal/v2?GenerateRedirectResponse=true"
    );
    expect(connection).toHaveProperty("uri", expect.stringContaining(
      "wss://swedencentral.stt.speech.microsoft.com/speech/universal/v2?Ocp-Apim-Custom-Domain-Name=custom"
    ));
    await connection.dispose();
    auth.dispose();
  });

  it("leaves recognition and synthesis endpoints unchanged", async () => {
    const endpoint = "https://custom.cognitiveservices.azure.com/";
    vi.spyOn(api, "speechToken").mockResolvedValue({
      token: "raw-entra", region: "swedencentral", endpoint, expiresInSeconds: 600
    });
    const factory = vi.spyOn(sdk.SpeechConfig, "fromEndpoint");
    const auth = await createSpeechConfig(sdk, "fi-FI");
    expect(factory.mock.calls[0][0].href).toBe(endpoint);
    expect(auth.config.getProperty("SpeechServiceConnection_Endpoint")).toBe(endpoint);
    auth.dispose();
  });

  it("explicitly refreshes long-running key-token recognizers and cancels timers on dispose", async () => {
    vi.useFakeTimers();
    vi.spyOn(api, "speechToken")
      .mockResolvedValueOnce({ token: "first", region: "swedencentral", expiresInSeconds: 120 })
      .mockResolvedValue({ token: "next", region: "swedencentral", expiresInSeconds: 120 });
    const auth = await createSpeechConfig(sdk, "fi-FI");
    const recognizer = { authorizationToken: "first" };
    const onError = vi.fn();
    auth.bindRecognizer(recognizer, onError);
    await vi.advanceTimersByTimeAsync(60_001);
    expect(recognizer.authorizationToken).toBe("next");
    auth.dispose();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(api.speechToken).toHaveBeenCalledTimes(2);
    expect(onError).not.toHaveBeenCalled();
  });

  it("reports refresh failures instead of continuing silently with an expired key token", async () => {
    vi.useFakeTimers();
    vi.spyOn(api, "speechToken")
      .mockResolvedValueOnce({ token: "first", region: "swedencentral", expiresInSeconds: 120 })
      .mockRejectedValueOnce(new Error("refresh offline"));
    const auth = await createSpeechConfig(sdk, "en-US", "sv");
    const onError = vi.fn();
    auth.bindRecognizer({ authorizationToken: "first" }, onError);
    await vi.advanceTimersByTimeAsync(60_001);
    expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "refresh offline" }));
    auth.dispose();
  });
});
