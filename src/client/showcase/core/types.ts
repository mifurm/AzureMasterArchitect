/** Metadata every showcase lab exports so the Showcase shell can list it, order it and show presenter notes. */
export interface LabMeta {
  id: string;
  title: string;
  /** One sentence that states the value to the Ministry. */
  tagline: string;
  /** The published steering KPI or obligation this lab speaks to. */
  kpi: string;
  /** Position in the guided 12-minute story, or null for "more labs". */
  chapter: number | null;
  notes: { message: string; transition: string };
}
