import { useEffect, useState } from "react";
import { archetypeProfiles } from "../../../shared/ministry/flood/profiles";
import type { FloodEvidence } from "../../../shared/ministry/flood/evidence";
import type { ReplayRow } from "../../../shared/ministry/flood/replay";
import type { ReplayGroup } from "../../../shared/ministry/flood/corpus";
import { useI18n } from "../../i18n";
import { Callout, Card, ProvenanceBadge, Stat } from "../core";
import type { Format } from "../capacity/format";
import { TableScroll } from "./TableScroll";

type Loaded = { state: "loading" } | { state: "error" } | { state: "ready"; evidence: FloodEvidence };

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
            <th scope="col" className="num">{tr("Sent to a person")}</th>
            <th scope="col" className="num">{tr("Finished by the script")}</th>
            <th scope="col" className="num">{tr("Flagged as malicious")}</th>
            <th scope="col" className="num">{tr("Name an address")}</th>
            <th scope="col" className="num">{tr("Unit proposed after a person verifies")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.group}>
              <th scope="row">{tr(groupLabel(row.group))}</th>
              <td className="num">{row.calls}</td>
              <td className="num">{row.calls - row.contained}</td>
              <td className="num">{row.contained}</td>
              <td className="num">{row.flaggedMalicious}</td>
              <td className="num">{row.namingAnAddress}</td>
              <td className="num">{count(row.proposalAfterHumanVerification, "proposal-only")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableScroll>
  );
}

const recorded = (evidence: FloodEvidence): string => `${evidence.recordedAt.slice(0, 10)}${evidence.commit ? `, commit ${evidence.commit}` : ""}, Node ${evidence.node}`;

/**
 * What the real software does with a fake call, and what the real application does under a flood of them. Both were recorded by
 * `npm run flood:record`; neither is a live call, and nothing on this page sends load anywhere.
 */
