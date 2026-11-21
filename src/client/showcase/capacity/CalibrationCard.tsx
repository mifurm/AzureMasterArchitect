import { actual2025, sources } from "../../../shared/ministry/core/baseline";
import { defaultAssumptions, impliedOccupancy, publishedNetworkedShare2024 } from "../../../shared/ministry/capacity/queue-sim";
import type { TwinRun } from "../../../shared/ministry/capacity/twin";
import { useI18n } from "../../i18n";
import { Callout, Card, ProvenanceBadge, SourceList } from "../core";
import type { Format } from "./format";
import "./capacity.css";

interface CalibrationCardProps {
  run: TwinRun;
  fmt: Format;
}

/** What the model was fitted to, what it was fitted with, and how it does on days and figures it was not fitted to. */
export function CalibrationCard({ run, fmt }: CalibrationCardProps) {
  const { tr } = useI18n();
  const { calibration, check } = run;
  const targets = calibration.targets;
  const assumptions = { ...defaultAssumptions, meanServiceSeconds: run.settings.meanServiceSeconds };
  const seatShift = Math.abs(calibration.seatScale - 1) * 100;

  const seatNote = seatShift < 10
    ? `${tr("A seat factor near 1 means the roster implied by the published")} ${fmt.number(assumptions.notificationsPerSeatHour, 1)} ` +
      `${tr("notifications per operator-hour reproduces the published speed without scaling. That is consistent with the assumed handling time, but it also rests on this model's own assumptions: the hourly demand profile, a one-hour roster lag and routing that sees exact waits.")}`
    : `${tr("The published speed needs")} ${fmt.number(seatShift, 0)}% ${tr(calibration.seatScale > 1 ? "more" : "fewer")} ` +
      `${tr("seats than the published productivity implies at this handling time: treat the handling-time assumption as doubtful.")}`;

  return (
    <Card title="Calibration" aside="2 published numbers">
      {!calibration.converged && (
        <Callout tone="bad" title="The fit did not converge">
          {tr("The model cannot reproduce the published answer times at this handling time. Treat every simulated number below as unreliable.")}
        </Callout>
      )}
      <p className="cap-lede">
        {tr("Calibrated to 2025 published:")} <b>{fmt.number(targets.meanAnswerSeconds)} s {tr("mean")}</b>,{" "}
        <b>{fmt.number(targets.within30Percent)}% ≤ 30 s</b> — {tr("the only two calibration targets.")}
      </p>
      <table className="k-table cap-cal">
        <caption className="cap-sr">{tr("Published figures against the fitted model on days it was not fitted to")}</caption>
        <thead>
          <tr>
            <th scope="col">{tr("Measure")}</th>
            <th scope="col">{tr("Published")}</th>
            <th scope="col">{tr("Model, normal day")}</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">{tr("Mean answer time")}</th>
            <td>{fmt.number(actual2025.meanAnswerSeconds)} s <ProvenanceBadge kind="published" /></td>
            <td>
              {fmt.seconds(check.meanAnswerSeconds.mean)} <small>({fmt.secondsRange(check.meanAnswerSeconds.low, check.meanAnswerSeconds.high)})</small>{" "}
              <ProvenanceBadge kind="modelled" />
            </td>
          </tr>
          <tr>
            <th scope="row">{tr("Answered within 30 s")}</th>
            <td>{fmt.number(actual2025.answeredWithin30sPercent)}% <ProvenanceBadge kind="published" /></td>
            <td>
              {fmt.percent(check.within30Percent.mean)} <small>({fmt.number(check.within30Percent.low, 1)}–{fmt.number(check.within30Percent.high, 1)}%)</small>{" "}
              <ProvenanceBadge kind="modelled" />
            </td>
          </tr>
          <tr className="cap-unfitted">
            <th scope="row">{tr("Handled via another centre")} <small>{tr("not fitted")}</small></th>
            <td>{fmt.share(publishedNetworkedShare2024.share, 0)} (2024) <ProvenanceBadge kind="published" /></td>
            <td>
              {fmt.share(check.overflowShare.mean)} <small>({fmt.number(check.overflowShare.low * 100, 1)}–{fmt.number(check.overflowShare.high * 100, 1)}%)</small>{" "}
              <ProvenanceBadge kind="modelled" />
            </td>
          </tr>
        </tbody>
      </table>
      <p className="cap-note">
        {tr("Model rows are the mean of")} {check.meanAnswerSeconds.n} {tr("simulated days that were not used for fitting, with the 95% interval of the mean. The published figures are rounded to whole numbers.")}
      </p>
      <dl className="cap-fit">
        <div>
          <dt>{tr("Ring and connect time (fitted)")}</dt>
          <dd>{fmt.seconds(calibration.pickupSeconds)} <ProvenanceBadge kind="modelled" /></dd>
        </div>
        <div>
          <dt>{tr("Seat factor (fitted)")}</dt>
          <dd>{fmt.number(calibration.seatScale, 2)}× <ProvenanceBadge kind="modelled" /></dd>
        </div>
        <div>
          <dt>{tr("Seat occupancy the published throughput implies")}</dt>
          <dd>{fmt.share(impliedOccupancy(assumptions), 0)} <ProvenanceBadge kind="modelled" /></dd>
        </div>
        <div>
          <dt>{tr("Seat occupancy in the fitted baseline")}</dt>
          <dd>{fmt.share(calibration.achieved.occupancy, 0)} <ProvenanceBadge kind="modelled" /></dd>
        </div>
      </dl>
      <p className="cap-note">{seatNote}</p>
      <SourceList sources={[sources.accounts2025, sources.performanceAgreement, publishedNetworkedShare2024.source]} />
    </Card>
  );
}
