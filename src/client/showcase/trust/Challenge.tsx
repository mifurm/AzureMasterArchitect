import { useCallback, useEffect, useId, useMemo, useReducer, useState } from "react";
import { corpusDisclaimer } from "../../../shared/ministry/truth/corpus";
import {
  buildReviewSession, defaultFalseFlag, defaultFlagRecall, fieldIds, type FieldId, type ReviewItem
} from "../../../shared/ministry/trust/canary";
import { scoreSession, type SessionScore } from "../../../shared/ministry/trust/scoring";
import {
  currentDisplay, elapsedMs, lastOutcome, reviewReducer, startReview, type ReviewAction, type ReviewState
} from "../../../shared/ministry/trust/workflow";
import { useI18n } from "../../i18n";
import { Callout, Card, Slider } from "../core";
import { KeyboardHelp, ReviewScreen } from "./ReviewScreen";
import { Results, type ResultsConfig } from "./Results";
import type { LabView } from "./types";

type Action = ReviewAction | { type: "restart"; items: ReviewItem[]; atMs: number };

const reducer = (state: ReviewState, action: Action): ReviewState =>
  action.type === "restart" ? startReview(action.items, action.atMs) : reviewReducer(state, action);

const defaultSeed = 112;
const defaultConfig: ResultsConfig = { calls: 12, errorRate: 0.25, flagRecall: defaultFlagRecall, falseFlag: defaultFalseFlag };

const isTypingTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && (["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName) || target.isContentEditable);

const digitOf = (event: KeyboardEvent): number | undefined => {
  const match = /^(?:Digit|Numpad)([1-4])$/.exec(event.code) ?? /^([1-4])$/.exec(event.key);
  return match ? Number(match[1]) : undefined;
};

function Setup({ config, seedText, onConfig, onSeed, onStart }: {
  config: ResultsConfig; seedText: string; onConfig(next: ResultsConfig): void; onSeed(text: string): void; onStart(): void;
}) {
  const { tr } = useI18n();
  const seedId = useId();
  return (
    <div className="trs-setup">
      <Card title="Catch the AI's mistakes">
        <p>{tr("You are the operator. For each synthetic call, an AI has pre-filled the incident record. Check it against the call and file it, or fix what is wrong.")}</p>
        <ol className="trs-steps">
          <li>{tr("Read the call. Evidence for each field is one click away.")}</li>
          <li>{tr("Fix a field that is wrong, or leave it, then press Accept record.")}</li>
          <li>{tr("In some records the AI got exactly one field wrong in a realistic way. You are not told which.")}</li>
          <li>{tr("At the end the lab measures what you did, with intervals, and says when the sample is too small to mean anything.")}</li>
        </ol>
        <Callout tone="info" title="This is not a test of you">
          {tr("Missing a planted error is normal, and that is the point: a record that looks right is easy to accept. The exercise is about the design of oversight, not about you.")}
        </Callout>
      </Card>
      <Card title="Settings">
        <div className="trs-settings">
          <Slider label="Calls" value={config.calls} min={8} max={20} onChange={(calls) => onConfig({ ...config, calls })}
            hint="Between 8 and 20 synthetic calls in Finnish, Swedish and English." />
          <Slider label="Planted-error rate" value={Math.round(config.errorRate * 100)} min={10} max={50} step={5} unit="%"
            onChange={(percent) => onConfig({ ...config, errorRate: percent / 100 })}
            hint="Share of records with one planted error. A setting of the experiment, not a claim about any real AI: the real rate is what the pilot must measure." />
          <Slider label="Flag recall" value={Math.round(config.flagRecall * 100)} min={0} max={100} step={5} unit="%" provenance="modelled"
            onChange={(percent) => onConfig({ ...config, flagRecall: percent / 100 })}
            hint="How often the AI's doubt flag marks a planted error, on the records that carry flags. An assumption: the pilot replaces it with a measurement." />
          <Slider label="False-flag rate" value={Math.round(config.falseFlag * 100)} min={0} max={30} unit="%" provenance="modelled"
            onChange={(percent) => onConfig({ ...config, falseFlag: percent / 100 })}
            hint="How often the doubt flag marks a field that is correct." />
          <div className="trs-seed">
            <label htmlFor={seedId}>{tr("Seed")}</label>
            <input id={seedId} type="number" min={0} step={1} inputMode="numeric" value={seedText}
              aria-describedby={`${seedId}-help`} onChange={(event) => onSeed(event.target.value)} />
            <small id={`${seedId}-help`}>{tr("The same seed gives the same calls and the same planted errors.")}</small>
          </div>
        </div>
        <button type="button" className="trs-btn trs-btn-primary" aria-keyshortcuts="S" onClick={onStart}>{tr("Start the challenge")}</button>
        <p className="trs-hint">{corpusDisclaimer}</p>
      </Card>
      <KeyboardHelp>
        <kbd>S</kbd> {tr("start")} · {tr("During the challenge")}: <kbd>1</kbd>–<kbd>4</kbd> {tr("show evidence")}, <kbd>Shift</kbd>+<kbd>1</kbd>–<kbd>4</kbd> {tr("fix a field")}, <kbd>A</kbd> {tr("accept the record")}, <kbd>C</kbd> {tr("next call")}
      </KeyboardHelp>
    </div>
  );
}

const parseSeed = (text: string): number => {
  const value = Math.floor(Number(text));
  return Number.isFinite(value) && value >= 0 ? value : defaultSeed;
};

/**
 * Part one of the lab: review AI-prefilled records, some with one planted error, then see the measured results.
 * `active` is false while another section of the lab is showing: the clock pauses and the shortcuts stand down.
 */
export function Challenge({ active, onScore, onNavigate }: {
  active: boolean; onScore(score: SessionScore): void; onNavigate(view: LabView): void;
}) {
  const [config, setConfig] = useState<ResultsConfig>(defaultConfig);
  const [seedText, setSeedText] = useState(String(defaultSeed));
  const [playing, setPlaying] = useState(false);
  const [runSeed, setRunSeed] = useState(defaultSeed);
  const [review, dispatch] = useReducer(reducer, undefined, () => startReview([], 0));
  const [now, setNow] = useState(() => Date.now());

  const display = currentDisplay(review);
  const score = useMemo(
    () => (review.phase === "finished" && review.items.length > 0 ? scoreSession(review.items, review.decisions) : null),
    [review.phase, review.items, review.decisions]
  );

  const start = useCallback((seed: number) => {
    const items = buildReviewSession({
      seed, calls: config.calls, errorRate: config.errorRate, flagRecall: config.flagRecall, falseFlag: config.falseFlag
    });
    dispatch({ type: "restart", items, atMs: Date.now() });
    setRunSeed(seed);
    setPlaying(true);
  }, [config]);

  const replay = useCallback(() => {
    const seed = runSeed + 1;
    setSeedText(String(seed));
    start(seed);
  }, [runSeed, start]);

  const toggleEvidence = useCallback((field: FieldId) => dispatch({ type: "toggle-evidence", field, atMs: Date.now() }), []);
  const edit = useCallback((field: FieldId | null) => dispatch({ type: "edit", field, atMs: Date.now() }), []);
  const accept = useCallback(() => dispatch({ type: "accept", atMs: Date.now() }), []);
  const next = useCallback(() => dispatch({ type: "next", atMs: Date.now() }), []);

  // The clock stops while the lab or the browser tab is out of sight, so that time spent elsewhere is not counted against a record.
  useEffect(() => {
    if (!playing) return undefined;
    const sync = () => dispatch({ type: active && !document.hidden ? "resume" : "pause", atMs: Date.now() });
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => document.removeEventListener("visibilitychange", sync);
  }, [active, playing]);

  useEffect(() => {
    if (!active || !playing || review.phase !== "reviewing") return undefined;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [active, playing, review.phase, review.index]);

  useEffect(() => { if (score) onScore(score); }, [score, onScore]);

  useEffect(() => {
    if (!active) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || isTypingTarget(event.target)) return;
      const key = event.key.toLowerCase();
      if (!playing) {
        if (key === "s") { event.preventDefault(); start(parseSeed(seedText)); }
        return;
      }
      if (review.phase === "reviewing") {
        const digit = digitOf(event);
        if (digit !== undefined) {
          event.preventDefault();
          const field = fieldIds[digit - 1];
          if (event.shiftKey) edit(review.work.editing === field ? null : field);
          else toggleEvidence(field);
        } else if (key === "a") {
          event.preventDefault();
          accept();
        }
      } else if (review.phase === "revealed") {
        if (key === "c") { event.preventDefault(); next(); }
      } else if (key === "r") {
        event.preventDefault();
        replay();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, playing, review.phase, review.work.editing, seedText, start, replay, edit, toggleEvidence, accept, next]);

  if (!playing) {
    return (
      <Setup config={config} seedText={seedText} onConfig={setConfig} onSeed={setSeedText} onStart={() => start(parseSeed(seedText))} />
    );
  }
  if (score) {
    return (
      <Results score={score} config={config} seed={runSeed} onReplay={replay} onSettings={() => setPlaying(false)}
        onControls={() => onNavigate("controls")} onDial={() => onNavigate("dial")} />
    );
  }
  if (!display || review.phase === "finished") return null;

  return (
    <ReviewScreen
      display={display}
      total={review.items.length}
      work={review.work}
      phase={review.phase}
      outcome={lastOutcome(review)}
      elapsedMs={elapsedMs(review, now)}
      onToggleEvidence={toggleEvidence}
      onEdit={edit}
      onApplyFix={(field, value) => dispatch({ type: "apply-fix", field, value })}
      onUndoFix={(field) => dispatch({ type: "undo-fix", field })}
      onAccept={accept}
      onNext={next}
    />
  );
}
