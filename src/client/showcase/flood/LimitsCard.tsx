import { describeAssumptions } from "../../../shared/ministry/flood/profiles";
import type { StudySettings } from "../../../shared/ministry/flood/study";
import { useI18n } from "../../i18n";
import { Callout, Card, ProvenanceBadge, SourceList } from "../core";
import { sources } from "../../../shared/ministry/core/baseline";
import { TableScroll } from "./TableScroll";

export const weaknesses = [
  "The size of every flood is illustrative. Nobody has published how large a real flood in Finland would be, and the lab is a stress test of an unreinforced network, not a forecast.",
  "Everything a rogue caller does, and every operator time, is assumed from the pattern of a documented case. None of it was measured on a real attack, and an attacker who adapts to a defence is not modelled.",
  "The detector works on an invented signature. Real signatures are skewed (one large carrier is one large bucket), and a carrier outage, where many genuine callers dial again at once, would look like a campaign. A pilot has to give every bucket its own baseline.",
  "Callers wait 75 seconds on average and dial again up to three times; nobody has published either. After the last try the lab counts the caller as not reached by telephone, though in life that person might text or ask a neighbour.",
  "A genuine caller's position is known or not at random. In life the caller in a cellar, a forest or a foreign network is both harder to find and more likely to be in danger.",
  "The roster is a normal day's. Real centres reinforce for known peaks and have surge procedures this model does not know, and operators tire, supervisors are busy elsewhere and carriers take as long as they take.",
  "The network is the surge twin's: catchment shares are illustrative and every genuine call has the same handling time.",
  "The AI plane is assumed to work. A flood aimed at it, or a model that is fooled by a hoax, is the subject of the AI assurance gate and of the safety replay, not of the queue model.",
  "The safety replay uses fake calls written by the people who wrote what they run through; the live test ran on one machine against an in-memory database. Both show how the software behaves, not how a deployment would."
] as const;

export const pilotQuestions = [
  "What share of genuine calls arrives without a usable position, by network and by device?",
  "How long does an operator really spend on a silent call, a looped recording or a doubtful emergency, with and without a flag, and how often do they trust a wrong one?",
  "How long do genuine callers wait before they hang up, and how many dial again?",
  "How fast can a duty manager, a supervisor and the carriers act, and who is reachable at three in the morning?",
  "How skewed is real traffic by carrier and number range, and how often would a carrier outage look like a campaign?",
  "How many of the genuine callers a lane would catch are the ones who cannot be found, and what happens to them?"
] as const;

/** The honest part: where the model is weak, what the pilot must measure first, and every assumption with the reason for it. */
export function LimitsCard({ settings }: { settings: StudySettings }) {
  const { t, tr } = useI18n();
  const rows = describeAssumptions(settings.profiles.genuine, settings.profiles.archetypes, settings.profiles.operations);
  const groups = ["Genuine callers", "Rogue callers", "People and procedures"] as const;
  return (
    <div className="fl-stack">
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
          {groups.map((group) => (
            <TableScroll key={group} label={tr(group)}>
              <table className="fl-table">
                <caption>{tr(group)}</caption>
                <thead>
                  <tr><th scope="col">{tr("Assumption")}</th><th scope="col">{tr("Value")}</th><th scope="col">{tr("Status")}</th><th scope="col">{tr("Why")}</th></tr>
                </thead>
                <tbody>
                  {rows.filter((row) => row.group === group).map((row) => (
                    <tr key={`${row.group}-${row.label}`}>
                      <th scope="row">{tr(row.label)}</th>
                      <td>{row.value}</td>
                      <td>{row.note.status === "published" ? <ProvenanceBadge kind="published" /> : <ProvenanceBadge kind="modelled" />}</td>
                      <td>{tr(row.note.why)}</td>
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
