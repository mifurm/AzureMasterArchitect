import type { ReactNode } from "react";
import type { Provenance } from "../../../shared/ministry/core/provenance";
import type { TwinRun } from "../../../shared/ministry/capacity/twin";
import { readKpi, type KpiReading, type Status, type ValueResult } from "../../../shared/ministry/capacity/value-model";
import { useI18n } from "../../i18n";
import { ProvenanceBadge, Stat } from "../core";
import type { Format } from "./format";
import "./capacity.css";

const toneOf: Record<Status, "good" | "warn" | "bad"> = { green: "good", amber: "warn", red: "bad" };

const statusText = (reading: KpiReading): string => {
  if (reading.status === "green") return "On target";
  if (reading.status === "red") return "Misses the target";
  const { interval, target } = reading;
  return interval && interval.low <= target.limit && target.limit <= interval.high ? "Too close to call" : "Near miss";
};

type Column = "baseline" | "assisted";
const columnLabel: Record<Column, string> = { baseline: "Without AI", assisted: "With AI" };

interface TileProps {
  column: Column;
  kpi: string;
  label: string;
  value: number;
  text: string;
  provenance: Provenance;
  reading?: KpiReading;
  detail?: ReactNode;
}

function Tile({ column, kpi, label, value, text, provenance, reading, detail }: TileProps) {
  const { tr } = useI18n();
  return (
    <div
      role="group"
      aria-label={`${tr(columnLabel[column])} · ${tr(label)}`}
      className="cap-tile"
      data-kpi={kpi}
      data-column={column}
      data-value={value}
    >
      <span className="cap-tile-tag">{tr(columnLabel[column])}</span>
      <Stat
        label={label}
        value={text}
        provenance={provenance}
        tone={reading ? toneOf[reading.status] : "plain"}
        sub={(
          <>
            {detail}
            {reading && (
              <span className="cap-tile-status">
                <span className={`cap-status cap-status-${reading.status}`}><i aria-hidden="true" />{tr(statusText(reading))}</span>
                {" · "}{tr("target")} {reading.target.statement} <ProvenanceBadge kind="target" />
              </span>
            )}
          </>
        )}
      />
    </div>
  );
}

interface KpiGridProps {
  run: TwinRun;
  /** The value with the economics as currently edited, so the efficiency tile moves without a new run. */
  value: ValueResult;
  fmt: Format;
}

/** The Ministry's steering KPIs for the day, without and with AI, each against its published target. */
export function KpiGrid({ run, value, fmt }: KpiGridProps) {
  const { tr } = useI18n();
  const { baseline, assisted } = run.summary;
  const ci = (low: number, high: number, render: (low: number, high: number) => string) => (
    <span className="cap-ci">{tr("95% CI")} {render(low, high)}</span>
  );
  const seconds = (interval: { low: number; high: number }) => ci(interval.low, interval.high, fmt.secondsRange);
  const percent = (interval: { low: number; high: number }) =>
    ci(interval.low, interval.high, (low, high) => `${fmt.number(low, 1)}–${fmt.number(high, 1)}%`);
  const share = (interval: { low: number; high: number }) =>
    ci(interval.low, interval.high, (low, high) => `${fmt.number(low * 100, 1)}–${fmt.number(high * 100, 1)}%`);

  const [baselineMean, baselineWithin] = run.baselineReadings;
  const [assistedMean, assistedWithin] = run.assistedReadings;
  const baselineFte = run.baselineReadings[2];
  const assistedFte = readKpi("notificationsPerDutyFte", value.notificationsPerDutyFte, "modelled");

  return (
    <section className="cap-kpis" aria-label={tr("Steering KPIs without and with AI")}>
      <h4 className="cap-kpi-head cap-kpi-head-baseline">{tr("Without AI")}</h4>
      <h4 className="cap-kpi-head cap-kpi-head-assisted">{tr("With AI")}</h4>

      <Tile column="baseline" kpi="meanAnswerSeconds" label="Mean answer time" value={baselineMean.value} text={fmt.seconds(baselineMean.value)}
        provenance="modelled" reading={baselineMean} detail={seconds(baseline.meanAnswerSeconds)} />
      <Tile column="assisted" kpi="meanAnswerSeconds" label="Mean answer time" value={assistedMean.value} text={fmt.seconds(assistedMean.value)}
        provenance="modelled" reading={assistedMean} detail={seconds(assisted.meanAnswerSeconds)} />

      <Tile column="baseline" kpi="within30Percent" label="Answered within 30 s" value={baselineWithin.value} text={fmt.percent(baselineWithin.value)}
        provenance="modelled" reading={baselineWithin} detail={percent(baseline.within30Percent)} />
      <Tile column="assisted" kpi="within30Percent" label="Answered within 30 s" value={assistedWithin.value} text={fmt.percent(assistedWithin.value)}
        provenance="modelled" reading={assistedWithin} detail={percent(assisted.within30Percent)} />

      <Tile column="baseline" kpi="p95AnswerSeconds" label="95th percentile answer time" value={baseline.p95AnswerSeconds.mean}
        text={fmt.seconds(baseline.p95AnswerSeconds.mean)} provenance="modelled" detail={seconds(baseline.p95AnswerSeconds)} />
      <Tile column="assisted" kpi="p95AnswerSeconds" label="95th percentile answer time" value={assisted.p95AnswerSeconds.mean}
        text={fmt.seconds(assisted.p95AnswerSeconds.mean)} provenance="modelled" detail={seconds(assisted.p95AnswerSeconds)} />

      <Tile column="baseline" kpi="overflowShare" label="Transferred to another centre" value={baseline.overflowShare.mean}
        text={fmt.share(baseline.overflowShare.mean)} provenance="modelled" detail={share(baseline.overflowShare)} />
      <Tile column="assisted" kpi="overflowShare" label="Transferred to another centre" value={assisted.overflowShare.mean}
        text={fmt.share(assisted.overflowShare.mean)} provenance="modelled" detail={share(assisted.overflowShare)} />

      <Tile column="baseline" kpi="notificationsPerDutyFte" label="Notifications per duty FTE" value={baselineFte.value}
        text={fmt.number(baselineFte.value)} provenance="published" reading={baselineFte}
        detail={<span className="cap-ci">{tr("2025 actual, not simulated")}</span>} />
      <Tile column="assisted" kpi="notificationsPerDutyFte" label="Notifications per duty FTE" value={assistedFte.value}
        text={fmt.number(assistedFte.value)} provenance="modelled" reading={assistedFte}
        detail={<span className="cap-ci">{value.notificationsPerFteUpliftPercent >= 0 ? "+" : ""}{fmt.number(value.notificationsPerFteUpliftPercent, 1)}% {tr("on the 2025 actual")}</span>} />
    </section>
  );
}
