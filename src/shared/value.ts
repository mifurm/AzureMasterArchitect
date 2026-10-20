export const capacityAssumptions = {
  annualCalls: 2_700_000,
  baselineHandlingSeconds: 320,
  productiveHoursPerFteYear: 2_000,
  illustrativeHourlyCostEur: 60
} as const;

export const estimateAnnualCapacity = (handlingImprovementPercent: number) => {
  if (!Number.isFinite(handlingImprovementPercent) || handlingImprovementPercent < 0 || handlingImprovementPercent > 100) {
    throw new RangeError("Handling improvement must be a finite percentage between 0 and 100.");
  }
  const hours = capacityAssumptions.annualCalls * capacityAssumptions.baselineHandlingSeconds *
    handlingImprovementPercent / 100 / 3600;
  return {
    hours: Math.round(hours),
    fte: Math.round(hours / capacityAssumptions.productiveHoursPerFteYear * 10) / 10,
    eur: Math.round(hours * capacityAssumptions.illustrativeHourlyCostEur)
  };
};
