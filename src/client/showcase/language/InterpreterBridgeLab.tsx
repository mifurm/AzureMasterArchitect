import { useState } from "react";
import { actual2025, sources } from "../../../shared/ministry/core/baseline";
import { canonicalDraws } from "../../../shared/ministry/core/call-model";
import { languages } from "../../../shared/ministry/core/languages";
import { languageRouteLabels, type LanguageRoute } from "../../../shared/ministry/language";
import { useI18n } from "../../i18n";
import { Callout, LabFrame, ProvenanceBadge, ProvenanceLegend, Segmented, SourceList, useVoice } from "../core";
import { defaultKnobs, type Knobs } from "../hero/knobs";
import { CallLab } from "./CallLab";
import { OwnSentence } from "./OwnSentence";
import { QualityCard } from "./QualityCard";
import { scenarioById, scenarios, type PickerId } from "./scenarios";
import { routingOfScenario } from "./timeline";
import { routeTone } from "./ui";
import "./language.css";

const routeNote: Record<LanguageRoute, string> = {
  native: "no AI needed",
  "ai-bridge-with-interpreter": "the interpreter still joins",
  "confirm-language": "the operator asks",
  "human-interpreter-now": "no machine transcript"
};

/** What each scripted call shows, as the router decides it: calls with the same route are listed together. */
const outcomes = (() => {
  const groups = new Map<LanguageRoute, string[]>();
  for (const scenario of scenarios) {
    const route = routingOfScenario(scenario).route;
    groups.set(route, [...(groups.get(route) ?? []), scenario.label]);
  }
  return [...groups].map(([route, labels]) => ({ route, labels }));
})();

export interface InterpreterBridgeLabProps {
  /** The scenario shown first. */
  defaultScenario?: PickerId;
  /** Assumption draws behind the modelled P10–P90 ranges. */
  draws?: number;
}

export function InterpreterBridgeLab({ defaultScenario = "uk", draws = canonicalDraws }: InterpreterBridgeLabProps) {
  const { tr, locale } = useI18n();
  const [picked, setPicked] = useState<PickerId>(defaultScenario);
  const [knobs, setKnobs] = useState<Knobs>(defaultKnobs);
  const voice = useVoice(false);
  const n = (value: number) => value.toLocaleString(locale);

  const hintFor = (id: PickerId): string => {
    if (id === "own") return tr("Type any sentence and see the identifier and the router at work");
    const calls = languages[scenarioById(id).script.callerLang].interpretedCalls2025;
    if (calls !== undefined) return `${n(calls)} ${tr("interpreted calls in 2025 (published)")}`;
    return id === "sv" ? tr("Native language: no AI needed") : tr("No machine transcript: a human interpreter now");
  };

  return (
    <LabFrame
      className="lng"
      eyebrow="Chapter 3 · The interpreter bridge"
      title="A language nobody on shift speaks"
      subtitle="For the callers the service serves worst today, the AI does not replace the interpreter: it bridges the minutes until the interpreter connects, so the operator can understand, locate and alarm sooner. A human decides every question to the caller and every alarm."
    >
      <div className="lng-root" data-lab="interpreter-bridge">
        <Callout tone="warn" title="Read this first">
          {tr("All calls, texts and voices here are synthetic. The call scripts and their translations have NOT been validated by native speakers. The AI translates, extracts and proposes; the operator decides everything, and the interpreter still joins.")}
        </Callout>

        <div className="lng-picker">
          <Segmented<PickerId> label="Scenario" value={picked} onChange={setPicked}
            options={[
              ...scenarios.map((scenario) => ({ value: scenario.id as PickerId, label: scenario.label, hint: hintFor(scenario.id) })),
              { value: "own" as const, label: "Try your own sentence", hint: hintFor("own") }
            ]} />
          <p className="lng-muted">
            <ProvenanceBadge kind="published" />{" "}
            {tr("Interpreted calls in 2025")}: <b>{n(actual2025.interpreted.calls)}</b> {tr("in")} {actual2025.interpreted.languages} {tr("languages")}.{" "}
            {tr("Connecting an interpreter can take minutes, and callers sometimes hang up before it connects.")}
          </p>
          <ul className="lng-outcomes" aria-label={tr("What each call shows")}>
            {outcomes.map(({ route, labels }) => (
              <li key={route} className={`lng-route-chip lng-route-${routeTone[route]}`}>
                <b>{labels.map((label) => tr(label)).join(" · ")}</b> → {tr(languageRouteLabels[route])} ({tr(routeNote[route])})
              </li>
            ))}
          </ul>
        </div>

        {picked === "own"
          ? <OwnSentence />
          : <CallLab key={picked} scenario={scenarioById(picked)} knobs={knobs} onKnobs={setKnobs} draws={draws} voice={voice} />}

        <QualityCard />

        <section className="lng-foot" aria-label={tr("How to read the numbers")}>
          <ProvenanceLegend />
          <SourceList sources={[
            sources.languageService, sources.accounts2025, sources.azureSpeechLanguages, sources.azureTranslatorLanguages,
            sources.performanceAgreement
          ]} />
        </section>
      </div>
    </LabFrame>
  );
}
