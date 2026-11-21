import type { ReactNode } from "react";
import { languages } from "../../../shared/ministry/core/languages";
import type { LanguageRouting } from "../../../shared/ministry/language";
import { useI18n } from "../../i18n";
import { ProvenanceBadge, formatClock } from "../core";
import { wordEndTimes, wordsOf } from "./identification";
import type { Decisions } from "./useCallSession";
import type { Fact, ScenarioPlan, TimedLine } from "./timeline";
import { Marked, textProps } from "./ui";

interface RowProps {
  plan: ScenarioPlan;
  row: TimedLine;
  nowMs: number;
}

function CallerRow({ plan, row, nowMs, routingAt, facts }: RowProps & {
  routingAt(ms: number): LanguageRouting | undefined;
  facts: Fact[];
}) {
  const { tr } = useI18n();
  const { line } = row;
  const judged = routingAt(Math.min(nowMs, row.textAtMs));
  const allowed = judged?.machineTranscriptAllowed ?? false;
  // The caller's language is only named once the router has left "confirm the language".
  const known = judged !== undefined && judged.route !== "confirm-language";
  const speaking = nowMs < row.endMs;
  const final = nowMs >= row.textAtMs;
  const here = facts.filter((fact) => fact.lineId === line.id);
  const callerLanguage = tr(languages[line.lang].englishName);
  const heard = wordEndTimes(line.text, row.startMs, row.endMs).filter((time) => time <= nowMs).length;
  const translated = plan.mode === "bridge" && allowed && line.translations.fi !== undefined;

  let body: ReactNode;
  if (!allowed) {
    body = (
      <p className="lng-audio-only">
        🔇 {judged?.route === "human-interpreter-now"
          ? `${tr("Audio only: the caller is speaking")} ${callerLanguage}. ${tr("No machine transcript exists, and none is invented.")}`
          : judged?.route === "confirm-language"
            ? tr("The first words are held back until the language is confirmed.")
            : tr("Listening…")}
      </p>
    );
  } else if (!final) {
    body = (
      <p className="lng-text lng-interim" {...textProps(line.lang)}>
        {wordsOf(line.text).slice(0, heard).join(" ") || "…"} …
      </p>
    );
  } else {
    body = (
      <>
        <p className="lng-text" {...textProps(line.lang)}><Marked text={line.text} spans={here.map((fact) => fact.span)} /></p>
        {translated && (nowMs >= row.shownAtMs
          ? (
            <p className="lng-fi" lang="fi">
              <span className="lng-tag" lang="en" title={tr("Finnish translation: what the operator reads")}>FI</span>
              <Marked text={line.translations.fi ?? ""} spans={here.map((fact) => fact.spanFi)} />
            </p>
          )
          : <p className="lng-pending">{tr("Translating…")}</p>)}
        {(!translated || nowMs >= row.shownAtMs) && line.translations.en && (
          <p className="lng-en" lang="en">
            <span className="lng-tag" title={tr("English gloss for the audience")}>EN</span>{line.translations.en}
          </p>
        )}
      </>
    );
  }

  return (
    <li className="lng-line lng-line-caller">
      <header>
        <span className="lng-who">{tr("Caller")}</span>
        <span className="lng-lang">{known ? callerLanguage : tr("language not yet confirmed")}</span>
        <time>{formatClock(row.startMs, true)}</time>
        {speaking && <span className="lng-live">● {tr("speaking")}</span>}
      </header>
      {body}
    </li>
  );
}

function OperatorRow({ plan, row, nowMs, decisions }: RowProps & { decisions: Decisions }) {
  const { tr } = useI18n();
  const { line } = row;
  const suggestion = plan.suggestions.find((entry) => entry.lineId === line.id);
  const decision = decisions[`out:${line.id}`];
  const offered = suggestion !== undefined && nowMs >= suggestion.atMs;
  const outcome = decision?.outcome ?? "pending";
  return (
    <li className="lng-line lng-line-operator">
      <header>
        <span className="lng-who">{tr("Operator")}</span>
        <span className="lng-lang">{tr("Finnish")}</span>
        <time>{formatClock(row.startMs, true)}</time>
      </header>
      <p className="lng-text" lang="fi">{line.text}</p>
      {line.translations.en && (
        <p className="lng-en" lang="en">
          <span className="lng-tag" title={tr("English gloss for the audience")}>EN</span>{line.translations.en}
        </p>
      )}
      {suggestion && offered && (
        <div className={`lng-out lng-out-${outcome}`}>
          <span className="lng-out-state">
            {outcome === "pending" && `${tr("Proposed in")} ${tr(languages[suggestion.lang].englishName)}: ${tr("waiting for the operator")}`}
            {outcome === "approved" && `${tr("Said to the caller in")} ${tr(languages[suggestion.lang].englishName)} · ${tr("approved at")} ${formatClock(decision?.atMs ?? 0, true)}`}
            {outcome === "skipped" && tr("Not said to the caller: the operator skipped it")}
          </span>
          <p className="lng-text" {...textProps(suggestion.lang)}>{suggestion.text}</p>
        </div>
      )}
    </li>
  );
}

