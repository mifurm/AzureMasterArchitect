import { useEffect, useRef, useState, type CSSProperties } from "react";
import { presets, rungs, type PresetId, type RungId } from "../../../shared/ministry/flood/ladder";
import { matrixSteps, type MatrixCell, type StudySettings } from "../../../shared/ministry/flood/study";
import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge } from "../core";
import type { Format } from "../capacity/format";
import { TableScroll } from "./TableScroll";
import { shareText } from "./show";

interface MatrixCardProps {
  /** The settings in force, with fewer replications: every attack is run against every rung. */
  settings: StudySettings;
  fmt: Format;
}

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Every attack against every rung. It is the answer to "which defence works against which attack", and to "which attack does
 * nothing here stop". It runs on request and one attack at a time, so that the page stays responsive.
 */
export function MatrixCard({ settings, fmt }: MatrixCardProps) {
  const { t, tr } = useI18n();
  const [cells, setCells] = useState<MatrixCell[]>([]);
  const [running, setRunning] = useState(false);
  const [ranFor, setRanFor] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const signature = JSON.stringify([settings.intensity, settings.noPositionShare, settings.aiPlaneUp, settings.profiles, settings.reps]);

  const run = async () => {
    setRunning(true);
    setCells([]);
    const rows: MatrixCell[] = [];
    for (const row of matrixSteps(settings)) {
      if (!alive.current) return;
      rows.push(...row);
      setCells([...rows]);
      await pause();
    }
    if (!alive.current) return;
    setRanFor(signature);
    setRunning(false);
  };

  const cellOf = (preset: PresetId, rung: RungId) => cells.find((item) => item.preset === preset && item.rung === rung);
  /** The first rung that gets nine in ten genuine callers through, or null when none does. */
  const firstGood = (preset: PresetId): RungId | null => rungs.find((rung) => (cellOf(preset, rung.id)?.within30.mean ?? 0) >= 0.9)?.id ?? null;
  const done = presets.filter((preset) => cellOf(preset.id, "r0")).length;
  const finished = cells.length > 0 && !running;

  return (
    <Card title="Which defence works against which attack" aside={<ProvenanceBadge kind="modelled" />}>
      <p className="fl-note">
        {t("Every attack against every rung at the flood size you set, {reps} simulated days each: the same days as the ladder above. Each cell is the share of genuine callers who got a person within 30 seconds, and, below it, how many genuine callers who needed a unit never did.", { reps: settings.reps })}
      </p>
      <div className="fl-actions">
        <button type="button" className="fl-btn" onClick={run} disabled={running}>
          {running ? `${tr("Running…")} ${done} / ${presets.length}` : cells.length ? tr("Run the matrix again") : tr("Run every attack against every rung")}
        </button>
        {ranFor !== null && ranFor !== signature && !running && <span className="fl-stale" role="status">{tr("The settings changed: run it again to see them.")}</span>}
      </div>
      {cells.length > 0 && (
        <TableScroll label={tr("Share of genuine callers who got a person within 30 seconds, by attack and rung")}>
          <table className="fl-table fl-matrix">
            <caption className="fl-sr">{tr("Share of genuine callers who got a person within 30 seconds, by attack and rung")}</caption>
            <thead>
              <tr>
                <th scope="col">{tr("Attack")}</th>
                {rungs.map((rung) => <th key={rung.id} scope="col" title={tr(rung.label)}>{rung.id.toUpperCase()}</th>)}
                <th scope="col">{tr("First rung at 90 %")}</th>
              </tr>
            </thead>
            <tbody>
              {presets.map((preset) => (
                <tr key={preset.id}>
                  <th scope="row">{tr(preset.label)}</th>
                  {rungs.map((rung) => {
                    const cell = cellOf(preset.id, rung.id);
                    return cell ? (
                      <td key={rung.id} className="fl-cell" style={{ "--v": cell.within30.mean } as CSSProperties}>
                        <b>{shareText(fmt, cell.within30.mean, 0)}</b>
                        <small>{fmt.number(cell.emergenciesNotReached.mean)} {tr("lost")}</small>
                      </td>
                    ) : <td key={rung.id}>…</td>;
                  })}
                  <td><b>{cellOf(preset.id, "r5") ? (firstGood(preset.id)?.toUpperCase() ?? tr("none")) : "…"}</b></td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
      )}
      {finished && (
        <ul className="fl-list">
          {presets.filter((preset) => firstGood(preset.id) === null).map((preset) => (
            <li key={preset.id}>
              <b>{tr(preset.label)}</b>: {tr("no rung gets nine in ten genuine callers through. Nothing in this ladder is enough; what is left is capacity, and what the people in charge decide.")}
            </li>
          ))}
          <li>{tr("The rungs are ordered by the risk to genuine callers: the first that works against an attack is the least intrusive one that clears the bar, because every later rung adds a way to hurt a genuine caller.")}</li>
        </ul>
      )}
      <p className="fl-note">{tr("Attack sizes are illustrative: nobody has published how large a real flood in Finland would be.")}</p>
    </Card>
  );
}
