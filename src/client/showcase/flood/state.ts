import { defaultGenuine, defaultOperations } from "../../../shared/ministry/flood/profiles";
import { defaultProfiles, type FloodProfiles } from "../../../shared/ministry/flood/traffic";
import { archetypeIds, type ArchetypeId, type ArchetypeProfile } from "../../../shared/ministry/flood/types";
import { defaultStudySettings, type StudySettings } from "../../../shared/ministry/flood/study";
import type { PresetId } from "../../../shared/ministry/flood/ladder";

/** What the screen's controls hold. Each is a plain number or switch; `settingsFromInputs` turns them into the model's settings. */
export interface LabInputs {
  presetId: PresetId;
  /** Multiplies the size of every wave. */
  intensity: number;
  /** Scales the operator seconds of every fake call, flagged or not: the assumption the answer hangs on most. */
  operatorTime: number;
  /** When on, `noPositionShare` replaces each attack's own share of fake calls that cannot be placed on a map. */
  setNoPosition: boolean;
  noPositionShare: number;
  /** When on, `evasion` replaces each attack's own share of calls that hide from the detector. */
  setEvasion: boolean;
  evasion: number;
  /** The share of genuine calls that arrive with no usable position: the unknown that decides what a located-first lane costs. */
  genuineNoPosition: number;
  /** The share of genuine callers who come from the same origin as a campaign (the same carrier or number range): what a campaign lane and a block cost. */
  sharedOrigin: number;
  aiPlaneUp: boolean;
  adaptiveRotation: boolean;
  laneShare: number;
  approvalMinutes: number;
}

export const defaultInputs: LabInputs = {
  presetId: "ai-voice",
  intensity: 1,
  operatorTime: 1,
  setNoPosition: false,
  noPositionShare: 0.9,
  setEvasion: false,
  evasion: 0.3,
  genuineNoPosition: defaultGenuine.position.none,
  sharedOrigin: defaultGenuine.campaignSignatureShare,
  aiPlaneUp: true,
  adaptiveRotation: false,
  laneShare: defaultOperations.lane.fairShare,
  approvalMinutes: defaultOperations.supervisorApprovalSeconds / 60
};

export const settingsFromInputs = (inputs: LabInputs, reps: number = defaultStudySettings.reps): StudySettings => {
  const archetypes = Object.fromEntries(archetypeIds.map((id) => {
    const profile: ArchetypeProfile = defaultProfiles.archetypes[id];
    const scaled: ArchetypeProfile = {
      ...profile,
      operatorSeconds: { ...profile.operatorSeconds, mean: profile.operatorSeconds.mean * inputs.operatorTime },
      flaggedSeconds: { ...profile.flaggedSeconds, mean: profile.flaggedSeconds.mean * inputs.operatorTime }
    };
    return [id, inputs.setEvasion ? { ...scaled, signatureRecall: 1 - inputs.evasion } : scaled];
  })) as Record<ArchetypeId, ArchetypeProfile>;
  const position = defaultGenuine.position;
  const placed = position.handset + position.network;
  const profiles: FloodProfiles = {
    genuine: {
      ...defaultGenuine,
      campaignSignatureShare: inputs.sharedOrigin,
      position: {
        handset: (1 - inputs.genuineNoPosition) * (position.handset / placed),
        network: (1 - inputs.genuineNoPosition) * (position.network / placed),
        none: inputs.genuineNoPosition
      }
    },
    archetypes,
    operations: {
      ...defaultOperations,
      supervisorApprovalSeconds: inputs.approvalMinutes * 60,
      lane: { ...defaultOperations.lane, fairShare: inputs.laneShare }
    }
  };
  return {
    ...defaultStudySettings,
    presetId: inputs.presetId,
    intensity: inputs.intensity,
    noPositionShare: inputs.setNoPosition ? inputs.noPositionShare : null,
    aiPlaneUp: inputs.aiPlaneUp,
    adaptiveRotation: inputs.adaptiveRotation,
    profiles,
    reps
  };
};