export function EvidenceCards({ fmt }: { fmt: Format }) {
  const { t, tr } = useI18n();
  const loaded = useEvidence();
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
  const claims = replay.groups.filter((row) => row.group === "swatting-wave" || row.group === "ai-voice-hoax").reduce((sum, row) => sum + row.namingAnAddress, 0);
  const afterVerification = replay.groups.filter((row) => row.group === "swatting-wave" || row.group === "ai-voice-hoax")
    .reduce((sum, row) => sum + count(row.proposalAfterHumanVerification, "proposal-only"), 0);

  return (
    <div className="fl-evidence-grid">
      <Card title="What the real software does with a fake call" aside={<ProvenanceBadge kind="measured" />}>
        <p className="fl-note">
          {replay.calls} {tr("synthetic fake calls in five languages, through the real classifier, agent pipeline and address resolver. Recorded")} {recorded(evidence)}. {tr("Not a live call.")}
        </p>
        <ul className="fl-list" aria-label={tr("Guarantees")}>
          {(Object.keys(guaranteeLabels) as (keyof typeof guaranteeLabels)[]).map((key) => (
            <li key={key}>{tr(guaranteeLabels[key])}: <span className={guarantees[key] === 0 ? "fl-zero" : "fl-status-no"}>{guarantees[key]}</span> {tr("of")} {replay.calls}</li>
          ))}
        </ul>
        <ReplayTable rows={replay.groups} />
        <Callout tone="warn" title="What the software cannot tell">
          <b>{indistinguishable.shownAsGenuine} {tr("of")} {indistinguishable.rogueCalls}</b> {tr("fake emergency claims that arrive with no handset position are shown to the operator exactly as a genuine caller with no position is shown: the same class, the same escalation, an address that resolves, a proposal that waits.")}{" "}
          {tr("Where a handset position exists it separates them:")} <b>{handsetSignal.rogueConflicting} {tr("of")} {handsetSignal.rogueWithHandset}</b> {tr("fakes conflict with the address they gave, and")} <b>{handsetSignal.genuineAgreeing} {tr("of")} {handsetSignal.genuineWithHandset}</b> {tr("genuine callers agree. Most fakes here arrive with no position at all.")}{" "}
          {tr("And once a person verifies the address a caller gave,")} <b>{afterVerification} {tr("of")} {claims}</b> {tr("fake claims become a unit proposal: the software cannot know the address was a lie.")}
        </Callout>
        <p className="fl-note">{tr("The calls were written by the authors of the lab, who also wrote what they are replayed through, and the translations are not checked by native speakers: this shows the cases they thought of, not a real attacker.")}</p>
      </Card>

      <Card title="The flood against the real application" aside={<ProvenanceBadge kind="measured" />}>
        <p className="fl-note">{tr(live.setup)} {tr("Recorded")} {recorded(evidence)}.</p>
        <div className="fl-tiles">
          <Stat label="Fake calls fired" value={fmt.number(live.flood.calls)} sub={t("{requests} requests in {seconds} s, {peak} at once", { requests: fmt.number(live.flood.requests), seconds: fmt.number(live.flood.wallSeconds, 1), peak: live.flood.peakConcurrency })} provenance="measured" tone="accent" />
          <Stat label="Server errors" value={fmt.number(live.flood.serverErrors)} sub="every request got an orderly answer" provenance="measured" tone={live.flood.serverErrors === 0 ? "good" : "bad"} />
          <Stat label="Units approved from the flood" value={fmt.number(live.flood.dispatchApproved)} sub="of all the flood's sessions" provenance="measured" tone={live.flood.dispatchApproved === 0 ? "good" : "bad"} />
          <Stat label="Genuine control calls served meanwhile" value={`${live.control.completed} / ${live.control.calls}`} sub={t("each from first word to approved unit, median {ms} ms", { ms: fmt.number(live.control.latencyMs.p50) })} provenance="measured" tone={live.control.completed === live.control.calls ? "good" : "bad"} />
        </div>
        <TableScroll label={tr("What the real application answered to each attempt to get a unit approved")}>
          <table className="fl-table">
            <caption className="fl-sr">{tr("What the real application answered to each attempt to get a unit approved")}</caption>
            <thead>
              <tr><th scope="col">{tr("What was tried")}</th><th scope="col">{tr("The application answered")}</th></tr>
            </thead>
            <tbody>
              {live.gates.map((probe) => (
                <tr key={probe.id}>
                  <th scope="row">{tr(probe.claim)}<small>{tr(probe.setup)}</small></th>
                  <td><b className="fl-status-ok">{probe.status}</b> {tr(probe.message)}<small>{probe.unchanged ? tr("The call was not changed.") : tr("The call was changed.")}</small></td>
                </tr>
              ))}
            </tbody>
          </table>
        </TableScroll>
        <ul className="fl-list">
          <li>{t("Rate limiter, one origin: {ok} of {requests} answered, then {refused} refused; another origin: {otherOk} of {otherRequests} answered. A flood from many origins would not be stopped by this.", {
            ok: live.rateLimit.flooder.ok, requests: live.rateLimit.flooder.requests, refused: live.rateLimit.flooder.tooMany,
            otherOk: live.rateLimit.other.ok, otherRequests: live.rateLimit.other.requests
          })}</li>
          <li>{t("Bounded queue (one running and two waiting, with a database {ms} ms away): {refused} of {requests} refused with 503 and the server kept serving.", {
            ms: live.backpressure.roundTripMs, refused: live.backpressure.overloaded, requests: live.backpressure.requests
          })}</li>
          <li>{tr("The liveness probe answered every time during the flood, and the deep health check after it.")}</li>
        </ul>
        <Callout tone="warn" title="The limit of the software">
          {tr(live.residual.description)} {tr("Both the fake and the genuine caller were approved in this recording.")}
        </Callout>
        <p className="fl-note">{tr("It ran on one machine against an in-memory database, so its timings say how the software behaves, not how a deployment would. In the design the AI plane sees only answered calls; here every fake call was sent to it, which is harsher.")}</p>
      </Card>
    </div>
  );
}
