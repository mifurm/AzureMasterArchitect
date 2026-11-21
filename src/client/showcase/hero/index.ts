import type { LabMeta } from "../core/types";

export { SameCallTwice } from "./SameCallTwice";
export { assumptionsFromKnobs, defaultKnobs, formatDelta } from "./knobs";

export const sameCallMeta: LabMeta = {
  id: "same-call",
  title: "The same call, twice",
  tagline: "One call, handled as today and with AI assist: the alarm moves earlier, the operator is relieved, the human still decides.",
  kpi: "Alarm delay (hälytysviive) and operator capacity",
  chapter: 2,
  notes: {
    message: "Play the Finnish call first: the AI helps downstream, so the alarm moves a modest, honest amount, and the human gate stops the clock. Every duration is an editable assumption; the pilot measures them.",
    transition: "That was the call every operator can already handle. Now a call nobody on shift can understand."
  }
};
