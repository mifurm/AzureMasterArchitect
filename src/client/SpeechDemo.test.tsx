import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as speechSdk from "microsoft-cognitiveservices-speech-sdk";
import { api } from "./api";
import { I18nProvider } from "./i18n";
import { SpeechDemo } from "./SpeechDemo";

vi.mock("microsoft-cognitiveservices-speech-sdk", () => ({
  SpeechConfig: {
    fromEndpoint: vi.fn(() => ({})),
    fromAuthorizationToken: vi.fn(() => ({}))
  },
  AudioConfig: {
    fromDefaultMicrophoneInput: vi.fn(() => ({ close: vi.fn() }))
  },
  SpeechRecognizer: vi.fn(function () {
    return {
      recognizeOnceAsync: (resolve: (result: { reason: number; text: string }) => void) =>
        resolve({ reason: 3, text: "This is a synthetic English call." }),
      close: vi.fn()
    };
  }),
  ResultReason: { RecognizedSpeech: 3 }
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("Speech authentication", () => {
  it.each(["entra", "key"] as const)("transcribes English using %s authentication", async (mode) => {
    const endpoint = "https://example.cognitiveservices.azure.com/";
    vi.spyOn(api, "speechToken").mockResolvedValue({
      token: "short-lived-token",
      region: "swedencentral",
      expiresInSeconds: 540,
      ...(mode === "entra" ? { endpoint } : {})
    });
    render(<I18nProvider><SpeechDemo /></I18nProvider>);
    fireEvent.change(screen.getByLabelText("Speech language"), { target: { value: "en-US" } });
    fireEvent.click(screen.getByRole("button", { name: "Start microphone transcription" }));
    expect(await screen.findByText("This is a synthetic English call.")).toBeInTheDocument();

    if (mode === "entra") {
      const [url, credential] = vi.mocked(speechSdk.SpeechConfig.fromEndpoint).mock.calls[0];
      expect(url.href).toBe(endpoint);
      if (!credential || !("getToken" in credential)) throw new Error("Expected a token credential");
      expect(await credential.getToken("https://cognitiveservices.azure.com/.default"))
        .toMatchObject({ token: "short-lived-token" });
      expect(speechSdk.SpeechConfig.fromAuthorizationToken).not.toHaveBeenCalled();
    } else {
      expect(speechSdk.SpeechConfig.fromAuthorizationToken)
        .toHaveBeenCalledWith("short-lived-token", "swedencentral");
      expect(speechSdk.SpeechConfig.fromEndpoint).not.toHaveBeenCalled();
    }
    const factory = mode === "entra"
      ? vi.mocked(speechSdk.SpeechConfig.fromEndpoint)
      : vi.mocked(speechSdk.SpeechConfig.fromAuthorizationToken);
    expect(factory.mock.results[0].value.speechRecognitionLanguage).toBe("en-US");
  });
});
