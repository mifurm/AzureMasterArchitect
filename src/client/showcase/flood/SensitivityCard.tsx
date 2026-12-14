import { useEffect, useRef, useState } from "react";
import { rungById, type RungId } from "../../../shared/ministry/flood/ladder";
import { sensitivitySteps, type SensitivityRow, type StudySettings } from "../../../shared/ministry/flood/study";
import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge } from "../core";
import type { Format } from "../capacity/format";
import { TableScroll } from "./TableScroll";

interface SensitivityCardProps {
  settings: StudySettings;
  rungId: RungId;
  fmt: Format;
}

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Which unknown the answer hangs on. Every assumption is moved alone to a low and a high value and the share of genuine callers
 * reached within 30 seconds is read again, so the pilot knows what to measure first.
 */
export function SensitivityCard({ settings, rungId, fmt }: SensitivityCardProps) {
  const { tr } = useI18n();
  const [rows, setRows] = useState<SensitivityRow[]>([]);
  const [base, setBase] = useState<number | null>(null);
  const [running, setRunning] = useState(false);
  const [ranFor, setRanFor] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const signature = JSON.stringify([rungId, settings.presetId, settings.intensity, settings.noPositionShare, settings.aiPlaneUp, settings.profiles]);
  const rung = rungById(rungId);

  const run = async () => {
    setRunning(true);
    setRows([]);
    setBase(null);
    const collected: SensitivityRow[] = [];
    for (const step of sensitivitySteps(settings, rungId)) {
      if (!alive.current) return;
      if ("base" in step) setBase(step.base.within30);
      else {
        collected.push(step.row);
        setRows([...collected].sort((a, b) => b.swing - a.swing));
      }
      await pause();
    }
    if (!alive.current) return;
    setRanFor(signature);
    setRunning(false);
  };

  const widest = Math.max(0.01, ...rows.map((row) => row.swing));
  return (
    <Card title="What the answer hangs on" aside={<ProvenanceBadge kind="modelled" />}>
      <p className="fl-note">
        {tr("Each unknown is moved alone to a low and a high value, and the share of genuine callers who got a person within 30 seconds is read again at the rung you chose:")} <b>{tr(rung.label)}</b>.
        {" "}{tr("The ones at the top are what a pilot should measure first.")}
      </p>
      <div className="fl-actions">
        <button type="button" className="fl-btn" onClick={run} disabled={running}>
          {running ? `${tr("Running…")} ${rows.length}` : rows.length ? tr("Rank the unknowns again") : tr("Rank the unknowns")}
        </button>
        {ranFor !== null && ranFor !== signature && !running && <span className="fl-stale" role="status">{tr("The settings changed: rank them again to see them.")}</span>}
      </div>
      {rows.length > 0 && (
        <TableScroll label={tr("Share of genuine callers who got a person within 30 seconds when one assumption is moved")}>
          <table className="fl-table">
            <caption className="fl-sr">{tr("Share of genuine callers who got a person within 30 seconds when one assumption is moved")}</caption>
            <thead>
              <tr>
                <th scope="col">{tr("Assumption")}</th>
                <th scope="col" className="num">{tr("Low")}</th>
                <th scope="col" className="num">{tr("High")}</th>
                <th scope="col">{tr("Moves the answer by")}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <th scope="row">{tr(row.label)}</th>
                  <td className="num"><b>{fmt.share(row.low.within30, 0)}</b><small>{tr(row.low.label)}</small></td>
                  <td className="num"><b>{fmt.share(row.high.within30, 0)}</b><small>{tr(row.high.label)}</small></td>
                  <td>
                    <span className="fl-swing-track"><span className="fl-swing" style={{ width: `${(row.swing / widest) * 100}%` }} /></span>
                    <small>{fmt.number(row.swing * 100, 0)} {tr("points")}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}
      {base !== null && (
        <p className="fl-note">
          {tr("With the settings as they are:")} {fmt.share(base, 0)}. {tr("A swing of a few points is within the noise of three simulated days; the order is reliable at the top.")}
        </p>
      )}
    </Card>
  );
}
