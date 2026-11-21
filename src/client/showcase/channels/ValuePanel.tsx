import { useMemo, useState } from "react";
import { notBelongingSharePercent, actual2025, actualH12026, operatorSecondsPerNotification, targets } from "../../../shared/ministry/core/baseline";
import {
  defaultEvaluation, defaultValueAssumptions, productivityGapFte, sensitivityGrid, valueTable, type ValueAssumptions
} from "../../../shared/ministry/channels/evaluate";
import { useI18n } from "../../i18n";
import { Callout, Card, ProvenanceBadge, Slider } from "../core";

export function ValuePanel() {
  const { tr, locale } = useI18n();
  const n = (value: number, digits = 0) => value.toLocaleString(locale, { maximumFractionDigits: digits, minimumFractionDigits: digits });
  const [assumptions, setAssumptions] = useState<ValueAssumptions>(defaultValueAssumptions);
  const evaluation = useMemo(() => defaultEvaluation(), []);
  const measured = evaluation.heldOut.containment.value;
  const rows = useMemo(() => valueTable(assumptions, measured), [assumptions, measured]);
  const grid = useMemo(() => sensitivityGrid(assumptions), [assumptions]);
  const gap = productivityGapFte();
  const average = Math.round(operatorSecondsPerNotification());

  return (
    <section className="chn-value" aria-label={tr("Modelled operator-time value")}>
      <Card title="What containing part of what does not belong at 112 would be worth" aside={<ProvenanceBadge kind="modelled" />}>
        <div className="chn-anchors">
          <p>
            <ProvenanceBadge kind="published" /> <b>{n(actual2025.notBelongingToEmergencyNumber)}</b> {tr("notifications in 2025 do not belong at 112")} ({notBelongingSharePercent().toFixed(0)}% {tr("of all")});{" "}
            {tr("in the first half of 2026")}: {n(actualH12026.notBelongingToEmergencyNumber)}.
          </p>
          <p>
            <ProvenanceBadge kind="published" /> {tr("Productivity")}: {n(actual2025.notificationsPerDutyFte)} {tr("notifications per duty FTE against a target of")} {n(targets.notificationsPerDutyFte)}:
            {" "}{tr("a gap of about")} <b>{n(gap)}</b> {tr("FTE, derived from those figures.")}
          </p>
        </div>

        <div className="k-grid two">
          <Slider label="Operator time per such notification today" value={assumptions.handlingSeconds} min={10} max={600} step={5}
            format={(value) => `${value} s`} provenance="modelled"
            hint={`No figure is published for these contacts. The published average across all notifications is ${average} s (3,600 s ÷ ${actualH12026.notificationsPerOperatorHour} per operator hour), an upper reference.`}
            onChange={(handlingSeconds) => setAssumptions({ ...assumptions, handlingSeconds })} />
          <Slider label="Operator time spent checking what the AI contained" value={Math.round(assumptions.oversightShare * 100)} min={0} max={50} step={1}
            format={(value) => `${value}% ${tr("of the time saved")}`} provenance="modelled"
            hint="Audit sampling and call-backs: containing is not free, so the saving is net of it."
            onChange={(value) => setAssumptions({ ...assumptions, oversightShare: value / 100 })} />
        </div>

        <div className="chn-scroll">
          <table className="k-table chn-table">
            <caption className="chn-visually-hidden">{tr("Operator hours and FTE released at three containment shares")}</caption>
            <thead>
              <tr>
                <th scope="col">{tr("If the AI contains this share of the notifications that do not belong")}</th>
                {rows.map((row) => <th key={row.share} scope="col">{Math.round(row.share * 100)}%</th>)}
              </tr>
            </thead>
            <tbody>
              <tr><th scope="row">{tr("Notifications contained a year")}</th>{rows.map((row) => <td key={row.share}>{n(row.contacts)}</td>)}</tr>
              <tr><th scope="row">{tr("Operator hours released a year (gross)")}</th>{rows.map((row) => <td key={row.share}>{n(row.grossHours)}</td>)}</tr>
              <tr><th scope="row">{tr("… net of checking")}</th>{rows.map((row) => <td key={row.share}>{n(row.netHours)}</td>)}</tr>
              <tr className="chn-row-key"><th scope="row">{tr("FTE equivalent")} ({n(assumptions.productiveHoursPerFte)} {tr("productive hours")})</th>{rows.map((row) => <td key={row.share}><b>{n(row.fte, 1)}</b></td>)}</tr>
              <tr><th scope="row">{tr("Share of the productivity gap closed")}</th>{rows.map((row) => <td key={row.share}>{n(row.shareOfProductivityGap * 100, 1)}%</td>)}</tr>
              <tr>
                <th scope="row">
                  {tr("Share of those notifications that would have to be containable, at the held-out containment rate")} ({n(measured * 100)}%)
                  <ProvenanceBadge kind="unmeasured" className="chn-inline-badge" />
                </th>
                {rows.map((row) => (
                  <td key={row.share} className={(row.requiredContainableShare ?? 0) > 1 ? "chn-bad" : undefined}>
                    {row.requiredContainableShare === null ? "–" : row.requiredContainableShare > 1 ? tr("not reachable") : `${n(row.requiredContainableShare * 100)}%`}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>

        <h4 className="chn-h4">{tr("FTE equivalent by handling time and contained share")} <ProvenanceBadge kind="modelled" className="chn-inline-badge" /></h4>
        <div className="chn-scroll">
          <table className="k-table chn-table chn-compact">
            <thead>
              <tr>
                <th scope="col">{tr("Handling time per notification")}</th>
                {grid[0].map((cell) => <th key={cell.share} scope="col">{Math.round(cell.share * 100)}%</th>)}
              </tr>
            </thead>
            <tbody>
              {grid.map((row) => (
                <tr key={row[0].handlingSeconds} className={row[0].handlingSeconds === assumptions.handlingSeconds ? "chn-row-key" : undefined}>
                  <th scope="row">{row[0].handlingSeconds} s{row[0].handlingSeconds === average ? ` (${tr("published average, all kinds")})` : ""}</th>
                  {row.map((cell) => <td key={cell.share}>{n(cell.fte, 1)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Callout tone="warn" title="What this table is and is not">
          {tr("It is arithmetic on a published volume and two assumptions you can change. It is not a forecast, and it is not connected to the measured containment rate except in the row that says how much of the published volume would have to be containable for a scenario to be reachable.")}{" "}
          {tr("Nobody knows that share: the mix of the notifications that do not belong (wrong authority, misdials, pocket calls, children, pranks) is not published. The pilot measures it, together with the real handling time of these contacts, which is the number the whole table depends on.")}
        </Callout>
      </Card>
    </section>
  );
}
