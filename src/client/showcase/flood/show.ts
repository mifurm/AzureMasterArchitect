import type { Format } from "../capacity/format";

/**
 * A share that does not claim more than the simulation knows: 99.97 % is shown as ">99.9%", never as 100.0%, because a day of
 * the model is not a proof that nobody is ever left out, and a share that is small but not zero is "<0.1%", never 0.0%.
 */
export const shareText = (fmt: Format, value: number, digits = 1): string => {
  const unit = 10 ** -digits;
  const rounded = Number((value * 100).toFixed(digits));
  if (value < 1 && rounded >= 100) return `>${fmt.number(100 - unit, digits)}%`;
  if (value > 0 && rounded === 0) return `<${fmt.number(unit, digits)}%`;
  return fmt.share(value, digits);
};

/** A difference of two shares as signed percentage points: "+12" and "−3", with the true minus sign. */
export const pointsText = (fmt: Format, difference: number, digits = 0): string => {
  const points = Number((difference * 100).toFixed(digits));
  return `${points > 0 ? "+" : points < 0 ? "−" : "±"}${fmt.number(Math.abs(points), digits)}`;
};
