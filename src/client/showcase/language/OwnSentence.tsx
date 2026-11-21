import { useMemo, useState } from "react";
import type { LangCode } from "../../../shared/ministry/core/languages";
import { identifyLanguage, routeForLanguage } from "../../../shared/ministry/language";
import { useI18n } from "../../i18n";
import { Callout, Card, ProvenanceBadge } from "../core";
import {
  ConfidenceMeter, ConfirmOptions, Evidence, LanguageBars, RouteCard, Verdict
} from "./LanguageIdPanel";
import { presetGroups, presets, type Preset } from "./scenarios";
import { counted } from "./ui";

/** Type or paste any sentence and see what the identifier and the router do with it, live. */
export function OwnSentence() {
  const { tr } = useI18n();
  const [text, setText] = useState("");
  const [active, setActive] = useState<Preset>();
  const [confirmed, setConfirmed] = useState<LangCode | "other">();
  const result = useMemo(() => identifyLanguage(text), [text]);
  const routing = useMemo(
    () => (confirmed
      ? routeForLanguage({ top: confirmed === "other" ? "unknown" : confirmed, confidence: 1, needsMoreSpeech: false, probabilities: result.probabilities })
      : routeForLanguage(result)),
    [confirmed, result]
  );
  const empty = result.script === "none";

  const edit = (value: string) => {
    setText(value);
    setActive(undefined);
    setConfirmed(undefined);
  };
  const choose = (preset: Preset) => {
    setText(preset.text);
    setActive(preset);
    setConfirmed(undefined);
  };

  return (
    <div className="lng-own" data-mode="own">
      <Card title="Try your own sentence" aside={<ProvenanceBadge kind="measured" />}>
        <p className="lng-muted">
          {tr("Type or paste a sentence in any language. The identifier and the router run live, in your browser: nothing is sent anywhere.")}
        </p>
        {presetGroups.map(({ group, title }) => (
          <fieldset key={group} className="lng-presets">
            <legend>{tr(title)}</legend>
            {presets.filter((preset) => preset.group === group).map((preset) => (
              <button key={preset.id} type="button" className={active?.id === preset.id ? "secondary-button active" : "ghost-button"}
                aria-pressed={active?.id === preset.id} onClick={() => choose(preset)}>
                {tr(preset.label)}
              </button>
            ))}
          </fieldset>
        ))}
        <label className="lng-own-label" htmlFor="lng-own-text">{tr("What the caller said (any language)")}</label>
        <textarea id="lng-own-text" className="lng-textarea" rows={4} dir="auto" spellCheck={false} value={text}
          placeholder={tr("For example: Мій батько впав і не відповідає")}
          onChange={(event) => edit(event.target.value)} />
        <div className="lng-own-meta">
          <span>{counted(result.wordCount, "word", "words", tr)} · {counted(result.letterCount, "letter", "letters", tr)}</span>
          <button type="button" className="ghost-button" onClick={() => edit("")} disabled={!text}>{tr("Clear")}</button>
        </div>
        {active && (
          <>
            <p className="lng-gloss">
              <span className="lng-muted">{tr("English gloss by the lab author, not validated by a native speaker")}:</span>{" "}
              <span lang="en">{active.gloss}</span>
            </p>
            {active.note && <Callout tone={active.group === "limitation" ? "warn" : "info"} title={active.group === "limitation" ? "Known limitation" : "What to notice"}>{tr(active.note)}</Callout>}
          </>
        )}
      </Card>

      <Card title="What the identifier and the router do" aside={<ProvenanceBadge kind="measured" />}>
        {empty
          ? <p className="lng-muted">{tr("Pick an example or type a sentence to see the verdict.")}</p>
          : (
            <>
              <RouteCard routing={routing} top={result.top} confirmedBy={confirmed} />
              <ConfirmOptions routing={routing} onConfirm={setConfirmed} />
              {confirmed && (
                <button type="button" className="ghost-button" onClick={() => setConfirmed(undefined)}>{tr("Undo the confirmation")}</button>
              )}
              <LanguageBars result={result} />
              <Verdict result={result} />
              <ConfidenceMeter result={result} />
              <Evidence result={result} />
            </>
          )}
        <Callout tone="warn" title="Close relatives and short fragments">
          <ul className="lng-notproved">
            <li>{tr("Only seven labels exist. A close relative (Norwegian or Danish next to Swedish, Estonian next to Finnish, Bulgarian next to Russian) is given the nearest label, often with high confidence. A distant language is not.")}</li>
            <li>{tr("Short fragments are flagged and answered with a question to the caller, never a guess.")}</li>
            <li>{tr("It reads text, not audio. Names, numbers and addresses say little about the language.")}</li>
          </ul>
        </Callout>
      </Card>
    </div>
  );
}
