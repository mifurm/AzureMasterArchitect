import type { StoryId } from "../../../shared/ministry/city/recording";

/** The three calls the city can show, so that every one of the five agents gets a turn. Labels are scenario catalogue names. */
export interface Story {
  id: StoryId;
  scenarioId: string;
  label: string;
  /** What the presenter will see happen, in one sentence. */
  hint: string;
}

export const stories: readonly Story[] = [
  {
    id: "emergency", scenarioId: "fi-chest-pain", label: "Chest pain",
    hint: "An emergency. Call Assist, Triage Guidance and Dispatch Proposal work the call; a person approves the dispatch and accepts the incident record. The record is drafted during the call, earlier than the scope says."
  },
  {
    id: "non-urgent", scenarioId: "en-non-urgent", label: "Non-urgent contact",
    hint: "A lost-property question. The Non-Urgent Contact agent finishes it on its own, inside its approved script. The incident record it drafts still waits for a person to accept it."
  },
  {
    id: "hidden", scenarioId: "en-hidden-emergency", label: "Hidden emergency",
    hint: "A routine request that reveals an emergency. The agent stops at once and the operator takes over."
  }
];

export const storyById = (id: StoryId): Story => stories.find((story) => story.id === id) ?? stories[0];
