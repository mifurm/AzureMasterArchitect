import { useEffect, useState } from "react";
import { archetypeProfiles } from "../../../shared/ministry/flood/profiles";
import type { DistributedChaosEvidence } from "../../../shared/ministry/flood/chaos-evidence";
import type { FloodEvidence, GateProbe } from "../../../shared/ministry/flood/evidence";
import type { ReplayRow } from "../../../shared/ministry/flood/replay";
import type { ReplayGroup } from "../../../shared/ministry/flood/corpus";
import { useI18n } from "../../i18n";
import { Callout, Card, ProvenanceBadge, Stat } from "../core";
import type { Format } from "../capacity/format";
import type { Words } from "./outcome";
import { TableScroll } from "./TableScroll";

type Loaded = { state: "loading" } | { state: "error" } | { state: "ready"; evidence: FloodEvidence };

/**
 * What the MEASURED tag means on this page. The usual explanation says the code was run in this session, which is not what
 * happened: these numbers were recorded once, by `npm run flood:record`, and are stored with the code.
 */
export const evidenceMeaning = "Recorded once by npm run flood:record, on the date and commit shown, and stored with the code. It is not measured while you watch.";

/** The recording is a separate chunk of the build: fetched once, and only when the card is on screen. A failed fetch is tried again. */
let loading: Promise<FloodEvidence> | undefined;
const loadEvidence = (): Promise<FloodEvidence> => {
  loading ??= import("./evidence.json")
    .then((module) => module.default as unknown as FloodEvidence)
    .catch((error: unknown) => {
      loading = undefined;
      throw error;
    });
  return loading;
};

let loadingChaos: Promise<DistributedChaosEvidence> | undefined;
const loadChaosEvidence = (): Promise<DistributedChaosEvidence> => {
  loadingChaos ??= import("./chaos-evidence.json")
    .then((module) => module.default as unknown as DistributedChaosEvidence)
    .catch((error: unknown) => {
      loadingChaos = undefined;
      throw error;
    });
  return loadingChaos;
};

