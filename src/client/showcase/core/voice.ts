import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { LangCode } from "../../../shared/ministry/core/languages";
import { languages } from "../../../shared/ministry/core/languages";

export interface VoiceOptions {
  role?: "caller" | "operator";
  rate?: number;
}

export interface VoiceEngine {
  /** True when the browser exposes speech synthesis at all. */
  supported: boolean;
  /** True when a system voice exists for the language. */
  hasVoiceFor(lang: LangCode): boolean;
  /** Resolves when speech ends (or, with no voice, after an estimated duration). */
  speak(text: string, lang: LangCode, options?: VoiceOptions): Promise<void>;
  cancel(): void;
}

export interface VoiceEnvironment {
  synth?: SpeechSynthesis;
  Utterance?: typeof SpeechSynthesisUtterance;
}

/** Rough speaking time used when no voice is available so that timelines still pace naturally. */
export const estimateSpeechMs = (text: string, rate = 1): number =>
  Math.max(600, (text.trim().split(/\s+/).length / 2.6) * 1000 / rate);

const prefix = (tag: string) => tag.toLowerCase().replace("_", "-").split("-")[0];

export function createVoiceEngine(environment: VoiceEnvironment = {}): VoiceEngine {
  const synth = environment.synth ?? (typeof window !== "undefined" ? window.speechSynthesis : undefined);
  const Utterance = environment.Utterance ?? (typeof window !== "undefined" ? window.SpeechSynthesisUtterance : undefined);
  const supported = Boolean(synth && Utterance);

  const voicesFor = (lang: LangCode): SpeechSynthesisVoice[] => {
    if (!synth) return [];
    const wanted = prefix(languages[lang].webSpeechLang ?? lang);
    return synth.getVoices().filter((voice) => prefix(voice.lang) === wanted);
  };

  const pickVoice = (lang: LangCode, role: VoiceOptions["role"]): SpeechSynthesisVoice | undefined => {
    const candidates = voicesFor(lang);
    if (!candidates.length) return undefined;
    const exact = candidates.filter((voice) => voice.lang.toLowerCase().replace("_", "-") === (languages[lang].webSpeechLang ?? "").toLowerCase());
    const pool = exact.length ? exact : candidates;
    // Use a different voice for each role when more than one is installed.
    return role === "operator" && pool.length > 1 ? pool[1] : pool[0];
  };

  return {
    supported,
    hasVoiceFor: (lang) => voicesFor(lang).length > 0,
    speak: (text, lang, options = {}) => new Promise<void>((resolve) => {
      const rate = options.rate ?? 1;
      const voice = supported ? pickVoice(lang, options.role) : undefined;
      if (!synth || !Utterance || !voice) {
        setTimeout(resolve, Math.min(estimateSpeechMs(text, rate), 8000));
        return;
      }
      const utterance = new Utterance(text);
      utterance.voice = voice;
      utterance.lang = voice.lang;
      utterance.rate = rate;
      utterance.pitch = options.role === "operator" ? 0.9 : 1.08;
      let done = false;
      const finish = () => { if (!done) { done = true; clearTimeout(guard); resolve(); } };
      const guard = setTimeout(finish, estimateSpeechMs(text, rate) * 2 + 3000);
      utterance.onend = finish;
      utterance.onerror = finish;
      synth.speak(utterance);
    }),
    cancel: () => { synth?.cancel(); }
  };
}

/** Browser voice with an on/off switch. Voices load asynchronously, so availability is refreshed on `voiceschanged`. */
export function useVoice(initiallyEnabled = true): VoiceEngine & { enabled: boolean; setEnabled(value: boolean): void } {
  const engine = useMemo(() => createVoiceEngine(), []);
  const [enabled, setEnabled] = useState(initiallyEnabled);
  const [, setVersion] = useState(0);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;

  useEffect(() => {
    if (typeof window === "undefined" || !window.speechSynthesis?.addEventListener) return undefined;
    const refresh = () => setVersion((value) => value + 1);
    window.speechSynthesis.addEventListener("voiceschanged", refresh);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", refresh);
      engine.cancel();
    };
  }, [engine]);

  const speak = useCallback<VoiceEngine["speak"]>((text, lang, options) => {
    if (!enabledRef.current) return Promise.resolve();
    return engine.speak(text, lang, options);
  }, [engine]);

  return { ...engine, speak, enabled, setEnabled };
}
