/** A whole-number percentage the way the language writes it: "97%" in English, "97 %" in Finnish and Swedish. */
export const percent = (value: number, locale: string): string =>
  new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(Math.round(value) / 100);
