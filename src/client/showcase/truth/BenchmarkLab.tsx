import { useCallback, useEffect, useRef, useState } from "react";
import {
  referenceMarkers, runBenchmark, sweepWer, type BenchmarkResult, type SweepPoint
} from "../../../shared/ministry/truth/benchmark";
import { useI18n } from "../../i18n";
import { Callout, LabFrame, ProvenanceLegend } from "../core";
import {
  conditionsFor, defaultAssumptions, defaultCallsPerLanguage, defaultSeed, policyFor, sameAssumptions, type LabAssumptions
} from "./assumptions";
import { AssumptionsCard } from "./AssumptionsCard";
import { BenchmarkPreview } from "./BenchmarkPreview";
import { exportFileName, serialiseBenchmark } from "./export";
import { HeatGrid } from "./HeatGrid";
import { RunTiles } from "./RunTiles";
import { SafetyBars } from "./SafetyBars";
import { SweepChart } from "./SweepChart";
import "./truth.css";

interface Outcome {
  result: BenchmarkResult;
  sweep: SweepPoint[];
  /** The assumptions this outcome was computed with. */
  used: LabAssumptions;
}

const maxSweepCallsPerLanguage = 30;
const sweepShareOfProgress = 0.8;

const nextTask = (): Promise<void> => new Promise((resolve) => { setTimeout(resolve, 0); });

export interface BenchmarkLabProps {
  /** Calls per language to start with; tests use a small number. */
  defaultCallsPerLanguage?: number;
  defaultSeed?: number;
}

const limitations: readonly string[] = [
  "There is no real speech recogniser here: word errors are injected by an assumed channel, not produced by audio.",
  "The corpus is synthetic and templated, and its texts have not been validated by native speakers.",
  "Real 112 audio is noisier and more varied than any injected error model.",
  "To prove anything, replace the channel with pilot Azure Speech output on real, consented call audio."
];

export function BenchmarkLab({ defaultCallsPerLanguage: initialCalls = defaultCallsPerLanguage, defaultSeed: initialSeed = defaultSeed }: BenchmarkLabProps) {
  const { tr } = useI18n();
  const [assumptions, setAssumptions] = useState<LabAssumptions>(() => defaultAssumptions(initialCalls, initialSeed));
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const mounted = useRef(true);
  // React Strict Mode runs effects twice in development, so the flag must be set again on every mount.
  // React Strict Mode runs effects twice in development, so the flag must be set again on every mount.
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const running = progress !== null;
  const stale = outcome !== null && !sameAssumptions(outcome.used, assumptions);

  const run = useCallback(async () => {
    const used = assumptions;
    const conditions = conditionsFor(used);
    const policy = policyFor(used);
    setProgress(0);
    setFailure(null);
    try {
      const result = await runBenchmark({
        seed: used.seed, callsPerLanguage: used.callsPerLanguage, conditions, policy,
        onProgress: (step) => { if (mounted.current) setProgress(step.fraction * sweepShareOfProgress); }
      });
      if (mounted.current) setProgress(sweepShareOfProgress);
      await nextTask();
      const sweep = sweepWer({
        seed: used.seed, callsPerLanguage: Math.min(used.callsPerLanguage, maxSweepCallsPerLanguage), condition: conditions[1], policy
      });
      if (mounted.current) setOutcome({ result, sweep, used });
    } catch (cause) {
      if (mounted.current) setFailure(cause instanceof Error ? cause.message : "The benchmark failed.");
    } finally {
      if (mounted.current) setProgress(null);
    }
  }, [assumptions]);

  const download = () => {
    if (!outcome) return;
    const url = URL.createObjectURL(new Blob([serialiseBenchmark(outcome.result, outcome.sweep)], { type: "application/json" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = exportFileName(outcome.result);
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div data-lab="benchmark" className="truth-root">
      <LabFrame
        eyebrow="Truth"
        title="Run the benchmark"
        subtitle="Real code scores a synthetic multilingual corpus through an assumed speech-recognition error channel: how far does a wrong transcript travel before a human catches it?"
        actions={(
          <>
            <button type="button" className="truth-btn truth-btn-primary" onClick={() => void run()} disabled={running}>
              {running ? tr("Running…") : tr("Run the benchmark")}
            </button>
            <button type="button" className="truth-btn truth-btn-ghost" onClick={download} disabled={!outcome || running}>
              {tr("Export JSON")}
            </button>
          </>
        )}
      >
        {running && (
          <div className="truth-progress" role="progressbar" aria-label={tr("Benchmark progress")}
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((progress ?? 0) * 100)}>
            <span style={{ width: `${Math.round((progress ?? 0) * 100)}%` }} />
          </div>
        )}
        {failure && <Callout tone="bad" title="The benchmark could not run">{failure}</Callout>}
        {stale && (
          <Callout tone="info" title="Assumptions changed">
            {tr("The numbers below are from the previous run. Run the benchmark again to apply the new assumptions.")}
          </Callout>
        )}

        <Callout tone="warn" title="What this does NOT prove">
          <ul className="truth-limits">
            {limitations.map((line) => <li key={line}>{tr(line)}</li>)}
          </ul>
        </Callout>

        <div className="truth-layout">
          <div className="truth-main">
            {outcome ? (
              <>
                <RunTiles result={outcome.result} />
                <HeatGrid result={outcome.result} />
                <SafetyBars result={outcome.result} />
                <SweepChart points={outcome.sweep} marker={referenceMarkers[0]}
                  operating={outcome.result.byCondition.map((group) => ({
                    id: group.id,
                    label: outcome.result.conditions.find((condition) => condition.id === group.id)!.label,
                    wer: group.meanTargetWer
                  }))} />
                <details className="truth-how">
                  <summary>{tr("How the test works")}</summary>
                  <BenchmarkPreview assumptions={outcome.used} />
                </details>
              </>
            ) : (
              <BenchmarkPreview assumptions={assumptions} />
            )}
          </div>
          <aside className="truth-side" aria-label={tr("Assumptions")}>
            <AssumptionsCard value={assumptions} onChange={setAssumptions} disabled={running} />
          </aside>
        </div>

        <ProvenanceLegend />
      </LabFrame>
    </div>
  );
}
