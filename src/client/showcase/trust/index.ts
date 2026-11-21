import type { LabMeta } from "../core/types";
import { aiActDate } from "./content";

export { TrustCockpitLab } from "./TrustCockpitLab";

export const trustCockpitMeta: LabMeta = {
  id: "trust-cockpit",
  title: "Who is in charge?",
  tagline: "Feel automation bias on yourself, measure it with honest intervals, and see the controls that keep a person, not the AI, in charge of every 112 decision.",
  kpi: `Effective human oversight and automation bias (AI Act Article 14; high-risk obligations apply from ${aiActDate})`,
  chapter: 6,
  notes: {
    message:
      "Do the challenge yourself: the AI pre-fills each record and in a few of them plants one realistic error. The numbers are measured on you, with intervals, " +
      "and the lab says plainly when a session is too small to prove anything. Then show the autonomy dial: dispatch can never pass a human's approval, " +
      "take-back is instant and logged, and a breached metric demotes a task by itself.",
    transition:
      "That is oversight by design; the pilot year is the evidence year, and it has to be measured on real operators over weeks. Next: what happens to the call when the AI itself fails?"
  }
};
