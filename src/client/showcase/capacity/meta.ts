import { actual2025, targets } from "../../../shared/ministry/core/baseline";
import type { LabMeta } from "../core/types";

export const surgeTwinMeta: LabMeta = {
  id: "surge-twin",
  title: "The surge twin",
  tagline: "Stress the six-centre network and watch the Ministry's own KPIs move — with and without AI.",
  kpi: "Mean answer time < 10 s; 95% within 30 s; notifications per duty FTE",
  chapter: 8,
  notes: {
    message: `Speed is already green: ${actual2025.meanAnswerSeconds} seconds against a ${targets.meanAnswerSecondsBelow}-second target, so the red numbers are efficiency. The twin shows that the assistant which frees operator time also buys resilience under stress, and it shows openly where AI does not save you, like a five-minute alert spike. Everything is modelled from the published 2025 results; nothing here is a measured gain.`,
    transition: "That is what the hypothesis is worth if it holds, in the Ministry's own units. Before anything is measured on real calls, an auditor will ask what evidence exists: the next lab generates it from the running system, gaps included."
  }
};
