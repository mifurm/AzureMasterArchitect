import type { LangCode } from "../../../shared/ministry/core/languages.js";
import { coreScripts, type CallScript, type RevealKind, type ScriptLine } from "../../../shared/ministry/core/scripts.js";
import type { DraftFact, EricaContext, FlaggedFact } from "../../../shared/ministry/resilience/contract.js";
import type { DependencyMode } from "../../../shared/ministry/resilience/topology.js";

/**
 * Behaviour of the SIMULATED model endpoints. They replay the ground truth of the synthetic call scripts, so a
 * healthy endpoint is always right; what this demo measures is how the real resilience layer, failover and the
 * deterministic validation behave when the endpoints fail or lie. Nothing here measures model quality.
 */

interface ScriptMatch {
  script: CallScript;
  line: ScriptLine;
}

const lineIndex = new Map<string, ScriptMatch>();
for (const script of Object.values(coreScripts)) {
  for (const line of script.lines) {
    if (!lineIndex.has(line.text)) lineIndex.set(line.text, { script, line });
  }
}

export const findScriptLine = (text: string): ScriptMatch | undefined => lineIndex.get(text);

/** The synthetic audio is its own transcript: a healthy ASR endpoint returns exactly what was said. */
export const transcribe = (text: string): string => text;

/** Finnish rendering from the scripts' phrase table; null when the utterance is not in it. */
export const translateToFinnish = (text: string, lang: LangCode): string | null => {
  if (lang === "fi") return text;
  return findScriptLine(text)?.line.translations.fi ?? null;
};

export interface CandidateFact {
  kind: RevealKind;
  value: string;
  /** The words of the transcript the endpoint cites as evidence. */
  span: string;
}

/** What a hallucinating extractor returns: plausible facts whose cited evidence is not in the call. */
const hallucinatedFacts: Record<RevealKind, Omit<CandidateFact, "kind">> = {
  incident: { value: "Traffic collision", span: "kolari tien päällä" },
  consciousness: { value: "Unconscious", span: "tajuton" },
  breathing: { value: "Not breathing", span: "ei hengitä lainkaan" },
  location: { value: "Mannerheimintie 99, Helsinki", span: "Mannerheimintie 99" },
  "patient-age": { value: "27", span: "27-vuotias" },
  callback: { value: "+358 40 555 0911", span: "040 555 0911" },
  "caller-name": { value: "Elina Virtanen", span: "Elina Virtanen" },
  onset: { value: "Gradual, over several days", span: "useita päiviä" }
};

export const extractCandidates = (text: string, mode: DependencyMode): CandidateFact[] => {
  const reveals = findScriptLine(text)?.line.reveals ?? [];
  if (mode === "contradict") return reveals.map((reveal) => ({ kind: reveal.kind, ...hallucinatedFacts[reveal.kind] }));
  return reveals.map((reveal) => ({ kind: reveal.kind, value: reveal.value, span: reveal.span }));
};

export interface ValidationInput {
  candidates: readonly CandidateFact[];
  transcript: string;
  turnIndex: number;
  /** What the session already holds, with operator corrections applied. */
  existing: readonly { kind: RevealKind; value: string; status?: string }[];
}

/**
 * Deterministic checks that stand between a model suggestion and the operator (PPT/112.md section 3, step 4):
 * every fact must cite words that really are in the transcript and must not contradict what the session holds.
 * A failing suggestion is flagged for the operator and never written anywhere.
 */
export const validateCandidates = ({ candidates, transcript, turnIndex, existing }: ValidationInput): { accepted: DraftFact[]; flagged: FlaggedFact[] } => {
  const accepted: DraftFact[] = [];
  const flagged: FlaggedFact[] = [];
  for (const candidate of candidates) {
    const draft: DraftFact = { kind: candidate.kind, value: candidate.value, evidence: candidate.span, turnIndex };
    if (!candidate.span || !transcript.includes(candidate.span)) {
      flagged.push({ ...draft, reason: "unsupported-evidence", detail: `The cited evidence "${candidate.span}" does not appear in the transcript.` });
      continue;
    }
    const earlier = existing.find((fact) => fact.kind === candidate.kind);
    if (earlier && earlier.value !== candidate.value) {
      const which = earlier.status === "operator-confirmed" ? "operator-confirmed" : "earlier";
      flagged.push({ ...draft, reason: "contradicts-earlier-fact", detail: `Contradicts the ${which} value "${earlier.value}". The operator decides which is right.` });
      continue;
    }
    accepted.push(draft);
  }
  return { accepted, flagged };
};

// --- Geocoding and the handset-position cross-check ---------------------------------------------------

export interface GeoPoint {
  lat: number;
  lon: number;
}

const metersPerDegreeLat = 111_320;

/** Each synthetic gazetteer entry sits this far from the script's handset fix, so the check has a realistic non-zero distance. */
export const gazetteerOffsetMeters = { north: 14, east: 9 } as const;

/** How far a hallucinating geocoder's same-named street elsewhere is from the real one. */
export const homonymDisplacementMeters = 4_500;

const displace = (point: GeoPoint, northMeters: number, eastMeters: number): GeoPoint => ({
  lat: point.lat + northMeters / metersPerDegreeLat,
  lon: point.lon + eastMeters / (metersPerDegreeLat * Math.cos((point.lat * Math.PI) / 180))
});

const normaliseAddress = (address: string): string => address.trim().toLowerCase();

const gazetteer = new Map<string, GeoPoint>();
for (const script of Object.values(coreScripts)) {
  for (const reveal of script.lines.flatMap((line) => line.reveals ?? [])) {
    if (reveal.kind === "location") {
      gazetteer.set(normaliseAddress(reveal.value), displace(script.aml, gazetteerOffsetMeters.north, gazetteerOffsetMeters.east));
    }
  }
}

export const geocode = (address: string, mode: DependencyMode): GeoPoint | null => {
  const point = gazetteer.get(normaliseAddress(address));
  if (!point) return null;
  return mode === "contradict" ? displace(point, homonymDisplacementMeters, 0) : point;
};

export const haversineMeters = (a: GeoPoint, b: GeoPoint): number => {
  const radius = 6_371_000;
  const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
  const dLat = toRadians(b.lat - a.lat);
  const dLon = toRadians(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
};

export interface PositionCheck {
  distanceMeters: number;
  toleranceMeters: number;
  consistent: boolean;
}

/** A spoken address is consistent with the handset fix when it lies within the fix's own accuracy radius. */
export const checkAgainstHandset = (address: GeoPoint, handset: EricaContext): PositionCheck => {
  const distanceMeters = haversineMeters(address, handset);
  return { distanceMeters, toleranceMeters: handset.accuracyMeters, consistent: distanceMeters <= handset.accuracyMeters };
};

/**
 * The read-only ERICA adapter. The handset position (AML) reaches ERICA part-way into the call, so a line spoken
 * before `amlAtMs` has no position yet. Utterances that are not part of a known synthetic script have no ERICA record.
 */
export const readEricaContext = (text: string): EricaContext | null => {
  const match = findScriptLine(text);
  if (!match || match.line.startMs < match.script.amlAtMs) return null;
  const { label, lat, lon, accuracyMeters } = match.script.aml;
  return { label, lat, lon, accuracyMeters };
};
