import type { Study } from "../../../shared/ministry/flood/study";
import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge, Stat } from "../core";
import type { Format } from "../capacity/format";

interface CostCardProps {
  study: Study;
  selected: number;
  fmt: Format;
}

/** What the chosen rung cost: operator time, the callers it held back or cut off, and what the software cannot judge. */
export function CostCard({ study, selected, fmt }: CostCardProps) {
  const { t, tr } = useI18n();
  const today = study.rungs[0];
  const chosen = study.rungs[selected];
  const before = selected > 0 ? study.rungs[selected - 1] : null;
  const worse = chosen.unlocatable.notReached.mean > today.unlocatable.notReached.mean + 0.005;
  const held = chosen.inSlowLane.persons.mean >= 0.5;
  const cut = chosen.throttled.persons.mean >= 0.5;
  const { defences } = chosen.rung;
  const released = chosen.releasedWrongly.mean;
  /** The same figure on the rung before this one, so that what this rung adds to the price is not hidden behind the first rung. */
  const rungBefore = (text: string | null): string => (before && text ? ` · ${text}` : "");
  const heldNote = held
    ? t("{share} of them never reached a person", { share: fmt.share(chosen.inSlowLane.notReached.mean, 0) })
    : tr("none held: this rung has no lane, or the flood carried too few signatures");
  const cutNote = cut
    ? t("{share} of them never reached a person", { share: fmt.share(chosen.throttled.notReached.mean, 0) })
    : tr("none cut off: this rung has no block, or no genuine caller shared the blocked origin");
  return (
    <Card title="What it cost, and who it hurt" aside={<ProvenanceBadge kind="modelled" />}>
      <div className="fl-tiles">
        <Stat
          label="Operator time spent on fake calls" value={fmt.share(chosen.rogueShare.mean, 0)} provenance="modelled"
          tone={chosen.rogueShare.mean > 0.25 ? "bad" : chosen.rogueShare.mean > 0.1 ? "warn" : "good"}
          sub={`${t("with no extra defence {share}", { share: fmt.share(today.rogueShare.mean, 0) })} · ${tr("of all operator time in the day")}`}
        />
        <Stat
          label="Genuine callers who cannot be located and never got through" value={fmt.share(chosen.unlocatable.notReached.mean, 0)} provenance="modelled"
          tone={worse ? "bad" : "plain"}
          sub={`${t("with no extra defence {share}", { share: fmt.share(today.unlocatable.notReached.mean, 0) })}${rungBefore(before && t("the rung before: {share}", { share: fmt.share(before.unlocatable.notReached.mean, 0) }))} · ${t("{count} such callers in the window", { count: fmt.number(chosen.unlocatable.persons.mean) })}`}
        />
        <Stat
          label="Genuine callers held in a slow lane" value={fmt.number(chosen.inSlowLane.persons.mean)} provenance="modelled"
          tone={chosen.inSlowLane.notReached.mean > 0.2 && held ? "bad" : "plain"}
          sub={`${heldNote}${rungBefore(before && t("the rung before: {count}", { count: fmt.number(before.inSlowLane.persons.mean) }))}`}
        />
        <Stat
          label="Genuine callers cut off by a carrier's block" value={fmt.number(chosen.throttled.persons.mean)} provenance="modelled"
          tone={chosen.throttled.notReached.mean > 0.2 && cut ? "bad" : "plain"}
          sub={cutNote}
        />
        <Stat
          label="Most calls the AI plane served at once" value={chosen.peakAssistedSessions.mean > 0 ? fmt.number(chosen.peakAssistedSessions.mean) : "–"} provenance="modelled"
          tone="accent"
          sub={chosen.peakAssistedSessions.mean > 0
            ? t("from {count} calls dialled in the day: the seats on duty limit the AI plane, not the size of the flood", { count: fmt.number(chosen.callsDialled.mean) })
            : tr("this rung has no assistant")}
        />
        <Stat
          label="Calls only a person can judge" value={fmt.number(chosen.humanJudgementCalls.mean)} provenance="modelled"
          tone={chosen.humanJudgementCalls.mean > 0 ? "warn" : "plain"}
          sub="answered fake calls that name an address and have no handset position to compare it with: nothing in the software can tell them from a real one"
        />
        <Stat
          label="Modelled false dispatches" value={fmt.number(chosen.falseDispatches.mean, 1)} provenance="modelled"
          tone={chosen.falseDispatches.mean >= 0.5 ? "bad" : "plain"}
          sub={t("placeholder {rate} of unlocated hoaxes believed under flood fatigue: not measured in life", {
            rate: `${Math.round(study.settings.profiles.operations.falseDispatchRate * 1000) / 10} %`
          })}
        />
        <Stat
          label="Genuine silent callers released by mistake"
          value={!study.settings.aiPlaneUp || !defences.assist ? "–" : released >= 0.005 ? fmt.number(released, 2) : tr("none")} provenance="modelled"
          tone="plain"
          sub={!study.settings.aiPlaneUp || !defences.assist
            ? tr("this rung has no assistant, so no call is flagged and none is released")
            : released >= 0.005
              ? tr("per day: the price of a flag, when an operator trusts it on a caller who could not speak")
              : tr("in these days. A release needs a genuine caller who cannot speak, who shares the campaign's origin and whose call is flagged, and an operator who trusts the flag: rare by assumption, and not shown to be impossible")}
        />
      </div>
      <p className="fl-note">
        {tr("These are per simulated day, over the whole day except where a window is stated. A defence is only as good as what it costs the callers it catches: compare the rungs, not only the headline.")}
      </p>
    </Card>
  );
}