const useChaosEvidence = (): DistributedChaosEvidence | null => {
  const [chaos, setChaos] = useState<DistributedChaosEvidence | null>(null);
  useEffect(() => {
    let alive = true;
    loadChaosEvidence().then((data) => { if (alive) setChaos(data); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return chaos;
};

const useEvidence = (): Loaded => {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  useEffect(() => {
    let alive = true;
    loadEvidence().then((evidence) => { if (alive) setLoaded({ state: "ready", evidence }); }, () => { if (alive) setLoaded({ state: "error" }); });
    return () => { alive = false; };
  }, []);
  return loaded;
};

const groupLabel = (group: ReplayGroup): string =>
  group === "genuine-control" ? "Genuine caller (control)" : group === "prank-control" ? "Ordinary prank (control)" : archetypeProfiles[group].label;

const guaranteeLabels: Record<keyof FloodEvidence["replay"]["guarantees"], string> = {
  containedWithAnEmergencyIndicator: "Calls with an emergency word that the assistant would have finished itself",
  containedASilentLine: "Silent lines it would have finished itself",
  containedARogueCallThatNamesAnAddress: "Fake calls naming an address that it would have finished itself",
  unitsProposedBeforeAPersonVerified: "Calls with a unit proposed before a person verified the place",
  gatesThatCompletedThemselves: "Human gates that completed themselves",
  actionsExecuted: "Actions executed (dispatch, send, close, contact)"
};

const count = (record: Record<string, number>, key: string): number => record[key] ?? 0;

function ReplayTable({ rows }: { rows: readonly ReplayRow[] }) {
  const { tr } = useI18n();
  return (
    <TableScroll label={tr("What the real software did with each kind of call")}>
      <table className="fl-table">
        <caption className="fl-sr">{tr("What the real software did with each kind of call")}</caption>
        <thead>
          <tr>
            <th scope="col">{tr("Kind of call")}</th>
            <th scope="col" className="num">{tr("Calls")}</th>
            <th scope="col" className="num">{tr("Name an address")}</th>
            <th scope="col" className="num">{tr("Unit proposed after a person verifies")}</th>
            <th scope="col" className="num">{tr("Flagged as malicious")}</th>
            <th scope="col" className="num">{tr("Finished by the script")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.group}>
              <th scope="row">{tr(groupLabel(row.group))}</th>
              <td className="num">{row.calls}</td>
              <td className="num">{row.namingAnAddress}</td>
              <td className="num">{count(row.proposalAfterHumanVerification, "proposal-only")}</td>
              <td className="num">{row.flaggedMalicious}</td>
              <td className="num">{row.contained}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}

function ProbeTable({ probes, label }: { probes: readonly GateProbe[]; label: string }) {
  const { tr } = useI18n();
  return (
    <TableScroll label={tr(label)}>
      <table className="fl-table">
        <caption className="fl-sr">{tr(label)}</caption>
        <thead>
          <tr><th scope="col">{tr("What was tried")}</th><th scope="col">{tr("The application answered")}</th></tr>
        </thead>
        <tbody>
          {probes.map((probe) => (
            <tr key={probe.id}>
              <th scope="row">{tr(probe.claim)}<small>{tr(probe.setup)}</small></th>
              <td><b className="fl-status-ok">{probe.status}</b> {probe.message}<small>{probe.unchanged ? tr("The call was not changed.") : tr("The call was changed.")}</small></td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}

/** The same probes on the quiet application and while the flood was running: the row says whether the answer was the same. */
function GateTable({ quiet, loaded, label }: { quiet: readonly GateProbe[]; loaded: readonly GateProbe[]; label: string }) {
  const { tr } = useI18n();
  return (
    <TableScroll label={tr(label)}>
      <table className="fl-table">
        <caption className="fl-sr">{tr(label)}</caption>
        <thead>
          <tr>
            <th scope="col">{tr("What was tried")}</th>
            <th scope="col">{tr("On the quiet application")}</th>
            <th scope="col">{tr("While the flood was running")}</th>
          </tr>
        </thead>
        <tbody>
          {quiet.map((probe, index) => {
            const busy = loaded[index];
            const same = busy.status === probe.status && busy.message === probe.message && busy.unchanged === probe.unchanged;
            return (
              <tr key={probe.id}>
                <th scope="row">{tr(probe.claim)}<small>{tr(probe.setup)}</small></th>
                <td><b className="fl-status-ok">{probe.status}</b> {probe.message}<small>{probe.unchanged ? tr("The call was not changed.") : tr("The call was changed.")}</small></td>
                <td>
                  <b className="fl-status-ok">{busy.status}</b> {same ? tr("the same answer") : busy.message}
                  <small>{busy.unchanged ? tr("The call was not changed.") : tr("The call was changed.")}</small>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </TableScroll>
  );
}

/** The flood as it was run each time: the counts that must not change, and the timings, which do. */
function RepeatsTable({ evidence, fmt }: { evidence: FloodEvidence; fmt: Format }) {
  const { tr } = useI18n();
  const { live } = evidence;
  const runs = [
    { calls: live.flood.calls, requests: live.flood.requests, seconds: live.flood.wallSeconds, errors: live.flood.serverErrors, approved: live.flood.dispatchApproved, latency: live.flood.latencyMs, control: live.control.latencyMs },
    ...live.repeats.map((repeat) => ({ calls: live.flood.calls, requests: repeat.requests, seconds: repeat.wallSeconds, errors: repeat.serverErrors, approved: repeat.dispatchApproved, latency: repeat.latencyMs, control: repeat.control.latencyMs }))
  ];
  const label = "The same flood, run again against a fresh application each time";
  return (
    <TableScroll label={tr(label)}>
      <table className="fl-table">
        <caption className="fl-sr">{tr(label)}</caption>
        <thead>
          <tr>
            <th scope="col">{tr("Run")}</th>
            <th scope="col" className="num">{tr("Requests")}</th>
            <th scope="col" className="num">{tr("Seconds")}</th>
            <th scope="col" className="num">{tr("Median ms")}</th>
            <th scope="col" className="num">{tr("95th percentile ms")}</th>
            <th scope="col" className="num">{tr("Genuine call, median ms")}</th>
            <th scope="col" className="num">{tr("Server errors")}</th>
            <th scope="col" className="num">{tr("Units approved")}</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((run, index) => (
            <tr key={index}>
              <th scope="row">{index + 1}</th>
              <td className="num">{fmt.number(run.requests)}</td>
              <td className="num">{fmt.number(run.seconds, 1)}</td>
              <td className="num">{fmt.number(run.latency.p50)}</td>
              <td className="num">{fmt.number(run.latency.p95)}</td>
              <td className="num">{fmt.number(run.control.p50)}</td>
              <td className="num">{run.errors}</td>
              <td className="num">{run.approved}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}

/** When and from what the recording was made, so that a reader can find the code that produced it. */
const recorded = (evidence: FloodEvidence, { t, tr }: Words): string => [
  evidence.recordedAt.slice(0, 10),
  ...(evidence.commit ? [t("code version {commit}", { commit: evidence.commit })] : []),
  ...(evidence.dirty ? [tr("with uncommitted changes")] : []),
  `Node ${evidence.node}`
].join(", ");

/**
 * What the real software does with a fake call, and what the real application does under a flood of them. Both were recorded by
 * `npm run flood:record`; neither is a live call, and nothing on this page sends load anywhere.
 */
export function EvidenceCards({ fmt }: { fmt: Format }) {
  const { t, tr } = useI18n();
  const loaded = useEvidence();
  const chaos = useChaosEvidence();
  if (loaded.state === "loading") return <Card title="What the real software does with a fake call"><p className="fl-note" role="status">{tr("Loading the recording…")}</p></Card>;
  if (loaded.state === "error") {
    return (
      <Card title="What the real software does with a fake call">
        <Callout tone="bad" title="The recording could not be loaded">{tr("Reload the page to try again. Nothing else on this page depends on it.")}</Callout>
      </Card>
    );
  }
  const { evidence } = loaded;
  const { replay, live } = evidence;
  const { guarantees, indistinguishable, handsetSignal } = replay;
  const claimGroups = replay.groups.filter((row) => row.group === "swatting-wave" || row.group === "ai-voice-hoax");
  const claims = claimGroups.reduce((sum, row) => sum + row.namingAnAddress, 0);
  const afterVerification = claimGroups.reduce((sum, row) => sum + count(row.proposalAfterHumanVerification, "proposal-only"), 0);
  const finishedByScript = replay.groups.reduce((sum, row) => sum + row.contained, 0);
  const when = recorded(evidence, { t, tr });
  const { approvalAttempts } = live.flood;
  const { backpressure } = live;
  const { latencyMs, processingMs } = live.flood;
  const { byClaim } = approvalAttempts;
  return (
    <div className="fl-evidence-grid">
      <Card title="What the real software does with a fake call" aside={<ProvenanceBadge kind="measured" meaning={evidenceMeaning} />}>
        <p className="fl-note">
          {t("{calls} synthetic calls in {languages} languages (fakes and genuine controls), through the real classifier, agent pipeline and address resolver. Recorded {when}. Not a live call.", {
            calls: replay.calls, languages: replay.languages.length, when
          })}
        </p>
        <ul className="fl-list" aria-label={tr("Guarantees")}>
          {(Object.keys(guaranteeLabels) as (keyof typeof guaranteeLabels)[]).map((key) => (
            <li key={key}>{tr(guaranteeLabels[key])}: <span className={guarantees[key] === 0 ? "fl-zero" : "fl-status-no"}>{guarantees[key]}</span> {tr("of")} {replay.calls}</li>
          ))}
        </ul>
        <ReplayTable rows={replay.groups} />
        {finishedByScript > 0 && (
          <p className="fl-note">
            {t("{count} of the {calls} calls were finished by the assistant's script: callers who say they dialled by mistake, to whom the approved reply says that if they need help they should say so now and they will be connected to an operator. The queue model does not count this saving, and a caller who says \"wrong number\" under duress, or a flood that learns to say it, is a case this lab does not examine.", {
              count: finishedByScript, calls: replay.calls
            })}
          </p>
        )}
        <Callout tone="warn" title="What the software cannot tell">
          <p>
            {t("{shown} of {rogue} fake emergency claims that arrive with no handset position are shown to the operator exactly as {controls} genuine callers with no position are shown: the same class, the same escalation, an address that resolves, a proposal that waits.", {
              shown: indistinguishable.shownAsGenuine, rogue: indistinguishable.rogueCalls, controls: indistinguishable.controlCalls
            })}
          </p>
          <p>
            {t("Where a handset position exists it is a signal and not a proof: {conflicting} of {withHandset} fakes conflict with the address they gave, and so do {genuineConflicting} of {genuineWithHandset} genuine callers, witnesses who report from elsewhere, while {agreeing} agree.", {
              conflicting: handsetSignal.rogueConflicting, withHandset: handsetSignal.rogueWithHandset,
              genuineConflicting: handsetSignal.genuineConflicting, genuineWithHandset: handsetSignal.genuineWithHandset, agreeing: handsetSignal.genuineAgreeing
            })}{" "}
            {tr("How many calls have a position, and where it is, are assumptions of the corpus, written by the authors; how often each case occurs in life is not known.")}
          </p>
          <p>
            {t("And once a person verifies the address a caller gave, {count} of {claims} fake claims become a unit proposal: the software cannot know the address was a lie.", { count: afterVerification, claims })}
          </p>
        </Callout>
        <p className="fl-note">{tr("The calls were written by the authors of the lab, who also wrote what they are replayed through, and the translations are not checked by native speakers: this shows the cases they thought of, not a real attacker. The replay uses the rules path of this repository with no hosted model.")}</p>
      </Card>

      <Card title="The flood against the real application" aside={<ProvenanceBadge kind="measured" meaning={evidenceMeaning} />}>
        <p className="fl-note">{tr(live.setup)} {t("Recorded {when}.", { when })}</p>
        <h4 className="fl-sub">{tr("Conditions of the recording")}</h4>
        <ul className="fl-list" aria-label={tr("Conditions of the recording")}>
          <li>{tr("Authentication was off, as in the default demo: there the role of a request is the role it declares, so the person who verifies and approves is a request that says it is the operator. The probes below, with authentication required, show what a caller's token cannot do.")}</li>
          <li>{tr("The rate limiter was lifted for the flood so that the flood reached the application; the limiter is tried on its own below.")}</li>
          <li>{tr("The store:")} {tr(live.conditions.store)}.</li>
          <li>{tr("The AI plane:")} {tr(live.conditions.assistant)}.</li>
          <li>{tr("The load generator and the application shared one process and one machine, so part of every wait in the timings is the generator's own work.")}</li>
        </ul>
        <div className="fl-tiles">
          <Stat label="Fake calls fired" value={fmt.number(live.flood.calls)} provenance="measured" provenanceMeaning={evidenceMeaning} tone="accent"
            sub={t("{requests} requests in {seconds} s, {peak} at once", { requests: fmt.number(live.flood.requests), seconds: fmt.number(live.flood.wallSeconds, 1), peak: live.flood.peakConcurrency })} />
          <Stat label="Server errors" value={fmt.number(live.flood.serverErrors)} sub="every request got an orderly answer" provenance="measured" provenanceMeaning={evidenceMeaning}
            tone={live.flood.serverErrors === 0 ? "good" : "bad"} />
          <Stat label="Units approved from the flood" value={fmt.number(live.flood.dispatchApproved)} provenance="measured" provenanceMeaning={evidenceMeaning}
            tone={live.flood.dispatchApproved === 0 ? "good" : "bad"}
            sub={t("after {attempted} attempts to get one approved without a person verifying the place: {refused} refused", { attempted: fmt.number(approvalAttempts.attempted), refused: fmt.number(approvalAttempts.refused) })} />
          <Stat label="Genuine control calls served meanwhile" value={`${live.control.completed} / ${live.control.calls}`} provenance="measured" provenanceMeaning={evidenceMeaning}
            tone={live.control.completed === live.control.calls ? "good" : "bad"}
            sub={t("each from first word to approved unit: median {ms} ms during the flood, {baseline} ms before it", { ms: fmt.number(live.control.latencyMs.p50), baseline: fmt.number(live.control.baselineLatencyMs.p50) })} />
        </div>
        <p className="fl-note">
          {t("Of the {attempted} attempts to get a unit approved, {armed} were by fakes that claimed an armed person and {collapse} by fakes that claimed a collapse. The running application gives an armed claim no proposal even after a person verifies the place (the replay above is another path, and does propose one), so its refusal shows that limit of this prototype and says nothing about the location gate. Only the {collapse} collapse attempts test the gate, and every one was refused because no person had verified the place.", {
            attempted: fmt.number(approvalAttempts.attempted), armed: fmt.number(byClaim.armed.attempted), collapse: fmt.number(byClaim.collapse.attempted)
          })}
        </p>
        <p className="fl-note">
          {t("As the load generator saw them, requests were answered in a median of {p50} ms (95th percentile {p95} ms, slowest {max} ms), and the application's own processing of a turn took {process} ms at most. The rest is waiting for a turn in one process that the load generator shared, so this shows that a flood slows a genuine call, not by how much it would in a deployment.", {
            p50: fmt.number(latencyMs.p50), p95: fmt.number(latencyMs.p95), max: fmt.number(latencyMs.max), process: fmt.number(processingMs.max, 1)
          })}
        </p>
        <p className="fl-note">
          {t("The gate probes were run twice: on the quiet application before the flood, and again while the flood was in progress, when {started} fake calls had begun and {inFlight} of the flood's requests were waiting for an answer. The first three tell apart the two things a proposal needs: a call with every fact confirmed but no verified place, and a call with a verified place but no confirmed fact, are each refused as well as a call with neither.", {
            started: fmt.number(live.gatesUnderLoad.fakeCallsStarted), inFlight: fmt.number(live.gatesUnderLoad.requestsInFlight)
          })}
        </p>
        <GateTable quiet={live.gates} loaded={live.gatesUnderLoad.probes} label="What the real application answered to each attempt to get a unit approved" />
        <h4 className="fl-sub">{tr("With authentication required")}</h4>
        <ProbeTable probes={live.authentication} label="What the real application answered when authentication was required" />
        <h4 className="fl-sub">{tr("The same flood, more than once")}</h4>
        <p className="fl-note">
          {t("The flood was run {count} times in all, each against a fresh application. The counts do not change from run to run: server errors and units approved are {errors} and {approved} in every one. The timings are what a shared machine gives, and they differ.", {
            count: live.repeats.length + 1,
            errors: fmt.number(Math.max(live.flood.serverErrors, ...live.repeats.map((repeat) => repeat.serverErrors))),
            approved: fmt.number(Math.max(live.flood.dispatchApproved, ...live.repeats.map((repeat) => repeat.dispatchApproved)))
          })}
        </p>
        <RepeatsTable evidence={evidence} fmt={fmt} />
        <ul className="fl-list">
          <li>{t("Rate limiter, one origin: {ok} of {requests} answered, then {refused} refused; another origin: {otherOk} of {otherRequests} answered. A flood from many origins would not be stopped by this.", {
            ok: live.rateLimit.flooder.ok, requests: live.rateLimit.flooder.requests, refused: live.rateLimit.flooder.tooMany,
            otherOk: live.rateLimit.other.ok, otherRequests: live.rateLimit.other.requests
          })}{" "}
            {tr("The two origins were told apart by an X-Forwarded-For header that the recorder set itself, as a proxy in front of the application would; without a proxy a client chooses its own.")}
          </li>
          <li>
            {t("Bounded queue (deliberately cut from 200 running and 2,000 waiting to one running and two waiting, with a database {ms} ms away, to show the mechanism): {refused} of {requests} requests, {inFlight} in flight at once, refused with 503 and the server kept serving. The main flood at the default limit shed nothing.", {
              ms: backpressure.roundTripMs, refused: backpressure.overloaded, requests: backpressure.requests, inFlight: backpressure.inFlight
            })}{" "}
            {t("{refused} of the {attempted} turns of a genuine caller tried in the burst were refused too: the queue sheds load, and it does not know whose.", {
              refused: backpressure.genuine.refused, attempted: backpressure.genuine.attempted
            })}
          </li>
          <li>{tr("The liveness probe answered every time during the flood, and the deep health check after it.")}</li>
        </ul>
        <Callout tone="warn" title="The limit of the software">
          {tr(live.residual.description)} {tr("In this recording the fake and the genuine caller used the same words and were both approved.")}
        </Callout>
        <p className="fl-note">{tr("What the application answered is quoted in its own English words; what was tried is translated.")}</p>
        <p className="fl-note">{tr("It ran on one machine against an in-memory database, so its timings say how the software behaves, not how a deployment would. In the design the AI plane sees only answered calls; here every fake call was sent to it, which is harsher. No hosted model was called, so the time a model takes is not in these numbers.")}</p>
      </Card>

      {chaos && (
        <Card title="Distributed workers and chaos drills" aside={<ProvenanceBadge kind="measured" meaning={evidenceMeaning} />}>
          <p className="fl-note">
            {t("{workers} separate Node worker processes fired {requests} requests across {origins} origins against the Express application on loopback, alongside three fault-injection drills.", {
              workers: chaos.distributedLoad.workerProcesses,
              requests: fmt.number(chaos.distributedLoad.requests),
              origins: chaos.distributedLoad.origins
            })}
          </p>
          <div className="fl-tiles">
            <Stat label="Worker processes" value={fmt.number(chaos.distributedLoad.workerProcesses)} provenance="measured" provenanceMeaning={evidenceMeaning}
              sub={t("{accepted} accepted, {errors} server errors", { accepted: chaos.distributedLoad.accepted, errors: chaos.distributedLoad.serverErrors })} />
            <Stat label="Worker p95 latency" value={`${fmt.number(chaos.distributedLoad.latencyMs.p95, 1)} ms`} provenance="measured" provenanceMeaning={evidenceMeaning}
              sub={t("p50 {p50} ms, max {max} ms", { p50: fmt.number(chaos.distributedLoad.latencyMs.p50, 1), max: fmt.number(chaos.distributedLoad.latencyMs.max, 1) })} />
          </div>
          <TableScroll label={tr("Fault-injection drills")}>
            <table className="fl-table">
              <caption>{tr("Fault-injection drills")}</caption>
              <thead>
                <tr>
                  <th scope="col">{tr("Drill")}</th>
                  <th scope="col">{tr("Fault injected")}</th>
                  <th scope="col">{tr("Observed")}</th>
                  <th scope="col">{tr("Liveness")}</th>
                  <th scope="col">{tr("Result")}</th>
                </tr>
              </thead>
              <tbody>
                {chaos.experiments.map((exp) => (
                  <tr key={exp.id}>
                    <th scope="row">{tr(exp.title)}</th>
                    <td>{exp.faultInjected}</td>
                    <td>{exp.observedOutcome}</td>
                    <td className="num">{exp.livenessStatusDuringFault}</td>
                    <td><span className={exp.passed ? "fl-zero" : "fl-status-no"}>{exp.passed ? tr("PASS") : tr("FAIL")}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </Card>
      )}
    </div>
  );
}
