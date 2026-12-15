import type { Format } from "../capacity/format";

/**
 * A share that does not claim more than the simulation knows: a share of 99.97 % or of exactly 100 % is shown as ">99.9%", never
 * as 100.0 %, because a few simulated days are not a proof that nobody is ever left out, and a share that is small but not zero
 * is "<0.1%", never 0.0%.
 */
export const shareText = (fmt: Format, value: number, digits = 1): string => {
  const unit = 10 ** -digits;
  const rounded = Number((value * 100).toFixed(digits));
  if (rounded >= 100) return `>${fmt.number(100 - unit, digits)}%`;
  if (value > 0 && rounded === 0) return `<${fmt.number(unit, digits)}%`;
  return fmt.share(value, digits);
};

/** A difference of two shares as signed percentage points: "+12" and "−3", with the true minus sign. */
export const pointsText = (fmt: Format, difference: number, digits = 0): string => {
  const points = Number((difference * 100).toFixed(digits));
  return `${points > 0 ? "+" : points < 0 ? "−" : "±"}${fmt.number(Math.abs(points), digits)}`;
};

/** The same with its unit, singular for one: "+1 point", "+20 points". */
export const pointsLabel = (fmt: Format, tr: (value: string) => string, difference: number, digits = 0): string => {
  const points = Number((difference * 100).toFixed(digits));
  return `${pointsText(fmt, difference, digits)} ${tr(Math.abs(points) === 1 ? "point" : "points")}`;
};
