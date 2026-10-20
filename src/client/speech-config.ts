import type * as SpeechSdk from "microsoft-cognitiveservices-speech-sdk";
import { api } from "./api";

/** One credential lifetime per capture; no subscription keys or tokens enter browser storage. */
export async function createSpeechConfig(
  sdk: typeof SpeechSdk,
  sourceLocale: string,
  targetLanguage?: string
) {
  let response = await api.speechToken();
  let expiresAt = Date.now() + response.expiresInSeconds * 1000;
  let refreshing: Promise<void> | undefined;
  const refresh = async () => {
    refreshing ??= api.speechToken().then((next) => {
      response = next;
      expiresAt = Date.now() + next.expiresInSeconds * 1000;
    }).finally(() => { refreshing = undefined; });
    await refreshing;
  };
  const credential = {
    getToken: async () => {
      if (Date.now() >= expiresAt - 60_000) await refresh();
      return { token: response.token, expiresOnTimestamp: expiresAt };
    }
  };
  const factory = targetLanguage ? sdk.SpeechTranslationConfig : sdk.SpeechConfig;
  const endpoint = response.endpoint ? new URL(response.endpoint) : undefined;
  if (endpoint && targetLanguage && endpoint.pathname !== "/" && endpoint.pathname !== "") {
    // Keep root endpoints bare so the SDK discovers the custom-domain redirect.
    // Explicit paths bypass discovery and must already use a WebSocket scheme.
    if (endpoint.protocol === "https:") endpoint.protocol = "wss:";
    else if (endpoint.protocol === "http:") endpoint.protocol = "ws:";
  }
  const config = endpoint
    ? factory.fromEndpoint(endpoint, credential)
    : factory.fromAuthorizationToken(response.token, response.region);
  config.speechRecognitionLanguage = sourceLocale;
  if (targetLanguage) (config as SpeechSdk.SpeechTranslationConfig).addTargetLanguage(targetLanguage);

  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;
  return {
    config,
    credential,
    // Key-token recognizers copy the token at construction; changing config alone is insufficient.
    bindRecognizer(recognizer: { authorizationToken: string }, onError: (error: unknown) => void) {
      if (endpoint) return;
      const schedule = () => {
        timer = setTimeout(() => {
          void refresh().then(() => {
            if (disposed) return;
            recognizer.authorizationToken = response.token;
            schedule();
          }).catch((error: unknown) => { if (!disposed) onError(error); });
        }, Math.max(1000, expiresAt - Date.now() - 60_000));
      };
      schedule();
    },
    dispose() {
      disposed = true;
      clearTimeout(timer);
      config.close?.();
    }
  };
}
