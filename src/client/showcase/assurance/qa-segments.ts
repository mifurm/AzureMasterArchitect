export interface MarkSpan {
  start: number;
  end: number;
  item: string;
  tone: "support" | "gap";
}

export interface Segment {
  text: string;
  marks: { item: string; tone: "support" | "gap" }[];
}

/**
 * Splits a turn's text at every evidence boundary so that overlapping spans from different rubric items
 * can be highlighted together. Spans outside the text are clipped.
 */
export const segmentText = (text: string, spans: readonly MarkSpan[]): Segment[] => {
  const clipped = spans
    .map((span) => ({ ...span, start: Math.max(0, span.start), end: Math.min(text.length, span.end) }))
    .filter((span) => span.end > span.start);
  const boundaries = [...new Set([0, text.length, ...clipped.flatMap((span) => [span.start, span.end])])].sort((left, right) => left - right);
  const segments: Segment[] = [];
  for (let index = 0; index < boundaries.length - 1; index += 1) {
    const start = boundaries[index];
    const end = boundaries[index + 1];
    const covering = clipped.filter((span) => span.start <= start && span.end >= end);
    segments.push({ text: text.slice(start, end), marks: covering.map((span) => ({ item: span.item, tone: span.tone })) });
  }
  return segments;
};

/** A gap anywhere in a segment outweighs support: the reader should look at it. */
export const segmentTone = (segment: Segment): "support" | "gap" | undefined =>
  segment.marks.length === 0 ? undefined : segment.marks.some((mark) => mark.tone === "gap") ? "gap" : "support";
