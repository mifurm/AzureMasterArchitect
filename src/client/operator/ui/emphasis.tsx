import { Fragment, type ReactNode } from "react";

/**
 * A translated sentence with some of its values drawn specially (bold by default). The template keeps its `{name}`
 * slots, so the word order stays the translator's; pass the template with each slot mapped to itself
 * (`{ unit: "{unit}" }`) and the values to show.
 */
export function emphasise(
  template: string,
  values: Record<string, string>,
  render: (value: string) => ReactNode = value => <b>{value}</b>
): ReactNode[] {
  return template.split(/(\{\w+\})/).map((part, index) => {
    const slot = /^\{(\w+)\}$/.exec(part);
    return slot && Object.hasOwn(values, slot[1]) ? <Fragment key={index}>{render(values[slot[1]])}</Fragment> : part;
  });
}

/** A value that must not break across lines, such as a unit identifier with its hyphen. */
export const nowrap = (value: string): ReactNode => <span className="op-nowrap">{value}</span>;
