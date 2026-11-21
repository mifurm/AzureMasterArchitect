import type { Language } from "../../types.js";
import type { SourceRef } from "./provenance.js";
import { actual2025, sources } from "./baseline.js";

/** Languages used by the showcase labs. "sme" is Northern Sámi, which Azure Speech and Translator do not offer. */
export type LangCode = "fi" | "sv" | "en" | "ru" | "uk" | "ar" | "sme";

export interface LanguageInfo {
  code: LangCode;
  englishName: string;
  nativeName: string;
  script: "latin" | "cyrillic" | "arabic";
  rtl: boolean;
  /** Azure AI Speech recognition locale, when offered. */
  sttLocale?: string;
  /** Azure neural voice, when offered. */
  ttsVoice?: string;
  /** BCP-47 tag for the browser's speechSynthesis voices. */
  webSpeechLang?: string;
  azure: { speechToText: boolean; translation: boolean; neuralVoice: boolean };
  agencyHandling: "native" | "interpreter" | "unknown";
  interpretedCalls2025?: number;
  /** Name used by the legacy session model. */
  legacyName: Language;
  support: SourceRef;
  note?: string;
}

const speech = sources.azureSpeechLanguages;
const translator = sources.azureTranslatorLanguages;

export const languages: Record<LangCode, LanguageInfo> = {
  fi: {
    code: "fi", englishName: "Finnish", nativeName: "suomi", script: "latin", rtl: false,
    sttLocale: "fi-FI", ttsVoice: "fi-FI-NooraNeural", webSpeechLang: "fi-FI",
    azure: { speechToText: true, translation: true, neuralVoice: true },
    agencyHandling: "native", legacyName: "Finnish", support: speech,
    note: "The Agency's internal working language."
  },
  sv: {
    code: "sv", englishName: "Swedish", nativeName: "svenska", script: "latin", rtl: false,
    sttLocale: "sv-SE", ttsVoice: "sv-SE-SofieNeural", webSpeechLang: "sv-SE",
    azure: { speechToText: true, translation: true, neuralVoice: true },
    agencyHandling: "native", legacyName: "Swedish", support: speech,
    note: "Azure offers sv-SE only; there is no Finland-Swedish locale. Swedish-language staffing is a named risk in the 2026–29 performance agreement."
  },
  en: {
    code: "en", englishName: "English", nativeName: "English", script: "latin", rtl: false,
    sttLocale: "en-GB", ttsVoice: "en-GB-SoniaNeural", webSpeechLang: "en-GB",
    azure: { speechToText: true, translation: true, neuralVoice: true },
    agencyHandling: "native", legacyName: "English", support: speech,
    note: "English calls are handled without interpretation."
  },
  ru: {
    code: "ru", englishName: "Russian", nativeName: "русский", script: "cyrillic", rtl: false,
    sttLocale: "ru-RU", ttsVoice: "ru-RU-SvetlanaNeural", webSpeechLang: "ru-RU",
    azure: { speechToText: true, translation: true, neuralVoice: true },
    agencyHandling: "interpreter", interpretedCalls2025: actual2025.interpreted.byLanguage.Russian,
    legacyName: "Russian", support: speech
  },
  uk: {
    code: "uk", englishName: "Ukrainian", nativeName: "українська", script: "cyrillic", rtl: false,
    sttLocale: "uk-UA", ttsVoice: "uk-UA-PolinaNeural", webSpeechLang: "uk-UA",
    azure: { speechToText: true, translation: true, neuralVoice: true },
    agencyHandling: "interpreter", interpretedCalls2025: actual2025.interpreted.byLanguage.Ukrainian,
    legacyName: "Ukrainian", support: speech,
    note: "The second most interpreted language in 2025, yet absent from the original case-study language list."
  },
  ar: {
    code: "ar", englishName: "Arabic", nativeName: "العربية", script: "arabic", rtl: true,
    sttLocale: "ar-SA", ttsVoice: "ar-SA-ZariyahNeural", webSpeechLang: "ar-SA",
    azure: { speechToText: true, translation: true, neuralVoice: true },
    agencyHandling: "interpreter", interpretedCalls2025: actual2025.interpreted.byLanguage.Arabic,
    legacyName: "Arabic", support: speech,
    note: "Dialect variation is large; Azure offers many regional locales and none is validated for 112 audio."
  },
  sme: {
    code: "sme", englishName: "Northern Sámi", nativeName: "davvisámegiella", script: "latin", rtl: false,
    azure: { speechToText: false, translation: false, neuralVoice: false },
    agencyHandling: "unknown", legacyName: "Sámi", support: translator,
    note: "Not offered by Azure Speech or Translator (checked on Microsoft Learn, 21 Nov 2026). The safe design is immediate routing to a human interpreter, never a fabricated transcript."
  }
};

export const languageList: readonly LanguageInfo[] = Object.values(languages);

/** Languages for which Azure offers speech recognition, translation and a neural voice. */
export const azureSupportedLanguages: readonly LangCode[] = languageList
  .filter((language) => language.azure.speechToText && language.azure.translation)
  .map((language) => language.code);

export const isAzureSupported = (code: LangCode): boolean =>
  languages[code].azure.speechToText && languages[code].azure.translation;

export const requiresInterpreter = (code: LangCode): boolean => languages[code].agencyHandling !== "native";
