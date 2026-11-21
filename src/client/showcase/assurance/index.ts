import type { LabMeta } from "../core/types";

export { QaCopilotLab } from "./QaCopilotLab";
export { EvidencePackLab } from "./EvidencePackLab";
export { PilotDesignLab } from "./PilotDesignLab";

export const qaCopilotMeta: LabMeta = {
  id: "qa-copilot",
  title: "Quality at 100% coverage",
  tagline: "Every call reviewed, every operator coached — the measurement Mittari 4 needs.",
  kpi: "Risk-assessment relevance (Mittari 4)",
  chapter: null,
  notes: {
    message: "Every call is read against a seven-item rubric and every verdict quotes the exact words behind it, so a supervisor can disagree in seconds. A 3% manual sample touches only a few operators; the copilot reaches every one, and the agreement experiment says how far to trust it. The calls are synthetic: this proves the mechanism, and the relevance measure of Mittari 4 needs real outcome data from STM and THL.",
    transition: "Quality review happens after the call, which is the lowest-risk place to start. The next question is what the Ministry must be able to show an auditor, and the evidence pack answers it with the gaps left in."
  }
};

export const evidencePackMeta: LabMeta = {
  id: "evidence-pack",
  title: "AI Act evidence pack",
  tagline: "Annex III 5(d) dossier generated from the running system — gaps included.",
  kpi: "AI Act obligations from 2 Dec 2027",
  chapter: 9,
  notes: {
    message: "The dossier is generated, not written: it counts its own controls, checks that every cited file exists and adds live facts from the running system. It says plainly which articles are not started and that the classification of each capability is for counsel to confirm. Press Generate, open Article 14, then download the Markdown.",
    transition: "The gaps in the dossier set the pilot's agenda: evidence of human oversight, accuracy per language and a fundamental rights assessment. The last lab turns them into a measurable plan for 2027."
  }
};

export const pilotDesignMeta: LabMeta = {
  id: "pilot-design",
  title: "The 2027 pilot design",
  tagline: "Mittari 5 as a measurable plan: training room first, shadow next, human in command throughout.",
  kpi: "AI piloted in 2027 (Mittari 5)",
  chapter: 10,
  notes: {
    message: "Mittari 5 says pilot in 2027; this is how. A training room first, where real operators are measured without real calls, then shadow, then read-only assistance, each with gates, stop conditions and KPIs. The calculator shows how many scripted calls it takes to detect a 15% handling-time reduction, and why a crossover needs far fewer than comparing two groups.",
    transition: "Nothing here is a result: every threshold is a target and every level is something the pilot will measure. The next step is a decision rather than a demo: counsel's classification, an agreement with employee representatives and a named pilot owner."
  }
};
