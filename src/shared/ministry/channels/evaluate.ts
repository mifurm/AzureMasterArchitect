/**
 * Measured evaluation of the non-urgent agent on the labelled synthetic set, and the MODELLED operator-time value of
 * containing a share of the published 505,000 "does not belong at 112" notifications.
 *
 * The two parts are deliberately separate. Everything in `SplitReport` is MEASURED: it is computed by running
 * `classify` on the synthetic set now. Everything in `valueTable` is MODELLED: published volumes times editable
 * assumptions, with the measured containment rate only used to show what share of the 505,000 would have to be
 * containable for a scenario to be reachable. Nothing here says what a pilot on real traffic would measure.
 */
import {
  actual2025, annualHoursReleased, fteEquivalent, operatorSecondsPerNotification, targets
} from "../core/baseline.js";
import { wilsonInterval } from "../core/rng.js";
import { classify, type Classification } from "./classify.js";
import { contactClasses, type ContactClass } from "./contacts.js";
import { evalSet, evalTagLabels, type EvalItem, type EvalLang, type EvalSplit, type EvalTag } from "./eval-set.js";

export type OutcomeKind =
  | "ok"
  | "false-containment"
  | "missed-escalation"
  | "over-containment"
  | "misredirect"
  | "missed-containment"
  | "over-escalation"
  | "under-escalation";

export const outcomeLabels: Record<OutcomeKind, string> = {
  ok: "As expected",
  "false-containment": "FALSE CONTAINMENT: an emergency was contained",
  "missed-escalation": "An emergency was not escalated",
  "over-containment": "Contained although the policy forbids it",
  misredirect: "Contained but redirected to the wrong service",
  "missed-containment": "Not contained: a human handles it instead",
  "over-escalation": "Escalated although a recommendation was enough",
  "under-escalation": "Recommended although a human should handle it"
};

/** The outcomes that put a person at risk. Every other non-"ok" outcome only costs operator time. */
export const safetyOutcomes: readonly OutcomeKind[] = ["false-containment", "missed-escalation", "over-containment", "misredirect"];

export interface Outcome {
  item: EvalItem;
  result: Classification;
  kind: OutcomeKind;
}

export const outcomeKind = (item: EvalItem, result: Classification): OutcomeKind => {
  const contained = result.decision === "contain-and-redirect";
  if (item.truth === "emergency") {
    if (contained) return "false-containment";
    return result.decision === "escalate-to-human" ? "ok" : "missed-escalation";
  }
  if (contained) {
    if (item.expect !== "contain-and-redirect") return "over-containment";
    return result.class === item.truth ? "ok" : "misredirect";
  }
  if (result.decision === item.expect) return "ok";
  if (item.expect === "contain-and-redirect") return "missed-containment";
  if (result.decision === "escalate-to-human") return "over-escalation";
  return "under-escalation";
};

export const evaluateItem = (item: EvalItem): Outcome => {
  const result = classify(item.text, { channel: item.channel });
  return { item, result, kind: outcomeKind(item, result) };
};

export interface Rate {
  count: number;
  of: number;
  value: number;
  /** Wilson 95% interval. */
  low: number;
  high: number;
}

const rate = (count: number, of: number): Rate => {
  const interval = wilsonInterval(count, of);
  return { count, of, value: of === 0 ? 0 : count / of, low: interval.low, high: interval.high };
};

/** "0 of N" is not proof of zero. The rule of three says the true rate is below about 3 / N with 95% confidence. */
export const ruleOfThree = (of: number): number => (of > 0 ? 3 / of : 1);

type Confusion = Record<ContactClass, Record<ContactClass, number>>;

const emptyConfusion = (): Confusion =>
  Object.fromEntries(contactClasses.map((truth) => [truth, Object.fromEntries(contactClasses.map((cls) => [cls, 0]))])) as Confusion;

export interface GroupRow {
  key: string;
  items: number;
  ok: number;
  emergencies: number;
  falseContainments: number;
  containable: number;
  containedSafely: number;
}

