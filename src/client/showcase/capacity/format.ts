/** Locale-aware number formatting for the surge twin. Seconds switch to minutes and hours so a collapsed queue stays readable. */
export interface Format {
  number(value: number, digits?: number): string;
  /** Percent given as 0..100. */
  percent(value: number, digits?: number): string;
  /** A share given as 0..1. */
  share(value: number, digits?: number): string;
  seconds(value: number): string;
  secondsRange(low: number, high: number): string;
  euroMillions(euros: number, digits?: number): string;
  /** Clock time such as 17:40 from seconds since midnight. */
  time(seconds: number): string;
}

export const createFormat = (locale: string): Format => {
  const number = (value: number, digits = 0): string =>
    Number.isFinite(value)
      ? value.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })
      : "–";

  const unitFor = (reference: number): { divisor: number; suffix: string; digits: number } => {
    if (reference >= 7_200) return { divisor: 3_600, suffix: "h", digits: 1 };
    if (reference >= 120) return { divisor: 60, suffix: "min", digits: 1 };
    return { divisor: 1, suffix: "s", digits: 1 };
  };

  return {
    number,
    percent: (value, digits = 1) => `${number(value, digits)}%`,
    share: (value, digits = 1) => `${number(value * 100, digits)}%`,
    seconds: (value) => {
      const unit = unitFor(value);
      return `${number(value / unit.divisor, unit.digits)} ${unit.suffix}`;
    },
    secondsRange: (low, high) => {
      const unit = unitFor(high);
      return `${number(low / unit.divisor, unit.digits)}–${number(high / unit.divisor, unit.digits)} ${unit.suffix}`;
    },
    euroMillions: (euros, digits = 2) => `€${number(euros / 1_000_000, digits)}M`,
    time: (seconds) => {
      const whole = Math.max(0, Math.min(86_400, Math.floor(seconds)));
      const hours = Math.floor(whole / 3_600) % 24;
      const minutes = Math.floor((whole % 3_600) / 60);
      return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
    }
  };
};
