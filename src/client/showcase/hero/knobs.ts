import { defaultAssumptions, type CallAssumptions, type Tri } from "../../../shared/ministry/core/call-model";

export interface Knobs {
  /** Multiplies every unassisted operator task (typing, risk assessment, unit selection, record writing). */
  operatorSpeed: number;
  /** Multiplies AI pipeline latencies (speech, translation, extraction, proposals). */
  aiLatency: number;
  /** Multiplies the operator's verification effort in the assisted lane (confirm facts, risk class, alarm, record review). */
  verification: number;
  /** Mode of the interpreter connection time in seconds (published: "can take minutes"). */
  interpreterConnectSeconds: number;
}

export const defaultKnobs: Knobs = { operatorSpeed: 1, aiLatency: 1, verification: 1, interpreterConnectSeconds: 150 };

const scale = (range: Tri, factor: number): Tri => [range[0] * factor, range[1] * factor, range[2] * factor];

export const assumptionsFromKnobs = (knobs: Knobs): CallAssumptions => {
  const today = defaultAssumptions.today;
  const assisted = defaultAssumptions.assisted;
  const connect = knobs.interpreterConnectSeconds;
  return {
    today: {
      languageIdentification: scale(today.languageIdentification, knobs.operatorSpeed),
      interpreterRequest: scale(today.interpreterRequest, knobs.operatorSpeed),
      interpreterConnect: [Math.min(today.interpreterConnect[0], connect), connect, Math.max(today.interpreterConnect[2], connect)],
      interpreterRelayIncident: scale(today.interpreterRelayIncident, knobs.operatorSpeed),
      interpreterRelayLocation: scale(today.interpreterRelayLocation, knobs.operatorSpeed),
      typeIncident: scale(today.typeIncident, knobs.operatorSpeed),
      riskAssessment: scale(today.riskAssessment, knobs.operatorSpeed),
      confirmPosition: scale(today.confirmPosition, knobs.operatorSpeed),
      verifySpokenAddress: scale(today.verifySpokenAddress, knobs.operatorSpeed),
      selectUnits: scale(today.selectUnits, knobs.operatorSpeed),
      sendAlarm: scale(today.sendAlarm, knobs.operatorSpeed),
      recordWriting: scale(today.recordWriting, knobs.operatorSpeed)
    },
    assisted: {
      asrFinal: scale(assisted.asrFinal, knobs.aiLatency),
      translation: scale(assisted.translation, knobs.aiLatency),
      outbound: scale(assisted.outbound, knobs.aiLatency),
      extraction: scale(assisted.extraction, knobs.aiLatency),
      languageId: scale(assisted.languageId, knobs.aiLatency),
      unitProposal: scale(assisted.unitProposal, knobs.aiLatency),
      confirmFact: scale(assisted.confirmFact, knobs.verification),
      riskConfirm: scale(assisted.riskConfirm, knobs.verification),
      approveAlarm: scale(assisted.approveAlarm, knobs.verification),
      reviewRecord: scale(assisted.reviewRecord, knobs.verification)
    }
  };
};

/** Signed duration for tiles: seconds below 100 s, m:ss above, rounded once so minutes never read ":60". */
export const formatDelta = (ms: number): string => {
  const whole = Math.round(Math.abs(ms) / 1000);
  if (whole === 0) return "0 s";
  const sign = ms < 0 ? "−" : "+";
  if (whole < 100) return `${sign}${whole} s`;
  return `${sign}${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
};
