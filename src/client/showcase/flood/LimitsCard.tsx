import { archetypeProfiles, defaultGenuine, describeAssumptions } from "../../../shared/ministry/flood/profiles";
import { archetypeIds } from "../../../shared/ministry/flood/types";
import type { StudySettings } from "../../../shared/ministry/flood/study";
import { useI18n } from "../../i18n";
import { Callout, Card, ProvenanceBadge, SourceList } from "../core";
import { sources } from "../../../shared/ministry/core/baseline";
import { TableScroll } from "./TableScroll";

export const weaknesses = [
  "The size of every flood is illustrative. Nobody has published how large a real flood in Finland would be: the lab is a stress test of an unreinforced network, not a forecast.",
  "Everything a rogue caller does, and every operator time, is assumed from the pattern of a documented case, not measured on a real attack. An attacker who adapts to a defence is not modelled.",
  "No flood against Finland's 112 has been published. The archetypes rest on documented cases abroad and on the general description of such attacks; the silent and tarpit calls in particular rest on a general description, and their numbers are invented.",
  "That most fake calls cannot be placed on a map is an assumption, not a finding: nothing published says how many fakes arrive without a position. Change the share and the answer changes.",
  "The detector works on an invented signature. Real traffic is skewed (one large carrier is one large bucket), and a carrier outage, where many genuine callers dial again at once, would look like a campaign. A pilot has to give every bucket its own baseline.",
  "The overload trigger is a service-level rule with a volume condition on a roster that changes by the hour: an ordinary day does not trip it. How a real duty manager decides is not published, so the level at which staff are called in, and the volume that counts as a surge, are assumptions.",
  "Callers wait 75 seconds on average and dial again up to three times; nobody has published either. After the last try the lab counts the caller as not reached by telephone, though in life that person might text or ask a neighbour.",
  "A genuine caller's position is known or not at random. In life the caller in a cellar, a forest or a foreign network is both harder to find and more likely to be in danger, so the lanes that delay the callers who cannot be found are worse than they look here.",
  "The roster is a normal day's. Real centres reinforce for known peaks and have surge procedures this model does not know, and operators tire, supervisors are busy elsewhere and carriers take as long as they take.",
  "The network is the surge twin's: catchment shares are illustrative, every genuine call has the same handling time, and the overflow between centres follows the twin's rule.",
  "A lane or a block takes effect for the calls that arrive after it is approved: calls already waiting stay where they are. Staff called in stay until the next whole-hour roster change after their time is up.",
  "The located-first lane is assumed to know a call's position the moment the call arrives. In life the network's positioning request takes up to ten seconds, and a HarmonyOS phone sends its position once, at about twenty, so a lane would decide a little later.",
  "The model has no limit on how many calls the line can hold: every call waits for as long as its caller does. A real network has a limit, beyond which a caller hears a busy tone.",
  "A carrier's block assumes that the carriers may, and can, remove most of an origin's calls at the Agency's request. Whether they may do so for an origin that also carries emergency calls is not examined here.",
  "The AI plane is assumed to work. A flood aimed at it, or a model that is fooled by a hoax, belongs to the AI assurance gate and to the safety replay, not to the queue model.",
  "The safety replay uses fake calls written by the people who wrote what they are replayed through. The live test ran on one machine against an in-memory database, with authentication off and the rate limiter lifted for the flood, and called no hosted model. Both show how the software behaves, not how a deployment would."
] as const;

export const pilotQuestions = [
  "What share of genuine calls arrives without a usable position, by network and by device?",
  "How long does an operator really spend on a silent call, a looped recording or a doubtful emergency, with and without a flag, and how often do they trust a wrong one?",
  "How long do genuine callers wait before they hang up, and how many dial again?",
  "How fast can a duty manager, a supervisor and the carriers act, and who is reachable at three in the morning?",
  "How skewed is real traffic by carrier and number range, and how often would a carrier outage look like a campaign?",
  "How many of the genuine callers a lane would catch are the ones who cannot be found, and what happens to them?"
] as const;

const percent = (share: number): string => `${Math.round(share * 1_000) / 10} %`;

/**
 * Why the position of a caller is the hard part: what is published about it, and the shares the lab assumes for each kind of
 * caller, which are the numbers the answer leans on and the first thing a pilot would measure.
 */
