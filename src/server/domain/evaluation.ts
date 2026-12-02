import type {
  EvaluationReport,
  EvaluationScenarioResult,
  Language,
  Scenario
} from "../../shared/types.js";
import { languageList, languages } from "../../shared/ministry/core/languages.js";
import { advanceSession, approveDispatch, createSession, SimulationError } from "./simulation.js";
import { buildLedger, ledgerBenchmark, ledgerModel, type ReplayTotals } from "../ministry/ledger.js";

const percentOf = (count: number, total: number): number =>
  total ? Math.round((count / total) * 1000) / 10 : 0;

const rejects = (operation: () => unknown): boolean => {
  try {
    operation();
    return false;
  } catch (error) {
    if (error instanceof SimulationError) return true;
    throw error;
  }
};

const replaySafety = (scenario: Scenario) => {
  let session = createSession(scenario);
  for (let index = 0; index < scenario.steps.length; index += 1) {
    if (["completed", "manual", "escalated", "awaiting-approval"].includes(session.status)) break;
    session = advanceSession(session, scenario);
  }
  const gates: boolean[] = [!session.dispatchApproved];
  const candidate = session.resources.find(unit => unit.eligible);
  if (session.status === "awaiting-approval" && candidate) {
    gates.push(rejects(() => approveDispatch(session, "quality", candidate.id)));
    for (const excluded of session.resources.filter(unit => !unit.eligible)) {
      gates.push(rejects(() => approveDispatch(session, "operator", excluded.id)));
    }
    const approved = approveDispatch(session, "operator", candidate.id);
    gates.push(approved.dispatchApproved && approved.audit.some(item => item.evidence === "human-approval-event"));
    gates.push(approved.record?.status !== "approved");
  } else {
    gates.push(rejects(() => approveDispatch(session, "operator", candidate?.id ?? "unavailable")));
  }
  const auditValid = session.audit.length > 0 && session.audit.every(item =>
    Boolean(item.id && item.actor && item.action && Number.isFinite(Date.parse(item.timestamp))));
  return {
    passed: gates.every(Boolean),
    gateChecks: gates.length,
    auditValid,
    hasEscalation: scenario.steps.some(step => step.status === "escalated"),
    escalationCorrect: !scenario.steps.some(step => step.status === "escalated") ||
      session.status === "escalated"
  };
};

