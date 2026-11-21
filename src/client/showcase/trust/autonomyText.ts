import type { Actor, AuditKind, Because } from "../../../shared/ministry/trust/autonomy";

export const actorText: Record<Actor, string> = {
  operator: "Operator",
  supervisor: "Supervisor",
  system: "System"
};

export const kindText: Record<AuditKind, string> = {
  "level-raised": "Raised",
  "level-lowered": "Lowered",
  "level-denied": "Denied: raise",
  "take-back": "Took back control",
  "ceiling-set": "Ceiling set",
  "ceiling-denied": "Denied: ceiling change",
  "policy-set": "Classifier policy changed",
  "policy-denied": "Denied: classifier policy",
  "thresholds-set": "Thresholds changed",
  "thresholds-denied": "Denied: thresholds",
  "auto-demotion": "Demoted automatically",
  "demotion-held": "Demotion held"
};

export const becauseText: Record<Because, string> = {
  "above-policy-cap": "above the policy cap",
  "above-ceiling": "above the supervisor's ceiling",
  "locked-after-demotion": "locked after an automatic demotion: supervisor only",
  "supervisor-only": "supervisor only",
  "system-never-raises": "the system never raises its own autonomy",
  "silent-error-alarm": "silent-error alarm",
  "override-rate": "override rate above its threshold",
  "canary-miss-rate": "planted-error miss rate above its threshold",
  "too-few-cases": "too few cases to act on",
  "already-at-floor": "already at L0",
  "nothing-to-take-back": "already at L1 or lower: nothing to take back",
  "policy-withdrawn": "classifier policy withdrawn",
  "ceiling-lowered": "ceiling lowered"
};

export const detailText: Record<string, string> = {
  "containment-approved": "containment approved",
  "containment-withdrawn": "containment withdrawn",
  "classifier-containment": "classifier containment",
  overrideRate: "override rate",
  overrideMinProposals: "minimum proposals",
  canaryMissRate: "canary miss rate",
  canaryMinPlanted: "minimum planted errors"
};
