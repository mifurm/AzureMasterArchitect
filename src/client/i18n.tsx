import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";
import { messages, type MessageKey } from "./messages";
import { polishMessages } from "./messages-pl";
import { translateDynamic } from "./messages.dynamic";

const locales = { en: "en-GB", fi: "fi-FI", sv: "sv-FI", pl: "pl-PL" } as const;
export type UiLanguage = keyof typeof locales;
export const languageStorageKey = "northstar112.ui-language";
const isLanguage = (value: string): value is UiLanguage => Object.hasOwn(locales, value);

/** The interface languages in the order the pickers list them: the short label of the segmented control, the language's own name and its English name (a catalogue key). */
export const interfaceLanguages: readonly { id: UiLanguage; label: string; name: string; english: string }[] = [
  { id: "fi", label: "FI", name: "Suomi", english: "Finnish" },
  { id: "sv", label: "SV", name: "Svenska", english: "Swedish" },
  { id: "en", label: "EN", name: "English", english: "English" },
  { id: "pl", label: "PL", name: "Polski", english: "Polish" }
];

const catalogueText = (language: Exclude<UiLanguage, "en">, key: MessageKey): string =>
  language === "pl" ? polishMessages[key] : messages[key][language === "fi" ? 0 : 1];

export const translate = (
  language: UiLanguage,
  key: MessageKey,
  values: Record<string, string | number> = {}
): string => {
  const template = language === "en" ? key : catalogueText(language, key);
  return template.replace(/\{(\w+)\}/g, (_placeholder, name: string) => {
    if (!Object.hasOwn(values, name)) {
      throw new Error(`Missing translation value: ${name}`);
    }
    return String(values[name]);
  });
};

const hasTranslation = (value: string): value is MessageKey =>
  Object.hasOwn(messages, value);

/**
 * Runtime text in the language of the screen: an exact catalogue entry, else a known sentence shape with its values
 * translated inside, else the text as recorded. Caller statements and what a person typed are never passed through here.
 */
export const localise = (language: UiLanguage, value: string): string => {
  if (hasTranslation(value)) return translate(language, value);
  if (language === "en") return value;
  return translateDynamic(language, value, (inner) => localise(language, inner)) ?? value;
};

const readPreference = (): { language: UiLanguage; storageWarning: boolean } => {
  try {
    const saved = localStorage.getItem(languageStorageKey);
    if (saved === null) return { language: "en", storageWarning: false };
    if (isLanguage(saved)) return { language: saved, storageWarning: false };
    console.warn("Unsupported saved interface language:", saved);
    return { language: "en", storageWarning: true };
  } catch (error) {
    console.warn("Interface language preference could not be read:", error);
    return { language: "en", storageWarning: true };
  }
};

const useLanguageState = () => {
  const [preference, setPreference] = useState(readPreference);
  const { language, storageWarning } = preference;
  useEffect(() => {
    document.documentElement.lang = language;
    try {
      localStorage.setItem(languageStorageKey, language);
    } catch (error) {
      console.warn("Interface language preference could not be saved:", error);
      setPreference((current) => ({ ...current, storageWarning: true }));
    }
  }, [language]);

  return useMemo(() => ({
    language,
    locale: locales[language],
    storageWarning,
    setLanguage: (value: string) => {
      if (!isLanguage(value)) throw new Error(`Unsupported interface language: ${value}`);
      setPreference({ language: value, storageWarning: false });
    },
    t: (key: MessageKey, values?: Record<string, string | number>) =>
      translate(language, key, values),
    // Runtime labels may be localized; caller statements and audit evidence stay unchanged.
    tr: (value: string): string => localise(language, value)
  }), [language, storageWarning]);
};

const I18nContext = createContext<ReturnType<typeof useLanguageState> | undefined>(undefined);

export function I18nProvider({ children }: { children: ReactNode }) {
  const state = useLanguageState();
  return <I18nContext.Provider value={state}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) throw new Error("UI language provider is missing.");
  return context;
}
