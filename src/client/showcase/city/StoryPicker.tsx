import { useId } from "react";
import type { StoryId } from "../../../shared/ministry/city/recording";
import { useI18n } from "../../i18n";
import { storyById, stories } from "./stories";

/** Which call to show. Toggle buttons rather than radios: choosing one can start a call, so arrow keys must not choose by passing over it. */
export function StoryPicker({ value, onPick, disabled = false }: { value: StoryId; onPick(story: StoryId): void; disabled?: boolean }) {
  const { tr } = useI18n();
  const hintId = useId();
  return (
    <div className="demo-story-picker">
      <div className="demo-stories" role="group" aria-label={tr("Choose the call")} aria-describedby={hintId}>
        {stories.map((story) => (
          <button key={story.id} type="button" aria-pressed={story.id === value} className={story.id === value ? "active" : ""}
            disabled={disabled} onClick={() => onPick(story.id)}>
            {tr(story.label)}
          </button>
        ))}
      </div>
      <p id={hintId} className="demo-story-hint">{tr(storyById(value).hint)}</p>
    </div>
  );
}