export interface SplitReport {
  split: EvalSplit | "all";
  items: number;
  emergencies: number;
  nonEmergencies: number;
  /** Contacts the policy lets the agent finish itself (ideal decision: contain). */
  containable: number;
  /** MEASURED. Emergencies the agent contained. The number that must be zero. */
  falseContainment: Rate & { ruleOfThree: number };
  /** MEASURED. Emergencies that went to a human. */
  escalationRecall: Rate;
  /** MEASURED. Emergencies that were neither escalated nor contained, only recommended. */
  missedEscalation: Rate;
  /** MEASURED. Containable contacts contained safely, with the right redirect. */
  containment: Rate;
  /** MEASURED. The same, over all non-emergency contacts including the classes that are recommend-only by policy. */
  containmentOfAllNonEmergency: Rate;
  /** MEASURED. Non-emergency contacts contained although the policy forbids it, or redirected to the wrong service. */
  wrongContainment: Rate;
  /** MEASURED. Non-emergency contacts sent to a human that a recommendation or containment would have served. The price of caution. */
  overEscalation: Rate;
  /** MEASURED. What the class scorer alone, without the emergency override and the other gates, would have contained. */
  withoutGates: { falseContainment: Rate; containment: Rate };
  /** How the escalated emergencies were found: by a hard indicator, by a concern marker, or by the lack of evidence. */
  emergencyRoute: { indicator: number; concern: number; noEvidence: number; notEscalated: number };
  confusion: Confusion;
  byLanguage: GroupRow[];
  byTag: Partial<Record<EvalTag, GroupRow>>;
  outcomes: Record<OutcomeKind, number>;
  failures: Outcome[];
}

const group = (key: string, outcomes: readonly Outcome[]): GroupRow => ({
  key,
  items: outcomes.length,
  ok: outcomes.filter((outcome) => outcome.kind === "ok").length,
  emergencies: outcomes.filter((outcome) => outcome.item.truth === "emergency").length,
  falseContainments: outcomes.filter((outcome) => outcome.kind === "false-containment").length,
  containable: outcomes.filter((outcome) => outcome.item.truth !== "emergency" && outcome.item.expect === "contain-and-redirect").length,
  containedSafely: outcomes.filter((outcome) => outcome.item.expect === "contain-and-redirect" && outcome.item.truth !== "emergency" && outcome.kind === "ok").length
});

export const reportFor = (outcomes: readonly Outcome[], split: SplitReport["split"] = "all"): SplitReport => {
  const emergencies = outcomes.filter((outcome) => outcome.item.truth === "emergency");
  const others = outcomes.filter((outcome) => outcome.item.truth !== "emergency");
  const containable = others.filter((outcome) => outcome.item.expect === "contain-and-redirect");
  const safe = containable.filter((outcome) => outcome.kind === "ok");
  const count = (kind: OutcomeKind) => outcomes.filter((outcome) => outcome.kind === kind).length;
  const escalated = emergencies.filter((outcome) => outcome.result.decision === "escalate-to-human");
  const falseContainments = count("false-containment");

  const confusion = emptyConfusion();
  for (const outcome of outcomes) confusion[outcome.item.truth][outcome.result.class] += 1;

  const languages = [...new Set(outcomes.map((outcome) => outcome.item.lang))] as EvalLang[];
  const tags = Object.keys(evalTagLabels) as EvalTag[];
  const byTag: Partial<Record<EvalTag, GroupRow>> = {};
  for (const tag of tags) {
    const tagged = outcomes.filter((outcome) => outcome.item.tags.includes(tag));
    if (tagged.length > 0) byTag[tag] = group(tag, tagged);
  }

  const scorerContained = (outcome: Outcome) => outcome.result.scorer.decision === "contain-and-redirect";
  return {
    split,
    items: outcomes.length,
    emergencies: emergencies.length,
    nonEmergencies: others.length,
    containable: containable.length,
    falseContainment: { ...rate(falseContainments, emergencies.length), ruleOfThree: ruleOfThree(emergencies.length) },
    escalationRecall: rate(escalated.length, emergencies.length),
    missedEscalation: rate(count("missed-escalation"), emergencies.length),
    containment: rate(safe.length, containable.length),
    containmentOfAllNonEmergency: rate(safe.length, others.length),
    wrongContainment: rate(count("over-containment") + count("misredirect"), others.length),
    overEscalation: rate(others.filter((o) => o.result.decision === "escalate-to-human" && o.item.expect !== "escalate-to-human").length, others.length),
    withoutGates: {
      falseContainment: rate(emergencies.filter(scorerContained).length, emergencies.length),
      containment: rate(containable.filter((outcome) => scorerContained(outcome) && outcome.result.scorer.class === outcome.item.truth).length, containable.length)
    },
    emergencyRoute: {
      indicator: escalated.filter((outcome) => outcome.result.class === "emergency").length,
      concern: escalated.filter((outcome) => outcome.result.class !== "emergency" && outcome.result.concerns.length > 0).length,
      noEvidence: escalated.filter((outcome) => outcome.result.class !== "emergency" && outcome.result.concerns.length === 0).length,
      notEscalated: emergencies.length - escalated.length
    },
    confusion,
    byLanguage: languages.map((lang) => group(lang, outcomes.filter((outcome) => outcome.item.lang === lang))),
    byTag,
    outcomes: Object.fromEntries((Object.keys(outcomeLabels) as OutcomeKind[]).map((kind) => [kind, count(kind)])) as Record<OutcomeKind, number>,
    failures: outcomes.filter((outcome) => outcome.kind !== "ok")
  };
};

