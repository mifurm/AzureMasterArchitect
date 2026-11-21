import { useMemo } from "react";
import { actual2025 } from "../../../shared/ministry/core/baseline";
import { canonicalSummary } from "../../../shared/ministry/core/call-model";
import { languages } from "../../../shared/ministry/core/languages";
import { useI18n } from "../../i18n";
import { Callout, Card, ProvenanceBadge, Segmented, Stat, Toggle, formatClock, type useVoice } from "../core";
import { assumptionsFromKnobs, type Knobs } from "../hero/knobs";
import { annualFraming } from "./annual";
import { CallTranscript, FactsPanel } from "./CallTranscript";
import { Comparison } from "./Comparison";
import { AuditLog, DecisionBar } from "./DecisionBar";
import { routeHistory } from "./identification";
import {
  ConfidenceMeter, ConfirmOptions, Evidence, LanguageBars, RouteCard, RouteHistory, Verdict
} from "./LanguageIdPanel";
import type { Scenario } from "./scenarios";
import { planScenario } from "./timeline";
import { counted, secondsLabel } from "./ui";
import { useCallSession } from "./useCallSession";

const speeds = [1, 2, 4, 8] as const;
const scriptNames: Record<string, string> = { latin: "Latin", cyrillic: "Cyrillic", arabic: "Arabic", other: "other", none: "none" };

export interface CallLabProps {
  scenario: Scenario;
  knobs: Knobs;
  onKnobs(knobs: Knobs): void;
  draws: number;
  voice: ReturnType<typeof useVoice>;
}

