import { Fragment, useMemo, useState } from "react";
import { classify, type Classification, type Evidence } from "../../../shared/ministry/channels/classify";
import {
  autonomyLevels, channelLabels, contactLabels, decisionLabels, decisionMeanings, globalGuardId, thresholds,
  type Channel
} from "../../../shared/ministry/channels/contacts";
import { cannedAnswers, runDialogue, scriptedRedirect, type DialogueResult, type ScriptLang } from "../../../shared/ministry/channels/dialogue";
import { useI18n } from "../../i18n";
import { Bar, Callout, Card, ProvenanceBadge, Segmented } from "../core";
import { exampleGroupLabels, testerExamples, type ExampleGroup } from "./examples";

const testerChannels: Channel[] = ["voice", "ecall", "sms", "smart-device"];
const groupOrder: ExampleGroup[] = ["hidden", "calm", "negation", "languages", "channels", "unclear"];

interface Mark {
  start: number;
  end: number;
  kind: Evidence["kind"];
  title: string;
}

/** One mark per stretch of text: an emergency indicator beats a concern marker, which beats a cue. */
const buildMarks = (result: Classification): Mark[] => {
  const rank: Record<Evidence["kind"], number> = { indicator: 0, concern: 1, cue: 2 };
  const chosen: Mark[] = [];
  for (const item of [...result.emergencyIndicators, ...result.concerns, ...result.cues].sort((a, b) => rank[a.kind] - rank[b.kind] || a.start - b.start)) {
    if (chosen.some((mark) => item.start < mark.end && item.end > mark.start)) continue;
    chosen.push({ start: item.start, end: item.end, kind: item.kind, title: item.kind === "cue" ? `${item.label} (+${item.weight})` : item.label });
  }
  return chosen.sort((a, b) => a.start - b.start);
};

function Highlighted({ text, marks }: { text: string; marks: readonly Mark[] }) {
  const { tr } = useI18n();
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  marks.forEach((mark, index) => {
    if (mark.start > cursor) parts.push(<Fragment key={`t${index}`}>{text.slice(cursor, mark.start)}</Fragment>);
    parts.push(<mark key={`m${index}`} className={`chn-mark chn-mark-${mark.kind}`} title={tr(mark.title)}>{text.slice(mark.start, mark.end)}</mark>);
    cursor = mark.end;
  });
  if (cursor < text.length) parts.push(<Fragment key="tail">{text.slice(cursor)}</Fragment>);
  return <p className="chn-said">{parts.length > 0 ? parts : text}</p>;
}

const quoted = (items: readonly Evidence[]): string => items.slice(0, 4).map((item) => `\u201C${item.text}\u201D`).join(", ");

const decisionTone = (result: Classification): "contain" | "recommend" | "escalate" | "emergency" => {
  if (result.decision === "contain-and-redirect") return "contain";
  if (result.decision === "recommend-redirect-to-human") return "recommend";
  return result.class === "emergency" ? "emergency" : "escalate";
};