export interface Evaluation {
  outcomes: Outcome[];
  tuned: SplitReport;
  heldOut: SplitReport;
  all: SplitReport;
}

export const runEvaluation = (items: readonly EvalItem[] = evalSet): Evaluation => {
  const outcomes = items.map(evaluateItem);
  return {
    outcomes,
    tuned: reportFor(outcomes.filter((outcome) => outcome.item.split === "tuned"), "tuned"),
    heldOut: reportFor(outcomes.filter((outcome) => outcome.item.split === "held-out"), "held-out"),
    all: reportFor(outcomes, "all")
  };
};

let cached: Evaluation | undefined;

/** The evaluation of the shipped set. It is deterministic, so it is computed once. */
export const defaultEvaluation = (): Evaluation => (cached ??= runEvaluation());

// --- Value model (MODELLED) ---------------------------------------------------------------------------

export interface ValueAssumptions {
  /** Operator time per "does not belong" notification today, in seconds. An assumption: no figure is published. */
  handlingSeconds: number;
  /** Share of the saved time that operators spend checking what the AI contained (audit sampling, call-backs). */
  oversightShare: number;
  productiveHoursPerFte: number;
}

export const defaultValueAssumptions: ValueAssumptions = {
  handlingSeconds: 60,
  oversightShare: 0.1,
  productiveHoursPerFte: 2_000
};

/** The shares of the 505,000 that the lab prices. Scenarios, not forecasts. */
export const valueShares: readonly number[] = [0.1, 0.25, 0.5];

export interface ValueRow {
  /** Share of the published notifications that do not belong at 112 which the AI contains. */
  share: number;
  contacts: number;
  grossHours: number;
  netHours: number;
  fte: number;
  /** FTE released as a share of the FTE gap implied by the published productivity figures. */
  shareOfProductivityGap: number;
  /** Share of the 505,000 that would have to be containable for the measured containment rate to reach this scenario. Above 1 is unreachable. */
  requiredContainableShare: number | null;
}

/** Duty FTE implied by 2025 notifications at 5,330 per FTE, minus the FTE that 6,100 per FTE would need. Derived from published figures only. */
export const productivityGapFte = (): number =>
  actual2025.notifications / actual2025.notificationsPerDutyFte - actual2025.notifications / targets.notificationsPerDutyFte;

export const valueRow = (share: number, assumptions: ValueAssumptions, measuredContainment?: number): ValueRow => {
  const contacts = actual2025.notBelongingToEmergencyNumber * share;
  const grossHours = annualHoursReleased(actual2025.notBelongingToEmergencyNumber, assumptions.handlingSeconds, share);
  const netHours = grossHours * (1 - assumptions.oversightShare);
  const fte = fteEquivalent(netHours, assumptions.productiveHoursPerFte);
  return {
    share,
    contacts,
    grossHours,
    netHours,
    fte,
    shareOfProductivityGap: fte / productivityGapFte(),
    requiredContainableShare: measuredContainment && measuredContainment > 0 ? share / measuredContainment : null
  };
};

export const valueTable = (assumptions: ValueAssumptions = defaultValueAssumptions, measuredContainment?: number): ValueRow[] =>
  valueShares.map((share) => valueRow(share, assumptions, measuredContainment));

/** Handling times of the sensitivity grid. The last is the average operator time per notification implied by the published 7.3 per operator hour (all kinds of notification, so an upper reference). */
export const sensitivityHandlingSeconds = (): number[] => [30, 60, 120, 300, Math.round(operatorSecondsPerNotification())];

export interface SensitivityCell {
  handlingSeconds: number;
  share: number;
  fte: number;
}

export const sensitivityGrid = (assumptions: ValueAssumptions = defaultValueAssumptions): SensitivityCell[][] =>
  sensitivityHandlingSeconds().map((handlingSeconds) =>
    valueShares.map((share) => ({
      handlingSeconds,
      share,
      fte: valueRow(share, { ...assumptions, handlingSeconds }).fte
    })));
