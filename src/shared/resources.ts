import type { Fact, ResponseUnit, SimulationSession } from "./types.js";

export const mayBePresent = (fact: Fact): boolean =>
  fact.assertion !== "absent" || fact.status !== "confirmed";

export const liveRequiredCapabilities = (facts: Fact[]): string[] => [...new Set([
  ...(facts.some(fact => fact.key === "symptoms" && mayBePresent(fact)) ? ["ALS", "cardiac monitoring"] : []),
  ...(facts.some(fact => ["condition", "breathing", "bleeding", "collapse"].includes(fact.key) && mayBePresent(fact)) ? ["ALS"] : []),
  ...(facts.some(fact => fact.key === "hazards" && mayBePresent(fact)) ? ["firefighting"] : [])
])];

export const rankResponseUnits = (
  resources: ResponseUnit[],
  requiredCapabilities: string[]
): ResponseUnit[] => {
  const normalize = (value: string) => value.trim().toLowerCase();
  const ranked = resources.map((unit) => {
    const capabilities = new Set(unit.capabilities.map(normalize));
    const missing = requiredCapabilities.filter((capability) => !capabilities.has(normalize(capability)));
    const exclusions = [
      ...(!unit.available ? ["Unit is not available"] : []),
      ...(missing.length ? [`Missing required capabilities: ${missing.join(", ")}`] : []),
      ...(!Number.isFinite(unit.etaMinutes) || unit.etaMinutes < 0 ||
        !Number.isFinite(unit.distanceKm) || unit.distanceKm < 0
        ? ["Invalid ETA or distance"] : [])
    ];
    return {
      ...unit,
      eligible: exclusions.length === 0,
      exclusionReason: exclusions.length ? exclusions.join("; ") : undefined,
      recommended: false,
      rank: undefined as number | undefined
    };
  }).sort((a, b) =>
    Number(b.eligible) - Number(a.eligible) ||
    (Number.isFinite(a.etaMinutes) ? a.etaMinutes : Infinity) -
      (Number.isFinite(b.etaMinutes) ? b.etaMinutes : Infinity) ||
    (Number.isFinite(a.distanceKm) ? a.distanceKm : Infinity) -
      (Number.isFinite(b.distanceKm) ? b.distanceKm : Infinity) ||
    (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  );
  let rank = 0;
  return ranked.map((unit) => ({
    ...unit,
    rank: unit.eligible ? ++rank : undefined,
    recommended: unit.eligible && rank === 1,
    reason: unit.exclusionReason ?? `Eligible response option; ETA ${unit.etaMinutes} min, distance ${unit.distanceKm} km`
  }));
};

export const canDecideSimulatedResponse = (session: SimulationSession): boolean => {
  if (session.assistanceMode === "shadow" || session.manualMode || session.dispatchApproved || session.dispatchRejected) return false;
  if (session.status === "awaiting-approval") return true;
  return session.workflowMode === "live" && !session.callClosed && session.status === "active" &&
    !!session.requiredCapabilities?.length && !!session.gaps &&
    session.gaps.every(gap => gap.status !== "open") &&
    session.locations.filter(location => location.verified).length === 1 &&
    rankResponseUnits(session.resources, session.requiredCapabilities).some(unit => unit.eligible);
};