/** The interpreter's request and arrival are modelled events of the call, shown where they fall in time. */
function InterpreterEvent({ kind, atMs, human }: { kind: "requested" | "joins"; atMs: number; human: boolean }) {
  const { tr } = useI18n();
  return (
    <li className="lng-line lng-event">
      <header>
        <span className="lng-who">{tr(human ? "Human interpreter" : "Interpreter")}</span>
        <ProvenanceBadge kind="modelled" />
        <time>{formatClock(atMs, true)}</time>
      </header>
      <p className="lng-text">
        {kind === "requested"
          ? tr(human
            ? "The operator requests a human interpreter."
            : "The operator requests an interpreter, as the router recommended as soon as the language was clear.")
          : tr(human
            ? "The human interpreter joins and relays the call: the first words the operator can understand."
            : "The interpreter joins the call, verifies the machine translation and takes over the conversation.")}
      </p>
    </li>
  );
}

/** The call as the operator sees it: the caller's words, the translation after the modelled latency, the proposed questions. */
export function CallTranscript({ plan, nowMs, routingAt, decisions }: {
  plan: ScenarioPlan;
  nowMs: number;
  routingAt(ms: number): LanguageRouting | undefined;
  decisions: Decisions;
}) {
  const { tr } = useI18n();
  const human = plan.mode === "human";
  const interpreter = human ? plan.interpreter?.today : plan.interpreter?.bridge;
  const entries = [
    ...plan.lines.map((row) => ({ atMs: row.startMs, row })),
    ...(interpreter ? [
      { atMs: interpreter.requestedAtMs, event: "requested" as const },
      { atMs: interpreter.joinsAtMs, event: "joins" as const }
    ] : [])
  ].filter((entry) => nowMs >= entry.atMs).sort((a, b) => a.atMs - b.atMs);
  const facts = plan.facts.filter((fact) => fact.atMs <= nowMs);
  if (!entries.length) return <p className="lng-muted">{tr("Press play: the call starts with the operator's greeting.")}</p>;
  return (
    <ol className="lng-transcript" aria-label={tr("Call transcript")}>
      {entries.map((entry) => "row" in entry
        ? entry.row.line.speaker === "caller"
          ? <CallerRow key={entry.row.line.id} plan={plan} row={entry.row} nowMs={nowMs} routingAt={routingAt} facts={facts} />
          : <OperatorRow key={entry.row.line.id} plan={plan} row={entry.row} nowMs={nowMs} decisions={decisions} />
        : <InterpreterEvent key={entry.event} kind={entry.event} atMs={entry.atMs} human={human} />)}
    </ol>
  );
}

/** The facts the AI proposes, each with the words that support it. */
export function FactsPanel({ plan, nowMs }: { plan: ScenarioPlan; nowMs: number }) {
  const { tr } = useI18n();
  if (plan.mode === "human") {
    return (
      <p className="lng-muted">
        {tr("The AI extracts nothing on this route: there is no transcript to extract from. The facts reach the operator through the human interpreter.")}
      </p>
    );
  }
  const shown = plan.facts.filter((fact) => fact.atMs <= nowMs);
  const callerLang = plan.scenario.script.callerLang;
  const bridge = plan.mode === "bridge";
  return (
    <>
      <p className="lng-muted">
        {shown.length} {tr("of")} {plan.facts.length} {tr("facts proposed so far. The operator confirms each one.")}
      </p>
      {shown.length === 0
        ? <p className="lng-muted">{tr("Facts appear here as the AI extracts them from the transcript.")}</p>
        : (
          <ul className="lng-facts" aria-label={tr("Facts the AI proposes")}>
            {shown.map((fact) => (
              <li key={fact.id}>
                <span className="lng-fact-kind">{tr(fact.label)}</span>
                <b className="lng-fact-value">{fact.value}</b>
                <span className="lng-fact-evidence">
                  <span className="lng-muted">{tr("Supported by")}</span>{" "}
                  <q {...textProps(callerLang)}>{fact.span}</q>
                  {bridge && fact.spanFi && <> → <q lang="fi">{fact.spanFi}</q></>}
                </span>
                {fact.note && <small className="lng-fact-note">{tr(fact.note)}</small>}
              </li>
            ))}
          </ul>
        )}
      <p className="lng-muted lng-honest">
        <ProvenanceBadge kind="unmeasured" />{" "}
        {tr("These are the scripted facts, shown as a perfect extractor would propose them. How often a real extractor is right on real calls is not known: the benchmark lab measures it on simulated recogniser errors, the pilot on real audio.")}
      </p>
    </>
  );
}
