import { useId, type KeyboardEvent } from "react";
import type { StoryId } from "../../../shared/ministry/city/recording";
import { useI18n } from "../../i18n";
import { storyById, stories } from "./stories";

/**
 * Which call to show. Toggle buttons rather than radios: choosing one can start a call, so arrow keys must not choose by
 * passing over it. They move the focus along the buttons and stay here: the Showcase would otherwise read them as a move to
 * another chapter.
 */
export function StoryPicker({ value, onPick, disabled = false }: { value: StoryId; onPick(story: StoryId): void; disabled?: boolean }) {
  const { tr } = useI18n();
  const hintId = useId();
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, Home: -Infinity, End: Infinity };
    if (!(event.key in keys) || event.altKey || event.ctrlKey || event.metaKey) return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
    const index = buttons.indexOf(event.target as HTMLButtonElement);
    if (index === -1) return;
    event.preventDefault();
    event.stopPropagation();
    const step = keys[event.key];
    buttons[step === Infinity ? buttons.length - 1 : step === -Infinity ? 0 : (index + step + buttons.length) % buttons.length].focus();
  };
  return (
    <div className="demo-story-picker">
      <div className="demo-stories" role="group" aria-label={tr("Choose the call")} aria-describedby={hintId} onKeyDown={move}>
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
