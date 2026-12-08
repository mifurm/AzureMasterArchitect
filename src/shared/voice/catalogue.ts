import type { Language } from "../types.js";
import type { VoiceProfile } from "./types.js";

const mai = (key: string, locale: string, persona: string, gender: VoiceProfile["gender"], styles: readonly string[] = []): VoiceProfile =>
  ({ id: key, name: `${locale}-${persona}:MAI-Voice-2.1`, locale, engine: "MAI-Voice-2.1", gender, styles });

const neural = (key: string, name: string, gender: VoiceProfile["gender"], styles: readonly string[] = []): VoiceProfile =>
  ({ id: key, name, locale: name.slice(0, 5), engine: "neural", gender, styles });

const call = ["agent", "audiobook", "customer_call_center", "educational", "narrator"] as const;
const emotive = [
  "angry", "confused", "determined", "disgusted", "embarrassed", "excited", "fearful", "happy", "hopeful", "jealous", "joyful",
  "regretful", "relieved", "sad", "shouting", "softvoice", "surprised", "whispering"
] as const;

/**
 * Every voice the calls use, with the styles each one really has. MAI-Voice-2.1 is Microsoft's most expressive speech model;
 * it has no Ukrainian voice, so Ukrainian uses the Azure neural voices. Only the English voices of the family take emotional
 * styles, so panic in the other languages is carried by prosody and by what the line does to the voice.
 */
export const voices: Readonly<Record<string, VoiceProfile>> = Object.fromEntries([
  mai("en-grant", "en-US", "Grant", "male", call),
  mai("en-olivia", "en-US", "Olivia", "female", emotive),
  mai("en-ethan", "en-US", "Ethan", "male", emotive),
  mai("en-jasper", "en-US", "Jasper", "male"),
  mai("en-iris", "en-US", "Iris", "female"),
  neural("en-jenny", "en-US-JennyNeural", "female", ["shouting", "terrified", "whispering", "sad", "excited"]),
  mai("fi-grant", "fi-FI", "Grant", "male"),
  mai("fi-harper", "fi-FI", "Harper", "female", call),
  neural("fi-harri", "fi-FI-HarriNeural", "male"),
  neural("fi-noora", "fi-FI-NooraNeural", "female"),
  mai("sv-grant", "sv-SE", "Grant", "male"),
  mai("sv-harper", "sv-SE", "Harper", "female", call),
  neural("sv-mattias", "sv-SE-MattiasNeural", "male"),
  neural("sv-sofie", "sv-SE-SofieNeural", "female"),
  mai("pl-grant", "pl-PL", "Grant", "male"),
  mai("pl-harper", "pl-PL", "Harper", "female", call),
  neural("pl-marek", "pl-PL-MarekNeural", "male"),
  neural("pl-zofia", "pl-PL-ZofiaNeural", "female"),
  mai("ru-grant", "ru-RU", "Grant", "male", ["agent", "customer_call_center"]),
  mai("ru-harper", "ru-RU", "Harper", "female", ["audiobook", "educational", "narrator"]),
  neural("uk-ostap", "uk-UA-OstapNeural", "male"),
  neural("uk-polina", "uk-UA-PolinaNeural", "female")
].map(voice => [voice.id, voice]));

interface Cast { operator: string; callerFemale: string; callerMale: string }

/**
 * Who speaks for whom. The operator is the same calm male voice in every language that has one; the caller is a different
 * voice, so the two are never mistaken for each other.
 */
const cast: Partial<Record<Language, Cast>> = {
  English: { operator: "en-grant", callerFemale: "en-olivia", callerMale: "en-ethan" },
  Finnish: { operator: "fi-grant", callerFemale: "fi-harper", callerMale: "fi-harri" },
  Swedish: { operator: "sv-grant", callerFemale: "sv-harper", callerMale: "sv-mattias" },
  Polish: { operator: "pl-grant", callerFemale: "pl-harper", callerMale: "pl-marek" },
  Russian: { operator: "ru-grant", callerFemale: "ru-harper", callerMale: "ru-grant" },
  Ukrainian: { operator: "uk-ostap", callerFemale: "uk-polina", callerMale: "uk-ostap" }
};

export const voicedLanguages: readonly Language[] = Object.keys(cast) as Language[];

export const voiceById = (id: string): VoiceProfile => {
  const voice = voices[id];
  if (!voice) throw new Error(`Unknown voice: ${id}`);
  return voice;
};

export const castFor = (language: Language, role: "operator" | "caller", gender: VoiceProfile["gender"]): VoiceProfile | undefined => {
  const entry = cast[language];
  if (!entry) return undefined;
  return voiceById(role === "operator" ? entry.operator : gender === "female" ? entry.callerFemale : entry.callerMale);
};

/** The locale of the words of each language the calls speak. */
export const speechLocale: Partial<Record<Language, string>> = {
  English: "en-US", Finnish: "fi-FI", Swedish: "sv-SE", Polish: "pl-PL", Russian: "ru-RU", Ukrainian: "uk-UA"
};

/** The locale the recogniser is told to expect. */
export const recognitionLocale: Partial<Record<Language, string>> = {
  English: "en", Finnish: "fi", Swedish: "sv", Polish: "pl", Russian: "ru", Ukrainian: "uk"
};

export const speechModel = "MAI-Voice-2.1";
export const transcriptionModel = "MAI-Transcribe-2.5";
