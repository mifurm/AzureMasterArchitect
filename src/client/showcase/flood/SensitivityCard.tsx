import { useEffect, useRef, useState } from "react";
import { rungById, type RungId } from "../../../shared/ministry/flood/ladder";
import { sensitivityKnobCount, sensitivitySteps, type SensitivityRow, type StudySettings } from "../../../shared/ministry/flood/study";
import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge } from "../core";
import type { Format } from "../capacity/format";
import { TableScroll } from "./TableScroll";
import { shareText } from "./show";

interface SensitivityCardProps {
  settings: StudySettings;
  rungId: RungId;
  fmt: Format;
}

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** How many of the unknowns each ranking shows: the ones past the top are inside the noise of a few simulated days. */
const TOP = 6;

/**
 * Which unknown the answer hangs on. Every assumption is moved alone to a low and a high value, and both what the rung gains
 * (the share of genuine callers reached within 30 seconds) and what it costs (the genuine callers its own lane, block or trusted flag leaves
 * without a person) are read again, so the pilot knows what to measure first, and for which of the two.
 */
export function SensitivityCard({ settings, rungId, fmt }: SensitivityCardProps) {
  const { t, tr } = useI18n();
  const [rows, setRows] = useState<SensitivityRow[]>([]);
  const [base, setBase] = useState<{ within30: number; casualties: number } | null>(null);
  const [running, setRunning] = useState(false);
  const [ranFor, setRanFor] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const signature = JSON.stringify([rungId, settings.presetId, settings.intensity, settings.noPositionShare, settings.aiPlaneUp, settings.profiles, settings.reps]);
  const rung = rungById(rungId);

  const run = async () => {
    setRunning(true);
    setRows([]);
    setBase(null);
    const collected: SensitivityRow[] = [];
    for (const step of sensitivitySteps(settings, rungId)) {
      if (!alive.current) return;
      if ("base" in step) setBase(step.base);
      else {
        collected.push(step.row);
        setRows([...collected]);
      }
      await pause();
    }
    if (!alive.current) return;
    setRanFor(signature);
    setRunning(false);
  };

  const byBenefit = [...rows].sort((a, b) => b.swing - a.swing).slice(0, TOP);
  const byPrice = [...rows].sort((a, b) => b.priceSwing - a.priceSwing).slice(0, TOP);
  const widestBenefit = Math.max(0.01, ...rows.map((row) => row.swing));
  const widestPrice = Math.max(1, ...rows.map((row) => row.priceSwing));
  // A rung with no lane and no block cannot leave a genuine caller without a person by its own measure: there is no price to rank.
  const hasPrice = rows.some((row) => row.priceSwing >= 0.05 || row.low.casualties >= 0.05 || row.high.casualties >= 0.05);

  return (
    <Card title="What the answer hangs on" aside={<ProvenanceBadge kind="modelled" />}>
      <p className="fl-note">
        {tr("Each unknown is moved alone to a low and a high value, and the share of genuine callers who got a person within 30 seconds is read again at the rung you chose:")} <b>{tr(rung.label)}</b>.
        {" "}{tr("The same is done for the price of the rung: the genuine callers its own lane, block or trusted flag left without a person. The ones at the top of each list are what a pilot should measure first.")}
      </p>
      <div className="fl-actions">
        <button type="button" className="fl-btn" onClick={run} disabled={running}>
          {running ? t("Running… {done} of {of}", { done: rows.length, of: sensitivityKnobCount }) : rows.length ? tr("Rank the unknowns again") : tr("Rank the unknowns")}
        </button>
        {ranFor !== null && ranFor !== signature && !running && <span className="fl-stale" role="status">{tr("The settings changed: rank them again to see them.")}</span>}
      </div>
      {rows.length > 0 && (
        <TableScroll label={tr("Share of genuine callers who got a person within 30 seconds when one assumption is moved")}>
          <table className="fl-table">
            <caption>{tr("Share of genuine callers who got a person within 30 seconds when one assumption is moved")}</caption>
            <thead>
              <tr>
                <th scope="col">{tr("Assumption")}</th>
                <th scope="col" className="num">{tr("Low")}</th>
                <th scope="col" className="num">{tr("High")}</th>
                <th scope="col">{tr("Moves the answer by")}</th>
              </tr>
            </thead>
            <tbody>
              {byBenefit.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{tr(row.label)}</th>
                  <td className="num"><b>{shareText(fmt, row.low.within30, 0)}</b><small>{tr(row.low.label)}</small></td>
                  <td className="num"><b>{shareText(fmt, row.high.within30, 0)}</b><small>{tr(row.high.label)}</small></td>
                  <td>
                    <span className="fl-swing-track"><span className="fl-swing" style={{ width: `${(row.swing / widestBenefit) * 100}%` }} /></span>
                    <small>{fmt.number(row.swing * 100, 0)} {tr("points")}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}
      {rows.length > 0 && !hasPrice && (
        <p className="fl-note">
          {rung.defences.assist
            ? tr("This rung has no lane and no block. The one genuine caller it can cost is a caller who could not speak and was released on a flag, and in these runs there was none, because that is rare by assumption: there is no price to rank. Choose a lane or a throttle in the ladder to rank one.")
            : tr("This rung has no lane and no block, so nothing it does can leave a genuine caller without a person: there is no price to rank. Choose a lane or a throttle in the ladder to rank that.")}
        </p>
      )}
      {rows.length > 0 && hasPrice && (
        <TableScroll label={tr("Genuine callers a lane, a block or a trusted flag left without a person, when one assumption is moved")}>
          <table className="fl-table">
            <caption>{tr("Genuine callers a lane, a block or a trusted flag left without a person, when one assumption is moved")}</caption>
            <thead>
              <tr>
                <th scope="col">{tr("Assumption")}</th>
                <th scope="col" className="num">{tr("Low")}</th>
                <th scope="col" className="num">{tr("High")}</th>
                <th scope="col">{tr("Moves the price by")}</th>
              </tr>
            </thead>
            <tbody>
              {byPrice.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{tr(row.label)}</th>
                  <td className="num"><b>{fmt.number(row.low.casualties)}</b><small>{tr(row.low.label)}</small></td>
                  <td className="num"><b>{fmt.number(row.high.casualties)}</b><small>{tr(row.high.label)}</small></td>
                  <td>
                    <span className="fl-swing-track"><span className="fl-swing" style={{ width: `${(row.priceSwing / widestPrice) * 100}%` }} /></span>
                    <small>{fmt.number(row.priceSwing)} {tr("callers")}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}
      {base !== null && (
        <p className="fl-note">
          {tr("With the settings as they are:")} {shareText(fmt, base.within30, 0)}{hasPrice || base.casualties >= 0.05 ? `, ${fmt.number(base.casualties)} ${tr("callers left without a person by the rung's own measure")}` : ""}.{" "}
          {t("A swing of a few points is within the noise of {reps} simulated days; only the top of each ranking is reliable.", { reps: settings.reps })}
        </p>
      )}
    </Card>
  );
}
