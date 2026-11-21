import type { LabMeta } from "../core";

export { BenchmarkLab, type BenchmarkLabProps } from "./BenchmarkLab";
export { BreakItLab, type BreakItLabProps } from "./BreakItLab";

export const benchmarkMeta: LabMeta = {
  id: "benchmark",
  title: "Run the benchmark",
  tagline: "Computed in front of you: how far a wrong transcript travels before a human catches it.",
  kpi: "Critical-entity accuracy and silent-error rate",
  chapter: 4,
  notes: {
    message:
      "Click Run and watch real code score a synthetic multilingual corpus through an assumed speech-recognition error channel. " +
      "The number that matters is the silent-error rate, wrong and not flagged, next to the flag burden operators pay for caution. " +
      "Everything here is measured on synthetic data with assumed error rates, and the page says so.",
    transition:
      "That is the average case. Now let me break it on purpose, one call at a time, so you can see exactly what a wrong transcript does."
  }
};

export const breakItMeta: LabMeta = {
  id: "break-it",
  title: "Break it on purpose",
  tagline: "Pick the language, the bad line and the call, and watch which facts survive, which are wrong and which a human catches.",
  kpi: "Critical-entity accuracy and silent-error rate",
  chapter: 5,
  notes: {
    message:
      "Choose a noisy channel and a language, then re-roll until something goes wrong. Wrong words are red, doubted words are underlined in amber, " +
      "and every flagged entity is read back with the caller. A silent error is shown in red and counted, never hidden.",
    transition:
      "This is why the design keeps the human in charge of every dispatch: the AI assists, the operator confirms. But does the human really oversee it, or just click Accept? Next, try it on yourself."
  }
};
