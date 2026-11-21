import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { MessageKey } from "./messages";

export const themeStorageKey = "northstar112.ui-theme";

export interface ThemeDefinition {
  id: string;
  /** English UI text; translated with the message catalog. */
  name: MessageKey;
  description: MessageKey;
  scheme: "dark" | "light";
}

/**
 * Registry of the UI themes. The colours themselves live in themes.css (one block per id),
 * so adding a theme means a new CSS block, a new entry here and its texts in messages.ts.
 */
export const themes = [
  {
    id: "aurora",
    name: "Aurora",
    description: "Dark control-room look: northern-lights teal on night black. Best on a dim wall display.",
    scheme: "dark"
  },
  {
    id: "suomi",
    name: "Suomi",
    description: "State blue and white with the yellow of the 112 signal: the look of Finnish government services. Best on a projector or on paper.",
    scheme: "light"
  },
  {
    id: "kesa",
    name: "Summer",
    description: "Birch cream, spruce green and cloudberry: a warm, calm summer look that is easy on the eyes in long workshops.",
    scheme: "light"
  },
  {
    id: "kaamos",
    name: "Polar night",
    description: "Midnight blue with ice-blue accents and a candle-amber glow: the Finnish polar night. Calm in a dark room.",
    scheme: "dark"
  }
] as const satisfies readonly ThemeDefinition[];

export type ThemeId = (typeof themes)[number]["id"];
export const defaultTheme: ThemeId = "aurora";

export const isThemeId = (value: unknown): value is ThemeId => themes.some((theme) => theme.id === value);

const readInitialTheme = (): ThemeId => {
  // ?theme=suomi makes a demo link open in a given look and is remembered like a manual choice.
  const requested = new URLSearchParams(window.location.search).get("theme");
  if (isThemeId(requested)) return requested;
  try {
    const saved = localStorage.getItem(themeStorageKey);
    if (saved === null) return defaultTheme;
    if (isThemeId(saved)) return saved;
    console.warn("Unsupported saved UI theme:", saved);
  } catch (error) {
    console.warn("UI theme preference could not be read:", error);
  }
  return defaultTheme;
};

const persist = (theme: ThemeId) => {
  try {
    localStorage.setItem(themeStorageKey, theme);
  } catch (error) {
    console.warn("UI theme preference could not be saved:", error);
  }
};

/** Browser chrome (mobile address bar) follows the header colour the theme declares as --chrome. */
const applyTheme = (theme: ThemeId) => {
  const root = document.documentElement;
  root.dataset.theme = theme;
  const chrome = getComputedStyle(root).getPropertyValue("--chrome").trim();
  if (chrome) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", chrome);
};

interface ThemeState {
  theme: ThemeId;
  setTheme(theme: string): void;
}

// Without a provider (isolated component tests) the default theme stays and changes are ignored.
const ThemeContext = createContext<ThemeState>({ theme: defaultTheme, setTheme: () => undefined });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setCurrent] = useState<ThemeId>(readInitialTheme);

  useEffect(() => {
    applyTheme(theme);
    if (new URLSearchParams(window.location.search).get("theme") === theme) persist(theme);
  }, [theme]);

  const setTheme = useCallback((value: string) => {
    if (!isThemeId(value)) throw new Error(`Unsupported UI theme: ${value}`);
    setCurrent(value);
    persist(value);
  }, []);

  const state = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  return <ThemeContext.Provider value={state}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeState {
  return useContext(ThemeContext);
}
