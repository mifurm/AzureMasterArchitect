import { useMemo, useRef, useState } from "react";
import { languages } from "../../../shared/ministry/core/languages";
import { buildConditions, type ChannelId } from "../../../shared/ministry/truth/channel";
import { generateCorpus, corpusDisclaimer, type UtteranceTopic } from "../../../shared/ministry/truth/corpus";
import { corpusLanguages, incidentLabels, type CorpusLang } from "../../../shared/ministry/truth/types";
import { defaultFlagPolicy } from "../../../shared/ministry/truth/uncertainty";
import { useI18n } from "../../i18n";
import { Callout, LabFrame, ProvenanceBadge, ProvenanceLegend, Segmented, useVoice } from "../core";
import { EntityList } from "./EntityList";
import { entityItems, evaluateCall, findSilentError, isCatch, maxSearchRolls } from "./model";
import { Scoreboard } from "./Scoreboard";
import { TranscriptDiff } from "./TranscriptDiff";
import "./truth.css";

const callsPerLanguage = 12;

const topicLabels: Record<UtteranceTopic, string> = {
  incident: "Incident and symptom",
  address: "Address",
  contact: "Callback number and patient age"
};

export interface BreakItLabProps {
  defaultLang?: CorpusLang;
  defaultCondition?: ChannelId;
  /** Index of the call to start with. */
  defaultCall?: number;
  defaultSeed?: number;
}

export function BreakItLab({
  defaultLang = "fi", defaultCondition = "noisy-street", defaultCall = 0, defaultSeed = 112
}: BreakItLabProps) {
  const { tr } = useI18n();
  const voice = useVoice(true);
  const [lang, setLang] = useState<CorpusLang>(defaultLang);
  const [conditionId, setConditionId] = useState<ChannelId>(defaultCondition);
  const [callIndex, setCallIndex] = useState(defaultCall);
  const [roll, setRoll] = useState(0);
  const [readBack, setReadBack] = useState<ReadonlySet<string>>(new Set());
  const [speaking, setSpeaking] = useState(false);
  const [searchNote, setSearchNote] = useState<string | null>(null);
  const speechRun = useRef(0);

  const conditions = useMemo(() => buildConditions(), []);
  const condition = conditions.find((entry) => entry.id === conditionId) ?? conditions[1];
  const calls = useMemo(() => generateCorpus({ seed: defaultSeed, callsPerLanguage, languages: [lang] }), [defaultSeed, lang]);
  const call = calls[Math.min(callIndex, calls.length - 1)];
  const evaluation = useMemo(() => evaluateCall(call, condition, defaultSeed, roll), [call, condition, defaultSeed, roll]);
  const items = evaluation.utterances.map(entityItems);
  const caught = items.flat().filter((item) => readBack.has(item.key) && isCatch(item)).length;

  /** Changing what is on screen starts a fresh read-back tally and stops speech. */
  const change = (apply: () => void) => {
    speechRun.current += 1;
    voice.cancel();
    setSpeaking(false);
    setReadBack(new Set());
    setSearchNote(null);
    apply();
  };

  const findSilent = () => {
    const found = findSilentError(calls, condition, defaultSeed, { callIndex, roll });
    if (found) {
      change(() => { setCallIndex(found.callIndex); setRoll(found.roll); });
    } else {
      setSearchNote(`${tr("No silent error turned up in")} ${calls.length * maxSearchRolls} ${tr("tries at this setting. Try a noisier channel or another language.")}`);
    }
  };

  const speak = async () => {
    if (speaking) {
      speechRun.current += 1;
      voice.cancel();
      setSpeaking(false);
      return;
    }
    const run = ++speechRun.current;
    setSpeaking(true);
    for (const utterance of call.utterances) {
      if (run !== speechRun.current) return;
      await voice.speak(utterance.reference, lang, { role: "caller" });
    }
    if (run === speechRun.current) setSpeaking(false);
  };

  const hasVoice = voice.hasVoiceFor(lang);

  return (
    <div data-lab="break-it" className="truth-root">
      <LabFrame
        eyebrow="Truth"
        title="Break it on purpose"
        subtitle="Pick a language, a bad line and a call, then watch the pipeline fail in the open: which facts survive, which are wrong, and which a human would catch."
        actions={<ProvenanceBadge kind="measured" />}
      >
        <div className="truth-break-controls">
          <Segmented label="Language" value={lang} onChange={(next) => change(() => setLang(next))}
            options={corpusLanguages.map((code) => ({ value: code, label: languages[code].englishName }))} />
          <Segmented label="Channel condition" value={condition.id} onChange={(next) => change(() => setConditionId(next))}
            options={conditions.map((entry) => ({ value: entry.id, label: entry.label, hint: entry.description }))} />
          <div className="truth-break-row">
            <label className="truth-field" htmlFor="truth-call">
              <span>{tr("Call")}</span>
              <select id="truth-call" value={callIndex} onChange={(event) => change(() => setCallIndex(Number(event.target.value)))}>
                {calls.map((entry, index) => (
                  <option key={entry.id} value={index}>{`${index + 1} · ${tr(incidentLabels[entry.incident])} (${entry.id})`}</option>
                ))}
              </select>
            </label>
            <button type="button" className="truth-btn truth-btn-primary" onClick={() => change(() => setRoll((value) => value + 1))}>
              {tr("Re-roll errors")}
            </button>
            <button type="button" className="truth-btn truth-btn-ghost" onClick={findSilent}>
              {tr("Find a silent error")}
            </button>
            {hasVoice && (
              <button type="button" className="truth-btn truth-btn-ghost" onClick={() => void speak()} aria-pressed={speaking}>
                {speaking ? tr("Stop speaking") : tr("Speak the reference")}
              </button>
            )}
          </div>
          {searchNote && <p className="truth-hint" role="status">{searchNote}</p>}
          {!hasVoice && (
            <p className="truth-hint">{`${tr("No system voice for")} ${languages[lang].englishName} ${tr("on this device, so the reference cannot be spoken here.")}`}</p>
          )}
          <p className="truth-hint">
            {tr(condition.description)} {tr("Assumed WER for")} {languages[lang].englishName}: {(condition.targetWer[lang] * 100).toFixed(1)}%
            <ProvenanceBadge kind="modelled" className="truth-inline-badge" />
          </p>
        </div>

        <Scoreboard totals={evaluation.totals} readBacks={readBack.size} caught={caught} />

        <div className="truth-utterances">
          {evaluation.utterances.map((result, index) => (
            <section key={result.utterance.id} className="truth-utterance" aria-label={`${index + 1} · ${tr(topicLabels[result.utterance.topic])}`}>
              <h3>{index + 1} · {tr(topicLabels[result.utterance.topic])}</h3>
              <TranscriptDiff reference={result.utterance.reference} recognised={result.recognised} wer={result.wer}
                lang={lang} policy={defaultFlagPolicy} />
              <EntityList items={items[index]} lang={lang} readBack={readBack}
                onReadBack={(key) => setReadBack((current) => new Set(current).add(key))} />
            </section>
          ))}
        </div>

        <Callout tone="info" title="How to read this">
          {tr("Red words differ from what the caller said. Amber underline marks words the recogniser doubts. Entities marked read back are confirmed with the caller; the rest go straight to the operator's screen. A digit shown as ? is one the recogniser doubts.")}
        </Callout>
        <p className="truth-hint">{corpusDisclaimer}</p>
        <ProvenanceLegend kinds={["measured", "modelled"]} />
      </LabFrame>
    </div>
  );
}
