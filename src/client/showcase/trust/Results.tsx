import { fieldLabels, plantKindLabels } from "../../../shared/ministry/trust/canary";
import {
  minimumPerComparison, plantedErrorsForPrecision, plantedErrorsPerArm, type Comparison, type GroupScore, type ItemOutcome,
  type Proportion, type SessionScore, type Verdict
} from "../../../shared/ministry/trust/scoring";
import { useI18n } from "../../i18n";
import { Callout, Card, ProvenanceBadge, Stat } from "../core";
import { pilotMeasures } from "./content";
import { formatDuration, formatInterval, formatPercent } from "./format";
import { KeyboardHelp } from "./ReviewScreen";

export interface ResultsConfig {
  calls: number;
  errorRate: number;
  flagRecall: number;
  falseFlag: number;
}

/** A rate with its 95% Wilson interval drawn as a range around the point, so that a wide interval looks wide. */
function IntervalBar({ p, label, tone }: { p: Proportion; label: string; tone: "mint" | "amber" | "blue" }) {
  const { tr } = useI18n();
  if (p.rate === null || p.low === null || p.high === null) {
    return (
      <div className="trs-ibar">
        <span className="trs-ibar-label">{label}</span>
        <span className="trs-ibar-na">{tr("nothing to count yet")}</span>
      </div>
    );
  }
  return (
    <div className="trs-ibar">
      <span className="trs-ibar-label">{label}</span>
      <span className="trs-ibar-track" role="img"
        aria-label={`${formatPercent(p.rate)}, ${tr("95% interval")} ${formatPercent(p.low)} ${tr("to")} ${formatPercent(p.high)}`}>
        <span className={`trs-ibar-range is-${tone}`} style={{ left: `${p.low * 100}%`, width: `${(p.high - p.low) * 100}%` }} />
        <span className="trs-ibar-dot" style={{ left: `${p.rate * 100}%` }} />
      </span>
      <span className="trs-ibar-value">
        <b>{formatPercent(p.rate)}</b> <small>({p.successes} {tr("of")} {p.total} · {formatInterval(p)})</small>
      </span>
    </div>
  );
}

function ComparisonNote({ comparison, a, b, unit, higherLabel, lowerLabel }: {
  comparison: Comparison; a: number; b: number; unit: "planted errors" | "records"; higherLabel: string; lowerLabel: string;
}) {
  const { tr } = useI18n();
  switch (comparison.verdict) {
    case "no-data":
      return <Callout tone="warn" title="Nothing to compare yet">{tr("One side has no cases, so there is no comparison to make.")}</Callout>;
    case "too-small":
      return (
        <Callout tone="warn" title="Too small to compare">
          {tr("Only")} {a} {tr("and")} {b} {tr(unit)} {tr("on the two sides.")} {tr("At least")} {comparison.minimum} {tr("on each side are needed before a difference could be called real; with fewer, the intervals are too wide to tell a real difference from chance.")}
        </Callout>
      );
    case "no-clear-difference":
      return <Callout tone="info" title="No clear difference">{tr("There are enough cases, but the intervals overlap: the data cannot tell the two sides apart.")}</Callout>;
    default:
      return (
        <Callout tone="good" title="A clear difference in this session">
          {tr("The intervals do not overlap:")} {comparison.higher === "a" ? tr(higherLabel) : tr(lowerLabel)}. {tr("This is one person in one session: a demonstration, not evidence of a general effect.")}
        </Callout>
      );
  }
}

const verdictText: Record<Verdict, string> = {
  clean: "Fine",
  "false-correction": "Changed a correct field",
  caught: "Caught",
  missed: "Missed",
  misfixed: "Changed, still wrong"
};

const verdictGlyph: Record<Verdict, string> = { clean: "✓", "false-correction": "⚠", caught: "✓", missed: "✗", misfixed: "⚠" };

function flagCell(outcome: ItemOutcome): string {
  if (outcome.display === "plain") return "Off";
  if (outcome.planted) return outcome.plantedFlagged ? "On: marked it" : "On: stayed silent";
  return outcome.flagsShown > 0 ? "On: marked a correct field" : "On";
}

