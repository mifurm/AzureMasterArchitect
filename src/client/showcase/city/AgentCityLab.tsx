import { useState } from "react";
import type { StoryId } from "../../../shared/ministry/city/recording";
import { LabFrame } from "../core";
import type { LabMeta } from "../core/types";
import { RecordedCity } from "./RecordedCity";
import { StoryPicker } from "./StoryPicker";

export const agentCityMeta: LabMeta = {
  id: "agent-city",
  title: "The five agents at work",
  tagline: "Watch the five agents of the scope work one call, each inside the autonomy the scope allows it, and see where a person has to decide.",
  kpi: "Human oversight of every consequential decision (AI Act Article 14) and the scope's autonomy levels L1 to L3",
  chapter: null,
  notes: {
    message:
      "Pick a call and press play. This is a recording of the real API, so it works with no server and says so. Every building is one of the five agents in the scope; its storeys are the autonomy the scope allows it, and the dashed storey is the 'approximately'. " +
      "Watch what moves: only what the call's session recorded. At the barrier, press the button as the operator would: the unit leaves only after the person's approval is in the ledger. " +
      "Then open Test the gate for the server's own refusals, and If asked for the awkward questions, including that nobody signs in to this proof of concept.",
    transition:
      "The city shows who does what and who decides. For the live version with a real call, run the Business demo. The next question is whether the person can truly stay in charge: the trust cockpit measures that on you."
  }
};

/** The city with no server behind it: a recording of the real API, for a room where the live demo cannot run. */
export function AgentCityLab() {
  const [story, setStory] = useState<StoryId>("emergency");
  return (
    <LabFrame
      eyebrow="More labs · The five agents"
      title="The five agents at work"
      subtitle="Each building is an agent from the scope. Its storeys are the autonomy the scope allows it, and what moves is what the call recorded."
    >
      <StoryPicker value={story} onPick={setStory} />
      <RecordedCity key={story} story={story} />
    </LabFrame>
  );
}
