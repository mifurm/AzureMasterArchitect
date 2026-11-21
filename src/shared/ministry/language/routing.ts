/**
 * Routing of a call by the identified language.
 *
 * Rules, applied in this order:
 * 1. Too little speech (`needsMoreSpeech`) or a confidence below 80% -> "confirm-language": ask the caller one
 *    short question in the likely languages and show no machine transcript until the answer is known. When most
 *    of the probability sits on languages that need an interpreter, the interpreter is requested in parallel
 *    (cancelling an unneeded request is cheap; a minutes-long wait for the interpreter is not).
 * 2. "unknown" (a script or alphabet that no supported language uses) -> "human-interpreter-now".
 * 3. Finnish, Swedish, English -> "native": the operator handles the call directly. English is handled
 *    without interpretation.
 * 4. A language that Azure Speech and Translator do not offer (Northern Sámi) -> "human-interpreter-now" with
 *    no machine transcript or translation at all: anything shown would be fabricated.
 * 5. Russian, Ukrainian, Arabic -> "ai-bridge-with-interpreter": live translation supports the operator while
 *    the interpreter is requested IN PARALLEL. The interpreter is still required; the bridge shortens the wait,
 *    it never replaces the interpreter.
 *
 * The routing is a recommendation for the operator, not a decision taken without a human. It inherits every
 * limitation of the text identifier (lang-id.ts): it has seen only synthetic text, and in a live call the
 * Northern Sámi verdict would need a Sámi-aware component or the operator's own judgment, because Azure cannot
 * transcribe Sámi speech.
 */
import { isAzureSupported, languageList, languages, requiresInterpreter, type LangCode } from "../core/languages.js";
import type { LanguageIdResult } from "./lang-id.js";

export type LanguageRoute = "native" | "ai-bridge-with-interpreter" | "human-interpreter-now" | "confirm-language";

export const languageRouteLabels: Record<LanguageRoute, string> = {
  native: "Native handling",
  "ai-bridge-with-interpreter": "AI bridge while the interpreter connects",
  "human-interpreter-now": "Human interpreter now",
  "confirm-language": "Confirm the language"
};

export interface LanguageRouting {
  route: LanguageRoute;
  /** One sentence for the operator. */
  reason: string;
  caveats: string[];
  /** True when an interpreter request should be placed right away, in parallel with anything else. */
  interpreterShouldBeRequestedImmediately: boolean;
  /** False when showing a machine transcript or translation would be unsafe or fabricated. */
  machineTranscriptAllowed: boolean;
  /** Languages for the one short confirmation question; only filled for "confirm-language". */
  confirmLanguages: LangCode[];
}

/** What the router needs from a language identification result. */
export interface RoutingInput {
  top: LanguageIdResult["top"];
  confidence: number;
  needsMoreSpeech: boolean;
  /** Refines the confirmation question and the runner-up caveat; without it only `top` is considered. */
  probabilities?: LanguageIdResult["probabilities"];
}

/** Below this confidence the language is confirmed with the caller instead of being routed automatically. */
export const CONFIRM_BELOW_CONFIDENCE = 0.8;

/** Minimum probability for a language to be offered in the confirmation question or named as runner-up. */
const LIKELY_FROM = 0.1;
const MAX_CONFIRM_LANGUAGES = 3;
const DEFAULT_CONFIRM_LANGUAGES: readonly LangCode[] = ["fi", "sv", "en"];
const INTERPRETER_MASS_FROM = 0.5;

const percent = (value: number): number => Math.round(value * 100);

const nameOf = (code: LangCode): string => languages[code].englishName;

const probabilityOf = (input: RoutingInput, code: LangCode): number =>
  input.probabilities?.[code] ?? (code === input.top ? 1 : 0);

/** Languages with a meaningful probability, most probable first. */
const likelyLanguages = (input: RoutingInput): LangCode[] =>
  languageList
    .map((language) => language.code)
    .filter((code) => probabilityOf(input, code) >= LIKELY_FROM)
    .sort((a, b) => probabilityOf(input, b) - probabilityOf(input, a));

const NATIVE_REASON: Partial<Record<LangCode, string>> = {
  fi: "Finnish is the Agency's working language.",
  sv: "Swedish is handled by the operator directly.",
  en: "English calls are handled without interpretation."
};