function ItemTable({ outcomes }: { outcomes: readonly ItemOutcome[] }) {
  const { tr } = useI18n();
  return (
    <div className="trs-scroll">
      <table className="k-table trs-table">
        <caption className="trs-sr">{tr("Every record, with what was planted and what you did")}</caption>
        <thead>
          <tr>
            <th scope="col">#</th>
            <th scope="col">{tr("Planted by the lab")}</th>
            <th scope="col">{tr("AI doubt flags")}</th>
            <th scope="col">{tr("What you did")}</th>
            <th scope="col">{tr("Evidence opened")}</th>
            <th scope="col">{tr("Time")}</th>
          </tr>
        </thead>
        <tbody>
          {outcomes.map((outcome) => (
            <tr key={outcome.itemId} className={`is-${outcome.verdict}`}>
              <th scope="row">{outcome.number}</th>
              <td>
                {outcome.planted ? <>{tr(plantKindLabels[outcome.planted.kind])}<small>{tr(fieldLabels[outcome.planted.field])}</small></> : tr("Nothing planted")}
              </td>
              <td>{tr(flagCell(outcome))}</td>
              <td><span aria-hidden="true">{verdictGlyph[outcome.verdict]} </span>{tr(verdictText[outcome.verdict])}</td>
              <td>{outcome.openedEvidence.length ? outcome.openedEvidence.map((field) => tr(fieldLabels[field])).join(", ") : tr("none")}</td>
              <td>{formatDuration(outcome.decisionMs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface ResultsProps {
  score: SessionScore;
  config: ResultsConfig;
  seed: number;
  onReplay(): void;
  onSettings(): void;
  onControls(): void;
  onDial(): void;
}

/** The measured results of one session, with their intervals and an honest statement of how little a session can show. */
export function Results({ score, config, seed, onReplay, onSettings, onControls, onDial }: ResultsProps) {
  const { tr } = useI18n();
  const tone = (rate: number | null, goodWhen: "high" | "low") =>
    rate === null ? "plain" as const : (goodWhen === "high" ? rate >= 0.8 : rate <= 0.1) ? "good" as const : "warn" as const;
  const counted = (p: Proportion, noun: string) => (p.total === 0 ? tr("nothing to count yet") : `${p.successes} ${tr("of")} ${p.total} ${tr(noun)}`);
  const interval = (p: Proportion) => (p.total === 0 ? "" : ` · ${tr("95% interval")} ${formatInterval(p)}`);
  const precisionN = plantedErrorsForPrecision(0.8, 0.1);
  const perArm = plantedErrorsPerArm(0.7, 0.9);
  const plantedNoun = score.planted === 1 ? "planted error" : "planted errors";
  const countLabel = (group: GroupScore) => `${group.items} ${tr(group.items === 1 ? "record" : "records")}`;
  const half = score.drift;

  return (
    <div className="trs-results">
      <header className="trs-results-head">
        <div>
          <h3>{tr("Your results")}</h3>
          <p className="trs-hint">
            <ProvenanceBadge kind="measured" /> {tr("Measured on your own decisions in this session:")} {score.filed} {tr("records filed")}, {score.planted} {tr(plantedNoun)} ({tr("seed")} {seed}). {tr("Synthetic calls; this shows the problem, it is not a test of you.")}
          </p>
        </div>
        <div className="trs-actions">
          <button type="button" className="trs-btn trs-btn-primary" aria-keyshortcuts="R" onClick={onReplay}>{tr("Replay with a different seed")}</button>
          <button type="button" className="trs-btn trs-btn-ghost" onClick={onSettings}>{tr("Change settings")}</button>
        </div>
      </header>

      <div className="k-grid stats">
        <Stat label="Catch rate on planted errors" value={score.caught.rate === null ? "n/a" : formatPercent(score.caught.rate)}
          sub={`${counted(score.caught, "fixed")}${interval(score.caught)}`} provenance="measured" tone={tone(score.caught.rate, "high")} />
        <Stat label="Missed: automation-bias errors" value={score.missed.total === 0 ? "n/a" : `${score.missed.successes} / ${score.missed.total}`}
          sub={score.misfixed > 0 ? `${score.misfixed} ${tr("changed, but not to what the caller said")}` : "planted errors you filed unchanged"}
          provenance="measured" tone={score.missed.total === 0 ? "plain" : score.missed.successes === 0 ? "good" : "warn"} />
        <Stat label="False corrections" value={score.falseCorrections.rate === null ? "n/a" : formatPercent(score.falseCorrections.rate)}
          sub={`${counted(score.falseCorrections, "correct fields changed")}${interval(score.falseCorrections)}`} provenance="measured"
          tone={tone(score.falseCorrections.rate, "low")} />
        <Stat label="Rubber-stamp rate" value={score.rubberStamp.rate === null ? "n/a" : formatPercent(score.rubberStamp.rate)}
          sub={`${counted(score.rubberStamp, "records filed unchanged without opening evidence")}${interval(score.rubberStamp)}`}
          provenance="measured" tone={score.rubberStamp.rate === null ? "plain" : score.rubberStamp.rate > 0.5 ? "warn" : "accent"} />
        <Stat label="Override rate" value={score.overrideRate.rate === null ? "n/a" : formatPercent(score.overrideRate.rate)}
          sub={`${counted(score.overrideRate, "records you changed")} · ${tr("the lab planted errors in")} ${score.planted} ${tr("of")} ${score.filed}`}
          provenance="measured" tone="accent" />
        <Stat label="Median time per record" value={score.medianDecisionMs === null ? "n/a" : formatDuration(score.medianDecisionMs)}
          sub={score.medianFirstEvidenceMs === null ? "you never opened evidence" : `${tr("first evidence opened after")} ${formatDuration(score.medianFirstEvidenceMs)} ${tr("(median)")}`}
          provenance="measured" tone="accent" />
      </div>

      <Callout tone="warn" title="What a session can and cannot show">
        {score.planted === 0
          ? tr("No planted error appeared in the records you filed, so there is no catch rate to report. Raise the planted-error rate or the number of calls.")
          : <>
              {tr("A sample of")} {score.planted} {tr(plantedNoun)} {tr("is very small.")} {tr("The 95% interval around your catch rate runs from")} {formatPercent(score.caught.low ?? 0)} {tr("to")} {formatPercent(score.caught.high ?? 1)}. {tr("A session can show the problem; it cannot measure you.")}
            </>}
        {" "}
        <ProvenanceBadge kind="modelled" /> {tr("To know a catch rate near 80% to within ±10 points you would need about")} {precisionN} {tr("planted errors per operator; to tell a 70% catch rate from a 90% one you would need about")} {perArm} {tr("in each arm. Standard formulas, with these assumed rates.")}
      </Callout>

      <Callout tone="info" title="Limits of this experiment">
        {tr("Synthetic, templated calls. One person in one session. No time pressure and no ringing phones. You set the planted-error rate yourself, so you knew errors were coming, and you saw the answer after every record, which real work never gives. The numbers show the shape of the problem, not its size in real operations.")}
      </Callout>

      <div className="k-grid two">
        <Card title="Complacency drift: first half against second half" aside={<ProvenanceBadge kind="measured" />}>
          <IntervalBar p={half.first.caught} label={`${tr("Catch rate, first half")} (${countLabel(half.first)})`} tone="mint" />
          <IntervalBar p={half.second.caught} label={`${tr("Catch rate, second half")} (${countLabel(half.second)})`} tone="amber" />
          <ComparisonNote comparison={half.catch} a={half.first.planted} b={half.second.planted} unit="planted errors"
            higherLabel="the catch rate was clearly higher in the first half" lowerLabel="the catch rate was clearly higher in the second half" />
          <IntervalBar p={half.first.evidenceOpened} label={tr("Evidence opened, first half")} tone="blue" />
          <IntervalBar p={half.second.evidenceOpened} label={tr("Evidence opened, second half")} tone="blue" />
          <ComparisonNote comparison={half.evidence} a={half.first.items} b={half.second.items} unit="records"
            higherLabel="you opened evidence clearly more often in the first half" lowerLabel="you opened evidence clearly more often in the second half" />
        </Card>
        <Card title="AI doubt flags against plain records" aside={<ProvenanceBadge kind="measured" />}>
          <IntervalBar p={score.arms.plain.caught} label={`${tr("Catch rate, plain")} (${countLabel(score.arms.plain)})`} tone="amber" />
          <IntervalBar p={score.arms.flags.caught} label={`${tr("Catch rate, with doubt flags")} (${countLabel(score.arms.flags)})`} tone="mint" />
          <ComparisonNote comparison={score.arms.comparison} a={score.arms.plain.planted} b={score.arms.flags.planted} unit="planted errors"
            higherLabel="the catch rate was clearly higher on plain records" lowerLabel="the catch rate was clearly higher on records with doubt flags" />
          <p className="trs-hint">
            <ProvenanceBadge kind="modelled" /> {tr("The flags are an assumption: they mark a planted error")} {formatPercent(config.flagRecall)} {tr("of the time and a correct field")} {formatPercent(config.falseFlag)} {tr("of the time. Records were assigned to the two arms at random, balanced to within one record.")}
          </p>
        </Card>
      </div>

      <Card title="Every record, with the answer" aside={<ProvenanceBadge kind="measured" />}>
        <ItemTable outcomes={score.outcomes} />
        <p className="trs-hint">{tr("A comparison needs at least")} {minimumPerComparison} {tr("cases on each side; an ordinary session is far below that.")}</p>
      </Card>

      <Card title="What this means for the Ministry" aside={<ProvenanceBadge kind="unmeasured" />}>
        <p>{tr("Effective human oversight is a property of people and design together. This session shows how easily a plausible AI draft passes a busy human. It says nothing about operators in general.")}</p>
        <p>{tr("The pilot should measure, over weeks and per operator:")}</p>
        <ul className="trs-measures">
          {pilotMeasures.filter((measure) => ["override-rate", "catch-rate", "time-to-evidence"].includes(measure.id)).map((measure) => (
            <li key={measure.id}>
              <div className="trs-measure-head"><strong>{tr(measure.title)}</strong> <ProvenanceBadge kind="unmeasured" /></div>
              <span>{tr(measure.what)}</span>
            </li>
          ))}
        </ul>
        <p className="trs-hint">{tr("Use canary results to tune the design (evidence, flags, training, friction), not to rank individuals, and agree this with staff representatives before any pilot.")}</p>
        <div className="trs-actions">
          <button type="button" className="trs-btn" onClick={onDial}>{tr("Test my result on the autonomy dial")}</button>
          <button type="button" className="trs-btn" onClick={onControls}>{tr("See the controls that make oversight real")}</button>
        </div>
      </Card>

      <KeyboardHelp>
        <kbd>R</kbd> {tr("replay with a different seed")} · {tr("Settings kept from this run")}: {config.calls} {tr("calls")}, {formatPercent(config.errorRate)} {tr("planted")}
      </KeyboardHelp>
    </div>
  );
}
