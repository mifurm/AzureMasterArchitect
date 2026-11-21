import { ProvenanceBadge } from "../core";
import { useI18n } from "../../i18n";
import { languageList, languages, type LangCode } from "../../../shared/ministry/core/languages";
import {
  CONFIRM_BELOW_CONFIDENCE, languageRouteLabels, type EvidenceFeature, type LanguageIdResult, type LanguageRouting
} from "../../../shared/ministry/language";
import type { RouteSpan } from "./identification";
import { counted, percent, routeTone, secondsLabel, textProps } from "./ui";

const kindLabels: Record<EvidenceFeature["kind"], string> = {
  script: "Script", letter: "Letters", word: "Words", ngram: "Trigrams"
};

const routeActions: Record<LanguageRouting["route"], string> = {
  native: "No AI needed: the operator handles the call directly.",
  "ai-bridge-with-interpreter": "Bridge now: the operator reads a live translation while the interpreter connects. The interpreter still joins and the operator decides.",
  "confirm-language": "The operator asks the caller to confirm the language. The machine does not guess.",
  "human-interpreter-now": "Route to a human interpreter now. The safe design never fabricates a transcript."
};

/** One bar per language, in a fixed order so that the bars do not jump while the text grows. */
export function LanguageBars({ result }: { result?: LanguageIdResult }) {
  const { tr } = useI18n();
  const decided = result && result.top !== "unknown";
  const second = result?.alternatives[1]?.lang;
  return (
    <ul className="lng-bars" aria-label={tr("Probability of each language")}>
      {languageList.map((language) => {
        const probability = decided ? result.probabilities[language.code] : 0;
        const excluded = Boolean(decided) && probability === 0;
        const role = decided && result.top === language.code ? "best" : second === language.code ? "second" : excluded ? "excluded" : "other";
        return (
          <li key={language.code} className={`lng-bar-row lng-bar-${role}`}
            title={excluded ? tr("Ruled out by the script of the text") : undefined}>
            <span className="lng-bar-name">{tr(language.englishName)}</span>
            <span className="lng-bar-track"><i style={{ width: `${Math.round(probability * 100)}%` }} /></span>
            <b className="lng-bar-value">{percent(probability)}</b>
          </li>
        );
      })}
    </ul>
  );
}

const nameOf = (code: LangCode): string => languages[code].englishName;

export function Verdict({ result }: { result?: LanguageIdResult }) {
  const { tr } = useI18n();
  if (!result) return <p className="lng-verdict lng-muted">{tr("Nothing heard yet.")}</p>;
  if (result.top === "unknown") {
    return <p className="lng-verdict">{tr("No supported language matches this text: the identifier abstains instead of guessing.")}</p>;
  }
  const second = result.alternatives[1];
  return (
    <p className="lng-verdict">
      {tr("Best")}: <b>{tr(nameOf(result.top))} {percent(result.probabilities[result.top])}</b>
      {" · "}
      {second
        ? <>{tr("Second best")}: <b>{tr(nameOf(second.lang))} {percent(second.probability)}</b></>
        : tr("No second candidate: the script leaves only one language.")}
    </p>
  );
}

export function ConfidenceMeter({ result }: { result?: LanguageIdResult }) {
  const { tr } = useI18n();
  const confidence = result?.confidence ?? 0;
  return (
    <div className="lng-conf">
      <div className="lng-conf-top">
        <span>{tr("Confidence")}</span>
        <b>{percent(confidence)}</b>
        <small>{tr("needs at least")} {percent(CONFIRM_BELOW_CONFIDENCE)} {tr("and enough speech to route without asking")}</small>
      </div>
      <div className="lng-conf-track" role="meter" aria-label={tr("Confidence")} aria-valuemin={0} aria-valuemax={1}
        aria-valuenow={Number(confidence.toFixed(2))}>
        <i className={confidence >= CONFIRM_BELOW_CONFIDENCE && !result?.needsMoreSpeech ? "ok" : ""} style={{ width: percent(confidence) }} />
        <u style={{ left: percent(CONFIRM_BELOW_CONFIDENCE) }} aria-hidden="true" />
      </div>
      {result?.warnings.map((warning) => <p key={warning} className="lng-warning">⚠ {tr(warning)}</p>)}
    </div>
  );
}

