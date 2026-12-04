import { useEffect, useState } from "react";
import type { CityRecording } from "../../../shared/ministry/city/recording";
import { loadRecording } from "./recordingLoader";

export interface RecordingState {
  recording?: CityRecording;
  /** The recording could not be fetched. Nothing is waiting for it any more, and `retry` asks again. */
  failed: boolean;
  retry(): void;
}

export function useRecordingState(enabled = true): RecordingState {
  const [recording, setRecording] = useState<CityRecording>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!enabled || recording) return undefined;
    let current = true;
    setFailed(false);
    loadRecording()
      .then((loaded) => { if (current) setRecording(loaded); })
      .catch((error: unknown) => {
        console.error("The recorded run could not be loaded.", error);
        if (current) setFailed(true);
      });
    return () => { current = false; };
  }, [enabled, recording, attempt]);
  return { recording, failed, retry: () => setAttempt((value) => value + 1) };
}

export const useRecording = (enabled = true): CityRecording | undefined => useRecordingState(enabled).recording;
