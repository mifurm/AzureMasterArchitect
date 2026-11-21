import { useMemo, useState } from "react";
import {
  QA_ASSUMPTIONS, QA_DEFAULT_SEED, REVIEWER_NOISE_DEFAULTS, criticalCallIds, lapseRate, rubric, runQaStudy,
  type CoachingSuggestion, type LapseKey, type ReviewerNoise
} from "../../../shared/ministry/assurance/qa";
import { sources } from "../../../shared/ministry/core/baseline";
import { useI18n } from "../../i18n";
import { Bar, Callout, Card, LabFrame, ProvenanceBadge, ProvenanceLegend, Slider, SourceList, Stat } from "../core";
import { coefficient, count, oneDecimal, pct, whole } from "./format";
import { CallDrilldown, CallsTable } from "./QaCalls";
import { OperatorStrip, TriageGrid } from "./QaCharts";
import "./assurance.css";

const lapseLabels: Readonly<Record<LapseKey, string>> = {
  readBack: "Skips the address read-back",
  skipsConfirmation: "Reads back but does not wait for the caller's confirmation",
  callbackAsked: "Does not ask for a callback number",
  callbackVerified: "Asks for the number but does not read it back",
  consciousAsked: "Does not ask about consciousness",
  breathingAsked: "Does not ask about breathing",
  checklistQuestion: "Skips a question on the class checklist",
  stayOnLine: "Gives no stay-on-the-line instruction",
  callAgain: "Gives no call-back instruction"
};

const rubricTitles = Object.fromEntries(rubric.map((item) => [item.id, item.title]));
const COACHING_PREVIEW = 6;
const CALL_ID_PREVIEW = 6;

function callIdSummary(ids: readonly string[], more: string): string {
  const shown = ids.slice(0, CALL_ID_PREVIEW).join(", ");
  return ids.length > CALL_ID_PREVIEW ? `${shown}, +${ids.length - CALL_ID_PREVIEW} ${more}` : shown;
}

function CoachingList({ suggestions }: { suggestions: readonly CoachingSuggestion[] }) {
  const { tr } = useI18n();
  const [showAll, setShowAll] = useState(false);
  const visible = showAll ? suggestions : suggestions.slice(0, COACHING_PREVIEW);
  return (
    <Card title="Coaching suggestions from failed items" aside={<ProvenanceBadge kind="measured" />} className="asu-coaching">
      <Callout tone="info" title="Prompts for a supervisor conversation, not ratings">
        {tr("Suggestions come only from failed rubric items and cite the calls. Using them in an individual performance decision needs a consulted workforce data policy (WRK-006; Co-operation Act 1333/2021).")}
      </Callout>
      {suggestions.length === 0 && <p className="asu-muted">{tr("No operator repeats a failure often enough to trigger a suggestion in this month.")}</p>}
      <ul className="asu-coach-list">
        {visible.map((suggestion) => (
          <li key={`${suggestion.scope}-${suggestion.operatorId ?? "team"}-${suggestion.item}`} className={`asu-coach asu-coach-${suggestion.scope}`}>
            <span className={`asu-chip ${suggestion.scope === "team" ? "asu-chip-info" : "asu-chip-warn"}`}>
              {suggestion.scope === "team" ? tr("TEAM") : suggestion.operatorId}
            </span>
            <div>
              <strong>{suggestion.headline}</strong>
              <p>{suggestion.advice}</p>
              <small>
                {suggestion.item} · {tr(rubricTitles[suggestion.item] ?? suggestion.item)} · {tr("failed in")} {suggestion.failedCallIds.length} {tr("of")} {suggestion.applicableCalls} {tr("calls")}
                {" "}({callIdSummary(suggestion.failedCallIds, tr("more"))})
                {suggestion.mostMissing.length > 0 && <> · {tr("most often missing")}: {suggestion.mostMissing.join(", ")}</>}
              </small>
            </div>
          </li>
        ))}
      </ul>
      {suggestions.length > COACHING_PREVIEW && (
        <button type="button" className="ghost-button" aria-expanded={showAll} onClick={() => setShowAll((value) => !value)}>
          {showAll ? tr("Show fewer suggestions") : `${tr("Show all")} ${suggestions.length} ${tr("suggestions")}`}
        </button>
      )}
    </Card>
  );
}

