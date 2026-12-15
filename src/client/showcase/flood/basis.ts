import { normalVolume, type PresetBasis } from "../../../shared/ministry/flood/ladder";
import type { Format } from "../capacity/format";
import type { Words } from "./outcome";

/**
 * What a flood's size rests on, said in the language of the reader. Every size is illustrative; the sentence says so first, then
 * what the size is set beside, then the published volumes of an ordinary day.
 */
export const describeBasis = (basis: PresetBasis, { t, tr }: Words, fmt: Format): string => {
  const parts: string[] = [];
  parts.push(basis.timesNormal === null
    ? tr("Illustrative.")
    : t("Illustrative: {times} times the afternoon's normal volume.", { times: fmt.number(basis.timesNormal, basis.timesNormal < 10 ? 1 : 0) }));
  if (basis.longCalls) parts.push(tr("Each call is a long one."));
  if (basis.anchor === "survey") parts.push(tr("In a US survey with 766 responses about 14 % of dispatchers said they had been targeted with AI tools."));
  if (basis.anchor === "arizona") {
    parts.push(tr("In Arizona in October 2016 authorities alleged that a link, which they found evidence of being clicked 1,849 times, made iPhones dial 911 and put over 100 hang-up calls into one centre within minutes; the report said it was not entirely clear that the link was the one that carried the code. Separately, researchers showed in a proof of concept that 6,000 infected smartphones could disturb the 911 system of a whole state."));
  }
  if (basis.anchor === "midsummer" && basis.midsummer) {
    parts.push(t("Midsummer 2026 had {times} times the notifications of an average day (published: {notifications} over the weekend); the day here is rounded up to ×1.3, with the roster of a normal day.", {
      times: fmt.number(basis.midsummer.timesAverageDay, 2), notifications: fmt.number(basis.midsummer.notifications)
    }));
  }
  parts.push(t("The published 2025 average is {perDay} notifications a day, about {perHour} an hour; the surge twin's assumed day profile puts the afternoon at about {afternoon} an hour. The published count of malicious or inappropriate notifications in the whole of 2025 is {malicious} (about {perDayMalicious} a day).", {
    perDay: fmt.number(normalVolume.perDay), perHour: fmt.number(normalVolume.perHour), afternoon: fmt.number(normalVolume.afternoonPerHour),
    malicious: fmt.number(normalVolume.maliciousInYear), perDayMalicious: fmt.number(normalVolume.maliciousPerDay)
  }));
  return parts.join(" ");
};
