import type { RungSummary, Study } from "../../../shared/ministry/flood/study";
import { actual2025, targets } from "../../../shared/ministry/core/baseline";
import { useI18n } from "../../i18n";
import { Bar, Callout, Card, ProvenanceBadge } from "../core";
import type { Format } from "../capacity/format";
import { pointsText, shareText } from "./show";

interface LadderCardProps {
  study: Study;
  selected: number;
  onSelect(index: number): void;
  fmt: Format;
}

const toneOf = (share: number): "mint" | "amber" | "red" => (share >= 0.95 ? "mint" : share >= 0.7 ? "amber" : "red");

function RungResult({ summary, fmt }: { summary: RungSummary; fmt: Format }) {
  const { tr } = useI18n();
  const reached = summary.within30;
  const lane = summary.inSlowLane;
  const cut = summary.throttled;
  const { overPrevious, overNone } = summary.gain;
  return (
    <div className="fl-rung-result">
      <Bar
        value={reached.mean * 100} max={100} tone={toneOf(reached.mean)}
        label={<span>{tr("Got a person within 30 s")}</span>}
        trailing={<b>{shareText(fmt, reached.mean, 1)} <small>±{fmt.number((reached.high - reached.mean) * 100, 1)}</small></b>}
      />
      <div className="fl-rung-facts">
        {overPrevious && (
          <span>{tr("Over the rung before")} <b>{pointsText(fmt, overPrevious.mean)} {tr("points")}</b> <small>±{fmt.number((overPrevious.high - overPrevious.mean) * 100, 1)}</small></span>
        )}
        {overPrevious && (
          <span>{tr("Over no extra defence")} <b>{pointsText(fmt, overNone.mean)} {tr("points")}</b></span>
        )}
        <span>{tr("Never reached")} <b>{shareText(fmt, summary.notReached.mean, 1)}</b></span>
        <span>{tr("Emergencies never reached")} <b>{fmt.number(summary.emergenciesNotReached.mean)}</b></span>
        {lane.persons.mean >= 0.5 && (
          <span>{tr("Held in a slow lane")} <b>{fmt.number(lane.persons.mean)}</b> ({shareText(fmt, lane.notReached.mean, 0)} {tr("never reached")})</span>
        )}
        {cut.persons.mean >= 0.5 && (
          <span>{tr("Cut off by a block")} <b>{fmt.number(cut.persons.mean)}</b> ({shareText(fmt, cut.notReached.mean, 0)} {tr("never reached")})</span>
        )}
      </div>
    </div>
  );
}

/**
 * The defence ladder with the result of every rung on the same days. Each rung says who decides it and whom it can hurt before
 * it says what it does, because a measure that helps one caller by delaying another has to be read with both.
 */
export function LadderCard({ study, selected, onSelect, fmt }: LadderCardProps) {
  const { t, tr } = useI18n();
  const { window } = study.representative.runs[0];
  return (
    <Card title="Who got through, rung by rung" aside={<ProvenanceBadge kind="modelled" />}>
      <p className="fl-quiet">
        {tr("A quiet day in the same hours:")} <b>{shareText(fmt, study.quiet.within30.mean, 1)}</b>{" "}
        {t("of genuine callers get a person within 30 seconds. In the model the rosters keep up best in the flood's hours, so this is above the published 2025 figure of {published} %, which covers every hour of the year, the morning ramp included. The target is {target} %.", {
          published: actual2025.answeredWithin30sPercent, target: targets.answeredWithin30sPercent
        })}
      </p>
      <ol className="fl-ladder" aria-label={tr("The defence ladder")}>
        {study.rungs.map((summary, index) => (
          <li key={summary.rung.id} className="fl-rung" data-selected={index === selected}>
            <div className="fl-rung-name">
              <button type="button" aria-pressed={index === selected} onClick={() => onSelect(index)}>
                {tr(summary.rung.label)} <em>{summary.rung.id.toUpperCase()}</em>
              </button>
              <p>{tr(summary.rung.adds)}</p>
              <dl>
                <div><dt>{tr("Who decides")}: </dt><dd>{tr(summary.rung.decidedBy)}</dd></div>
                <div><dt>{tr("Whom it can hurt")}: </dt><dd>{tr(summary.rung.canHurt)}</dd></div>
              </dl>
            </div>
            <RungResult summary={summary} fmt={fmt} />
          </li>
        ))}
      </ol>
      <p className="fl-note">
        {t("Shares are of the genuine callers whose first call fell in the flood's window, over {reps} simulated days with the 95% interval of the mean. A caller who dials again counts once, from the first dial.", { reps: study.settings.reps })}{" "}
        {t("The window runs from {from} to {to}: the flood and the half hour after it. The gain over the rung before is read day by day on the same calls, so its interval is narrower than the interval of either share.", {
          from: fmt.time(window.startSecond), to: fmt.time(window.endSecond)
        })}
      </p>
      <Callout tone="warn" title="Read time-to-reach with the share who never got through">
        {tr("A caller who gives up is not in the average time of the callers who were reached, so a lane that loses more callers can look faster. That is why the share who never got a person is always shown beside it.")}
      </Callout>
    </Card>
  );
}
