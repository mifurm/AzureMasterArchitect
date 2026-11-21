import {
  buildConditions, defaultChannelAssumptions, type ChannelCondition
} from "../../../shared/ministry/truth/channel";
import { defaultFlagPolicy, type FlagPolicy } from "../../../shared/ministry/truth/uncertainty";

/** Everything the benchmark lab lets the audience edit. */
export interface LabAssumptions {
  studioScale: number;
  telephonyMultiplier: number;
  noisyMultiplier: number;
  overlapMultiplier: number;
  entityErrorMultiplier: number;
  errorRecall: number;
  falseAlarm: number;
  flagThreshold: number;
  formatChecks: boolean;
  seed: number;
  callsPerLanguage: number;
}

/** Digits are held this much above the word threshold, as in the default policy (0.6 words, 0.7 digits). */
export const digitThresholdMargin = defaultFlagPolicy.digitConfidence - defaultFlagPolicy.tokenConfidence;

export const defaultSeed = 112;
export const defaultCallsPerLanguage = 25;
export const maxCallsPerLanguage = 100;

export const defaultAssumptions = (callsPerLanguage = defaultCallsPerLanguage, seed = defaultSeed): LabAssumptions => ({
  studioScale: defaultChannelAssumptions.studioScale,
  telephonyMultiplier: defaultChannelAssumptions.telephonyMultiplier,
  noisyMultiplier: defaultChannelAssumptions.noisyMultiplier,
  overlapMultiplier: defaultChannelAssumptions.overlapMultiplier,
  entityErrorMultiplier: defaultChannelAssumptions.entityErrorMultiplier,
  errorRecall: defaultChannelAssumptions.errorRecall,
  falseAlarm: defaultChannelAssumptions.falseAlarm,
  flagThreshold: defaultFlagPolicy.tokenConfidence,
  formatChecks: defaultFlagPolicy.flagImplausible,
  seed,
  callsPerLanguage
});

export const conditionsFor = (assumptions: LabAssumptions): ChannelCondition[] =>
  buildConditions({
    studioScale: assumptions.studioScale,
    telephonyMultiplier: assumptions.telephonyMultiplier,
    noisyMultiplier: assumptions.noisyMultiplier,
    overlapMultiplier: assumptions.overlapMultiplier,
    entityErrorMultiplier: assumptions.entityErrorMultiplier,
    errorRecall: assumptions.errorRecall,
    falseAlarm: assumptions.falseAlarm
  });

export const policyFor = (assumptions: LabAssumptions): FlagPolicy => ({
  ...defaultFlagPolicy,
  tokenConfidence: assumptions.flagThreshold,
  digitConfidence: Math.min(0.99, Number((assumptions.flagThreshold + digitThresholdMargin).toFixed(2))),
  flagImplausible: assumptions.formatChecks
});

export const sameAssumptions = (a: LabAssumptions, b: LabAssumptions): boolean =>
  (Object.keys(a) as (keyof LabAssumptions)[]).every((key) => a[key] === b[key]);