export function QaCopilotLab() {
  const { tr } = useI18n();
  const [seed, setSeed] = useState(QA_DEFAULT_SEED);
  const [manualRate, setManualRate] = useState(0.03);
  const [gapRate, setGapRate] = useState<number>(QA_ASSUMPTIONS.lexiconGapRate);
  const [noise, setNoise] = useState<ReviewerNoise>(REVIEWER_NOISE_DEFAULTS);
  const [selected, setSelected] = useState<string | undefined>();

  const study = useMemo(
    () => runQaStudy({ seed, manualSampleRate: manualRate, lexiconGapRate: gapRate, reviewerNoise: noise }),
    [seed, manualRate, gapRate, noise]
  );
  const criticalIds = useMemo(() => criticalCallIds(study.corpus.calls, study.reviews), [study]);
  const worstId = useMemo(
    () => [...study.reviews].sort((left, right) => left.score - right.score || left.callId.localeCompare(right.callId))[0]?.callId ?? "",
    [study]
  );
  const activeId = selected !== undefined && study.reviews.some((review) => review.callId === selected) ? selected : worstId;
  const call = study.corpus.calls.find((entry) => entry.id === activeId);
  const review = study.reviews.find((entry) => entry.callId === activeId);

  const { coverage, triage, alarm, agreement, truth, operators } = study;
  const kappaSpread = agreement.spread;
  const { skill, alarmHesitation, triage: triageModel } = QA_ASSUMPTIONS;
  const calls = study.corpus.calls.length;
  const callCount = (amount: number): string => count(amount, tr("call"), tr("calls"));

  return (
    <div className="asu-lab" data-lab="qa-copilot">
      <LabFrame
        eyebrow="QA copilot · post-call review"
        title="Quality at 100% coverage"
        subtitle="A deterministic rule engine reads every synthetic call against a seven-item rubric and cites the exact words behind each verdict. It only reads: supervisors coach, humans decide."
        actions={
          <>
            <span className="asu-seed" aria-live="polite">{tr("Seed")} {seed}</span>
            <button type="button" className="ghost-button" onClick={() => { setSeed((seed % 30) + 1); setSelected(undefined); }}>
              {tr("Draw another synthetic month")}
            </button>
          </>
        }
      >
        <Callout tone="warn" title="Synthetic calls — measures the mechanism; Mittari 4 needs real outcome data from STM/THL">
          {tr("The calls, the operators' skill and the outcome labels are generated by code from the seed. The numbers below show what a full review would measure and how it can be checked; they say nothing about how Finnish operators perform. The relevance (osuvuus) of EMS risk assessment can only be measured with real outcome data from STM and THL.")}
        </Callout>

        <div className="k-grid stats">
          <Stat label="Copilot coverage" value={pct(coverage.copilotPercent / 100)} tone="good" provenance="measured"
            sub={`${coverage.copilotReviewed} ${tr("of")} ${coverage.totalCalls} ${tr("calls reviewed")}`} />
          <Stat label="Manual sample coverage" value={`${coverage.manualSampleCallIds.length} ${tr("of")} ${coverage.totalCalls}`} tone="warn" provenance="modelled"
            sub={`${pct(manualRate)} ${tr("sample")} = ${coverage.manualPercent.toFixed(1)}% ${tr("of calls; reaches")} ${coverage.operatorsInManualSample} ${tr("of")} ${coverage.operators} ${tr("operators")}`} />
          <Stat label="Mean call score" value={whole(study.score.mean)} provenance="measured"
            sub={`${tr("range")} ${whole(study.score.min)}–${whole(study.score.max)} ${tr("of 100")}`} />
          <Stat label="Operator spread" value={`${oneDecimal(operators.spread)} ${tr("pts")}`} provenance="measured"
            sub={`${tr("best minus worst operator mean; ICC")} ${operators.icc.toFixed(2)}`} />
          <Stat label="Risk-assessment relevance (osuvuus)" value={pct(triage.relevance.value)} tone="accent" provenance="measured"
            sub={`${triage.exact} ${tr("of")} ${triage.total} ${tr("EMS calls; over")} ${triage.overTriage} · ${tr("under")} ${triage.underTriage}`} />
          <Stat label="Agreement with a blinded reviewer (κ)" value={coefficient(agreement.kappa)} provenance="measured"
            sub={`${pct(agreement.observed)} ${tr("observed agreement on")} ${agreement.n} ${tr("item labels from")} ${callCount(agreement.sampledCallIds.length)}`} />
          <Stat label="Median alarm delay, EMS class A"
            value={alarm.medianSeconds === null ? "n/a" : `${whole(alarm.medianSeconds)} s`} provenance="measured"
            tone={alarm.medianMeetsTarget === false ? "bad" : "plain"}
            sub={<>{alarm.withinTarget.successes}/{alarm.withinTarget.total} {tr("calls within")} {alarm.targetSeconds} s <ProvenanceBadge kind="target" /></>} />
        </div>

        <CallsTable calls={study.corpus.calls} reviews={study.reviews} criticalIds={criticalIds} selectedId={activeId} onSelect={setSelected} />

        <div className="asu-two">
          {call && review && <CallDrilldown key={call.id} call={call} review={review} critical={criticalIds.has(call.id)} />}
          <div className="asu-stack-col">
            <OperatorStrip variance={operators} criticalIds={criticalIds} selectedId={activeId} onSelect={setSelected} />
            <TriageGrid matrix={triage} />
          </div>
        </div>

        <div className="asu-two">
          <Card title="Coverage: every call versus a manual sample" aside={<ProvenanceBadge kind="measured" />}>
            <Bar value={coverage.copilotPercent} max={100} tone="mint" label={tr("Copilot")} trailing={callCount(coverage.copilotReviewed)} />
            <Bar value={coverage.manualPercent} max={100} tone="amber" label={tr("Manual sample")} trailing={callCount(coverage.manualSampleCallIds.length)} />
            <p>
              {tr("This month holds")} <b>{coverage.criticalFindings}</b> {tr("calls with a critical finding: location, consciousness or alarm timing failed, or urgency was under-assessed. A manual sample of")} {callCount(coverage.manualSampleCallIds.length)} {tr("contains at least one of them with probability")} <b>{pct(coverage.manualSampleSeesAFinding)}</b>; {tr("this draw contains")} {coverage.criticalFindingsInManualSample}.
            </p>
            <p className="asu-muted">{tr("Sampled calls")}: {coverage.manualSampleCallIds.join(", ")}. {tr("With only about")} {oneDecimal(calls / operators.operators.length)} {tr("calls per operator here, a sample cannot tell operators apart; the copilot's full coverage can.")}</p>
            <Slider label="Manual QA sample (assumption)" value={Math.round(manualRate * 100)} min={1} max={10} unit="%" provenance="modelled"
              hint="Share of calls a manual reviewer reads. The default echoes the 3% sample in the brief; replace it with the centre's actual rate."
              onChange={(value) => setManualRate(value / 100)} />
          </Card>

          <Card title="Agreement experiment: copilot versus a blinded human reviewer" aside={<ProvenanceBadge kind="measured" />}>
            <p>
              {tr("A simulated reviewer labels a")} {pct(agreement.sampleFraction)} {tr("sample")} ({callCount(agreement.sampledCallIds.length)}, {agreement.n} {tr("item labels")}) {tr("with the same rubric and the label noise set below. Cohen's kappa")} <b>{coefficient(agreement.kappa)}</b>
              {agreement.kappaCi && <> ({tr("95% interval")} {agreement.kappaCi[0].toFixed(2)} {tr("to")} {agreement.kappaCi[1].toFixed(2)}, {tr("assuming independent items")})</>}, {tr("observed agreement")} <b>{pct(agreement.observed)}</b>.
            </p>
            <table className="k-table asu-table asu-confusion">
              <caption className="asu-sr">{tr("Agreement between copilot and reviewer")}</caption>
              <thead><tr><th scope="col" /><th scope="col">{tr("Reviewer: pass")}</th><th scope="col">{tr("Reviewer: fail")}</th></tr></thead>
              <tbody>
                <tr><th scope="row">{tr("Copilot: pass")}</th><td>{agreement.confusion.bothPass}</td><td>{agreement.confusion.firstOnly}</td></tr>
                <tr><th scope="row">{tr("Copilot: fail")}</th><td>{agreement.confusion.secondOnly}</td><td>{agreement.confusion.bothFail}</td></tr>
              </tbody>
            </table>
            <p>
              {tr("Draw the 10% sample again")} {kappaSpread.draws} {tr("times and kappa ranges from")} <b>{kappaSpread.p05 === null ? "n/a" : kappaSpread.p05.toFixed(2)}</b> {tr("to")} <b>{kappaSpread.p95 === null ? "n/a" : kappaSpread.p95.toFixed(2)}</b> {tr("(5th to 95th percentile, median")} {kappaSpread.median === null ? "n/a" : kappaSpread.median.toFixed(2)}): {tr("a sample this small cannot pin agreement down. Most items pass, so chance agreement is high and kappa sits below raw agreement.")}
            </p>
            <p className="asu-muted">
              {tr("Against the generator's own ground truth, which exists only because the calls are synthetic, the copilot agrees on")} {pct(truth.observed, 1)} {tr("of")} {truth.n} {tr("items; its")} {truth.copilotMisses} {tr("misses are all wording outside its lexicon and it invents no passes")} ({truth.copilotFalsePasses}).
            </p>
            <Slider label="Reviewer misses a true pass (label noise)" value={Math.round(noise.missRate * 100)} min={0} max={30} unit="%" provenance="modelled"
              onChange={(value) => setNoise((current) => ({ ...current, missRate: value / 100 }))} />
            <Slider label="Reviewer excuses a true failure (label noise)" value={Math.round(noise.leniencyRate * 100)} min={0} max={30} unit="%" provenance="modelled"
              onChange={(value) => setNoise((current) => ({ ...current, leniencyRate: value / 100 }))} />
          </Card>
        </div>

        <CoachingList suggestions={study.coaching} />

        <Card title="Rubric pass rates and generator assumptions" aside={<ProvenanceBadge kind="modelled" />}>
          <div className="asu-two">
            <div className="asu-scroll">
              <table className="k-table asu-table">
                <caption className="asu-sr">{tr("Rubric items with pass rates")}</caption>
                <thead><tr><th scope="col">{tr("Item")}</th><th scope="col">{tr("Rubric")}</th><th scope="col">{tr("Passed")}</th><th scope="col">{tr("Rate")}</th></tr></thead>
                <tbody>
                  {study.items.map((item) => (
                    <tr key={item.item}>
                      <td className="k-mono">{item.item}</td>
                      <td>{tr(rubricTitles[item.item] ?? item.item)}</td>
                      <td>{item.successes}/{item.total}</td>
                      <td>{pct(item.value)} <span className="asu-muted">({pct(item.low)}–{pct(item.high)})</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="asu-muted">{tr("Score = share of applicable items passed, equal weights. R5 applies the published 120 s EMS A-task median target to each call as a screening threshold; the published indicator is the median.")} <ProvenanceBadge kind="published" /></p>
            </div>
            <div className="asu-scroll">
              <table className="k-table asu-table">
                <caption className="asu-sr">{tr("How often a synthetic operator skips a behaviour at the best and the worst skill level")}</caption>
                <thead><tr><th scope="col">{tr("Synthetic operator behaviour")}</th><th scope="col">{tr("Best skill")}</th><th scope="col">{tr("Worst skill")}</th></tr></thead>
                <tbody>
                  {(Object.keys(QA_ASSUMPTIONS.lapses) as LapseKey[]).map((key) => (
                    <tr key={key}>
                      <td>{tr(lapseLabels[key])}</td>
                      <td>{pct(lapseRate(QA_ASSUMPTIONS.lapses[key], skill.max))}</td>
                      <td>{pct(lapseRate(QA_ASSUMPTIONS.lapses[key], skill.min))}</td>
                    </tr>
                  ))}
                  <tr><td>{tr("Silent time before an alarm (mean)")}</td><td>{alarmHesitation.base} s</td><td>{whole(alarmHesitation.base + alarmHesitation.slope * (skill.max - skill.min))} s</td></tr>
                  <tr><td>{tr("Risk class assessed exactly right")}</td><td>{pct(triageModel.exactBase + triageModel.exactPerSkill * skill.max)}</td><td>{pct(triageModel.exactBase + triageModel.exactPerSkill * skill.min)}</td></tr>
                </tbody>
              </table>
              <p className="asu-muted">
                {tr("Skill runs from")} {skill.min} {tr("to")} {skill.max} {tr("across")} {operators.operators.length} {tr("operators; each also has personal habits (spread")} {QA_ASSUMPTIONS.habitCv}{tr("). The operator's own log over-claims")} {pct(QA_ASSUMPTIONS.logOverclaimRate)} {tr("of acts and omits")} {pct(QA_ASSUMPTIONS.logUnderclaimRate)}. {tr("All of this is an assumption, not an observation.")}
              </p>
              <Slider label="Wording the copilot's lexicon cannot read" value={Math.round(gapRate * 100)} min={0} max={20} unit="%" provenance="modelled"
                hint="Share of performed acts phrased as a paraphrase or a speech-recognition artefact. A rule engine only finds what its lexicon lists."
                onChange={(value) => setGapRate(value / 100)} />
            </div>
          </div>
        </Card>

        <ProvenanceLegend />
        <SourceList sources={[sources.performanceAgreement, sources.budget2027, sources.ministryAiColumn]} />
      </LabFrame>
    </div>
  );
}
