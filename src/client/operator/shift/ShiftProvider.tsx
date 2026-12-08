import { createContext, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { api } from "../../api";
import type { CallAudio } from "../voice/callAudio";
import { CallAudioProvider } from "../voice/CallAudioProvider";
import { ShiftStore, type ShiftState } from "./store";

const ShiftContext = createContext<ShiftStore | undefined>(undefined);

/**
 * Owns the shift for as long as the workstation is open. The store is created once and started and stopped with
 * the component, so React's development double-mount starts it twice without duplicating a call.
 */
export function ShiftProvider({ children, store: injected, audio }: { children: ReactNode; store?: ShiftStore; audio?: CallAudio }) {
  const [store] = useState(() => injected ?? new ShiftStore(api, { audio }));
  useEffect(() => {
    store.start();
    return () => {
      store.stop();
      audio?.endAll();
    };
  }, [store, audio]);
  return (
    <ShiftContext.Provider value={store}>
      <CallAudioProvider audio={audio}>{children}</CallAudioProvider>
    </ShiftContext.Provider>
  );
}

/** The store, for the actions: answer, hold, end, act on a call. It never changes, so it is safe in effects. */
export function useShift(): ShiftStore {
  const store = useContext(ShiftContext);
  if (!store) throw new Error("The shift provider is missing.");
  return store;
}

/** The shift as it is now; re-renders when a call, the queue or a session changes. */
export function useShiftState(): ShiftState {
  const store = useShift();
  return useSyncExternalStore(store.subscribe, store.getState);
}

/** One clock for every timer on screen, so they all tick together and a page of timers costs one interval. */
const subscribers = new Set<() => void>();
let ticker: ReturnType<typeof setInterval> | undefined;
let current = Date.now();

const subscribeToClock = (listener: () => void) => {
  subscribers.add(listener);
  if (!ticker) {
    current = Date.now();
    ticker = setInterval(() => {
      current = Date.now();
      for (const notify of subscribers) notify();
    }, 1000);
  }
  return () => {
    subscribers.delete(listener);
    if (!subscribers.size && ticker) {
      clearInterval(ticker);
      ticker = undefined;
    }
  };
};

/** The current time in milliseconds, refreshed once a second. */
export function useNow(): number {
  return useSyncExternalStore(subscribeToClock, () => current);
}
