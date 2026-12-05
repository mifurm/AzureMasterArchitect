import { lazy, Suspense, useEffect, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { cityAgents, type CityAgent, type CityAgentId } from "../../../shared/ministry/city/agents";
import { humanActors, type AgentView, type CityObservation } from "../../../shared/ministry/city/observe";
import type { CityRecording, ProbeId } from "../../../shared/ministry/city/recording";
import type { AuditEvent, SimulationSession } from "../../../shared/types";
import { api, type AuditIntegrity } from "../../api";
import { useI18n } from "../../i18n";
import { automatedActors } from "../../roles";
import { Callout, ProvenanceBadge, Segmented } from "../core";
import { agentCopy, levelMeaning } from "./copy";
import { heldTheLine, probes, probeText, runProbe, type LiveProbeId, type Probe, type ProbeResult } from "./probe";
import type { Selection } from "./CityScene";
import { agentStatus } from "./text";
import { useRecordingState } from "./useRecording";

const IfAsked = lazy(() => import("./IfAsked"));

export type Tab = "authority" | "ledger" | "gate" | "asked";
const tabs = [["authority", "Authority"], ["ledger", "Ledger"], ["gate", "Test the gate"], ["asked", "If asked"]] as const;

const levelOf = (agent: CityAgent): string => (agent.approximate ? `≈ L1–${agent.ceiling}` : agent.ceiling);

/** Storeys beside the level: filled up to the ceiling, the "approximately" one dashed. */
function Storeys({ agent }: { agent: CityAgent }) {
  const filled = agent.approximate ? 1 : Number(agent.ceiling.slice(1));
  return (
    <span className="cty-storeys" aria-hidden="true">
      {[1, 2, 3].map((level) => (
        <i key={level} className={level <= filled ? "on" : agent.approximate && level === 2 ? "ghost" : ""} />
      ))}
    </span>
  );
}

const observed = (agent: CityAgent, view: AgentView | undefined, tr: (text: string) => string): ReactNode => {
  const nothing = <span className="cty-muted">{tr("Nothing yet")}</span>;
  if (!view) return nothing;
  if (view.phase === "not-needed") return <span className="cty-muted">{tr("Not used on this call")}</span>;
  if (view.phase === "standing-by" && view.outputs === 0) return nothing;
  switch (agent.id) {
    case "assist":
      return (
        <>
          {tr("Lines")} <b>{view.counts.lines}</b> · {tr("Facts")} <b>{view.counts.facts}</b> · {tr("To confirm")} <b>{view.counts.toConfirm}</b>
          {view.counts.lowestConfidence > 0 && <> · {tr("Lowest confidence")} <b>{view.counts.lowestConfidence}%</b></>}
        </>
      );
    case "triage":
      return view.last ? <>{tr("Questions")} <b>{view.counts.questions}</b> · {tr("Latest")}: <i>{tr(view.last.text)}</i></> : nothing;
    case "nonurgent":
      return (
        <>
          {tr("Script lines said")} <b>{view.acts}</b>
          {view.phase === "handed-over" ? <> · <span className="cty-stop">{tr("Stopped, a person took over")}</span></> : view.phase === "finished" ? <> · {tr("Contact closed")}</> : null}
        </>
      );
    case "dispatch":
      return view.last?.kind === "decided"
        ? <>{tr("Units ranked")} <b>{view.counts.units}</b> · {tr("Approved by a person")}: <b>{view.last.text}</b></>
        : view.last?.kind === "rejected"
          ? <>{tr("Units ranked")} <b>{view.counts.units}</b> · {tr("Rejected by a person")}: <i className="cty-quote">{view.last.text}</i> · {tr("None sent")}</>
          : <>{tr("Units ranked")} <b>{view.counts.units}</b> · {tr("Eligible")} <b>{view.counts.eligible}</b> · {tr("None sent")}</>;
    case "record":
      return <>{tr("Draft")} <b>{view.counts.completeness}%</b> {tr("complete")} · {tr("Fields to confirm")} <b>{view.counts.toConfirm}</b>{view.phase === "finished" ? <> · {tr("Accepted by a person")}</> : null}</>;
  }
};

const decisionEvents = (observation: CityObservation): AuditEvent[] =>
  observation.decisions.filter((event) => /approved|rejected|confirmed|verified|overridden/i.test(event.action));

function Authority({ observation, session, selected, onSelect }: {
  observation?: CityObservation;
  session?: SimulationSession;
  selected?: Selection;
  onSelect(selection: Selection | undefined): void;
}) {
  const { tr } = useI18n();
  const decisions = observation ? decisionEvents(observation) : [];
  const views = observation ? Object.values(observation.agents) : [];
  // What reached the caller with no person in between: the non-urgent agent's script lines. Nothing else here acts on its own.
  const alone = views.reduce((sum, view) => sum + view.acts, 0);
  const waiting = views.filter((view) => view.phase === "waiting-for-human").length;
  const unrecorded = session?.dispatchApproved && !session.audit.some((event) => event.evidence === "human-approval-event" && humanActors.includes(event.actor)) ? 1 : 0;
  return (
    <div className="cty-authority">
      <div className="cty-table-wrap" role="region" aria-label={tr("Authority")} tabIndex={0}>
        <table className="cty-table">
          <caption>{tr("What each agent may do, and what it did on this call")}</caption>
          <thead>
            <tr>
              <th scope="col">{tr("Agent")}</th>
              <th scope="col">{tr("Ceiling in the scope")}</th>
              <th scope="col">{tr("On this call")}</th>
              <th scope="col">{tr("A person")}</th>
            </tr>
          </thead>
          <tbody>
            {cityAgents.map((agent) => {
              const view = observation?.agents[agent.id];
              return (
                <tr key={agent.id} className={`${selected === agent.id ? "selected" : ""} ${view?.phase === "not-needed" ? "idle" : ""}`}>
                  <th scope="row">
                    <button type="button" className="cty-rowbtn" data-agent={agent.id} aria-pressed={selected === agent.id}
                      onClick={() => onSelect(selected === agent.id ? undefined : agent.id)}>
                      <span className="cty-dot" data-agent={agent.id} />{tr(agent.short)}
                    </button>
                    <small>{tr(agentStatus(view, observation))}</small>
                  </th>
                  <td><Storeys agent={agent} /><b className="cty-level">{levelOf(agent)}</b> <span className="cty-muted">{tr(agent.mode)}</span></td>
                  <td>{observed(agent, view, tr)}</td>
                  <td>{tr(agentCopy[agent.id].person)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <dl className="cty-tally">
        <div><dt>{tr("Decisions by a person")}</dt><dd>{decisions.length}</dd></div>
        <div><dt>{tr("Prepared, waiting for a person")}</dt><dd>{waiting}</dd></div>
        <div><dt>{tr("Said to the caller without a person")}</dt><dd>{alone}</dd></div>
        <div className={unrecorded ? "bad" : ""}><dt>{tr("Approvals with no person on record")}</dt><dd>{unrecorded}</dd></div>
      </dl>
      <p className="cty-tally-note">{session && <ProvenanceBadge kind="measured" />}<span>{tr("Counted from this call's recorded session. Confidence values are set by the synthetic scenario. The ceilings are the case-study scope, not a measurement.")}</span></p>
    </div>
  );
}

function Inspector({ selection, observation, onBack }: { selection: Selection; observation?: CityObservation; onBack?: () => void }) {
  const { tr } = useI18n();
  const back = onBack && <button type="button" className="ghost-button cty-back" onClick={onBack}>{tr("Back to the city")} <span aria-hidden="true">↑</span></button>;
  if (selection === "operator") {
    return (
      <aside className="cty-inspector" aria-label={tr("Operator")}>
        <h3><span className="cty-dot human" />{tr("The operator")}<small>{tr("A person, always in charge")}</small></h3>
        <p>{tr("The agents prepare. The operator owns the call and every consequential decision: approves or rejects each dispatch, confirms the facts that matter, and accepts the incident record.")}</p>
        <h4>{tr("Decisions recorded on this call")}</h4>
        <ul className="cty-events">
          {(observation ? decisionEvents(observation) : []).map((event) => (
            <li key={event.id}><b>{tr(event.action)}</b><small>{event.evidence}</small></li>
          ))}
          {(!observation || decisionEvents(observation).length === 0) && <li className="cty-muted">{tr("None yet")}</li>}
        </ul>
        {back}
      </aside>
    );
  }
  const agent = cityAgents.find((candidate) => candidate.id === selection)!;
  const copy = agentCopy[agent.id];
  const view = observation?.agents[agent.id];
  const actor = automatedActors.find((item) => item.actor === agent.actor);
  return (
    <aside className="cty-inspector" aria-label={tr(agent.actor)}>
      <h3><span className="cty-dot" data-agent={agent.id} />{tr(agent.actor)}<small>{levelOf(agent)} · {tr(agent.mode)}</small></h3>
      <p className="cty-level-text">{tr(levelMeaning[agent.approximate ? "L1" : agent.ceiling])}</p>
      <h4>{tr("In scope")}</h4>
      <ul>{copy.scope.map((line) => <li key={line}>{tr(line)}</li>)}</ul>
      {actor && (<><h4>{tr("It may never")}</h4><p>{tr(actor.boundary)}</p></>)}
      <h4>{tr("How the city holds it in check")}: {tr(copy.control.name)}</h4>
      <p>{tr(copy.control.text)}</p>
      {copy.note && <p className="cty-note">{tr(copy.note)}</p>}
      <h4>{tr("Recorded for this agent on this call")}</h4>
      <ul className="cty-events">
        {(view?.events ?? []).map((event) => (
          <li key={event.id}><b>{tr(event.action)}</b><small>{event.actor !== agent.actor ? `${tr(event.actor)} · ` : ""}{event.evidence}</small></li>
        ))}
        {(!view || view.events.length === 0) && <li className="cty-muted">{tr("No audit events: its output is part of the session itself (transcript, facts, units, record).")}</li>}
      </ul>
      {back}
    </aside>
  );
}

function Ledger({ session, recorded, recording }: { session?: SimulationSession; recorded: boolean; recording?: CityRecording }) {
  const { tr, locale, language } = useI18n();
  const [only, setOnly] = useState<"all" | "agents">("all");
  const [integrity, setIntegrity] = useState<AuditIntegrity | "checking" | "failed">();
  const events = (session?.audit ?? []).filter((event) => only === "all" || cityAgents.some((agent) => agent.audit.includes(event.actor)));
  // The verdict is about the call on the stage: the recording holds one for each of its three calls.
  const chain = recorded && session ? Object.values(recording?.stories ?? {}).find((story) => story.scenarioId === session.scenarioId)?.audit : undefined;
  const verify = async () => {
    if (!session) return;
    setIntegrity("checking");
    try { setIntegrity(await api.verifyAudit(session.id)); } catch { setIntegrity("failed"); }
  };
  return (
    <div className="cty-ledger">
      <div className="cty-ledger-bar">
        <Segmented<"all" | "agents"> label="Ledger filter" value={only} onChange={setOnly}
          options={[{ value: "all", label: "Everything recorded" }, { value: "agents", label: "The five agents only" }]} />
        {recorded ? (
          chain && (
            <span className={chain.verified ? "cty-ok" : "cty-stop"}>
              {tr("When this run was recorded, the server verified this call's whole audit chain")}: {chain.eventCount} {tr("events")} · {tr("head")} {chain.storedHead.slice(0, 10)}
              <small className="cty-muted"> {tr("The table lists the events played so far.")}</small>
            </span>
          )
        ) : (
          <>
            <button type="button" className="ghost-button" disabled={!session} onClick={() => void verify()}>{tr("Verify the audit chain")}</button>
            {integrity === "checking" && <span className="cty-muted" role="status">{tr("Checking…")}</span>}
            {integrity === "failed" && <span className="cty-stop" role="status">{tr("The server could not verify the chain.")}</span>}
            {integrity && typeof integrity === "object" && (
              <span className={integrity.verified ? "cty-ok" : "cty-stop"} role="status">
                {integrity.verified ? tr("Chain verified by the server") : tr("Chain does NOT verify")} · {integrity.eventCount} {tr("events")} · {tr("head")} {integrity.storedHead.slice(0, 10)}
              </span>
            )}
          </>
        )}
      </div>
      {language !== "en" && <p className="cty-muted cty-ledger-note">{tr("Rows are shown as the product recorded them, so some are in English.")}</p>}
      <div className="cty-table-wrap tall" role="region" aria-label={tr("Ledger")} tabIndex={0}>
        <table className="cty-table ledger">
          <caption className="sr-only">{tr("Everything the session recorded, in order. Severity is how serious the product rated the event; it is not an autonomy level.")}</caption>
          <thead>
            <tr><th scope="col">#</th><th scope="col">{tr("Time")}</th><th scope="col">{tr("Who")}</th><th scope="col">{tr("What")}</th><th scope="col">{tr("Severity")}</th><th scope="col">{tr("Evidence")}</th></tr>
          </thead>
          <tbody>
            {events.map((event, index) => {
              const agent = cityAgents.find((candidate) => candidate.audit.includes(event.actor));
              return (
                <tr key={event.id}>
                  <td>{index + 1}</td>
                  <td>{new Date(event.timestamp).toLocaleTimeString(locale)}</td>
                  <td><span className="cty-dot" data-agent={agent?.id ?? (humanActors.includes(event.actor) ? "human" : "policy")} />{tr(event.actor)}</td>
                  <td title={tr(event.detail)}><b>{tr(event.action)}</b><small>{tr(event.detail)}</small></td>
                  <td><span className={`cty-sev ${event.level}`}>{tr(event.level)}</span></td>
                  <td className="cty-mono">{event.evidence ?? "—"}</td>
                </tr>
              );
            })}
            {events.length === 0 && <tr><td colSpan={6} className="cty-muted">{tr("Nothing recorded yet.")}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface AnswerProps {
  id: ProbeId;
  status: number;
  message: string;
  detail?: string;
  held: boolean;
  /** What the session looked like afterwards, in words. */
  after: ReactNode;
  recorded?: boolean;
  setup?: string;
}

/** One question and the server's own answer, live or recorded. A long validation message is cut short on the screen and kept whole in its tooltip. */
function Answer({ id, status, message, detail, held, after, recorded, setup }: AnswerProps) {
  const { tr } = useI18n();
  const short = detail && detail.length > 140 ? `${detail.slice(0, 139).trimEnd()}…` : detail;
  return (
    <li className={held ? "held" : "broke"}>
      <div><b>{tr(probeText[id].title)}</b>{recorded && <span className="cty-chip recorded">{tr("Recorded")}</span>}</div>
      {setup && <div className="cty-setup">{tr(setup)}</div>}
      <div className="cty-answer" title={detail && detail !== short ? detail : undefined}><span className="cty-http">HTTP {status}</span> {message}{short ? ` · ${short}` : ""}</div>
      <div className="cty-after">{after}</div>
    </li>
  );
}

function Gate({ session, observation, recorded, recording: played }: { session?: SimulationSession; observation?: CityObservation; recorded: boolean; recording?: CityRecording }) {
  const { tr } = useI18n();
  // The question that needs the server set up with sign-in on is only ever asked in a recording.
  const { recording: loaded, failed: recordingFailed } = useRecordingState(true);
  const recording = played ?? loaded;
  const [results, setResults] = useState<ProbeResult[]>([]);
  const [busy, setBusy] = useState<LiveProbeId>();
  const [unanswered, setUnanswered] = useState(false);
  const [heldBack, setHeldBack] = useState(false);
  const waiting = observation?.gate === "waiting";
  // The notice says what was true when the question was put: a proposal was waiting. It goes when the gate moves on.
  useEffect(() => { setHeldBack(false); }, [observation?.gate]);
  const unitId = session?.resources.find((unit) => unit.recommended)?.id ?? session?.resources[0]?.id ?? "MED-214";
  const run = async (probe: Probe) => {
    if (!session) return;
    setBusy(probe.id);
    setUnanswered(false);
    setHeldBack(false);
    try {
      const result = await runProbe(probe, session.id, unitId);
      if (result === "held-back") setHeldBack(true);
      else setResults((current) => [result, ...current].slice(0, 6));
    } catch {
      setUnanswered(true);
    } finally {
      setBusy(undefined);
    }
  };
  const recordedAnswers = (recording?.probes ?? []).filter((probe) => recorded || probe.id === "identity");
  return (
    <div className="cty-gate">
      <p>
        {recorded
          ? tr("The server's own answers to what an agent must never be able to do, recorded when the run was made. Each was followed by a fresh read of the session, which showed nothing had changed.")
          : tr("Ask the real server for what an agent must never be able to do. The answers are the server's own words, followed by a fresh read of the session to show that nothing changed.")}
      </p>
      <Callout tone="warn" title="What this does and does not prove">
        {tr("In this proof of concept nobody signs in: the role in a request is only a claim, and the server cannot know who typed it. It checks the claim against the roles that may act. With sign-in switched on, it also checks the claim against the signed-in identity: that case is shown as a recording. This is how the proof of concept behaves, not a certification.")}
      </Callout>
      {!recorded && (
        <ul className="cty-probes">
          {probes.map((probe) => {
            const notApplicable = probe.id === "no-proposal" && waiting;
            const text = probeText[probe.id];
            return (
              <li key={probe.id}>
                <div><b>{tr(text.title)}</b><small>{tr(text.ask)}</small><small className="cty-muted">{tr(text.shows)}</small></div>
                <button type="button" className="secondary-button" disabled={!session || busy !== undefined || notApplicable}
                  title={notApplicable ? tr("A proposal is waiting right now, so this question does not apply until it is decided.") : undefined}
                  onClick={() => void run(probe)}>
                  {busy === probe.id ? tr("Asking…") : tr("Ask the server")}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {!recorded && !session && <Callout tone="info">{tr("Start the call first: the questions are put to that call's session.")}</Callout>}
      {unanswered && <p className="cty-stop" role="alert">{tr("The server did not answer, so nothing was tested. Try again, or play the recorded run.")}</p>}
      {heldBack && <p className="cty-muted" role="status">{tr("A proposal is waiting on the server right now, so “nothing is proposed” is not true and the question was not asked. Decide the proposal first.")}</p>}
      {!recorded && recordingFailed && !recording && <p className="cty-muted">{tr("The recorded answer to the sign-in question could not be loaded.")}</p>}
      <ol className="cty-results" aria-live="polite">
        {results.map((result) => (
          <Answer key={result.at} id={result.probe.id} status={result.status} message={result.message} detail={result.details[0]} held={heldTheLine(result)}
            after={heldTheLine(result)
              ? <>{tr("Refused, and the session is unchanged")}: {tr("dispatch approved")} {result.before.dispatchApproved ? tr("yes") : tr("no")} → {result.after?.dispatchApproved ? tr("yes") : tr("no")} · {tr("audit events")} {result.before.auditEvents} → {result.after?.auditEvents}</>
              : <>{tr("Not refused or the session changed. Look at the ledger.")}</>} />
        ))}
        {recordedAnswers.map((probe) => (
          <Answer key={`recorded-${probe.id}`} id={probe.id} status={probe.status} message={probe.message} detail={probe.details[0]} held={probe.unchanged} recorded setup={probe.setup}
            after={probe.unchanged ? <>{tr("Refused, and the session is unchanged")}: {tr("audit events")} {probe.auditEvents}</> : <>{tr("Not refused or the session changed. Look at the ledger.")}</>} />
        ))}
      </ol>
    </div>
  );
}

export function Drawer({ session, observation, selected, onSelect, tab, onTab, recorded = false, recording, onBack, sectionRef }: {
  session?: SimulationSession;
  observation?: CityObservation;
  selected?: Selection;
  onSelect(selection: Selection | undefined): void;
  tab: Tab;
  onTab(tab: Tab): void;
  /** The city plays a recording, not a live call. */
  recorded?: boolean;
  /** The recording itself, once it has loaded. */
  recording?: CityRecording;
  onBack?: () => void;
  sectionRef?: Ref<HTMLElement>;
}) {
  const { tr } = useI18n();
  // Arrow keys move between tabs and Home/End jump to the ends, as a tablist should. They are not the Showcase's chapter keys: those listen on the window.
  const move = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1, Home: -Infinity, End: Infinity };
    if (!(event.key in keys)) return;
    event.preventDefault();
    event.stopPropagation();
    const index = tabs.findIndex(([id]) => id === tab);
    const step = keys[event.key];
    const next = step === Infinity ? tabs.length - 1 : step === -Infinity ? 0 : (index + step + tabs.length) % tabs.length;
    onTab(tabs[next][0]);
    document.getElementById(`cty-tab-${tabs[next][0]}`)?.focus();
  };
  return (
    <section className="cty-drawer" aria-label={tr("The proof")} ref={sectionRef}>
      <div className="cty-tabs" role="tablist" aria-label={tr("The proof")} onKeyDown={move}>
        {tabs.map(([id, label]) => (
          <button key={id} type="button" role="tab" id={`cty-tab-${id}`} aria-selected={tab === id} aria-controls={`cty-panel-${id}`}
            tabIndex={tab === id ? 0 : -1} className={tab === id ? "active" : ""} onClick={() => onTab(id)}>
            {tr(label)}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`cty-panel-${tab}`} aria-labelledby={`cty-tab-${tab}`} className="cty-tabpanel">
        {tab === "authority" && (
          <div className={`cty-split${selected ? " open" : ""}`}>
            <Authority observation={observation} session={session} selected={selected} onSelect={onSelect} />
            {selected && <Inspector selection={selected} observation={observation} onBack={onBack} />}
          </div>
        )}
        {tab === "ledger" && <Ledger key={session?.id ?? "no-call"} session={session} recorded={recorded} recording={recording} />}
        {tab === "gate" && <Gate key={session?.id ?? "no-call"} session={session} observation={observation} recorded={recorded} recording={recording} />}
        {tab === "asked" && <Suspense fallback={<p className="cty-muted" role="status">{tr("Loading…")}</p>}><IfAsked /></Suspense>}
      </div>
    </section>
  );
}

export type { CityAgentId };