/** One scripted call: the player, the live identification, the decision gates and the two-lane comparison. */
export function CallLab({ scenario, knobs, onKnobs, draws, voice }: CallLabProps) {
  const { tr, locale } = useI18n();
  const { script } = scenario;
  const assumptions = useMemo(() => assumptionsFromKnobs(knobs), [knobs]);
  const plan = useMemo(() => planScenario(scenario, assumptions), [scenario, assumptions]);
  const human = plan.mode === "human";
  const range = useMemo(
    () => (human ? undefined : canonicalSummary(script, assumptions, draws)),
    [human, script, assumptions, draws]
  );
  const annual = useMemo(
    () => (plan.mode === "bridge" ? annualFraming(assumptions, draws) : undefined),
    [plan.mode, assumptions, draws]
  );
  const session = useCallSession(plan, voice, human ? 4 : 2);
  const { clock, pending, step, routing } = session;
  const { nowMs, running, speed, setSpeed } = clock;
  const info = languages[script.callerLang];
  const calls = info.interpretedCalls2025;
  const noVoice = voice.enabled && !voice.hasVoiceFor(script.callerLang);
  const n = (value: number) => value.toLocaleString(locale);
  const asr = assumptions.assisted.asrFinal[1];
  const translation = assumptions.assisted.translation[1];

  const label = nowMs >= plan.endMs ? tr("▶ Replay")
    : pending ? tr("Waiting for the operator's decision")
      : running ? tr("❚❚ Pause") : nowMs > 0 ? tr("▶ Resume") : tr("▶ Play the call");

  return (
    <div className="lng-call" data-mode={plan.mode} data-scenario={scenario.id}>
      <section className="lng-scenario" aria-label={tr("The scripted call")}>
        <div>
          <span className="eyebrow">{tr("The scripted call")}</span>
          <h3>{tr(script.title)}</h3>
          <p>{tr(script.description)}</p>
        </div>
        <p className="lng-pub">
          {calls !== undefined ? (
            <>
              <ProvenanceBadge kind="published" />{" "}
              <b>{n(calls)}</b> {tr("interpreted")} {tr(info.englishName)} {tr("calls in 2025")} · {Math.round((calls / actual2025.interpreted.calls) * 100)}% {tr("of")} {n(actual2025.interpreted.calls)} {tr("interpreted calls in")} {actual2025.interpreted.languages} {tr("languages")}
            </>
          ) : (
            <>
              {tr(plan.mode === "native"
                ? "Swedish is a national language of Finland: no interpreter is needed, and the AI should not interfere."
                : "Interpreted-call volumes for Northern Sámi are not published: the published figures itemise only Russian, Ukrainian and Arabic.")}
            </>
          )}
        </p>
      </section>

      <div className="lng-controls">
        <button type="button" className="primary-button lng-play" onClick={session.toggle} disabled={Boolean(pending) && nowMs < plan.endMs}>
          {label}
        </button>
        <button type="button" className="ghost-button" onClick={session.restart}>{tr("Reset")}</button>
        <Segmented label="Playback speed" value={String(speed)}
          options={speeds.map((value) => ({ value: String(value), label: `${value}×` }))}
          onChange={(value) => setSpeed(Number(value))} />
        <Toggle label="Speak the call" checked={voice.enabled} onChange={voice.setEnabled}
          hint={speed !== 1 ? "Voice plays at 1× only" : noVoice ? "No system voice for this language on this device: the call plays silently" : undefined} />
      </div>

      <div className="lng-clockbar">
        <input type="range" min={0} max={plan.endMs} step={100} value={nowMs} aria-label={tr("Scrub the call timeline")}
          aria-valuetext={formatClock(nowMs, true)}
          onChange={(event) => session.scrub(Number(event.target.value))} />
        <span>{formatClock(nowMs, true)} / {formatClock(plan.endMs)}</span>
      </div>

      {pending && <DecisionBar key={pending.id} gate={pending} onDecide={session.decide} />}

      <div className="lng-stage">
        <div className="lng-col">
          <Card title="What the operator sees" aside={<ProvenanceBadge kind="modelled" />}>
            {human && (
              <Callout tone="warn" title="No machine transcript for this language">
                {tr("Azure Speech and Translator offer no Northern Sámi. The caller's words are shown as audio only, nothing is translated, and the operator calls a human interpreter at once. Showing a transcript here would be making it up.")}
              </Callout>
            )}
            {!human && (
              <p className="lng-muted">
                {tr("Lines appear after the modelled recogniser latency")} ({asr.toFixed(1)} s)
                {plan.mode === "bridge" && <> {tr("and translation latency")} ({translation.toFixed(1)} s)</>}.{" "}
                {tr("Highlighted words are the evidence for the facts below.")}{" "}
                {plan.mode === "bridge" && tr("Under each caller line, FI is the translation the operator reads and EN is a gloss for the audience.")}
              </p>
            )}
            <CallTranscript plan={plan} nowMs={nowMs} routingAt={session.routingAt} decisions={session.decisions} />
          </Card>
          <Card title="Facts the AI proposes" aside={human ? undefined : <ProvenanceBadge kind="unmeasured" />}>
            <FactsPanel plan={plan} nowMs={nowMs} />
          </Card>
        </div>

        <div className="lng-col">
          <Card title="Operator decisions (audit log)">
            <AuditLog entries={session.audit} />
          </Card>
          <Card title="Language identification" aside={<ProvenanceBadge kind="measured" />}>
            <p className="lng-muted">
              {tr("Runs live in your browser on the caller's words heard so far. Synthetic text, not 112 audio.")}{" "}
              {!human && info.sttLocale && <>{tr("Speech recogniser locale")}: <code>{info.sttLocale}</code>.</>}
            </p>
            {human && (
              <Callout tone="info" title="A stand-in for a Sámi-aware component">
                {tr("Azure returns no Northern Sámi text, so in a live call these words would have to come from a Sámi-aware component or from the operator. The lab feeds the identifier the script's text for that role and never shows it as a transcript.")}
              </Callout>
            )}
            <div className="k-grid stats lng-timing">
              {plan.routable
                ? (
                  <Stat label="Routable after" provenance="measured"
                    value={`${counted(plan.routable.words, "word", "words", tr)} · ${secondsLabel(plan.routable.step.atMs)}`}
                    sub={plan.routable.stable
                      ? "First moment the identifier is confident enough to route without asking, on this script's timing. Words are spread over each line in proportion to their length; recogniser latency is not included."
                      : "First moment the identifier is confident enough to route, but the verdict changed later in the call."} />
                )
                : <Stat label="Routable after" value={tr("not reached")} sub="The identifier never became confident enough on this script." provenance="measured" />}
              {plan.modelLanguageKnownMs !== undefined && (
                <Stat label="Call model: language known" provenance="modelled" value={secondsLabel(plan.modelLanguageKnownMs)}
                  sub="Cautious: the end of the caller's first sentence plus recogniser and identifier latency. The lanes below use this time." />
              )}
            </div>
            <p className="lng-heard">
              {step
                ? `${tr("Heard so far")}: ${counted(step.result.wordCount, "word", "words", tr)} · ${counted(step.result.letterCount, "letter", "letters", tr)} · ${tr("script")}: ${tr(scriptNames[step.result.script] ?? step.result.script)}`
                : tr("Heard so far: nothing yet")}
            </p>
            <RouteCard routing={routing} top={step?.result.top} confirmedBy={session.confirmed} />
            <ConfirmOptions routing={routing} onConfirm={session.confirmLanguage} mismatch={session.mismatch} />
            <RouteHistory spans={routeHistory(plan.steps, nowMs)} />
            <LanguageBars result={step?.result} />
            <Verdict result={step?.result} />
            <ConfidenceMeter result={step?.result} />
            <Evidence result={step?.result} />
          </Card>
        </div>
      </div>

      <Comparison plan={plan} range={range} annual={annual} nowMs={nowMs} knobs={knobs} onKnobs={onKnobs} />
    </div>
  );
}