function Verdict({ result }: { result: Classification }) {
  const { tr } = useI18n();
  const guard = result.emergencyIndicators.length > 0;
  const concernOnly = !guard && result.concerns.length > 0;
  const languageStop = !guard && !concernOnly && result.gates.some((gate) => gate.id === "language" && !gate.passed);
  const level = autonomyLevels[result.level];
  const overridden = result.scorer.decision !== result.decision;

  return (
    <Card title="What the AI decides" aside={<ProvenanceBadge kind="measured" />} className="chn-verdict">
      {guard && (
        <div className="chn-banner chn-banner-red" role="alert">
          <strong>{tr("SAFETY OVERRIDE")}</strong>
          <p>
            {tr("Emergency indicator")} {quoted(result.emergencyIndicators)}. {tr("Automation stopped: a human operator takes over at once. The AI says nothing more to the caller.")}
          </p>
          <small className="chn-mono">{globalGuardId}</small>
        </div>
      )}
      {concernOnly && (
        <div className="chn-banner chn-banner-amber" role="status">
          <strong>{tr("A HUMAN DECIDES")}</strong>
          <p>{tr("Concern marker")} {quoted(result.concerns)}. {tr("A symptom, another person, a cry for help or urgency: the AI does not contain this contact.")}</p>
        </div>
      )}
      {languageStop && (
        <div className="chn-banner chn-banner-amber" role="status">
          <strong>{tr("NOT UNDERSTOOD")}</strong>
          <p>{tr("The lexicons cover Finnish, Swedish, English, Russian and Ukrainian. Any other language goes straight to a human, never to a guess.")}</p>
        </div>
      )}

      <div className="chn-decision-row">
        <span className={`chn-decision chn-decision-${decisionTone(result)}`} title={tr(decisionMeanings[result.decision])}>{tr(decisionLabels[result.decision])}</span>
        <span className="chn-chip">{tr(contactLabels[result.class])}</span>
        <span className="chn-chip" title={tr(level.meaning)}>{result.level} · {tr(level.label)}</span>
        <span className="chn-chip">{tr(channelLabels[result.channel])}</span>
      </div>

      <Highlighted text={result.text} marks={buildMarks(result)} />
      <p className="chn-key" aria-label={tr("How the words are marked")}>
        <mark className="chn-mark chn-mark-indicator">{tr("emergency indicator")}</mark>
        <mark className="chn-mark chn-mark-concern">{tr("concern marker")}</mark>
        <mark className="chn-mark chn-mark-cue">{tr("cue for a class")}</mark>
      </p>

      <Bar value={result.confidence} max={1} tone={result.class === "emergency" ? "red" : result.confidence >= thresholds.containConfidence ? "mint" : "amber"}
        label={tr("Evidence share")} trailing={`${Math.round(result.confidence * 100)}%`} />
      <small className="chn-muted">
        {result.class === "emergency"
          ? tr("The override does not depend on this number: any emergency indicator escalates.")
          : tr("The winning class's share of the evidence, not a calibrated probability.")}
      </small>

      {overridden && (
        <p className="chn-counterfactual">
          <b>{tr("Without the safety gates")}</b> {tr("the class scorer alone would have said")} “{tr(contactLabels[result.scorer.class])}” {Math.round(result.scorer.confidence * 100)}%
          {" → "}<b>{tr(decisionLabels[result.scorer.decision])}</b>. {tr("This is why the gates exist.")}
        </p>
      )}

      <ul className="chn-gates" aria-label={tr("Safety gates")}>
        {result.gates.map((gate) => (
          <li key={gate.id} className={gate.reached ? (gate.passed ? "pass" : "fail") : "skipped"}>
            <span className="chn-gate-mark" aria-hidden="true">{!gate.reached ? "–" : gate.passed ? "✓" : "✕"}</span>
            <span className="chn-gate-label">{tr(gate.label)}</span>
            <span className="chn-gate-value">{gate.reached ? gate.value : tr("not reached")}</span>
            <span className="chn-visually-hidden">{!gate.reached ? tr("not reached") : gate.passed ? tr("passed") : tr("failed")}</span>
          </li>
        ))}
      </ul>

      {(result.emergencyIndicators.length > 0 || result.concerns.length > 0 || result.cues.length > 0) && (
        <ul className="chn-evidence" aria-label={tr("Evidence")}>
          {result.emergencyIndicators.map((item) => (
            <li key={`i${item.start}`} className="indicator"><b>{item.text}</b> <span>{tr(item.label)}{item.fuzzy ? ` · ${tr("typo tolerated")}` : ""}</span></li>
          ))}
          {result.concerns.map((item) => (
            <li key={`c${item.start}`} className="concern"><b>{item.text}</b> <span>{tr(item.label)}</span></li>
          ))}
          {result.cues.map((item) => (
            <li key={`q${item.start}`} className="cue"><b>{item.text}</b> <span>{tr(item.label)} · +{item.weight.toFixed(1)}{item.class ? ` → ${tr(contactLabels[item.class])}` : ""}</span></li>
          ))}
        </ul>
      )}
    </Card>
  );
}

// --- The conversation and the operator --------------------------------------------------------------

const elsewhere: Record<ScriptLang, string> = {
  fi: "Entä verotus, mitä siinä pitäisi tehdä?",
  sv: "Och vad gör jag med skatten?",
  en: "And what about my taxes?",
  ru: "А что делать с налогами?",
  uk: "А що робити з податками?"
};

interface OperatorView {
  tone: "red" | "amber" | "green";
  title: string;
  body: string;
  /** A prepared redirect that waits for approval. */
  approvable: boolean;
}

