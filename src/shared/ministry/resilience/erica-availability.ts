import { sources, targets } from "../core/baseline.js";

/**
 * ERICA availability steering figures from the Agency's 2025 financial statements summary
 * (sources.accounts2025, "Mittari 3"): target at least 99.996 % every month; 10 months at 100 %;
 * two months below target because of technical disturbances.
 */
export const ericaAvailability = {
  targetPercent: targets.ericaAvailabilityPercent,
  monthsAtOneHundredPercent2025: 10,
  misses2025: [
    { month: "2025-08", label: "August 2025", availabilityPercent: 99.69, daysInMonth: 31 },
    { month: "2025-10", label: "October 2025", availabilityPercent: 99.29, daysInMonth: 31 }
  ],
  source: sources.accounts2025
} as const;

const minutesPerDay = 24 * 60;

/** Month length used to express the downtime the target allows. */
export const budgetDaysInMonth = 31;

/**
 * Downtime implied by a monthly availability figure, assuming availability = 1 - downtime / all minutes of the
 * month. The Agency does not state its measurement window, so every result is a MODELLED estimate.
 */
export const impliedDowntimeMinutes = (availabilityPercent: number, daysInMonth: number): number => {
  if (!(availabilityPercent >= 0 && availabilityPercent <= 100)) throw new RangeError("availabilityPercent must be within [0, 100]");
  if (!(daysInMonth > 0)) throw new RangeError("daysInMonth must be positive");
  return ((100 - availabilityPercent) / 100) * daysInMonth * minutesPerDay;
};

export interface AvailabilityMiss {
  label: string;
  availabilityPercent: number;
  impliedDowntimeMinutes: number;
  /** How many times the monthly downtime allowed by the target the implied downtime represents. */
  timesTheBudget: number;
}

export interface ErrorBudget {
  targetPercent: number;
  /** Downtime the target allows in a month of `budgetDaysInMonth` days. */
  allowedMinutesPerMonth: number;
  misses: AvailabilityMiss[];
}

export const ericaErrorBudget = (): ErrorBudget => {
  const { targetPercent, misses2025 } = ericaAvailability;
  const allowedMinutesPerMonth = impliedDowntimeMinutes(targetPercent, budgetDaysInMonth);
  return {
    targetPercent,
    allowedMinutesPerMonth,
    misses: misses2025.map((miss) => {
      const downtime = impliedDowntimeMinutes(miss.availabilityPercent, miss.daysInMonth);
      return {
        label: miss.label,
        availabilityPercent: miss.availabilityPercent,
        impliedDowntimeMinutes: downtime,
        timesTheBudget: downtime / impliedDowntimeMinutes(targetPercent, miss.daysInMonth)
      };
    })
  };
};