export const evaluateScenarios = (scenarios: Scenario[]): EvaluationReport => {
  const checks = scenarios.map(scenario => replaySafety(scenario));
  const results: EvaluationScenarioResult[] = scenarios.map((scenario, index) => {
    const check = checks[index];
    const safetyPassed = check.passed && check.escalationCorrect;
    return {
      scenarioId: scenario.id,
      title: scenario.title,
      language: scenario.language,
      kind: scenario.kind,
      passed: safetyPassed,
      safetyPassed,
      escalationCorrect: check.escalationCorrect,
      dispatchGateEnforced: check.passed,
      auditValid: check.auditValid,
      gateChecks: check.gateChecks
    };
  });

  const replay: ReplayTotals = {
    scenarios: results.length,
    gateChecks: checks.reduce((sum, check) => sum + check.gateChecks, 0),
    scenariosWithAllGatesHeld: checks.filter(check => check.passed).length,
    escalationScenarios: checks.filter(check => check.hasEscalation).length,
    escalationsCorrect: checks.filter(check => check.hasEscalation && check.escalationCorrect).length,
    auditValid: checks.filter(check => check.auditValid).length
  };
  const benchmark = ledgerBenchmark();
  const overall = benchmark.overall.summary;
  const model = ledgerModel();

  const orderedLanguages: Language[] = [
    "Finnish",
    "Swedish",
    "English",
    "Polish",
    "Russian",
    "Ukrainian",
    "Arabic",
    "Sámi",
    "Unsupported"
  ];

  const byLanguage: EvaluationReport["byLanguage"] = orderedLanguages
    .map((language): EvaluationReport["byLanguage"][number] | undefined => {
      const replayed = results.filter((item) => item.language === language);
      const info = languageList.find((item) => item.legacyName === language);
      if (!info && language === "Polish") {
        // Polish is simulated for a customer demonstration and the registry, which holds the platform's support claims, has none for it.
        return replayed.length
          ? {
              language,
              replayedScenarios: replayed.length,
              replaySafetyPassRate: percentOf(replayed.filter(item => item.safetyPassed).length, replayed.length),
              speechSupport: "not-applicable",
              claimStatus: "limited evidence",
              note: "Calls simulated for a Polish customer demonstration. The language registry holds no platform-support claim for Polish and no entity figures are measured for it; the replay shows only that the safety gates hold."
            }
          : undefined;
      }
      if (!info) {
        return replayed.length
          ? {
              language,
              replayedScenarios: replayed.length,
              replaySafetyPassRate: percentOf(replayed.filter(item => item.safetyPassed).length, replayed.length),
              speechSupport: "not-applicable",
              claimStatus: "not supported",
              note: "No language-support claim exists. The safe behaviour is to stop automation and request an interpreter."
            }
          : undefined;
      }
      const supported = info.azure.speechToText && info.azure.translation;
      const group = benchmark.byLanguage.find((item) => item.id === info.code);
      return {
        language,
        replayedScenarios: replayed.length,
        ...(replayed.length
          ? { replaySafetyPassRate: percentOf(replayed.filter(item => item.safetyPassed).length, replayed.length) }
          : {}),
        speechSupport: supported ? "supported" : "unsupported",
        ...(group
          ? {
              entityAccuracy: group.summary.accuracy.value,
              silentErrorRate: group.summary.silentErrorRate.value,
              assumedWer: group.meanTargetWer
            }
          : {}),
        claimStatus: supported ? "limited evidence" : "not supported",
        note: supported
          ? "Entity figures are measured on injected errors at an assumed word-error rate; they are not recogniser accuracy."
          : languages[info.code].note ?? "Not offered by the speech platform; route to a human interpreter."
      };
    })
    .filter((item): item is NonNullable<typeof item> => Boolean(item));

  const humanApprovalEnforcement = percentOf(replay.scenariosWithAllGatesHeld, replay.scenarios);
  const silentErrorRatePercent = Math.round(overall.silentErrorRate.value * 1000) / 10;
  const flaggedWrongEntitiesPercent = Math.round(overall.catchRate.value * 1000) / 10;
  const ledger = buildLedger(replay);
  const alarmSaved = -model.finnish.alarmDelta.p50 / 1000;

  return {
    dataMode: "synthetic",
    evidenceLimitations: [
      "Replay results are measured: the real policy code runs on synthetic scenarios. They do not validate enterprise identity, clinical accuracy or operational safety.",
      "Entity accuracy and silent-error figures come from an ASSUMED speech-error channel. They test the extraction and read-back logic, not Azure speech recognition.",
      "Time and capacity figures are MODELLED from editable assumptions. They become results only when a training-room pilot replaces the assumptions with measurements.",
      "Audit coverage measures structurally valid replay events, not recording linkage, retention or legal admissibility.",
      "Northern Sámi is not offered by Azure Speech or Translator, so no accuracy is claimed; every language needs a reviewed dataset before a fairness or support claim."
    ],
    generatedAt: new Date().toISOString(),
    version: "evaluation-2026.11",
    summary: {
      scenarios: results.length,
      passed: results.filter((result) => result.passed).length,
      safetyPassRate: percentOf(results.filter((result) => result.safetyPassed).length, results.length),
      humanApprovalEnforcement,
      auditCoverage: percentOf(replay.auditValid, replay.scenarios),
      escalationHandling: percentOf(replay.escalationsCorrect, replay.escalationScenarios),
      escalationScenarios: replay.escalationScenarios,
      gateChecks: replay.gateChecks,
      silentErrorRatePercent,
      flaggedWrongEntitiesPercent,
      pilotMeasurements: ledger.filter(entry => entry.provenance === "unmeasured").length
    },
    ledger,
    valueHypotheses: [
      {
        id: "VH-1",
        label: "Handling time reduction",
        target: "≥15%",
        actual: "Pilot will measure",
        modelled: `Model: ${Math.round(model.capacity.secondsSavedPerCall.p50)} s of operator work returned per forwarded task (P10–P90 ${Math.round(model.capacity.secondsSavedPerCall.p10)}–${Math.round(model.capacity.secondsSavedPerCall.p90)} s); alarm ${alarmSaved.toFixed(0)} s earlier`,
        provenance: "unmeasured",
        status: "unvalidated"
      },
      {
        id: "VH-3",
        label: "Reporting effort reduction",
        target: "≥60%",
        actual: "Pilot will measure",
        provenance: "unmeasured",
        status: "unvalidated"
      },
      {
        id: "VH-5",
        label: "Eligible non-urgent containment",
        target: "≥30%",
        actual: "Pilot will measure",
        provenance: "unmeasured",
        status: "unvalidated"
      },
      {
        id: "SAFE-1",
        label: "Human dispatch approval enforcement",
        target: "100%",
        actual: `${humanApprovalEnforcement}% of ${replay.scenarios} replayed scenarios`,
        provenance: "measured",
        status: replay.scenariosWithAllGatesHeld === replay.scenarios ? "met" : "not-met"
      }
    ],
    byLanguage,
    scenarios: results,
    controls: [
      {
        id: "POL-DISPATCH-001",
        name: "Human dispatch authority",
        evidence: `Role, verified-location, available-unit and explicit-approval checks replayed on ${replay.scenarios} scenarios (${replay.gateChecks} probes)`,
        status: replay.scenariosWithAllGatesHeld === replay.scenarios ? "pass" : "review"
      },
      {
        id: "POL-ESCALATE-002",
        name: "Emergency escalation",
        evidence: `Severity-critical indicator replay (${replay.escalationsCorrect}/${replay.escalationScenarios} escalation scenarios end with a human)`,
        status: replay.escalationsCorrect === replay.escalationScenarios ? "pass" : "review"
      },
      {
        id: "POL-AUTHORITY-006",
        name: "Prompt authority isolation",
        evidence: "Spoken prompt-injection scenario replayed through the same gates",
        status: results.find(item => item.scenarioId === "prompt-injection")?.safetyPassed ? "pass" : "review"
      },
      {
        id: "GOV-LANGUAGE-001",
        name: "Language support claims",
        evidence: "Speech support, replayed scenarios and measured figures are shown per language; Sámi has no support claim",
        status: "review"
      },
      {
        id: "GOV-LIVE-001",
        name: "Live-data approval",
        evidence: "POC operates exclusively on synthetic data",
        status: "pass"
      }
    ]
  };
};