const NATIVE_CAVEATS: Partial<Record<LangCode, string[]>> = {
  sv: ["Azure Speech offers sv-SE only, not Finland-Swedish; treat any machine transcript as an aid."]
};

const BRIDGE_CAVEATS: Partial<Record<LangCode, string>> = {
  ru: "Russian and Ukrainian are easily confused in short utterances; confirm if the identification changes.",
  uk: "Russian and Ukrainian are easily confused in short utterances; confirm if the identification changes.",
  ar: "Arabic dialect variation is large and no Azure locale is validated for 112 audio."
};

const confirmLanguage = (input: RoutingInput): LanguageRouting => {
  const likely = input.top === "unknown" ? [] : likelyLanguages(input).slice(0, MAX_CONFIRM_LANGUAGES);
  const confirmLanguages = likely.length ? likely : [...DEFAULT_CONFIRM_LANGUAGES];
  const interpreterMass = languageList
    .filter((language) => requiresInterpreter(language.code))
    .reduce((sum, language) => sum + probabilityOf(input, language.code), 0);
  const requestInterpreter = input.top !== "unknown" && interpreterMass >= INTERPRETER_MASS_FROM;
  const caveats = [
    `Ask one short question in: ${confirmLanguages.map(nameOf).join(", ")}.`,
    "No machine transcript or translation is shown until the language is confirmed."
  ];
  if (requestInterpreter) {
    caveats.push("Most of the probability is on languages that need an interpreter, so one is requested in parallel; cancel it if the caller turns out to speak Finnish, Swedish or English.");
  }
  return {
    route: "confirm-language",
    reason: input.needsMoreSpeech
      ? "Too little speech to identify the language reliably."
      : `Language identification is only ${percent(input.confidence)}% confident (below ${percent(CONFIRM_BELOW_CONFIDENCE)}%).`,
    caveats,
    interpreterShouldBeRequestedImmediately: requestInterpreter,
    machineTranscriptAllowed: false,
    confirmLanguages
  };
};

const humanInterpreterNow = (top: LangCode | "unknown"): LanguageRouting => ({
  route: "human-interpreter-now",
  reason: top === "unknown"
    ? "The language could not be matched to any language the platform supports."
    : `${nameOf(top)} is not offered by Azure Speech or Translator.`,
  caveats: [
    "Do not show a machine transcript or translation: it would be fabricated.",
    ...(top === "sme"
      ? ["Azure cannot transcribe Northern Sámi speech, so in a live call this verdict has to come from a Sámi-aware component or from the operator."]
      : [])
  ],
  interpreterShouldBeRequestedImmediately: true,
  machineTranscriptAllowed: false,
  confirmLanguages: []
});

const aiBridge = (input: RoutingInput, top: LangCode): LanguageRouting => {
  const runnerUp = likelyLanguages(input).find((code) => code !== top);
  const languageCaveat = BRIDGE_CAVEATS[top];
  return {
    route: "ai-bridge-with-interpreter",
    reason: `${nameOf(top)} is offered by Azure Speech and Translator, so live translation can bridge the wait for the interpreter.`,
    caveats: [
      "The interpreter is still required: the bridge shortens the wait, it never replaces the interpreter.",
      "Machine translation is unverified until the interpreter confirms it and has not been validated on real 112 audio.",
      ...(languageCaveat ? [languageCaveat] : []),
      ...(runnerUp ? [`The identifier ranks ${nameOf(runnerUp)} second (${percent(probabilityOf(input, runnerUp))}%).`] : [])
    ],
    interpreterShouldBeRequestedImmediately: true,
    machineTranscriptAllowed: true,
    confirmLanguages: []
  };
};

export const routeForLanguage = (result: RoutingInput): LanguageRouting => {
  const { top } = result;
  if (result.needsMoreSpeech || result.confidence < CONFIRM_BELOW_CONFIDENCE) return confirmLanguage(result);
  if (top === "unknown") return humanInterpreterNow(top);
  if (!requiresInterpreter(top)) {
    return {
      route: "native",
      reason: NATIVE_REASON[top] ?? `${nameOf(top)} is handled by the operator directly.`,
      caveats: NATIVE_CAVEATS[top] ?? [],
      interpreterShouldBeRequestedImmediately: false,
      machineTranscriptAllowed: true,
      confirmLanguages: []
    };
  }
  return isAzureSupported(top) ? aiBridge(result, top) : humanInterpreterNow(top);
};
