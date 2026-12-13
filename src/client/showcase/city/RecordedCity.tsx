import { useEffect, useState } from "react";
import type { StoryId } from "../../../shared/ministry/city/recording";
import type { SimulationSession } from "../../../shared/types";
import { useI18n } from "../../i18n";
import { CityPanel } from "./CityPanel";
import { useRecordingState } from "./useRecording";

/** How long each recorded step stays before the next one, so a whole step plays out as it does in a live call. */
const PACE_MS = 3600;

/**
 * The city fed by a recording of the real API instead of a live call: the same scene, the same proof drawer, the same
 * rule that nothing moves but what a session recorded. The person's steps wait for a press, as they do live.
 * Give it a `key` per story.
 */
export function RecordedCity({ story, onSession }: {
  story: StoryId;
  /** Told which step of the recording is on the stage, and told of none when it leaves: a page that draws something beside the city follows it. */
  onSession?: (session: SimulationSession | undefined) => void;
}) {
  const { tr } = useI18n();
  const { recording, failed, retry } = useRecordingState();
  const [index, setIndex] = useState(-1);
  const [again, setAgain] = useState(false);
  const steps = recording?.stories[story].steps ?? [];
  const next = steps[index + 1];
  const session = index >= 0 ? steps[index]?.session : undefined;

  useEffect(() => {
    onSession?.(session);
    return () => onSession?.(undefined);
  }, [session, onSession]);

  useEffect(() => {
    if (index < 0 || next?.by !== "advance") return undefined;
    const timer = window.setTimeout(() => setIndex((value) => value + 1), PACE_MS);
    return () => window.clearTimeout(timer);
  }, [index, next?.by]);

  // A replay first empties the city, so the first step is not drawn as a change from the last one.
  useEffect(() => {
    if (again && index === -1) {
      setAgain(false);
      setIndex(0);
    }
  }, [again, index]);

  const personsTurn = next !== undefined && next.by !== "advance";
  return (
    <>
      {failed && !recording && (
        <div className="demo-failure" role="alert">
          <div>
            <strong>{tr("The recording could not be loaded")}</strong>
            <span>{tr("It is a separate file that the page fetches when it is needed, and the connection to the server may be down. Check the connection, then try again.")}</span>
          </div>
          <div className="demo-failure-actions">
            <button className="primary-button" type="button" onClick={retry}>{tr("Try again")}</button>
          </div>
        </div>
      )}
      <CityPanel
        recorded
        recording={recording}
        session={session}
        starting={!recording && !failed}
        onStart={recording ? () => setIndex(0) : undefined}
        onDecide={personsTurn ? () => setIndex((value) => value + 1) : undefined}
      />
      {index >= 0 && !next && (
        <p className="cty-replay">
          <button type="button" className="ghost-button" onClick={() => { setIndex(-1); setAgain(true); }}>
            <span aria-hidden="true">↻</span> {tr("Replay this call")}
          </button>
        </p>
      )}
    </>
  );
}
