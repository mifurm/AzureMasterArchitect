import type { LangCode } from "./languages.js";

export type RevealKind =
  | "incident"
  | "consciousness"
  | "breathing"
  | "location"
  | "patient-age"
  | "callback"
  | "caller-name"
  | "onset";

/** A piece of operationally relevant information carried by a line of speech. */
export interface Reveal {
  kind: RevealKind;
  /** Normalised value (what a correct system should record). */
  value: string;
  /** Exact substring of the line's `text` that carries the information. */
  span: string;
  /** Exact substring of the Finnish rendering that carries the information, for foreign-language lines. */
  spanFi?: string;
}

export interface ScriptLine {
  id: string;
  speaker: "caller" | "operator";
  /** Language actually spoken on the line. */
  lang: LangCode;
  /** What is said, formatted as a correct speech recogniser would output it. */
  text: string;
  /**
   * Renderings in other languages. Caller lines carry `fi` (operator working language) and `en` (presenter).
   * Operator lines carry the caller's language (outbound, operator-approved) and `en`.
   */
  translations: Partial<Record<LangCode, string>>;
  startMs: number;
  durationMs: number;
  reveals?: Reveal[];
}

export interface CallScript {
  id: string;
  title: string;
  description: string;
  callerLang: LangCode;
  needsInterpreter: boolean;
  /** When the handset position reaches the operator through AML (published: under 10 s). */
  amlAtMs: number;
  aml: { label: string; lat: number; lon: number; accuracyMeters: number };
  lines: ScriptLine[];
  truth: {
    incident: string;
    location: string;
    patientAge: number;
    callback: string;
  };
}

export const lineEndMs = (line: ScriptLine): number => line.startMs + line.durationMs;

export const scriptDurationMs = (script: CallScript): number =>
  Math.max(...script.lines.map(lineEndMs));

/** The time at which each kind of information first becomes available to a listener (end of the revealing line). */
export const revealTimeline = (script: CallScript): { kind: RevealKind; atMs: number; lineId: string; value: string }[] =>
  script.lines
    .flatMap((line) => (line.reveals ?? []).map((reveal) => ({
      kind: reveal.kind, atMs: lineEndMs(line), lineId: line.id, value: reveal.value
    })))
    .sort((a, b) => a.atMs - b.atMs);

export const firstRevealMs = (script: CallScript, kind: RevealKind): number | undefined =>
  revealTimeline(script).find((entry) => entry.kind === kind)?.atMs;

export const finnishChestPainScript: CallScript = {
  id: "fi-chest-pain-helsinki",
  title: "Finnish caller, chest pain, Helsinki",
  description: "A Finnish-speaking caller reports chest pain and difficulty breathing. The handset position arrives by AML.",
  callerLang: "fi",
  needsInterpreter: false,
  amlAtMs: 8_000,
  aml: { label: "Handset position near Mannerheimintie 20, Helsinki", lat: 60.1719, lon: 24.9325, accuracyMeters: 40 },
  lines: [
    {
      id: "fi-1", speaker: "operator", lang: "fi", startMs: 0, durationMs: 2800,
      text: "Hätäkeskus, nödcentralen. Mikä on hätänä?",
      translations: { en: "Emergency centre. What is the emergency?" }
    },
    {
      id: "fi-2", speaker: "caller", lang: "fi", startMs: 3400, durationMs: 4800,
      text: "Rintaani sattuu kovasti ja minun on vaikea hengittää.",
      translations: { en: "My chest hurts badly and it is difficult for me to breathe." },
      reveals: [
        { kind: "incident", value: "Chest pain", span: "Rintaani sattuu kovasti" },
        { kind: "breathing", value: "Difficulty breathing", span: "vaikea hengittää" }
      ]
    },
    {
      id: "fi-3", speaker: "operator", lang: "fi", startMs: 9000, durationMs: 4000,
      text: "Oletteko tajuissanne? Missä osoitteessa olette?",
      translations: { en: "Are you conscious? What address are you at?" }
    },
    {
      id: "fi-4", speaker: "caller", lang: "fi", startMs: 13600, durationMs: 6000,
      text: "Olen hereillä. Mannerheimintie 20 Helsingissä. Olen Elina Korhonen.",
      translations: { en: "I am awake. Mannerheimintie 20 in Helsinki. I am Elina Korhonen." },
      reveals: [
        { kind: "consciousness", value: "Conscious and speaking", span: "Olen hereillä" },
        { kind: "location", value: "Mannerheimintie 20, Helsinki", span: "Mannerheimintie 20 Helsingissä" },
        { kind: "caller-name", value: "Elina Korhonen", span: "Elina Korhonen" }
      ]
    },
    {
      id: "fi-5", speaker: "operator", lang: "fi", startMs: 20400, durationMs: 3400,
      text: "Mikä on numeronne, ja kuinka vanha olette?",
      translations: { en: "What is your number, and how old are you?" }
    },
    {
      id: "fi-6", speaker: "caller", lang: "fi", startMs: 24400, durationMs: 5800,
      text: "Numeroni on 040 555 0112. Olen 58-vuotias.",
      translations: { en: "My number is 040 555 0112. I am 58 years old." },
      reveals: [
        { kind: "callback", value: "+358 40 555 0112", span: "040 555 0112" },
        { kind: "patient-age", value: "58", span: "58-vuotias" }
      ]
    },
    {
      id: "fi-7", speaker: "caller", lang: "fi", startMs: 30800, durationMs: 3800,
      text: "Se alkoi äkkiä noin kymmenen minuuttia sitten.",
      translations: { en: "It started suddenly about ten minutes ago." },
      reveals: [{ kind: "onset", value: "Sudden, about 10 minutes ago", span: "äkkiä noin kymmenen minuuttia sitten" }]
    },
    {
      id: "fi-8", speaker: "operator", lang: "fi", startMs: 35200, durationMs: 3600,
      text: "Pysykää linjalla. Järjestän apua.",
      translations: { en: "Stay on the line. I am arranging help." }
    }
  ],
  truth: {
    incident: "Chest pain with difficulty breathing",
    location: "Mannerheimintie 20, Helsinki",
    patientAge: 58,
    callback: "+358 40 555 0112"
  }
};

