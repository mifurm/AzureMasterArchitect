import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

/**
 * What the keyboard can do right now, as far as the status bar's key legend is concerned: nothing on the desk, a call
 * open, a response waiting for the operator, or an alert armed and waiting for its confirmation.
 */
export type KeyContext = "none" | "call" | "deciding" | "armed";

interface KeyContextValue { context: KeyContext; setContext(context: KeyContext): void }

const Context = createContext<KeyContextValue>({ context: "none", setContext: () => undefined });

/** The call column owns the state; the status bar only reads it, so its legend says what Enter does right now. */
export function KeyContextProvider({ children }: { children: ReactNode }) {
  const [context, setContext] = useState<KeyContext>("none");
  const value = useMemo(() => ({ context, setContext }), [context]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useKeyContext = (): KeyContextValue => useContext(Context);