/** The script gate and the strongest letters, words and trigrams that favour the best language over the second best. */
export function Evidence({ result }: { result?: LanguageIdResult }) {
  const { tr } = useI18n();
  if (!result || result.top === "unknown" || !result.evidence.length) return null;
  const [gate, ...features] = result.evidence;
  const strongest = Math.max(...features.map((feature) => feature.weight), 1e-9);
  const candidates = Math.round(languageList.length / Math.exp(gate.weight));
  const second = result.alternatives[1]?.lang;
  const groups = (["letter", "word", "ngram"] as const)
    .map((kind) => ({ kind, items: features.filter((feature) => feature.kind === kind) }))
    .filter((group) => group.items.length > 0);
  return (
    <div className="lng-evidence">
      <h5>{tr("Why")}</h5>
      <p className="lng-why-gate">
        <b>{tr(kindLabels.script)}: {gate.feature}</b>{" "}
        <span>{tr("leaves")} {candidates} {tr("of")} {languageList.length} {tr("languages")} ({counted(gate.count, "letter", "letters", tr)})</span>
      </p>
      {groups.length > 0 && second && (
        <p className="lng-muted">
          {tr("Strongest features for")} {tr(nameOf(result.top))} {tr("over")} {tr(nameOf(second))}. {tr("A trigram is three letters; _ marks a word boundary.")}
        </p>
      )}
      {groups.length === 0 && (
        <p className="lng-muted">{tr("The script alone decides: no other supported language is written in it. Text in extra letters that none of the seven languages uses is rejected as unknown.")}</p>
      )}
      <dl className="lng-features">
        {groups.map(({ kind, items }) => (
          <div key={kind}>
            <dt>{tr(kindLabels[kind])}</dt>
            <dd>
              {items.map((feature) => (
                <span key={feature.feature} className="lng-feature" {...textProps(result.top as LangCode)}
                  title={`${tr("Log-likelihood ratio in favour of the best language")}: +${feature.weight.toFixed(1)}`}>
                  <code>{feature.feature}</code>
                  {feature.count > 1 && <small>×{feature.count}</small>}
                  <i style={{ width: `${Math.max(8, (feature.weight / strongest) * 100)}%` }} aria-hidden="true" />
                </span>
              ))}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** What the platform can do for a language: the published reason a language is bridged or sent to a human. */
export function SupportChips({ lang }: { lang: LangCode }) {
  const { tr } = useI18n();
  const info = languages[lang];
  const items: { label: string; ok: boolean; detail?: string }[] = [
    { label: "Speech recognition", ok: info.azure.speechToText, detail: info.sttLocale },
    { label: "Translation", ok: info.azure.translation },
    { label: "Neural voice", ok: info.azure.neuralVoice, detail: info.ttsVoice }
  ];
  return (
    <div className="lng-support">
      <ul aria-label={tr("Azure support for this language")}>
        {items.map((item) => (
          <li key={item.label} className={item.ok ? "yes" : "no"}>
            <span aria-hidden="true">{item.ok ? "✓" : "✗"}</span> {tr(item.label)}
            <small>{item.ok ? item.detail : tr("not offered")}</small>
          </li>
        ))}
      </ul>
      <ProvenanceBadge kind="published" />
    </div>
  );
}

export function RouteCard({ routing, top, confirmedBy }: {
  routing?: LanguageRouting;
  top?: LangCode | "unknown";
  /** Set when the operator's confirmation with the caller, not the identifier, decided the route. */
  confirmedBy?: LangCode | "other";
}) {
  const { tr } = useI18n();
  if (!routing) {
    return (
      <section className="lng-route lng-route-idle" aria-label={tr("Routing recommendation")}>
        <span className="eyebrow">{tr("Routing recommendation")}</span>
        <h4>{tr("Listening")}</h4>
        <p className="lng-muted">{tr("The routing recommendation appears as soon as there are words to read.")}</p>
      </section>
    );
  }
  const tone = routeTone[routing.route];
  const sami = routing.route === "human-interpreter-now" && top === "sme";
  return (
    <section className={`lng-route lng-route-${tone}`} aria-label={tr("Routing recommendation")} aria-live="polite">
      <span className="eyebrow">{tr("Routing recommendation")}</span>
      <h4>{tr(languageRouteLabels[routing.route])}</h4>
      <p className="lng-route-action">{tr(routeActions[routing.route])}</p>
      <p className="lng-route-reason">{tr(routing.reason)}</p>
      <ul className="lng-flags">
        <li className={routing.interpreterShouldBeRequestedImmediately ? "on" : ""}>
          {tr(routing.interpreterShouldBeRequestedImmediately ? "Request an interpreter immediately" : "No interpreter needed")}
        </li>
        <li className={routing.machineTranscriptAllowed ? "on" : "off"}>
          {tr(routing.machineTranscriptAllowed ? "Machine transcript allowed, as an unverified aid" : "No machine transcript or translation")}
        </li>
      </ul>
      {confirmedBy && (
        <p className="lng-confirmed">✓ {tr("Confirmed with the caller by the operator, not decided by the identifier.")}</p>
      )}
      {sami && (
        <div className="lng-sami">
          <p>
            {tr("Azure Speech and Translator offer no Northern Sámi: no speech recognition, no translation, no voice. There is nothing true the machine could show, so the safe design shows nothing and calls a human interpreter at once.")}
          </p>
          <SupportChips lang="sme" />
        </div>
      )}
      {!sami && top && top !== "unknown" && routing.route !== "confirm-language" && <SupportChips lang={top} />}
      {routing.caveats.length > 0 && (
        <ul className="lng-caveats">
          {routing.caveats.map((caveat) => <li key={caveat}>{tr(caveat)}</li>)}
        </ul>
      )}
    </section>
  );
}

/** The option buttons of "confirm the language": the operator asks, the caller answers. */
export function ConfirmOptions({ routing, onConfirm, mismatch }: {
  routing?: LanguageRouting;
  onConfirm(choice: LangCode | "other"): void;
  /** What the operator tried to confirm when it does not match what the scripted caller speaks. */
  mismatch?: LangCode | "other";
}) {
  const { tr } = useI18n();
  if (!routing || routing.route !== "confirm-language") return null;
  return (
    <div className="lng-confirm" role="group" aria-label={tr("Confirm the language with the caller")}>
      <p>{tr("Ask the caller one short question, then record the answer.")}</p>
      <div className="lng-confirm-buttons">
        {routing.confirmLanguages.map((code) => (
          <button key={code} type="button" className="secondary-button" onClick={() => onConfirm(code)}>
            {tr("Caller confirms")}: {tr(nameOf(code))}
          </button>
        ))}
        <button type="button" className="ghost-button" onClick={() => onConfirm("other")}>{tr("Another language")}</button>
      </div>
      {mismatch && (
        <p className="lng-warning" role="status">
          {mismatch === "other" ? tr("In this scripted call the caller speaks one of the listed languages.") : `${tr("The scripted caller does not speak")} ${tr(nameOf(mismatch))}.`}{" "}
          {tr("A real caller's answer decides; try another option.")}
        </p>
      )}
    </div>
  );
}

/** The routes the call has been through, with the time of each change. */
export function RouteHistory({ spans }: { spans: readonly RouteSpan[] }) {
  const { tr } = useI18n();
  if (!spans.length) return null;
  return (
    <ol className="lng-history" aria-label={tr("Routing history")}>
      {spans.map((span, index) => (
        <li key={`${span.route}-${index}`} className={`lng-route-chip lng-route-${routeTone[span.route]}`}>
          <time>{secondsLabel(span.fromMs)}</time> {tr(languageRouteLabels[span.route])}
        </li>
      ))}
    </ol>
  );
}
