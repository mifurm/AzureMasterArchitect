import type { DependencyName } from "./topology.js";

export type FailureModeId =
  | "asr-unavailable"
  | "translation-unavailable"
  | "output-unsupported"
  | "hub-or-wan-unavailable"
  | "erica-adapter-unavailable"
  | "session-transfer-failed";

export interface FailureMode {
  id: FailureModeId;
  failure: string;
  safeBehaviour: string;
  /** Who feels the failure. */
  affected: string;
  /** The text the operator sees. */
  operatorMessage: string;
  /** Pipeline dependency whose loss triggers this row, when there is one. */
  dependency?: DependencyName;
  /** Every row must leave telephony, ERICA and dispatch untouched; the type makes any other claim a compile error. */
  operationalPlaneImpact: "none";
}

/** PPT/112.md section 7, "Resilience and failure behavior". */
export const failureModes: readonly FailureMode[] = [
  {
    id: "asr-unavailable",
    failure: "ASR unavailable",
    safeBehaviour: "Continue call; hide or mark transcript unavailable.",
    affected: "The operator loses the live transcript. The caller, telephony, ERICA and dispatch are unaffected.",
    operatorMessage: "Transcript unavailable. Continue the call and confirm addresses, numbers and symptoms by voice.",
    dependency: "asr",
    operationalPlaneImpact: "none"
  },
  {
    id: "translation-unavailable",
    failure: "Translation unavailable",
    safeBehaviour: "Fall back to established interpreter procedures.",
    affected: "The operator handling a non-Finnish caller loses the incoming translation. Finnish-language calls are unaffected.",
    operatorMessage: "Translation unavailable. Use the established interpreter procedure.",
    dependency: "translation",
    operationalPlaneImpact: "none"
  },
  {
    id: "output-unsupported",
    failure: "Model output contradictory or unsupported",
    safeBehaviour: "Flag/reject suggestion; never auto-write it.",
    affected: "The operator sees a flagged suggestion instead of a draft fact. Nothing reaches ERICA without operator approval.",
    operatorMessage: "Suggestion flagged: not supported by the call evidence. Nothing was written.",
    dependency: "extraction",
    operationalPlaneImpact: "none"
  },
  {
    id: "hub-or-wan-unavailable",
    failure: "AI hub or WAN unavailable",
    safeBehaviour: "Use reachable approved hub if possible; otherwise continue without AI.",
    affected: "Operators whose calls are served by the lost hub or link. The surviving hub absorbs their load only if its capacity allows.",
    operatorMessage: "AI unavailable — continue with ERICA and the caller.",
    operationalPlaneImpact: "none"
  },
  {
    id: "erica-adapter-unavailable",
    failure: "ERICA adapter unavailable",
    safeBehaviour: "AI stays read-only; telephony and dispatch continue.",
    affected: "The AI cannot read ERICA context such as the handset position, so suggestions cannot be cross-checked against it.",
    operatorMessage: "ERICA adapter unavailable. AI stays read-only; ERICA, telephony and dispatch continue.",
    dependency: "erica-adapter",
    operationalPlaneImpact: "none"
  },
  {
    id: "session-transfer-failed",
    failure: "AI session transfer fails",
    safeBehaviour: "Show missing context; operator uses ERICA and direct caller conversation.",
    affected: "The operator who receives an overflowed call sees a gap in the AI context. The call itself and ERICA are unaffected.",
    operatorMessage: "AI context for this call is incomplete (see list). Continue with ERICA and the caller; nothing was reconstructed.",
    operationalPlaneImpact: "none"
  }
];

export const failureModeById = (id: FailureModeId): FailureMode => {
  const mode = failureModes.find((candidate) => candidate.id === id);
  if (!mode) throw new RangeError(`Unknown failure mode: ${id}`);
  return mode;
};

export const operationalPlaneInvariant = {
  statement: "Operational plane independent of AI plane",
  detail:
    "Telephony, ERICA and dispatch never depend on AI availability. The AI plane may read ERICA through a read-only adapter and may suggest; operators decide, and only operator-approved updates ever reach ERICA.",
  operationalPlane: ["Telephony", "ERICA", "Dispatch"],
  aiPlane: ["Streaming ASR", "Translation", "Fact extraction", "Geocoding", "ERICA read-only adapter"],
  source: "PPT/112.md sections 3 and 7"
} as const;
