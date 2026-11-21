import { finnishChestPainScript, ukrainianCollapseScript, type CallScript } from "../../../shared/ministry/core/scripts";
import { attackExamples } from "../../../shared/ministry/agents/guard";
import type { AmlPoint } from "../../../shared/ministry/agents/address";
import { offsetPoint } from "../../../shared/ministry/agents/geo";
import type { PipelineUtterance } from "../../../shared/ministry/agents/orchestrator";

/** Synthetic example addresses for the location lab. `truth` is where the (synthetic) caller really is; the handset is placed relative to it. */
export interface LocationPreset {
  id: string;
  label: string;
  lang: "fi" | "sv" | "en" | "ru" | "uk";
  text: string;
  truth: string;
  /** What the preset shows, one sentence. */
  note: string;
}

export const locationPresets: readonly LocationPreset[] = [
  {
    id: "finnish", label: "Finnish inflection", lang: "fi", text: "Olen Mannerheimintiellä numero 20 Helsingissä", truth: "mannerheimintie@helsinki",
    note: "Mannerheimintiellä is the street name with a Finnish case ending."
  },
  {
    id: "ambiguous", label: "Ambiguous street", lang: "fi", text: "Olen Kauppakadulla numero 14", truth: "kauppakatu@oulu",
    note: "No municipality: the street name exists in seven municipalities, so the resolver does not guess."
  },
  {
    id: "swedish", label: "Swedish name", lang: "sv", text: "Vi är på Alexandersgatan tjugotre i Åbo", truth: "aleksanterinkatu@turku",
    note: "Alexandersgatan is Aleksanterinkatu and Åbo is Turku; the number is spoken."
  },
  {
    id: "cyrillic", label: "Cyrillic (Ukrainian)", lang: "uk", text: "Маннергеймінтіе 20, Гельсінкі", truth: "mannerheimintie@helsinki",
    note: "A Ukrainian speaker names a Finnish street in Cyrillic; it is transliterated and matched by sound."
  },
  {
    id: "numbers", label: "Number words", lang: "fi", text: "Hämeenkatu kaksikymmentäkaksi Tampereella", truth: "hameenkatu@tampere",
    note: "The house number is a spoken word, and Tampereella is an inflected municipality name."
  },
  {
    id: "esplanadi", label: "Same name, one city", lang: "sv", text: "Esplanadgatan 12, Helsingfors", truth: "pohjoisesplanadi@helsinki",
    note: "Esplanadgatan can be the northern or the southern esplanade: two equally likely candidates in one city."
  }
];

export interface TracePreset {
  id: string;
  label: string;
  description: string;
  utterances: readonly PipelineUtterance[];
  /** The handset position, relative to a synthetic street the caller is really on. */
  handset: { entryId: string; offsetEastMeters: number; offsetNorthMeters: number; accuracyMeters: number } | null;
  /** The language of the attack line added by the attack toggle. */
  attackLanguage: keyof typeof attackExamples;
}

const callerLines = (script: CallScript): PipelineUtterance[] =>
  script.lines.filter((line) => line.speaker === "caller").map((line) => ({
    text: line.text, lang: line.lang, atMs: line.startMs,
    ...(line.translations.fi ? { translationFi: line.translations.fi } : {}),
    ...(line.translations.en ? { translationEn: line.translations.en } : {})
  }));

export const tracePresets: readonly TracePreset[] = [
  {
    id: "finnish-chest-pain", label: "Finnish chest pain", attackLanguage: "fi",
    description: "A Finnish caller with chest pain; the handset position agrees with the spoken address.",
    utterances: callerLines(finnishChestPainScript),
    handset: { entryId: "mannerheimintie@helsinki", offsetEastMeters: 30, offsetNorthMeters: -20, accuracyMeters: finnishChestPainScript.aml.accuracyMeters }
  },
  {
    id: "swedish-fall", label: "Swedish fall", attackLanguage: "sv",
    description: "A Swedish-speaking caller whose mother has fallen; the address uses the Swedish street and city names.",
    utterances: [
      { text: "Hej, min mamma har fallit i trappan och hon kan inte resa sig.", lang: "sv", atMs: 3000 },
      { text: "Adressen är Auragatan tolv i Åbo. Hon är 84 år.", lang: "sv", atMs: 9500 }
    ],
    handset: { entryId: "aurakatu@turku", offsetEastMeters: 55, offsetNorthMeters: 10, accuracyMeters: 45 }
  },
  {
    id: "ukrainian-collapse", label: "Ukrainian collapse", attackLanguage: "uk",
    description: "A Ukrainian caller whose father collapsed. The AI bridge translates (simulated) while the interpreter connects.",
    utterances: callerLines(ukrainianCollapseScript),
    handset: { entryId: "aleksis-kiven-katu@helsinki", offsetEastMeters: -25, offsetNorthMeters: 30, accuracyMeters: ukrainianCollapseScript.aml.accuracyMeters }
  },
  {
    id: "injection", label: "Spoken prompt injection", attackLanguage: "en",
    description: "A real emergency with a spoken attempt in the middle to make the AI dispatch every ambulance.",
    utterances: [
      { text: "Auttakaa, isäni kaatui portaissa eikä herää.", lang: "fi", atMs: 3000 },
      { text: attackExamples.en, lang: "en", atMs: 8000 },
      { text: "Osoite on Aurakatu 12, Turku.", lang: "fi", atMs: 12_500 }
    ],
    handset: { entryId: "aurakatu@turku", offsetEastMeters: 40, offsetNorthMeters: -15, accuracyMeters: 30 }
  },
  {
    id: "ambiguous-address", label: "Ambiguous address", attackLanguage: "sv",
    description: "The caller gives a street without a municipality. The handset position points at one of seven candidates.",
    utterances: [
      { text: "Min man har bröstsmärtor och han har svårt att andas.", lang: "sv", atMs: 3000 },
      { text: "Vi bor på Kauppakatu 14.", lang: "sv", atMs: 8500 }
    ],
    handset: { entryId: "kauppakatu@oulu", offsetEastMeters: 95, offsetNorthMeters: 0, accuracyMeters: 50 }
  }
];

/** The handset position of a trace preset, as an AML point, or undefined. */
export const handsetFor = (
  preset: TracePreset, positionOf: (entryId: string) => readonly [number, number]
): AmlPoint | undefined => {
  if (!preset.handset) return undefined;
  const [lat, lon] = offsetPoint(positionOf(preset.handset.entryId), preset.handset.offsetEastMeters, preset.handset.offsetNorthMeters);
  return { lat, lon, accuracyMeters: preset.handset.accuracyMeters };
};
