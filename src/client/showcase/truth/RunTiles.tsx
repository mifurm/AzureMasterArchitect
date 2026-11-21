import type { BenchmarkResult } from "../../../shared/ministry/truth/benchmark";
import { useI18n } from "../../i18n";
import { Stat } from "../core";
import { euro, formatDurationPair, percent, percentRange } from "./format";

/** The two rows of tiles: the headline safety numbers, then what was run and what it cost. */
export function RunTiles({ result }: { result: BenchmarkResult }) {
  const { tr } = useI18n();
  const { summary, meanTargetWer } = result.overall;
  const { latency, cost } = result;
  const calls = result.callsPerLanguage * result.languages.length;

  return (
    <>
      <section className="truth-tiles" aria-label={tr("Headline results")}>
        <Stat label="Entity accuracy" value={percent(summary.accuracy.value)} tone="accent" provenance="measured"
          sub={`95% interval ${percentRange(summary.accuracy)}`} />
        <Stat label="Silent errors" value={percent(summary.silentErrorRate.value, 1)} tone={summary.silentErrorRate.value > 0 ? "bad" : "good"}
          provenance="measured" sub={`wrong and not flagged; 95% interval ${percentRange(summary.silentErrorRate, 1)}`} />
        <Stat label="Flag burden" value={percent(summary.flagBurden.value)} tone="warn" provenance="measured"
          sub="of correct entities are read back anyway" />
        <Stat label="Wrong entities caught" value={percent(summary.catchRate.value)} tone="good" provenance="measured"
          sub="of wrong entities were flagged for read-back" />
        <Stat label="Realised WER" value={percent(summary.wer.value, 1)} provenance="measured"
          sub={`assumed ${percent(meanTargetWer, 1)} (modelled), 95% interval ${percentRange(summary.wer, 1)}`} />
      </section>
      <section className="truth-tiles" aria-label={tr("What was run")}>
        <Stat label="Synthetic calls" value={calls} provenance="measured"
          sub={`× ${result.conditions.length} channel conditions = ${summary.calls} call runs`} />
        <Stat label="Utterances" value={summary.utterances} provenance="measured" sub="three caller utterances per call" />
        <Stat label="Entities scored" value={summary.entities} provenance="measured" sub="incident, address, phone number, patient age" />
        <Stat label="Pipeline p50 / p95" value={formatDurationPair(latency.p50Ms, latency.p95Ms)} provenance="measured"
          className="truth-tile-compact"
          sub={`extraction and flagging only, ${latency.samples} timed utterances on this device. ASR and translation latency are NOT measured here.`} />
        <Stat label="Cost per call" value={euro(cost.nativeCall.totalEur)} provenance="modelled"
          sub={`interpreted-language call ${euro(cost.interpretedCall.totalEur)}; published cost per notification €${cost.publishedCostPerNotificationEur.toFixed(2)}`} />
      </section>
    </>
  );
}
