import { useState } from "react";
import type {
  SpeechRecognitionResult,
  SpeechSynthesisResult
} from "microsoft-cognitiveservices-speech-sdk";
import { api } from "./api";
import { useI18n } from "./i18n";

const speechLocales = [
  { locale: "fi-FI", label: "Finnish", voice: "fi-FI-NooraNeural" },
  { locale: "sv-SE", label: "Swedish", voice: "sv-SE-SofieNeural" },
  { locale: "en-US", label: "English", voice: "en-US-AvaMultilingualNeural" }
] as const;

type SpeechState = "idle" | "listening" | "speaking";

export function SpeechDemo() {
  const { t, tr } = useI18n();
  const [locale, setLocale] = useState<(typeof speechLocales)[number]["locale"]>("fi-FI");
  const [transcript, setTranscript] = useState("");
  const [synthesisText, setSynthesisText] = useState(() =>
    t("Emergency Response Centre. What has happened?")
  );
  const [speechState, setSpeechState] = useState<SpeechState>("idle");
  const [error, setError] = useState<string>();

  const getSpeechConfig = async () => {
    const [{ token, region, endpoint, expiresInSeconds }, speechSdk] = await Promise.all([
      api.speechToken(),
      import("microsoft-cognitiveservices-speech-sdk")
    ]);
    const expiresOnTimestamp = Date.now() + expiresInSeconds * 1000;
    const config = endpoint
      ? speechSdk.SpeechConfig.fromEndpoint(new URL(endpoint), {
        getToken: async () => ({ token, expiresOnTimestamp })
      })
      : speechSdk.SpeechConfig.fromAuthorizationToken(token, region);
    config.speechRecognitionLanguage = locale;
    return { config, speechSdk };
  };

  const recognizeSpeech = async () => {
    setSpeechState("listening");
    setError(undefined);
    try {
      const { config, speechSdk } = await getSpeechConfig();
      const audio = speechSdk.AudioConfig.fromDefaultMicrophoneInput();
      const recognizer = new speechSdk.SpeechRecognizer(config, audio);
      try {
        const result = await new Promise<SpeechRecognitionResult>(
          (resolve, reject) => recognizer.recognizeOnceAsync(resolve, reject)
        );
        if (result.reason !== speechSdk.ResultReason.RecognizedSpeech) {
          throw new Error(
            result.reason === speechSdk.ResultReason.NoMatch
              ? t("No speech was recognized. Check the microphone and try again.")
              : result.errorDetails || t("Speech recognition was canceled.")
          );
        }
        setTranscript(result.text);
      } finally {
        recognizer.close();
        audio.close();
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Speech recognition failed."));
    } finally {
      setSpeechState("idle");
    }
  };

  const synthesizeSpeech = async () => {
    if (!synthesisText.trim()) return;
    setSpeechState("speaking");
    setError(undefined);
    try {
      const { config, speechSdk } = await getSpeechConfig();
      config.speechSynthesisLanguage = locale;
      config.speechSynthesisVoiceName =
        speechLocales.find((option) => option.locale === locale)?.voice ??
        speechLocales[0].voice;
      const synthesizer = new speechSdk.SpeechSynthesizer(config);
      try {
        const result = await new Promise<SpeechSynthesisResult>(
          (resolve, reject) => synthesizer.speakTextAsync(
            synthesisText.trim(),
            resolve,
            reject
          )
        );
        if (result.reason !== speechSdk.ResultReason.SynthesizingAudioCompleted) {
          throw new Error(result.errorDetails || t("Speech synthesis was canceled."));
        }
      } finally {
        synthesizer.close();
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("Speech synthesis failed."));
    } finally {
      setSpeechState("idle");
    }
  };

  return (
    <section className="panel speech-demo" aria-label={t("Azure AI Speech demo")}>
      <div className="panel-heading">
        <div><span className="live-dot" /><h3>{t("Azure AI Speech demo")}</h3></div>
        <span>{t("LIVE SERVICE · MICROPHONE REQUIRED")}</span>
      </div>
      <div className="speech-demo-body">
        <label>
          <span>{t("Speech language")}</span>
          <select
            disabled={speechState !== "idle"}
            onChange={(event) => setLocale(event.target.value as typeof locale)}
            value={locale}
          >
            {speechLocales.map((option) => (
              <option key={option.locale} value={option.locale}>
                {tr(option.label)} ({option.locale})
              </option>
            ))}
          </select>
        </label>
        <div className="speech-demo-column">
          <span className="eyebrow">{t("Speech to text")}</span>
          <p>{t("Allow microphone access, speak one phrase, and inspect the Azure transcript.")}</p>
          <button
            className="secondary-button"
            disabled={speechState !== "idle"}
            onClick={() => void recognizeSpeech()}
            type="button"
          >
            {speechState === "listening" ? t("Listening…") : t("Start microphone transcription")}
          </button>
          <output aria-live="polite">
            {transcript || t("Recognized speech will appear here.")}
          </output>
        </div>
        <div className="speech-demo-column">
          <span className="eyebrow">{t("Text to speech")}</span>
          <p>{t("Enter a safe operator prompt and synthesize it with an Azure neural voice.")}</p>
          <textarea
            disabled={speechState !== "idle"}
            maxLength={500}
            onChange={(event) => setSynthesisText(event.target.value)}
            rows={2}
            value={synthesisText}
          />
          <button
            className="secondary-button"
            disabled={speechState !== "idle" || !synthesisText.trim()}
            onClick={() => void synthesizeSpeech()}
            type="button"
          >
            {speechState === "speaking" ? t("Speaking…") : t("Play synthesized speech")}
          </button>
        </div>
      </div>
      {error && <div className="speech-error" role="alert">{tr(error)}</div>}
    </section>
  );
}
