import type { SimulationSession } from "../../src/shared/types.js";

export const normalizeReplay = ({ id, createdAt, updatedAt, audit, record, ...session }: SimulationSession) => {
  const generatedRecordId = `INC-DRAFT-${id.slice(0, 4).toUpperCase()}`;
  const ids = new Map<string, string>(audit.map((event, index) => [event.id, `audit-event-${index}`]));
  for (const [index, line] of session.transcript.entries()) {
    if (/^(operator|manual|note)-[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/.test(line.id)) {
      ids.set(line.id, `human-line-${index}`);
    }
  }
  return JSON.parse(JSON.stringify({
    ...session,
    record: record && {
      ...record,
      id: record.id === generatedRecordId ? "generated-draft" : record.id,
      reviewedAt: record.reviewedAt && "generated-timestamp"
    },
    audit: audit.map(({ id: _id, timestamp: _timestamp, ...event }) => event)
  }, (_key, value: unknown) => typeof value === "string" ? ids.get(value) ?? value : value));
};
