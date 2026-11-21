import { defaultAssumptions } from "../../../shared/ministry/capacity/queue-sim";
import type { TwinRun } from "../../../shared/ministry/capacity/twin";
import {
  explainValue, productivityNeed2029Eur, publishedCostPerFteHourEur, valueSensitivity, type ValueResult
} from "../../../shared/ministry/capacity/value-model";
import { actual2025, targets } from "../../../shared/ministry/core/baseline";
import { useI18n } from "../../i18n";
import { Bar, Callout, Card, ProvenanceBadge, Slider, Stat } from "../core";
import type { Format } from "./format";
import "./capacity.css";

const sensitivityReductions = [0.05, 0.1, 0.15, 0.2, 0.25] as const;

interface ValueCardProps {
  run: TwinRun;
  /** The value with the economics as currently edited. */
  value: ValueResult;
  rate: number;
  onRate(value: number): void;
  runningCostMillions: number;
  onRunningCost(value: number): void;
  fmt: Format;
}

/** The released capacity in hours, FTE and euros, the share of the 2029 productivity need, and the arithmetic behind it. */
export function ValueCard({ run, value, rate, onRate, runningCostMillions, onRunningCost, fmt }: ValueCardProps) {
  const { tr } = useI18n();
  const { inputs } = value;
  const lines = explainValue(value, `${tr("simulated over")} ${run.summary.reps} ${tr("days")}`);
  const rows = valueSensitivity(
    {
      annualNotifications: inputs.annualNotifications,
      meanServiceSeconds: inputs.meanServiceSeconds,
      productiveHoursPerFte: inputs.productiveHoursPerFte,
      loadedRateEurPerHour: inputs.loadedRateEurPerHour,
      aiRunningCostEurPerYear: inputs.aiRunningCostEurPerYear
    },
    run.settings.ai,
    defaultAssumptions.nonBelongingShare,
    sensitivityReductions
  );

  return (
    <Card title="Value in the Ministry's currency" aside={<ProvenanceBadge kind="modelled" />}>
      <div className="cap-value-stats">
        <Stat label="Operator hours released per year" value={fmt.number(value.hoursReleasedPerYear)} provenance="modelled"
          sub={`${fmt.number(inputs.annualNotifications)} ${tr("notifications")} × ${fmt.number(inputs.meanServiceSeconds)} s × ${fmt.share(inputs.workloadReduction)}`} />
        <Stat label="FTE equivalent" value={fmt.number(value.fteEquivalent, 1)} provenance="modelled"
          sub={`${tr("at")} ${fmt.number(inputs.productiveHoursPerFte)} ${tr("productive hours per FTE")}`} />
        <Stat label="Illustrative value per year" value={fmt.euroMillions(value.netEurPerYear)} provenance="modelled" tone="accent"
          sub={`${tr("at")} €${fmt.number(inputs.loadedRateEurPerHour)}/h${inputs.aiRunningCostEurPerYear > 0 ? ` ${tr("less AI running cost")}` : `, ${tr("before AI running cost")}`}`} />
        <Stat label="Share of the 2029 productivity need" value={fmt.share(value.productivityGapShare)} provenance="modelled" tone="accent"
          sub={<>{tr("of")} {fmt.euroMillions(productivityNeed2029Eur, 3)} <ProvenanceBadge kind="published" /></>} />
        <Stat label="Notifications per duty FTE" value={fmt.number(value.notificationsPerDutyFte)} provenance="modelled"
          sub={`${tr("2025 actual")} ${fmt.number(actual2025.notificationsPerDutyFte)} · ${tr("target")} ≥ ${fmt.number(targets.notificationsPerDutyFte)}`} />
        <Stat label="Cost per notification" value={`€${fmt.number(value.costPerNotificationEur, 2)}`} provenance="modelled"
          sub={`${tr("2025 actual")} €${fmt.number(actual2025.costPerNotificationEur, 2)} · ${tr("cap")} ≤ €${fmt.number(targets.costPerNotificationMaxEur, 2)}`} />
      </div>

      <Bar value={Math.max(0, value.productivityGapShare)} max={1} tone="mint"
        label={tr("2029 need covered")} trailing={fmt.share(value.productivityGapShare)} />

      <div className="cap-economics">
        <Slider id="cap-rate" label="Loaded cost per operator hour" value={rate} min={30} max={120} step={5} onChange={onRate}
          format={(amount) => `€${amount}/h`} provenance="modelled"
          hint={`Editable. Cross-check from published cost and FTE: about €${fmt.number(publishedCostPerFteHourEur(inputs.productiveHoursPerFte), 0)}/h.`} />
        <Slider id="cap-running-cost" label="AI running cost per year" value={runningCostMillions} min={0} max={5} step={0.1} onChange={onRunningCost}
          format={(amount) => `€${amount.toFixed(1)}M`} provenance="unmeasured"
          hint="Not yet priced; the pilot must supply it. Zero shows the gross value." />
      </div>

      <section aria-label={tr("The arithmetic")}>
        <h4 className="cap-subhead">{tr("The arithmetic")}</h4>
        <ol className="cap-working">
          {lines.map((line) => <li key={line}>{line}</li>)}
        </ol>
      </section>

      <Callout tone="info" title="Spend the capacity once">
        {tr("The same freed time can buy shorter waits (the maps) or fewer operator hours (this card), not both.")}
      </Callout>

      <section aria-label={tr("If the pilot measures a different handling-time reduction")}>
        <h4 className="cap-subhead">
          {tr("If the pilot measures a different handling-time reduction")} <ProvenanceBadge kind="modelled" />
        </h4>
        <table className="k-table cap-sensitivity">
          <thead>
            <tr>
              <th scope="col">{tr("Handling time")}</th>
              <th scope="col">{tr("FTE equivalent")}</th>
              <th scope="col">{tr("Value per year")}</th>
              <th scope="col">{tr("Share of 2029 need")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.handlingReduction} className={row.handlingReduction === run.settings.ai.handlingReduction ? "cap-current" : undefined}>
                <th scope="row">−{fmt.share(row.handlingReduction, 0)}</th>
                <td>{fmt.number(row.fteEquivalent, 1)}</td>
                <td>{fmt.euroMillions(row.netEurPerYear)}</td>
                <td>{fmt.share(row.productivityGapShare, 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </Card>
  );
}
