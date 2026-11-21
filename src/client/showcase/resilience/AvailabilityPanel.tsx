import { budgetDaysInMonth, ericaAvailability, ericaErrorBudget } from "../../../shared/ministry/resilience/erica-availability";
import { Callout, Card, SourceList, Stat } from "../core";
import { useI18n } from "../../i18n";

export function AvailabilityPanel() {
  const { tr, locale } = useI18n();
  const budget = ericaErrorBudget();
  const number = (value: number, digits: number) => value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits });

  return (
    <Card title="ERICA availability: the budget the AI must never touch" aside="steering target">
      <div className="k-grid stats">
        <Stat label="Monthly availability target, at least" value={`${number(ericaAvailability.targetPercent, 3)}%`} tone="accent" provenance="target"
          sub="Steering target in the performance agreement." />
        <Stat label="Downtime the target allows" value={`${number(budget.allowedMinutesPerMonth, 1)} min`} tone="accent" provenance="modelled"
          sub={`${tr("Per")} ${budgetDaysInMonth}-${tr("day month, if availability is measured over every minute.")}`} />
        <Stat label="Months at 100% in 2025" value={`${ericaAvailability.monthsAtOneHundredPercent2025} / ${ericaAvailability.monthsAtOneHundredPercent2025 + ericaAvailability.misses2025.length}`} tone="good" provenance="published" />
      </div>
      <div className="k-grid stats">
        {budget.misses.map((miss) => (
          <div key={miss.label} className="res-miss">
            <Stat label={miss.label} value={`${number(miss.availabilityPercent, 2)}%`} tone="bad" provenance="published"
              sub="Missed the target because of technical disturbances." />
            <Stat label="Implied downtime" value={`${number(miss.impliedDowntimeMinutes, 0)} min`} tone="bad" provenance="modelled"
              sub={`${number(miss.timesTheBudget, 1)} \u00d7 the monthly budget.`} />
          </div>
        ))}
      </div>
      <Callout tone="warn" title="Why this lab exists">
        {`${tr("ERICA missed its monthly target in")} ${ericaAvailability.misses2025.length} ${tr("months of 2025, against an allowance of")} ${number(budget.allowedMinutesPerMonth, 1)} ${tr("minutes of downtime a month. An AI plane that could take down telephony, ERICA or dispatch would be drawing on an error budget the Agency does not have. The architecture rule is therefore absolute: the AI can fail, and the operational plane must not notice.")}`}
      </Callout>
      <SourceList sources={[ericaAvailability.source]} />
    </Card>
  );
}
