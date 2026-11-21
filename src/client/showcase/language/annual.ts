import { actual2025 } from "../../../shared/ministry/core/baseline";
import { canonicalSummary, type CallAssumptions, type RangeSummary } from "../../../shared/ministry/core/call-model";
import { languages, type LangCode } from "../../../shared/ministry/core/languages";
import { ukrainianCollapseScript, type CallScript } from "../../../shared/ministry/core/scripts";
import { arabicScript, russianScript } from "../../../shared/ministry/language/scripts";

/** One synthetic call per language stands for that language's interpreted calls: the only languages with published counts. */
const bridgeScripts: readonly { lang: LangCode; script: CallScript }[] = [
  { lang: "ru", script: russianScript },
  { lang: "uk", script: ukrainianCollapseScript },
  { lang: "ar", script: arabicScript }
];

export interface AnnualRow {
  lang: LangCode;
  /** Interpreted calls in 2025 (published). */
  calls: number;
  /** Minutes by which the bridge lane alarms earlier, per call (modelled). */
  earlierMinutes: RangeSummary;
  /** Caller-side minutes before the alarm removed per year: calls × minutes earlier (modelled). */
  callerMinutes: RangeSummary;
}

export interface Annual {
  rows: AnnualRow[];
  coveredCalls: number;
  allCalls: number;
  otherCalls: number;
  otherLanguages: number;
  callerMinutes: RangeSummary;
  callerHours: RangeSummary;
}

const scale = (range: RangeSummary, factor: number): RangeSummary =>
  ({ p10: range.p10 * factor, p50: range.p50 * factor, p90: range.p90 * factor });

/**
 * Interpreted calls per year (published) × modelled minutes earlier = caller-side minutes removed per year.
 * Percentiles are taken per language and then applied to every call of that language, which reads "if the assumptions
 * sit at their P10 / median / P90". It says nothing about outcomes and counts no language without a published count.
 */
export const annualFraming = (assumptions: CallAssumptions, draws: number): Annual => {
  const rows = bridgeScripts.map(({ lang, script }): AnnualRow => {
    const delta = canonicalSummary(script, assumptions, draws).alarmDelta;
    // The delta is negative when the bridge alarms earlier; the P10 of the gain is the mirrored P90 of the delta.
    const earlierMinutes: RangeSummary = { p10: -delta.p90 / 60_000, p50: -delta.p50 / 60_000, p90: -delta.p10 / 60_000 };
    const calls = languages[lang].interpretedCalls2025 ?? 0;
    return { lang, calls, earlierMinutes, callerMinutes: scale(earlierMinutes, calls) };
  });
  const coveredCalls = rows.reduce((sum, row) => sum + row.calls, 0);
  const total = (pick: (row: AnnualRow) => number): number => rows.reduce((sum, row) => sum + pick(row), 0);
  const callerMinutes: RangeSummary = {
    p10: total((row) => row.callerMinutes.p10), p50: total((row) => row.callerMinutes.p50), p90: total((row) => row.callerMinutes.p90)
  };
  return {
    rows,
    coveredCalls,
    allCalls: actual2025.interpreted.calls,
    otherCalls: actual2025.interpreted.calls - coveredCalls,
    otherLanguages: actual2025.interpreted.languages - rows.length,
    callerMinutes,
    callerHours: scale(callerMinutes, 1 / 60)
  };
};