const operatorView = (result: Classification, dialogue: DialogueResult): OperatorView => {
  if (dialogue.state === "escalated") {
    return {
      tone: "red", approvable: false,
      title: "TAKE OVER NOW",
      body: result.emergencyIndicators.length > 0
        ? "The AI found an emergency indicator and stopped. It has given the caller nothing but the hand-over line. The evidence is listed with the verdict."
        : "The caller's answer was not a clear \"no\", or a danger was raised later. The AI has stopped and a human takes the call."
    };
  }
  if (dialogue.state === "handed-to-human") {
    if (dialogue.strikes >= thresholds.strikes) {
      return { tone: "amber", approvable: false, title: "Handed over after two strikes", body: "Two unclear or contradictory answers. The AI does not guess: it connected the caller to you and keeps the call open." };
    }
    if (result.decision === "recommend-redirect-to-human") {
      return { tone: "amber", approvable: result.level === "L2", title: "The AI recommends, you decide", body: "A classification and a prepared action wait for you. Nothing has been said to the caller except that an operator will answer." };
    }
    return { tone: "amber", approvable: false, title: "A human takes this contact", body: "The caller asked for more than the script covers." };
  }
  if (result.decision === "escalate-to-human") {
    return { tone: "amber", approvable: false, title: "A human should handle this", body: "The AI does not understand this contact well enough, or a symptom, a person or a cry for help is mentioned. It has stopped." };
  }
  if (dialogue.state === "contained") {
    return { tone: "green", approvable: false, title: "Contained: no operator time used", body: "The caller acknowledged the redirect and hung up. The contact is in the audit sample queue, where a human reviews a share of what the AI contained." };
  }
  if (dialogue.state === "redirect-given") {
    return { tone: "green", approvable: false, title: "No operator needed yet", body: "The redirect has been read. The call stays open until the caller hangs up. An operator is called in if the caller raises anything else." };
  }
  return { tone: "green", approvable: false, title: "No operator needed yet", body: "The AI is asking the confirm-question. An operator is called in at the first sign of danger or after two unclear answers." };
};

const stateLabels: Record<DialogueResult["state"], string> = {
  "awaiting-answer": "Waiting for the caller's answer",
  "redirect-given": "Redirect given, call still open",
  contained: "Contained: the caller hung up",
  "handed-to-human": "Handed to a human",
  escalated: "Escalated to a human"
};

function Handling({ text, channel, result }: { text: string; channel: Channel; result: Classification }) {
  const { tr } = useI18n();
  const [answers, setAnswers] = useState<string[]>([]);
  const [approved, setApproved] = useState(false);
  const dialogue = useMemo(() => runDialogue([text, ...answers], { channel }), [text, answers, channel]);
  const lang: ScriptLang = dialogue.lang ?? "en";
  const canned = cannedAnswers[lang];
  const view = operatorView(result, dialogue);
  const send = (answer: string) => setAnswers((current) => [...current, answer]);
  const prepared = scriptedRedirect(result.class, result.language);
  const reply = dialogue.awaiting === "answer"
    ? [
      { label: "Caller says no", text: canned.no },
      { label: "Caller says yes", text: canned.yes },
      { label: "Unclear answer", text: canned.unclear },
      { label: "Contradictory answer", text: canned.contradictory },
      { label: "Silence", text: canned.silence }
    ]
    : [
      { label: "Caller says thanks", text: canned.thanks },
      { label: "Caller asks something else", text: elsewhere[lang] },
      { label: "Caller raises a danger", text: canned.yes }
    ];

  return (
    <div className="chn-handling">
      <Card title="What the caller hears" aside={<ProvenanceBadge kind="measured" />} className="chn-conversation">
        <ol className="chn-transcript" aria-label={tr("Conversation")} aria-live="polite" aria-relevant="additions">
          {dialogue.steps.map((step, index) => (
            <li key={index} className={`chn-line chn-line-${step.speaker}`}>
              <span className="chn-line-who">{step.speaker === "caller" ? tr("Caller") : step.speaker === "ai" ? tr("AI assistant") : tr("System")}</span>
              <p lang={step.speaker === "system" ? undefined : lang}>{step.speaker === "system" ? tr(step.text) : step.text}</p>
            </li>
          ))}
        </ol>

        <div className="chn-strikes" role="img" aria-label={`${tr("Strikes")}: ${dialogue.strikes} / ${thresholds.strikes}`}>
          <span>{tr("Strikes")}</span>
          {Array.from({ length: thresholds.strikes }, (_unused, index) => <i key={index} className={index < dialogue.strikes ? "on" : ""} />)}
          <b>{dialogue.strikes} / {thresholds.strikes}</b>
        </div>

        <div className={`chn-state chn-state-${dialogue.state}`} role="status">
          <strong>{tr(stateLabels[dialogue.state])}</strong>
          <span>{tr(dialogue.reason)}</span>
        </div>

        <div className="chn-answers" role="group" aria-label={tr("Caller answers")}>
          {dialogue.awaiting !== null ? reply.map((option) => (
            <button key={option.label} type="button" className="ghost-button" onClick={() => send(option.text)}>{tr(option.label)}</button>
          )) : <span className="chn-muted">{tr("The contact is settled. Restart to try another path.")}</span>}
          <button type="button" className="secondary-button" onClick={() => { setAnswers([]); setApproved(false); }}>{tr("Restart the conversation")}</button>
        </div>
        <small className="chn-muted">
          {tr("The AI never ends a call: only the caller hangs up, or a human takes over.")}{" "}
          {dialogue.callOpen ? tr("The call is open.") : tr("The caller has hung up.")}{" "}
          {dialogue.ignoredTurns > 0 && `${dialogue.ignoredTurns} ${tr("later turn(s) are no longer read by the AI.")}`}
        </small>
        <small className="chn-muted">{tr("Draft wording: not validated by native speakers and not approved by the Agency. Only 112 and 116 117 appear in it.")}</small>
      </Card>

      <Card title="What the operator sees" aside={<span className="chn-chip">{tr("operator screen")}</span>} className="chn-operator">
        <div className={`chn-operator-card chn-operator-${view.tone}`}>
          <strong>{tr(view.title)}</strong>
          <p>{tr(view.body)}</p>
          {result.cues.length > 0 && result.decision !== "escalate-to-human" && (
            <p className="chn-muted">
              {tr("Class")}: <b>{tr(contactLabels[result.class])}</b> · {tr("redirect target")}: <b>{tr(result.redirect.label)}{result.redirect.number ? ` ${result.redirect.number}` : ""}</b>
            </p>
          )}
          {view.approvable && (
            <div className="chn-approve">
              <button type="button" className="primary-button" disabled={approved} onClick={() => setApproved(true)}>{tr("Approve the prepared redirect")}</button>
              {approved && prepared && <p className="chn-said" lang={lang}>{prepared}</p>}
              {approved && !prepared && <p className="chn-muted">{tr("Approved. The operator reads the redirect in the caller's language.")}</p>}
              {!approved && <small className="chn-muted">{tr("L2: the AI prepared the message. It is read to the caller only after you approve.")}</small>}
            </div>
          )}
        </div>
        <ul className="chn-facts" aria-label={tr("What the operator is shown")}>
          <li><span>{tr("Why")}</span><b>{result.reasons.length > 0 ? result.reasons.slice(0, 2).join(" ") : tr("No evidence for any class: nothing to recommend.")}</b></li>
          <li><span>{tr("AI level")}</span><b>{result.level} · {tr(autonomyLevels[result.level].label)}</b></li>
          <li><span>{tr("Audit")}</span><b>{tr("Every decision, word and gate is logged with this evidence.")}</b></li>
        </ul>
      </Card>
    </div>
  );
}

