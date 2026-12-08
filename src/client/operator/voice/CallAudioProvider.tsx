import { createContext, useContext, useSyncExternalStore, type ReactNode } from "react";
import type { AudioSnapshot, CallAudio } from "./callAudio";

const CallAudioContext = createContext<CallAudio | undefined>(undefined);

/** Makes the shift's call audio available to the screen. Without it (in a test, say) nothing about sound is drawn. */
export function CallAudioProvider({ audio, children }: { audio?: CallAudio; children: ReactNode }) {
  return <CallAudioContext.Provider value={audio}>{children}</CallAudioContext.Provider>;
}

export const useCallAudio = (): CallAudio | undefined => useContext(CallAudioContext);

const never = () => () => undefined;
const nothing = () => undefined;

/** What the operator is hearing, or nothing where the page has no call audio. */
export function useAudioSnapshot(): AudioSnapshot | undefined {
  const audio = useCallAudio();
  return useSyncExternalStore(audio ? audio.subscribe : never, audio ? audio.getSnapshot : nothing);
}
