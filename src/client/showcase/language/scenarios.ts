import { ukrainianCollapseScript, type CallScript, type RevealKind } from "../../../shared/ministry/core/scripts";
import { unsupportedLanguageSentences } from "../../../shared/ministry/language/heldout-sentences";
import { arabicScript, russianScript, samiScript, swedishScript } from "../../../shared/ministry/language/scripts";

export type ScenarioId = "uk" | "ru" | "ar" | "sv" | "sme";
export type PickerId = ScenarioId | "own";

export interface Scenario {
  id: ScenarioId;
  /** Picker label. */
  label: string;
  script: CallScript;
  /** Extra explanation attached to a fact kind, for facts where the AI does more than copy words. */
  factNotes?: Partial<Record<RevealKind, string>>;
}

export const scenarios: readonly Scenario[] = [
  { id: "uk", label: "Ukrainian", script: ukrainianCollapseScript },
  { id: "ru", label: "Russian", script: russianScript },
  { id: "ar", label: "Arabic", script: arabicScript },
  {
    id: "sv", label: "Swedish", script: swedishScript,
    factNotes: {
      location: "The caller says Åbo and Auragatan; the record needs the Finnish names Turku and Aurakatu. The AI proposes the normalised address and the operator confirms it."
    }
  },
  { id: "sme", label: "Northern Sámi", script: samiScript }
];

export const scenarioById = (id: ScenarioId): Scenario => {
  const found = scenarios.find((scenario) => scenario.id === id);
  if (!found) throw new Error(`Unknown scenario ${id}`);
  return found;
};

export const factLabels: Record<RevealKind, string> = {
  incident: "Incident",
  consciousness: "Consciousness",
  breathing: "Breathing",
  location: "Location",
  "patient-age": "Patient age",
  callback: "Callback number",
  "caller-name": "Caller name",
  onset: "Onset"
};

export type PresetGroup = "supported" | "careful" | "limitation";

export interface Preset {
  id: string;
  label: string;
  text: string;
  /** English gloss by the lab author; not validated by a native speaker. */
  gloss: string;
  group: PresetGroup;
  /** Shown while the preset is active. */
  note?: string;
}

const samiLine = samiScript.lines.find((line) => line.id === "sme-2");

/** The sentences are new: they are neither training text nor held-out text of the identifier. */
export const presets: readonly Preset[] = [
  {
    id: "uk", label: "Ukrainian", group: "supported",
    text: "Мій батько впав і не відповідає, будь ласка, приїжджайте швидше.",
    gloss: "My father fell and is not answering, please come quickly."
  },
  {
    id: "ru", label: "Russian", group: "supported",
    text: "Мой отец упал и не отвечает, пожалуйста, приезжайте быстрее.",
    gloss: "My father fell and is not answering, please come quickly."
  },
  {
    id: "ar", label: "Arabic", group: "supported",
    text: "والدي سقط ولا يرد علي، أرجوكم أرسلوا سيارة إسعاف بسرعة.",
    gloss: "My father fell and does not answer me, please send an ambulance quickly."
  },
  {
    id: "sv", label: "Swedish", group: "supported",
    text: "Min pappa har ramlat och han svarar inte, skicka en ambulans.",
    gloss: "My dad has fallen and he is not answering, send an ambulance."
  },
  {
    id: "sme", label: "Northern Sámi", group: "supported",
    text: samiLine?.text ?? "Veahkki! Mu eadni gahčai ja ii vástit.",
    gloss: samiLine?.translations.en ?? "Help! My mother fell and does not answer.",
    note: "Recognised from text only. Azure cannot transcribe Northern Sámi speech, so in a live call this verdict has to come from a Sámi-aware component or from the operator."
  },
  {
    id: "de", label: "German", group: "careful",
    text: unsupportedLanguageSentences.de[0],
    gloss: "My father has fallen and is not answering, please send an ambulance.",
    note: "German is not one of the seven languages. The identifier has no German label and must not pretend otherwise: the operator confirms the language with the caller."
  },
  {
    id: "short", label: "Short fragment", group: "careful",
    text: "Помогите, пожалуйста",
    gloss: "Help, please.",
    note: "Two words are too little speech: the identifier says so instead of guessing, and the operator confirms the language."
  },
  {
    id: "mixed", label: "Mixed fragment", group: "careful",
    text: "Apua, help, помогите",
    gloss: "Help (Finnish), help (English), help (Russian).",
    note: "Three languages in three words, in two scripts: too little speech and mixed scripts, so the operator asks."
  },
  {
    id: "no", label: "Norwegian", group: "limitation",
    text: "Faren min har falt og svarer ikke, vi trenger ambulanse nå.",
    gloss: "My father has fallen and does not answer, we need an ambulance now.",
    note: "Norwegian is a close relative of Swedish and the identifier only has seven labels, so it calls this Swedish with high confidence. A human who hears the caller notices; this is why the route is only a recommendation."
  },
  {
    id: "bg", label: "Bulgarian", group: "limitation",
    text: "Баща ми падна и не отговаря, моля изпратете линейка веднага.",
    gloss: "My father fell and is not answering, please send an ambulance immediately.",
    note: "Bulgarian is close to Russian and uses the same script, so it is labelled Russian with high confidence. The interpreter requested in parallel and the operator are the safety net."
  }
];

export const presetGroups: readonly { group: PresetGroup; title: string }[] = [
  { group: "supported", title: "The five call languages" },
  { group: "careful", title: "Needs care: unsupported or too short" },
  { group: "limitation", title: "Known limitation: close relatives" }
];