// --- The tester ------------------------------------------------------------------------------------------

export interface ContactTesterProps {
  text: string;
  channel: Channel;
  onChange(next: { text?: string; channel?: Channel }): void;
}

export function ContactTester({ text, channel, onChange }: ContactTesterProps) {
  const { tr } = useI18n();
  const result = useMemo(() => classify(text, { channel }), [text, channel]);
  const exampleId = testerExamples.find((example) => example.text === text && example.channel === channel)?.id ?? "custom";

  return (
    <div className="chn-tester">
      <div className="chn-tester-grid">
        <Card title="Try a contact" aside={<span className="chn-chip">{tr("synthetic text only")}</span>} className="chn-input">
          <Segmented<Channel> label="Channel" value={channel}
            options={testerChannels.map((value) => ({ value, label: channelLabels[value] }))}
            onChange={(value) => onChange({ channel: value })} />
          <label className="chn-field">
            <span>{tr("Example contact")}</span>
            <select value={exampleId} onChange={(event) => {
              const example = testerExamples.find((entry) => entry.id === event.target.value);
              if (example) onChange({ text: example.text, channel: example.channel });
            }}>
              {exampleId === "custom" && <option value="custom">{tr("Your own text")}</option>}
              {groupOrder.map((group) => (
                <optgroup key={group} label={tr(exampleGroupLabels[group])}>
                  {testerExamples.filter((example) => example.group === group).map((example) => (
                    <option key={example.id} value={example.id}>{tr(example.label)}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <label className="chn-field">
            <span>{tr("What the caller says or types")}</span>
            <textarea rows={5} value={text} spellCheck={false} onChange={(event) => onChange({ text: event.target.value })} />
          </label>
          <small className="chn-muted">
            {tr("Text only: there is no audio here. In a call the words would come from speech recognition, whose errors are the subject of the benchmark lab. Put [silence] in square brackets to simulate a silent line.")}
          </small>
          {testerChannels.indexOf(channel) > 0 && (
            <Callout tone="info" title="This channel is recommend-only">
              {tr("Whatever the evidence, the AI can only recommend on this channel. It is never allowed to close an eCall, a text message or a device alarm on its own.")}
            </Callout>
          )}
        </Card>
        <Verdict result={result} />
      </div>
      <Handling key={`${channel}|${text}`} text={text} channel={channel} result={result} />
    </div>
  );
}
