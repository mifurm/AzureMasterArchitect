import { Fragment, type ReactNode } from "react";
import { languages, type LangCode } from "../../../shared/ministry/core/languages";
import type { LanguageRoute } from "../../../shared/ministry/language";

/** `lang` and `dir` for text in a call language: Arabic reads right to left, Northern Sámi is `se` in HTML. */
export const textProps = (lang: LangCode): { lang: string; dir?: "rtl" } =>
  ({ lang: lang === "sme" ? "se" : lang, ...(languages[lang].rtl ? { dir: "rtl" as const } : {}) });

const escapePattern = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Text with the supporting spans of the extracted facts marked. */
export function Marked({ text, spans }: { text: string; spans: readonly (string | undefined)[] }): ReactNode {
  const found = spans.filter((span): span is string => Boolean(span) && text.includes(span as string));
  if (!found.length) return text;
  const parts = text.split(new RegExp(`(${found.map(escapePattern).join("|")})`, "g"));
  return parts.map((part, index) => (
    <Fragment key={index}>{found.includes(part) ? <mark>{part}</mark> : part}</Fragment>
  ));
}

export const routeTone: Record<LanguageRoute, "native" | "bridge" | "confirm" | "human"> = {
  native: "native",
  "ai-bridge-with-interpreter": "bridge",
  "confirm-language": "confirm",
  "human-interpreter-now": "human"
};

export const percent = (value: number, digits = 0): string => `${(value * 100).toFixed(digits)}%`;

export const secondsLabel = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;

/** "1 word", "4 words": the count with the singular or plural noun, both translatable. */
export const counted = (count: number, one: string, many: string, tr: (value: string) => string): string =>
  `${count} ${tr(count === 1 ? one : many)}`;
