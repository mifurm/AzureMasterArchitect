import type { CentreInfo } from "../core/baseline.js";
import type { LangCode } from "../core/languages.js";
import type { RevealKind } from "../core/scripts.js";

/** Two geographically separated AI hubs, as hypothesised in PPT/112.md section 4. */
export const hubIds = ["A", "B"] as const;
export type HubId = (typeof hubIds)[number];

export type CentreId = CentreInfo["id"];
export const centreIds = ["kerava", "turku", "pori", "vaasa", "kuopio", "oulu"] as const satisfies readonly CentreId[];

export const langCodes = ["fi", "sv", "en", "ru", "uk", "ar", "sme"] as const satisfies readonly LangCode[];

/** The kinds of fact a call can carry, in the order the call scripts reveal them. */
export const revealKinds = [
  "incident", "consciousness", "breathing", "location", "patient-age", "callback", "caller-name", "onset"
] as const satisfies readonly RevealKind[];

export const speakers = ["caller", "operator"] as const;
export type Speaker = (typeof speakers)[number];

/** The named AI-plane dependencies each hub hosts. Order is the order of the processing pipeline. */
export const dependencyNames = ["asr", "translation", "extraction", "geocoder", "erica-adapter"] as const;
export type DependencyName = (typeof dependencyNames)[number];

export const dependencyLabels: Record<DependencyName, string> = {
  asr: "Speech recognition (ASR)",
  translation: "Translation",
  extraction: "Fact extraction",
  geocoder: "Geocoder",
  "erica-adapter": "ERICA adapter (read-only)"
};

/**
 * Fault modes that can be injected into a simulated model endpoint. "contradict" makes the endpoint return output the
 * evidence does not support; it only applies to dependencies whose output is validated downstream.
 */
export const dependencyModes = ["ok", "slow", "fail", "flaky", "contradict"] as const;
export type DependencyMode = (typeof dependencyModes)[number];

const outputFaultDependencies: readonly DependencyName[] = ["extraction", "geocoder"];

export const modesFor = (dependency: DependencyName): readonly DependencyMode[] =>
  outputFaultDependencies.includes(dependency) ? dependencyModes : dependencyModes.filter((mode) => mode !== "contradict");

/**
 * Illustrative home hub per centre: an east/north hub (A) and a west-coast hub (B), three centres each.
 * This is NOT the Agency's topology; PPT/112.md section 4 calls the hub placement a starting hypothesis.
 */
export const illustrativeHubAssignment: Record<CentreId, HubId> = {
  oulu: "A",
  kuopio: "A",
  kerava: "A",
  vaasa: "B",
  pori: "B",
  turku: "B"
};

export const homeHubFor = (centre: CentreId): HubId => illustrativeHubAssignment[centre];

export const otherHub = (hub: HubId): HubId => (hub === "A" ? "B" : "A");

/** The home hub first, then the other hub: the order in which a call's stages try hubs. */
export const hubPreference = (home: HubId): readonly [HubId, HubId] => [home, otherHub(home)];

/** Status of the operational plane (telephony, ERICA, dispatch), as reported by every response of the AI plane. */
export type PlaneStatus = "up" | "down";

export interface OperationalPlane {
  telephony: PlaneStatus;
  erica: PlaneStatus;
  dispatch: PlaneStatus;
}

export const operationalPlaneUp: Readonly<OperationalPlane> = Object.freeze({ telephony: "up", erica: "up", dispatch: "up" });
