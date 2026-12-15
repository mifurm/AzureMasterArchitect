import type { ReactNode } from "react";
import { provenanceLabels, type Provenance, type SourceRef } from "../../../shared/ministry/core/provenance";
import { useI18n } from "../../i18n";
import "./kit.css";

/**
 * `meaning` replaces the tag's usual explanation where the usual one would say too much or too little: a recording is MEASURED,
 * but it was not measured in this session, and the tag has to say so.
 */
export function ProvenanceBadge({ kind, className = "", meaning }: { kind: Provenance; className?: string; meaning?: string }) {
  const { tr } = useI18n();
  const info = provenanceLabels[kind];
  return (
    <span className={`k-badge k-badge-${kind} ${className}`} title={tr(meaning ?? info.meaning)}>
      {tr(info.label)}
    </span>
  );
}

/** Explains the provenance tags once, wherever a lab shows mixed numbers; `meanings` says it differently for the tags a lab uses in its own way. */
export function ProvenanceLegend({ kinds = ["measured", "modelled", "published", "target", "unmeasured"] as Provenance[], meanings = {} }: {
  kinds?: Provenance[];
  meanings?: Partial<Record<Provenance, string>>;
}) {
  const { tr } = useI18n();
  return (
    <ul className="k-legend" aria-label={tr("How to read the numbers")}>
      {kinds.map((kind) => (
        <li key={kind}><ProvenanceBadge kind={kind} meaning={meanings[kind]} /><span>{tr(meanings[kind] ?? provenanceLabels[kind].meaning)}</span></li>
      ))}
    </ul>
  );
}

export function LabFrame({
  eyebrow, title, subtitle, actions, children, className = ""
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const { tr } = useI18n();
  return (
    <section className={`k-lab ${className}`}>
      <header className="k-lab-head">
        <div>
          {eyebrow && <span className="eyebrow">{tr(eyebrow)}</span>}
          <h2>{tr(title)}</h2>
          {subtitle && <p>{tr(subtitle)}</p>}
        </div>
        {actions && <div className="k-lab-actions">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

export function Card({ title, aside, children, className = "" }: {
  title?: string; aside?: ReactNode; children: ReactNode; className?: string;
}) {
  const { tr } = useI18n();
  return (
    <article className={`k-card ${className}`}>
      {(title || aside) && (
        <header className="k-card-head">
          {title && <h3>{tr(title)}</h3>}
          {aside && <div className="k-card-aside">{aside}</div>}
        </header>
      )}
      <div className="k-card-body">{children}</div>
    </article>
  );
}

export function Stat({ label, value, sub, provenance, provenanceMeaning, tone = "plain", className = "" }: {
  label: string;
  value: ReactNode;
  sub?: ReactNode;
  provenance?: Provenance;
  /** Says what the tag means here where the usual explanation would say too much or too little. */
  provenanceMeaning?: string;
  tone?: "plain" | "good" | "warn" | "bad" | "accent";
  className?: string;
}) {
  const { tr } = useI18n();
  return (
    <div className={`k-stat k-tone-${tone} ${className}`}>
      <span className="k-stat-label">{tr(label)}</span>
      <strong className="k-stat-value">{value}</strong>
      {sub !== undefined && <small className="k-stat-sub">{typeof sub === "string" ? tr(sub) : sub}</small>}
      {provenance && <ProvenanceBadge kind={provenance} meaning={provenanceMeaning} />}
    </div>
  );
}

export function Slider({ label, value, min, max, step = 1, unit = "", onChange, hint, format, provenance, id, disabled }: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange(value: number): void;
  hint?: string;
  format?: (value: number) => string;
  provenance?: Provenance;
  id?: string;
  /** A slider that does nothing until something else is switched on says so, and cannot be moved. */
  disabled?: boolean;
}) {
  const { tr } = useI18n();
  const inputId = id ?? `k-slider-${label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <label className={`k-slider${disabled ? " k-slider-off" : ""}`} htmlFor={inputId}>
      <span className="k-slider-top">
        <span>{tr(label)}</span>
        <b>{format ? format(value) : `${value}${unit}`}</b>
      </span>
      <input id={inputId} type="range" min={min} max={max} step={step} value={value} disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))} />
      {(hint || provenance) && (
        <span className="k-slider-hint">{hint && tr(hint)} {provenance && <ProvenanceBadge kind={provenance} />}</span>
      )}
    </label>
  );
}

export function Segmented<T extends string>({ label, options, value, onChange }: {
  label: string;
  options: readonly { value: T; label: string; hint?: string }[];
  value: T;
  onChange(value: T): void;
}) {
  const { tr } = useI18n();
  return (
    <div className="k-seg" role="radiogroup" aria-label={tr(label)}>
      {options.map((option) => (
        <button key={option.value} type="button" role="radio" aria-checked={option.value === value}
          className={option.value === value ? "active" : ""} title={option.hint ? tr(option.hint) : undefined}
          onClick={() => onChange(option.value)}>
          {tr(option.label)}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ label, checked, onChange, hint, disabled }: {
  label: string; checked: boolean; onChange(checked: boolean): void; hint?: string; disabled?: boolean;
}) {
  const { tr } = useI18n();
  return (
    <label className={`k-toggle ${checked ? "on" : ""}`}>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
      <i aria-hidden="true" />
      <span>{tr(label)}{hint && <small>{tr(hint)}</small>}</span>
    </label>
  );
}

export function Callout({ tone = "info", title, children }: {
  tone?: "info" | "warn" | "good" | "bad"; title?: string; children: ReactNode;
}) {
  const { tr } = useI18n();
  return (
    <div className={`k-callout k-callout-${tone}`} role={tone === "bad" ? "alert" : "note"}>
      {title && <strong>{tr(title)}</strong>}
      <div>{children}</div>
    </div>
  );
}

export function SourceList({ sources }: { sources: readonly SourceRef[] }) {
  const { tr } = useI18n();
  return (
    <ul className="k-sources" aria-label={tr("Sources")}>
      {sources.map((source) => (
        <li key={source.url}>
          <a href={source.url} target="_blank" rel="noreferrer">{source.label}</a>
          {source.date && <small> · {source.date}</small>}
        </li>
      ))}
    </ul>
  );
}

/** A horizontal bar used for compact comparisons. `value` and `max` share a unit. */
export function Bar({ value, max, tone = "mint", label, trailing }: {
  value: number; max: number; tone?: "mint" | "amber" | "red" | "blue" | "grey"; label?: ReactNode; trailing?: ReactNode;
}) {
  const width = Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0));
  return (
    <div className="k-bar">
      {label !== undefined && <span className="k-bar-label">{label}</span>}
      <span className="k-bar-track"><span className={`k-bar-fill k-fill-${tone}`} style={{ width: `${width}%` }} /></span>
      {trailing !== undefined && <span className="k-bar-trailing">{trailing}</span>}
    </div>
  );
}
