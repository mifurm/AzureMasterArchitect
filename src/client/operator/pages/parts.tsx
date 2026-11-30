import { useId, type ReactNode } from "react";
import { Icon, type IconName } from "../icons";
import { Radio, RadioGroup } from "../ui/RadioGroup";

/** The title row every page shares: what the page is, a line about it, and the actions that belong to it. */
export function PageHeader({ icon, title, subtitle, children }: { icon: IconName; title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <header className="op-pg-head">
      <span className="op-pg-icon" aria-hidden="true"><Icon name={icon} size={20} /></span>
      <div className="op-pg-title">
        <h1>{title}</h1>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {children && <div className="op-pg-actions">{children}</div>}
    </header>
  );
}

/** One number with its label, as on the desk's idle screen. */
export function Stat({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "ok" | "warn" | "bad" }) {
  return (
    <div className={`op-stat ${tone ?? ""}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      {sub && <small>{sub}</small>}
    </div>
  );
}

/** A set of exclusive choices drawn as a segmented control, with an optional count beside each. */
export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly { id: T; label: string; count?: number }[];
  onChange(id: T): void;
}) {
  return (
    <RadioGroup label={label}>
      {options.map(option => (
        <Radio key={option.id} checked={value === option.id} onSelect={() => onChange(option.id)}>
          {option.label}{option.count !== undefined && <span className="op-seg-n">{option.count}</span>}
        </Radio>
      ))}
    </RadioGroup>
  );
}

export function SearchBox({ value, label, placeholder, onChange }: { value: string; label: string; placeholder: string; onChange(value: string): void }) {
  const id = useId();
  return (
    <div className="op-search">
      <label htmlFor={id} className="op-sr-only">{label}</label>
      <Icon name="search" size={15} />
      <input id={id} type="search" value={value} placeholder={placeholder} autoComplete="off" onChange={event => onChange(event.target.value)} />
    </div>
  );
}

export { StatusChip, type Tone } from "../ui/StatusChip";

/** What a list says when there is nothing to list, and why. */
export function EmptyState({ icon, title, children }: { icon: IconName; title: string; children?: ReactNode }) {
  return (
    <div className="op-empty">
      <Icon name={icon} size={28} />
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}
