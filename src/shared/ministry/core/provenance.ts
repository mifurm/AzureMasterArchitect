/**
 * Every number shown in the Ministry showcase carries a provenance tag so that
 * measured results, modelled estimates, published facts and policy targets are
 * never visually confused.
 */
export type Provenance = "measured" | "modelled" | "published" | "target" | "unmeasured";

export interface SourceRef {
  label: string;
  url: string;
  /** ISO date of publication, when the source states one. */
  date?: string;
}

export interface Cited<T = number> {
  value: T;
  unit?: string;
  provenance: Provenance;
  source?: SourceRef;
  note?: string;
}

export const provenanceLabels: Record<Provenance, { label: string; meaning: string }> = {
  measured: {
    label: "MEASURED",
    meaning: "Computed by running the code in this session on the stated synthetic inputs."
  },
  modelled: {
    label: "MODELLED",
    meaning: "Produced by a transparent model with the editable assumptions shown. Replace the assumptions with pilot measurements."
  },
  published: {
    label: "PUBLISHED",
    meaning: "A figure published by the Finnish authorities or another cited source."
  },
  target: {
    label: "TARGET",
    meaning: "A steering target or legal deadline, not an observed result."
  },
  unmeasured: {
    label: "PILOT WILL MEASURE",
    meaning: "Not measurable on synthetic data. The training-room and shadow pilot must measure it."
  }
};
