import { actual2025, targets } from "../../../shared/ministry/core/baseline";
import type { LabMeta } from "../core/types";

export { ChannelsLab } from "./ChannelsLab";
export { NonUrgentLab } from "./NonUrgentLab";

export const nonUrgentMeta: LabMeta = {
  id: "non-urgent",
  title: "The calls that do not belong",
  tagline: "About a fifth of what reaches 112 does not belong there: the AI may redirect the obvious ones, never an emergency, and the lab shows false containment first.",
  kpi: `Notifications per duty FTE and cost per notification (the ${actual2025.notBelongingToEmergencyNumber.toLocaleString("en-GB")} that do not belong at 112)`,
  chapter: null,
  notes: {
    message:
      `Start with the number that must be zero: emergencies the AI contained. It is zero on the synthetic set, and the page says why that is not proof of zero (the 95% upper bound is printed next to it). ` +
      `Then break it on purpose: pick the pharmacy-question-with-a-collapsed-friend example and watch the override fire, with the scorer's own verdict shown underneath. ` +
      `The held-out half contains less than the tuned half, and the page says that too. The value table is modelled from the published ${actual2025.notBelongingToEmergencyNumber.toLocaleString("en-GB")} and an editable handling time nobody has measured.`,
    transition:
      "Wrong-authority calls are the volume. The next question is the channels where the caller may not be able to speak at all: eCall, text and devices, where the AI only ever recommends."
  }
};

export const channelsMeta: LabMeta = {
  id: "channels",
  title: "eCall, text, devices and real-time text",
  tagline: "Where a person may be unable to speak, the AI only recommends, and real-time text lets it read while the message is typed.",
  kpi: `eCall and emergency-text load; real-time text deadline ${targets.realTimeTextDeadline}`,
  chapter: null,
  notes: {
    message:
      "Four channels, each with its published fact and one rule: recommend only. Press play on the real-time text simulation: the typing is simulated, the detection is measured, and the emergency word is found long before the sender finishes. " +
      "Smart-device alarms have no published Finnish number, and the page shows no number rather than an invented one.",
    transition:
      "Every one of these labs ends in the same place: a human decides, and the pilot measures what the AI could not. Next, the evidence the Ministry would need to approve one."
  }
};
