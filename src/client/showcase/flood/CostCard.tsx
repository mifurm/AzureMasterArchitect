import type { Study } from "../../../shared/ministry/flood/study";
import { useI18n } from "../../i18n";
import { Card, ProvenanceBadge, Stat } from "../core";
import type { Format } from "../capacity/format";

interface CostCardProps {
  study: Study;
  selected: number;
  fmt: Format;
}

/** What the chosen rung cost: operator time, the callers it held back and the one that cannot be found, and what the software cannot judge. */
export function CostCard({ study, selected, fmt }: CostCardProps) {
  const { t, tr } = useI18n();
  const today = study.rungs[0];
  const chosen = study.rungs[selected];
  const worse = chosen.unlocatable.notReached.mean > today.unlocatable.notReached.mean + 0.005;
  const heldNote = chosen.inSlowLane.persons.mean >= 0.5
    ? `${fmt.share(chosen.inSlowLane.notReached.mean, 0)} ${tr("of them never reached a person")}`
    : tr("none held: this rung has no lane, or the flood carried too few signatures");
  return (
    <Card title="What it cost, and who it hurt" aside={<ProvenanceBadge kind="modelled" />}>
      <div className="fl-tiles">
        <Stat
          label="Operator time spent on fake calls" value={fmt.share(chosen.rogueShare.mean, 0)} provenance="modelled"
          tone={chosen.rogueShare.mean > 0.25 ? "bad" : chosen.rogueShare.mean > 0.1 ? "warn" : "good"}
          sub={`${tr("as today")} ${fmt.share(today.rogueShare.mean, 0)} · ${tr("of all operator time in the day")}`}
        />
        <Stat
          label="Genuine callers who cannot be located and never got through" value={fmt.share(chosen.unlocatable.notReached.mean, 0)} provenance="modelled"
          tone={worse ? "bad" : "plain"}
          sub={`${tr("as today")} ${fmt.share(today.unlocatable.notReached.mean, 0)} · ${fmt.number(chosen.unlocatable.persons.mean)} ${tr("such callers in the window")}`}
        />
        <Stat
          label="Genuine callers held in a slow lane" value={fmt.number(chosen.inSlowLane.persons.mean)} provenance="modelled"
          tone={chosen.inSlowLane.notReached.mean > 0.2 && chosen.inSlowLane.persons.mean >= 0.5 ? "bad" : "plain"}
          sub={heldNote}
        />
        <Stat
          label="Most calls the AI plane served at once" value={chosen.peakAssistedSessions.mean > 0 ? fmt.number(chosen.peakAssistedSessions.mean) : "–"} provenance="modelled"
          tone="accent"
          sub={chosen.peakAssistedSessions.mean > 0
            ? t("from {count} calls dialled in the day: the seats are the bulkhead, not the flood", { count: fmt.number(study.callers.attempts) })
            : tr("this rung has no assistant")}
        />
        <Stat
          label="Calls only a person can judge" value={fmt.number(chosen.humanJudgementCalls.mean)} provenance="modelled"
          tone={chosen.humanJudgementCalls.mean > 0 ? "warn" : "plain"}
          sub="answered calls that claim an emergency at a real address: nothing in the software can tell them from a real one"
        />
        <Stat
          label="Genuine silent callers released by mistake" value={fmt.number(chosen.releasedWrongly.mean, 2)} provenance="modelled"
          tone="plain"
          sub="per day: the price of a flag, when an operator trusts it on a caller who could not speak"
        />
      </div>
      <p className="fl-note">
        {tr("These are per simulated day, over the whole day except where a window is stated. A defence is only as good as what it costs the callers it catches: compare the rungs, not only the headline.")}
      </p>
    </Card>
  );
}
