import type { SimulationSession } from "../shared/types";

/**
 * A response that arrives late must not overwrite newer evidence: it is older, or it has fewer transcript lines,
 * audit events or record revisions than what the screen already holds for the same session.
 */
export const isStaleSession = (previous: SimulationSession | undefined, next: SimulationSession): boolean =>
  !!previous && previous.id === next.id && (
    Date.parse(next.updatedAt) < Date.parse(previous.updatedAt) ||
    next.audit.length < previous.audit.length ||
    next.transcript.length < previous.transcript.length ||
    (next.record?.revision ?? 0) < (previous.record?.revision ?? 0)
  );
