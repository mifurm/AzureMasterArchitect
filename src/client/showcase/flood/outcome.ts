import { presetById } from "../../../shared/ministry/flood/ladder";
import type { Study } from "../../../shared/ministry/flood/study";
import type { MessageKey } from "../../messages";
import type { Format } from "../capacity/format";
import { pointsLabel, shareText } from "./show";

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
 * One sentence about the flood with no extra defence, one about the chosen rung, and what the chosen rung costs the callers it
 * catches, set against the rung before it so that what the rung itself adds is not hidden behind the first. The price is never
 * left out: a defence is described by what it does to the callers it catches as much as by what it does for the rest.
 * The sentences give a count after a colon, so that they read the same for one caller as for many.
 */
export const describeOutcome = (study: Study, selected: number, fmt: Format, { t, tr }: Words): Outcome => {
  const preset = presetById(study.settings.presetId);
  const none = study.rungs[0];
  const chosen = study.rungs[selected];
  const before = selected > 0 ? study.rungs[selected - 1] : null;
  const reached = chosen.within30.mean;
  const plane = study.settings.aiPlaneUp ? "" : ` ${t("The AI plane is down.")}`;
  const headline = t("{attack}: with no extra defence {today} of genuine callers got a person within 30 seconds, against {quiet} on a quiet day.", {
    attack: tr(preset.label), today: shareText(fmt, none.within30.mean, 0), quiet: shareText(fmt, study.quiet.within30.mean, 1)
  });

  const verdict = (selected === 0 || !before
    ? t("Genuine callers whose call would have become a task for an authority and who never reached a person: {count}.", { count: fmt.number(none.emergenciesNotReached.mean) })
    : t("With \"{rung}\" {share} got through within 30 seconds ({change} against the rung before it). Genuine callers who needed a unit and never reached a person: {count}, against {today} with no extra defence.", {
      rung: tr(chosen.rung.label), share: shareText(fmt, reached, 0), change: pointsLabel(fmt, tr, chosen.gain.overPrevious?.mean ?? 0),
      count: fmt.number(chosen.emergenciesNotReached.mean), today: fmt.number(none.emergenciesNotReached.mean)
    })) + plane;

  const held = chosen.inSlowLane.persons.mean;
  const cut = chosen.throttled.persons.mean;
  const { defences } = chosen.rung;
  const sorts = defences.signatureLane || defences.unlocatableLane || defences.throttle;
  // The campaign lane and the carrier's block need the detector's evidence: with the AI plane down nothing is found to hold back.
  const assistActive = study.settings.aiPlaneUp && defences.assist;
  const nothingFound = !study.settings.aiPlaneUp && chosen.timing.firstDetectionAt === null && defences.signatureLane && !defences.unlocatableLane;
  const price: string[] = [];
  const released = chosen.releasedWrongly.mean;
  if (selected === 0) price.push(t("Nothing is sorted, so nobody pays more than anybody else: the flood costs every caller the same wait."));
  else if (!sorts) {
    price.push(t("This rung holds no genuine caller back: it has no lane and no block. It costs staff, and the waits of the callers behind the fakes."));
    // A flag is the one thing the assistant adds that can cost a genuine caller: one who could not speak, released on a flag.
    if (assistActive) {
      price.push(released >= 0.005
        ? t("A flag can cost a caller: a genuine caller who could not speak, released on a flag: {count} a day here.", { count: fmt.number(released, 2) })
        : t("A flag can cost a caller too, a genuine one who could not speak and is released on it: none in these days, because that is rare by assumption, not because it cannot happen."));
    }
  }
  if (held >= 0.5) {
    price.push(before && before.inSlowLane.persons.mean >= 0.5
      ? t("The price: genuine callers held in a slow lane: {count} ({before} on the rung before), of whom {share} never reached a person.", {
        count: fmt.number(held), before: fmt.number(before.inSlowLane.persons.mean), share: shareText(fmt, chosen.inSlowLane.notReached.mean, 0)
      })
      : t("The price: genuine callers held in a slow lane: {count}, of whom {share} never reached a person.", {
        count: fmt.number(held), share: shareText(fmt, chosen.inSlowLane.notReached.mean, 0)
      }));
  }
  if (cut >= 0.5) {
    price.push(t("Genuine callers cut off by a carrier's block, because they shared the blocked origin: {count}, of whom {share} never reached a person.", {
      count: fmt.number(cut), share: shareText(fmt, chosen.throttled.notReached.mean, 0)
    }));
  }
  if (sorts && held < 0.5 && cut < 0.5) {
    price.push(nothingFound
      ? t("No lane was set up: with the AI plane down nothing was detected, so nothing was held back and the rung did nothing.")
      : t("The price here is small: almost no genuine caller was held in a lane. A flood that carries fewer signatures, or a lane that takes calls without a position, would change that."));
  }
  // Said only when the rung's own paired difference, day by day on the same calls, is above zero: not when two means overlap by chance.
  const more = chosen.gain.needingUnitOverPrevious;
  if (before && more && more.low > 0) {
    price.push(t("More genuine callers who needed a unit went unanswered than on the rung before it ({now} against {then}): a higher share is not always fewer people hurt.", {
      now: fmt.number(chosen.emergenciesNotReached.mean), then: fmt.number(before.emergenciesNotReached.mean)
    }));
  }

  return { tone: reached >= 0.95 ? "good" : reached >= 0.7 ? "warn" : "bad", headline, verdict, price: price.join(" ") };
};
