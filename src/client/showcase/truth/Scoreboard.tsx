import { useI18n } from "../../i18n";
import { Callout, Stat } from "../core";
import type { CallEvaluation } from "./model";

/** Entities, wrong, flagged, caught by the operator and silent errors for the call on screen. */
export function Scoreboard({ totals, readBacks, caught }: { totals: CallEvaluation["totals"]; readBacks: number; caught: number }) {
  const { tr } = useI18n();
  return (
    <section aria-label={tr("Scoreboard")} className="truth-score">
      <div className="truth-tiles">
        <Stat label="Entities said" value={totals.entities} provenance="measured" sub="incident, address, phone, age" />
        <Stat label="Wrong" value={totals.wrong} tone={totals.wrong > 0 ? "warn" : "good"} provenance="measured"
          sub={`${totals.missing} more not found (visible gaps)`} />
        <Stat label="Flagged for read-back" value={totals.flagged} tone="warn" provenance="measured" sub={`${readBacks} read back so far`} />
        <Stat label="Caught by operator" value={caught} tone="good" provenance="measured" sub="wrong entities corrected by read-back" />
        <Stat label="SILENT ERRORS" value={totals.silent} tone={totals.silent > 0 ? "bad" : "good"} className="truth-silent-stat"
          provenance="measured" sub="wrong and not flagged" />
      </div>
      {totals.silent > 0 ? (
        <Callout tone="bad" title="Silent error">
          {tr("Wrong and not flagged: the number the design must drive to zero. Nobody would read this back, so the operator would act on a wrong fact.")}
        </Callout>
      ) : (
        <Callout tone="good" title="No silent error in this call">
          {tr("Silent errors are wrong and not flagged: the number the design must drive to zero. This call had none, which is partly luck: re-roll the errors or pick a noisier channel.")}
        </Callout>
      )}
    </section>
  );
}
