import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

/** The two ways into the product, plus the entry screen that offers them. */
export type AppMode = "launcher" | "operator" | "demo";

const isChosenMode = (value: unknown): value is Exclude<AppMode, "launcher"> =>
  value === "operator" || value === "demo";

/** `?mode=operator` or `?mode=demo` opens a mode directly; anything else shows the launcher. */
export const readMode = (search: string = window.location.search): AppMode => {
  const value = new URLSearchParams(search).get("mode");
  return isChosenMode(value) ? value : "launcher";
};

/** The current address with the mode swapped, so `?theme=` and other parameters survive a switch. */
export const addressForMode = (mode: AppMode, href: string = window.location.href): string => {
  const url = new URL(href);
  if (mode === "launcher") url.searchParams.delete("mode");
  else url.searchParams.set("mode", mode);
  return `${url.pathname}${url.search}${url.hash}`;
};

interface ModeState {
  mode: AppMode;
  setMode(mode: AppMode): void;
}

const ModeContext = createContext<ModeState | undefined>(undefined);

export function ModeProvider({ initialMode, children }: { initialMode?: AppMode; children: ReactNode }) {
  const [mode, setCurrent] = useState<AppMode>(() => initialMode ?? readMode());

  // The browser's back and forward buttons move between the launcher and the modes.
  useEffect(() => {
    const onPopState = () => setCurrent(readMode());
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const setMode = useCallback((next: AppMode) => {
    setCurrent(next);
    try {
      window.history.pushState(null, "", addressForMode(next));
    } catch (error) {
      // A blocked history API only costs the deep link; the mode still changes.
      console.warn("The address could not be updated for the new mode:", error);
    }
  }, []);

  const state = useMemo(() => ({ mode, setMode }), [mode, setMode]);
  return <ModeContext.Provider value={state}>{children}</ModeContext.Provider>;
}

export function useAppMode(): ModeState {
  const context = useContext(ModeContext);
  if (!context) throw new Error("The application mode provider is missing.");
  return context;
}

/** For a component that may be shown on its own, in a test or a story, without the mode provider around it. */
export const useOptionalAppMode = (): ModeState | undefined => useContext(ModeContext);
