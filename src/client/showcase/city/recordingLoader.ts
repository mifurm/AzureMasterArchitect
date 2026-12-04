import type { CityRecording } from "../../../shared/ministry/city/recording";

let loading: Promise<CityRecording> | undefined;

/**
 * The recorded run, fetched once and only when something needs it: it is a separate chunk of the build. A fetch that failed
 * is not remembered, so asking again tries again.
 */
export const loadRecording = (): Promise<CityRecording> => {
  loading ??= import("./recordings.json")
    .then((module) => module.default as unknown as CityRecording)
    .catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
  return loading;
};
