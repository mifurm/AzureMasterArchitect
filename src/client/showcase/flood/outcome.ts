import { presetById } from "../../../shared/ministry/flood/ladder";
import type { Study } from "../../../shared/ministry/flood/study";
import type { MessageKey } from "../../messages";
import type { Format } from "../capacity/format";

export interface Outcome {
  tone: "good" | "warn" | "bad";
  headline: string;
  verdict: string;
  /** What the chosen rung costs the callers it catches, said as plainly as the benefit. */
  price: string;
}

/** The two lookups of the interface language that the sentences are built from. */
export interface Words {
  t(key: MessageKey, values?: Record<string, string | number>): string;
  tr(value: string): string;
}

/**
 * One sentence about the flood as it is today, and one about the chosen rung, with its price. The price is never left out:
 * a defence is described by what it does to the callers it catches as much as by what it does for the rest.
 */
export const describeOutcome = (study: Study, selected: number, fmt: Format, { t, tr }: Words): Outcome => {
  const preset = presetById(study.settings.presetId);
  const today = study.rungs[0];
  const chosen = study.rungs[selected];
  const reached = chosen.within30.mean;
  const plane = study.settings.aiPlaneUp ? "" : ` ${t("The AI plane is down.")}`;
  const headline = t("{attack}: {today} of genuine callers got a person within 30 seconds as things are today, against {quiet} on a quiet day.", {
    attack: tr(preset.label), today: fmt.share(today.within30.mean, 0), quiet: fmt.share(study.quiet.within30.mean, 1)
  });

  const verdict = (selected === 0
    ? t("{count} genuine callers whose call would have become a task for an authority never reached a person.", { count: fmt.number(today.emergenciesNotReached.mean) })
    : t("With \"{rung}\" {share} got through within 30 seconds, and {count} genuine emergencies went unanswered, against {today} as today.", {
      rung: tr(chosen.rung.label), share: fmt.share(reached, 0), count: fmt.number(chosen.emergenciesNotReached.mean), today: fmt.number(today.emergenciesNotReached.mean)
    })) + plane;

  const held = chosen.inSlowLane.persons.mean;
  const price = selected === 0
    ? t("Nothing is sorted, so nobody pays more than anybody else: the flood costs every caller the same wait.")
    : held >= 0.5
      ? t("The price: {count} genuine callers were held in a slow lane and {share} of them never reached a person.", { count: fmt.number(held), share: fmt.share(chosen.inSlowLane.notReached.mean, 0) })
      : t("The price here is small: almost no genuine caller was held in a lane. A flood that carries fewer signatures, or a lane that takes calls without a position, would change that.");

  return { tone: reached >= 0.95 ? "good" : reached >= 0.7 ? "warn" : "bad", headline, verdict, price };
};
