/** Number formatting shared by the three assurance labs. */

export const pct = (fraction: number, digits = 0): string => `${(fraction * 100).toFixed(digits)}%`;

export const whole = (value: number): string => String(Math.round(value));

export const kEur = (value: number): string => `${Math.round(value).toLocaleString("en-GB")} k€`;

export const seconds = (value: number): string => `${Math.round(value)} s`;

export const oneDecimal = (value: number): string => (Math.round(value * 10) / 10).toFixed(1);

/** Kappa and similar coefficients to two decimals, or the word "undefined" when it cannot be computed. */
export const coefficient = (value: number | null): string => (value === null ? "undefined" : value.toFixed(2));

/** Picks the singular for exactly one, otherwise the plural. */
export const count = (amount: number, singular: string, plural: string): string => `${amount} ${amount === 1 ? singular : plural}`;