export const ukrainianCollapseScript: CallScript = {
  id: "uk-collapse-helsinki",
  title: "Ukrainian caller, father collapsed, Helsinki",
  description: "A Ukrainian-speaking caller reports that her father fell and is not responding. No operator on shift speaks Ukrainian.",
  callerLang: "uk",
  needsInterpreter: true,
  amlAtMs: 8_000,
  aml: { label: "Handset position near Aleksis Kiven katu 14, Helsinki", lat: 60.1865, lon: 24.9505, accuracyMeters: 60 },
  lines: [
    {
      id: "uk-1", speaker: "operator", lang: "fi", startMs: 0, durationMs: 2800,
      text: "Hätäkeskus, nödcentralen. Mikä on hätänä?",
      translations: { uk: "Рятувальний центр. Що трапилося?", en: "Emergency centre. What is the emergency?" }
    },
    {
      id: "uk-2", speaker: "caller", lang: "uk", startMs: 3400, durationMs: 5500,
      text: "Допоможіть, будь ласка! Моєму батькові дуже погано, він упав і не відповідає.",
      translations: {
        fi: "Auttakaa, olkaa hyvä! Isäni voi hyvin huonosti, hän kaatui eikä vastaa.",
        en: "Please help! My father is very unwell, he fell and is not responding."
      },
      reveals: [
        { kind: "incident", value: "Fall, patient not responding", span: "він упав і не відповідає", spanFi: "hän kaatui eikä vastaa" },
        { kind: "consciousness", value: "Not responding", span: "не відповідає", spanFi: "eikä vastaa" }
      ]
    },
    {
      id: "uk-3", speaker: "operator", lang: "fi", startMs: 9800, durationMs: 2800,
      text: "Missä osoitteessa te olette?",
      translations: { uk: "За якою адресою ви перебуваєте?", en: "What address are you at?" }
    },
    {
      id: "uk-4", speaker: "caller", lang: "uk", startMs: 13300, durationMs: 6500,
      text: "Ми на вулиці Алексіса Ківі, чотирнадцять, у Гельсінкі.",
      translations: {
        fi: "Olemme Aleksis Kiven kadulla, numero neljätoista, Helsingissä.",
        en: "We are on Aleksis Kivi street, number fourteen, in Helsinki."
      },
      reveals: [{
        kind: "location", value: "Aleksis Kiven katu 14, Helsinki",
        span: "Алексіса Ківі, чотирнадцять, у Гельсінкі", spanFi: "Aleksis Kiven kadulla, numero neljätoista, Helsingissä"
      }]
    },
    {
      id: "uk-5", speaker: "operator", lang: "fi", startMs: 20500, durationMs: 1800,
      text: "Hengittääkö hän?",
      translations: { uk: "Він дихає?", en: "Is he breathing?" }
    },
    {
      id: "uk-6", speaker: "caller", lang: "uk", startMs: 22900, durationMs: 6100,
      text: "Так, але дуже важко. Йому сімдесят два роки.",
      translations: {
        fi: "Kyllä, mutta hyvin raskaasti. Hän on seitsemänkymmentäkaksi vuotta vanha.",
        en: "Yes, but very heavily. He is seventy-two years old."
      },
      reveals: [
        { kind: "breathing", value: "Breathing, laboured", span: "дуже важко", spanFi: "hyvin raskaasti" },
        { kind: "patient-age", value: "72", span: "сімдесят два роки", spanFi: "seitsemänkymmentäkaksi vuotta" }
      ]
    },
    {
      id: "uk-7", speaker: "operator", lang: "fi", startMs: 29800, durationMs: 2600,
      text: "Mikä on puhelinnumeronne?",
      translations: { uk: "Який у вас номер телефону?", en: "What is your phone number?" }
    },
    {
      id: "uk-8", speaker: "caller", lang: "uk", startMs: 33000, durationMs: 4600,
      text: "Мій номер плюс 358 40 555 1112.",
      translations: { fi: "Numeroni on plus 358 40 555 1112.", en: "My number is plus 358 40 555 1112." },
      reveals: [{ kind: "callback", value: "+358 40 555 1112", span: "плюс 358 40 555 1112", spanFi: "plus 358 40 555 1112" }]
    },
    {
      id: "uk-9", speaker: "operator", lang: "fi", startMs: 38400, durationMs: 5600,
      text: "Pysykää linjalla. Apu on tulossa. Tulkki liittyy pian mukaan.",
      translations: {
        uk: "Залишайтеся на лінії. Допомога вже в дорозі. Незабаром приєднається перекладач.",
        en: "Stay on the line. Help is coming. An interpreter will join shortly."
      }
    }
  ],
  truth: {
    incident: "Fall, patient not responding, laboured breathing",
    location: "Aleksis Kiven katu 14, Helsinki",
    patientAge: 72,
    callback: "+358 40 555 1112"
  }
};

export const coreScripts: Record<string, CallScript> = {
  [finnishChestPainScript.id]: finnishChestPainScript,
  [ukrainianCollapseScript.id]: ukrainianCollapseScript
};