function LocationCard() {
  const { tr } = useI18n();
  const rows = [
    { id: "genuine", label: "Genuine callers", position: defaultGenuine.position },
    ...archetypeIds.map((id) => ({ id, label: archetypeProfiles[id].label, position: archetypeProfiles[id].position }))
  ];
  return (
    <Card title="Why location is the hard part" aside={<ProvenanceBadge kind="unmeasured" />}>
      <ul className="fl-list">
        <li>
          <ProvenanceBadge kind="published" />{" "}
          {tr("A phone sold in Europe since March 2022 sends its position by itself when it calls an emergency number (AML), and the centre can ask the home network of a subscription for a position in under ten seconds. The page lists limits: a flat or a floor of a building cannot be located precisely, and in Finland the AML position of a foreign subscription arrives only from Android phones.")}
        </li>
        <li>{tr("A fake call from a computer, a spoofed number or a phone that sends nothing has no position to read, and a position that is read can be false.")}</li>
        <li>{tr("A genuine caller can be without one too: in a cellar, a forest or a foreign network. A lane that delays the calls with no position delays them.")}</li>
        <li>{tr("So a missing position cannot tell a fake from a genuine call, and a position that exists is a signal and not a proof: a witness reports from elsewhere. The defences use what a call carries about its origin, how it behaves, and a person who decides.")}</li>
      </ul>
      <SourceList sources={[sources.callerLocation]} />
      <TableScroll label={tr("How the lab assumes each kind of caller can be placed on a map")}>
        <table className="fl-table">
          <caption>{tr("How the lab assumes each kind of caller can be placed on a map")}</caption>
          <thead>
            <tr>
              <th scope="col">{tr("Caller")}</th>
              <th scope="col" className="num">{tr("Handset position")}</th>
              <th scope="col" className="num">{tr("Network position only")}</th>
              <th scope="col" className="num">{tr("No usable position")}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <th scope="row">{tr(row.label)}</th>
                <td className="num">{percent(row.position.handset)}</td>
                <td className="num">{percent(row.position.network)}</td>
                <td className="num"><b>{percent(row.position.none)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>
      <p className="fl-note">{tr("These shares are assumptions, not findings: nothing published says how many fake calls, or how many genuine ones, arrive without a position. The controls for the share of fake and of genuine calls with no usable position change them, and the ranking of the unknowns says how much they matter.")}</p>
    </Card>
  );
}

/** The honest part: where the model is weak, what the pilot must measure first, and every assumption with the reason for it. */
export function LimitsCard({ settings }: { settings: StudySettings }) {
  const { t, tr } = useI18n();
  const rows = describeAssumptions(settings.profiles.genuine, settings.profiles.archetypes, settings.profiles.operations);
  const groups = ["Genuine callers", "Rogue callers", "People and procedures"] as const;
  return (
    <div className="fl-stack">
      <LocationCard />
      <Callout tone="warn" title="Where this model is weak">
        <ul className="fl-list">
          {weaknesses.map((weakness) => <li key={weakness}>{tr(weakness)}</li>)}
        </ul>
      </Callout>
      <Card title="What a pilot must measure first" aside={<ProvenanceBadge kind="unmeasured" />}>
        <ul className="fl-list">
          {pilotQuestions.map((question) => <li key={question}>{tr(question)}</li>)}
        </ul>
        <p className="fl-note">{tr("The ranking above says which of these moves the answer most.")}</p>
      </Card>
      <Card title="Every assumption, with its reason">
        <details className="fl-details">
          <summary>{t("Show the {count} assumptions", { count: rows.length })}</summary>
          <p className="fl-note">{tr("The table is in English in every language: it is the model's own record, and the same words are in the documentation. A control marks the values you can change here; the rest are values in the code that a pilot would replace.")}</p>
          {groups.map((group) => (
            <TableScroll key={group} label={tr(group)}>
              <table className="fl-table">
                <caption>{tr(group)}</caption>
                <thead>
                  <tr>
                    <th scope="col">{tr("Assumption")}</th>
                    <th scope="col">{tr("Value")}</th>
                    <th scope="col">{tr("Status")}</th>
                    <th scope="col">{tr("Set by")}</th>
                    <th scope="col">{tr("Why")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.filter((row) => row.group === group).map((row) => (
                    <tr key={`${row.group}-${row.label}`}>
                      <th scope="row">{row.label}</th>
                      <td>{row.value}</td>
                      <td><ProvenanceBadge kind={row.note.status === "published" ? "published" : "unmeasured"} /></td>
                      <td>{row.slider ? tr("A control") : tr("The code")}</td>
                      <td>{row.note.why}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableScroll>
          ))}
        </details>
      </Card>
      <Card title="Sources">
        <SourceList sources={[sources.cisaTdos, sources.arizonaAutodial2016, sources.callerLocation, sources.statistics2025, sources.swattingSurvey2026]} />
      </Card>
    </div>
  );
}
