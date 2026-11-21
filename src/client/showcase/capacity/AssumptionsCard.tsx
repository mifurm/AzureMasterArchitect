import type { ReactNode } from "react";
import { defaultAssumptions, hourlyShare } from "../../../shared/ministry/capacity/queue-sim";
import type { TwinRun } from "../../../shared/ministry/capacity/twin";
import { actual2025, centres, illustrativeCentreWeights } from "../../../shared/ministry/core/baseline";
import type { Provenance } from "../../../shared/ministry/core/provenance";
import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge } from "../core";
import type { Format } from "./format";
import "./capacity.css";

interface AssumptionRow {
  label: string;
  value: ReactNode;
  kind: Provenance;
}

interface AssumptionsCardProps {
  run: TwinRun;
  fmt: Format;
}

/** Every structural assumption of the model that the sliders do not expose, with its status. None is fitted. */
export function AssumptionsCard({ run, fmt }: AssumptionsCardProps) {
  const { tr } = useI18n();
  const assumptions = { ...defaultAssumptions, meanServiceSeconds: run.settings.meanServiceSeconds };
  const mean = 1 / hourlyShare.length;
  const peakHour = hourlyShare.indexOf(Math.max(...hourlyShare));
  const troughHour = hourlyShare.indexOf(Math.min(...hourlyShare));
  const clock = (hour: number) => fmt.time(hour * 3_600);

  const rows: AssumptionRow[] = [
    {
      label: "Catchment weights",
      value: centres.map((centre) => `${centre.name} ${fmt.share(illustrativeCentreWeights[centre.id], 0)}`).join(" · "),
      kind: "modelled"
    },
    {
      label: "Hourly demand",
      value: `${tr("trough")} ${fmt.number(hourlyShare[troughHour] / mean, 2)}× ${tr("the mean at")} ${clock(troughHour)}, ` +
        `${tr("peak")} ${fmt.number(hourlyShare[peakHour] / mean, 2)}× ${tr("at")} ${clock(peakHour)}`,
      kind: "modelled"
    },
    {
      label: "Roster",
      value: `${tr("notifications per hour ÷")} ${fmt.number(assumptions.notificationsPerSeatHour, 1)} ${tr("per operator-hour, trailing demand by")} ` +
        `${assumptions.seatLagHours} h, ${tr("at least")} ${assumptions.minSeatsPerCentre} ${tr("seats per centre")}`,
      kind: "modelled"
    },
    {
      label: "Handling time",
      value: `${tr("log-normal, mean")} ${fmt.number(assumptions.meanServiceSeconds)} s, ${tr("variability")} ${fmt.number(assumptions.serviceCv, 1)}`,
      kind: "unmeasured"
    },
    {
      label: "Overflow rule",
      value: `${tr("transfer when the predicted home wait exceeds")} ${assumptions.overflowAfterSeconds} s, ${tr("costing")} ${assumptions.transferPenaltySeconds} s`,
      kind: "modelled"
    },
    {
      label: "Notifications that do not belong to 112",
      value: `${fmt.share(assumptions.nonBelongingShare)} ${tr("of")} ${fmt.number(actual2025.notifications)} ${tr("notifications in 2025")}`,
      kind: "published"
    }
  ];

  return (
    <Card title="Fixed model assumptions" aside="Not fitted">
      <table className="k-table cap-assume">
        <caption className="cap-sr">{tr("Structural assumptions of the model")}</caption>
        <thead>
          <tr>
            <th scope="col">{tr("Assumption")}</th>
            <th scope="col">{tr("Value")}</th>
            <th scope="col">{tr("Status")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row">{tr(row.label)}</th>
              <td>{row.value}</td>
              <td><ProvenanceBadge kind={row.kind} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  );
}
