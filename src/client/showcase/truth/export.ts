import { corpusDisclaimer } from "../../../shared/ministry/truth/corpus";
import { channelAssumptionsNote } from "../../../shared/ministry/truth/channel";
import type { BenchmarkResult, SweepPoint } from "../../../shared/ministry/truth/benchmark";
import { referenceMarkers } from "../../../shared/ministry/truth/benchmark";

/** The full, self-describing export: every number plus the assumptions and the honesty notes it depends on. */
export const serialiseBenchmark = (result: BenchmarkResult, sweep: readonly SweepPoint[]): string =>
  JSON.stringify({
    title: "Northstar 112 benchmark: critical-entity accuracy and silent-error rate",
    provenance: "MEASURED on a synthetic corpus with injected ASR errors; word error rates, multipliers and costs are MODELLED assumptions.",
    corpusDisclaimer,
    channelAssumptionsNote,
    referenceMarkers,
    result,
    sweep
  }, null, 2);

export const exportFileName = (result: BenchmarkResult): string =>
  `northstar112-benchmark-seed${result.seed}-${result.callsPerLanguage}calls.json`;
