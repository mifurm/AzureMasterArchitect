import { calibratedModel, intervalOf, type Interval, type NetworkModel } from "../capacity/queue-sim.js";
import { runFlood, type FloodRun } from "./engine.js";
import { presetById, presets, rungById, rungs, type PresetId, type Rung, type RungId } from "./ladder.js";
import { firstAtOrAfter, lost, middleDay, share, typicalDay } from "./measures.js";
import { countByKind, defaultProfiles, generateFloodDay, type FloodProfiles, type FloodScenario } from "./traffic.js";
import { archetypeIds, type ArchetypeId, type ArchetypeProfile, type Wave } from "./types.js";

/** What the screen sets: which flood, how big, whether the AI plane is up, and every assumption behind it. */
export interface StudySettings {
  presetId: PresetId;
  /** Multiplies the size of every wave. */
  intensity: number;
  /** Replaces the share of rogue calls that cannot be placed on a map; null keeps each archetype's own. */
  noPositionShare: number | null;
  aiPlaneUp: boolean;
  profiles: FloodProfiles;
  /** Simulated days per defence. */
  reps: number;
  seed: string;
  /** When true, the attacker rotates half of subsequent campaign calls to fresh origins after detection/throttle. */
  adaptiveRotation?: boolean;
}

export const defaultStudySettings: StudySettings = {
  presetId: "ai-voice", intensity: 1, noPositionShare: null, aiPlaneUp: true, profiles: defaultProfiles, reps: 6, seed: "northstar-flood", adaptiveRotation: false
};

const assertSettings = (settings: StudySettings): void => {
  if (!Number.isInteger(settings.reps) || settings.reps < 1) throw new RangeError("reps must be a positive whole number");
  if (!Number.isFinite(settings.intensity) || settings.intensity < 0) throw new RangeError("intensity must be >= 0");
  if (settings.noPositionShare !== null && (!Number.isFinite(settings.noPositionShare) || settings.noPositionShare < 0 || settings.noPositionShare > 1)) {
    throw new RangeError("noPositionShare must be between 0 and 1");
  }
};

/** The scenario a set of settings stands for: the preset's day and waves, scaled and with the position share applied. */
export const scenarioFor = (settings: StudySettings): FloodScenario => {
  const preset = presetById(settings.presetId);
  const waves: Wave[] = preset.waves.map((wave) => ({
    ...wave,
    initiationsPerHour: wave.initiationsPerHour * settings.intensity,
    ...(settings.noPositionShare === null ? {} : { noPositionShare: settings.noPositionShare }),
    ...(settings.adaptiveRotation ? { adaptiveRotation: true } : {})
  }));
  return { baseline: preset.baseline, waves };
};

/** One measure over the replications: the mean and the 95 % interval of the mean. */
export type Measure = Interval;

export interface RungSummary {
  rung: Rung;
  /** Of the genuine callers whose first call fell in the flood's window: the share who had a person on the line within 30 s of dialling. */
  within30: Measure;
  /**
   * The same share minus the rung before it (none for the first rung) and minus the first rung, day by day on the same draws.
   * Because both are on the same calls, these intervals are far narrower than the intervals of the shares themselves.
   * `needingUnitOverPrevious` is the same paired difference for the callers who needed a unit and were not reached, in callers
   * a day: a rung that raises the share and the callers left without a unit together shows here.
   */
  gain: { overPrevious: Measure | null; overNone: Measure; needingUnitOverPrevious: Measure | null };
  /** The share who never got a person: hung up on their last try, still waiting at the end, or released by mistake. */
  notReached: Measure;
  /**
   * Genuine callers whose call would have become a task for an authority (a unit needed) and who were not reached, over the
   * flood's window: a count, not a share. Not every one of them is an emergency, and it is not a count of emergencies.
   */
  emergenciesNotReached: Measure;
  /** Genuine callers who cannot be placed on a map. */
  unlocatable: { persons: Measure; notReached: Measure };
  /** Genuine callers who were put in the slow lane: the price of a lane. */
  inSlowLane: { persons: Measure; notReached: Measure };
  /** Genuine callers on a throttled origin whose calls the carrier's block removed: the price of a throttle. */
  throttled: { persons: Measure; notReached: Measure };
  /** The share of operator time spent on rogue callers over the day. */
  rogueShare: Measure;
  /** Genuine callers who could not speak and were released as part of a campaign, over the day. */
  releasedWrongly: Measure;
  /** Answered rogue calls that name a real address and claim an emergency. */
  humanJudgementCalls: Measure;
  /** Modelled false dispatches from unlocated fake emergency claims. */
  falseDispatches: Measure;
  peakAssistedSessions: Measure;
  /** Calls dialled in the day, redials included: what the flood and the callers' own tries made of the telephone line. */
  callsDialled: Measure;
  /**
   * The seconds of the day at which each step first happened at or after the start of the flood, the median over the days in
   * which it happened; null when it did not happen in at least half of them.
   */
  timing: { overloadDeclaredAt: number | null; firstDetectionAt: number | null; firstApprovalAt: number | null; callInAt: number | null; firstThrottleAt: number | null };
}

export interface Study {
  settings: StudySettings;
  scenario: FloodScenario;
  /** Who is in the day, averaged over the replications. */
  callers: { genuine: number; nuisance: number; rogue: number };
  /** The same day without the flood and without any defence, for reference. */
  quiet: { within30: Measure };
  rungs: RungSummary[];
  /** The replication with the median share reached within 30 s with no defence, run again with a timeline for every rung. */
  representative: { replication: number; runs: FloodRun[] };
}

/** The numbers one simulated day gives for one rung. */
interface Sample {
  within30: number;
  notReached: number;
  emergenciesNotReached: number;
  unlocatablePersons: number;
  unlocatableNotReached: number;
  slowLanePersons: number;
  slowLaneNotReached: number;
  throttledPersons: number;
  throttledNotReached: number;
  /** Genuine callers held in a slow lane, cut off by a throttle or released by mistake on a flag, who never got a person (each counted once). */
  casualties: number;
  rogueShare: number;
  releasedWrongly: number;
  humanJudgementCalls: number;
  falseDispatches: number;
  peakAssistedSessions: number;
  callsDialled: number;
  overloadDeclaredAt: number | null;
  firstDetectionAt: number | null;
  firstApprovalAt: number | null;
  callInAt: number | null;
  firstThrottleAt: number | null;
}

const sampleOf = (run: FloodRun): Sample => {
  const window = run.genuine.window;
  const { mitigation } = run;
  // What happened before the flood (a busy morning, say) is not a step of the response to it.
  const from = run.window.startSecond;
  const firstFrom = (values: readonly number[]): number | null => firstAtOrAfter(values, from);
  const times = (values: readonly { at: number }[]): number[] => values.map((item) => item.at);
  return {
    within30: share(window.reachedWithin30, window.persons),
    notReached: share(lost(window), window.persons),
    emergenciesNotReached: lost(run.genuineNeedingUnit.window),
    unlocatablePersons: run.genuineNoPosition.window.persons,
    unlocatableNotReached: share(lost(run.genuineNoPosition.window), run.genuineNoPosition.window.persons),
    slowLanePersons: run.genuineInSlowLane.window.persons,
    slowLaneNotReached: share(lost(run.genuineInSlowLane.window), run.genuineInSlowLane.window.persons),
    throttledPersons: run.genuineThrottled.window.persons,
    throttledNotReached: share(lost(run.genuineThrottled.window), run.genuineThrottled.window.persons),
    casualties: lost(run.genuineHurt.window),
    rogueShare: run.operator.rogueShare,
    releasedWrongly: run.genuine.day.releasedWrongly,
    humanJudgementCalls: run.humanJudgementCalls,
    falseDispatches: run.falseDispatches,
    peakAssistedSessions: run.peakAssistedSessions,
    callsDialled: run.attempts.dialled,
    overloadDeclaredAt: firstFrom(mitigation.overloads),
    firstDetectionAt: firstFrom(times(mitigation.detections)),
    firstApprovalAt: firstFrom(times(mitigation.approvals)),
    callInAt: firstFrom(mitigation.callIns),
    firstThrottleAt: firstFrom(times(mitigation.throttles))
  };
};

const summarise = (rung: Rung, samples: readonly Sample[], previous: readonly Sample[] | null, none: readonly Sample[]): RungSummary => {
  const interval = (pick: (sample: Sample) => number): Measure => intervalOf(samples.map(pick));
  const difference = (other: readonly Sample[], pick: (sample: Sample) => number = (sample) => sample.within30): Measure =>
    intervalOf(samples.map((sample, index) => pick(sample) - pick(other[index])));
  const when = (pick: (sample: Sample) => number | null): number | null =>
    typicalDay(samples.flatMap((sample) => { const value = pick(sample); return value === null ? [] : [value]; }), samples.length);
  return {
    rung,
    within30: interval((sample) => sample.within30),
    gain: {
      overPrevious: previous ? difference(previous) : null,
      overNone: difference(none),
      needingUnitOverPrevious: previous ? difference(previous, (sample) => sample.emergenciesNotReached) : null
    },
    notReached: interval((sample) => sample.notReached),
    emergenciesNotReached: interval((sample) => sample.emergenciesNotReached),
    unlocatable: { persons: interval((sample) => sample.unlocatablePersons), notReached: interval((sample) => sample.unlocatableNotReached) },
    inSlowLane: { persons: interval((sample) => sample.slowLanePersons), notReached: interval((sample) => sample.slowLaneNotReached) },
    throttled: { persons: interval((sample) => sample.throttledPersons), notReached: interval((sample) => sample.throttledNotReached) },
    rogueShare: interval((sample) => sample.rogueShare),
    releasedWrongly: interval((sample) => sample.releasedWrongly),
    humanJudgementCalls: interval((sample) => sample.humanJudgementCalls),
    falseDispatches: interval((sample) => sample.falseDispatches),
    peakAssistedSessions: interval((sample) => sample.peakAssistedSessions),
    callsDialled: interval((sample) => sample.callsDialled),
    timing: {
      overloadDeclaredAt: when((sample) => sample.overloadDeclaredAt),
      firstDetectionAt: when((sample) => sample.firstDetectionAt),
      firstApprovalAt: when((sample) => sample.firstApprovalAt),
      callInAt: when((sample) => sample.callInAt),
      firstThrottleAt: when((sample) => sample.firstThrottleAt)
    }
  };
};

const replicationSeed = (settings: StudySettings, replication: number): string => `${settings.seed}:${settings.presetId}:rep${replication}`;

/** How far a study has got: simulated days done of the days asked for. */
export interface StudyProgress {
  done: number;
  of: number;
}

/**
 * Fires the flood at every rung of the ladder on the same simulated days, one day at a time so that a screen can breathe
 * between them. Each day is drawn once and replayed under every defence, so a difference between two rungs is caused by the
 * defence alone, and `gain` says how far each rung moves the share over the one before it, day by day.
 */
export function* studySteps(
  settings: StudySettings, model: NetworkModel = calibratedModel(), rungSet: readonly Rung[] = rungs
): Generator<StudyProgress, Study, void> {
  assertSettings(settings);
  const scenario = scenarioFor(settings);
  const quietScenario: FloodScenario = { baseline: scenario.baseline, waves: [] };
  const samples: Sample[][] = rungSet.map(() => []);
  const quiet: Sample[] = [];
  const callers = { genuine: 0, nuisance: 0, rogue: 0 };

  for (let replication = 0; replication < settings.reps; replication += 1) {
    const seed = replicationSeed(settings, replication);
    const draws = generateFloodDay(seed, model, scenario, settings.profiles);
    const census = countByKind(draws);
    callers.genuine += census.genuine;
    callers.nuisance += census.nuisance;
    callers.rogue += archetypeIds.reduce((sum, id) => sum + census[id], 0);
    rungSet.forEach((rung, index) => {
      samples[index].push(sampleOf(runFlood({
        draws, model, profiles: settings.profiles, scenario, defences: rung.defences, aiPlaneUp: settings.aiPlaneUp
      })));
    });
    const quietDraws = generateFloodDay(seed, model, quietScenario, settings.profiles);
    // The quiet day is the window of the real flood, so the comparison is like for like.
    quiet.push(sampleOf(runFlood({
      draws: quietDraws, model, profiles: settings.profiles, scenario: { ...quietScenario, waves: scenario.waves },
      defences: rungSet[0].defences, aiPlaneUp: settings.aiPlaneUp
    })));
    yield { done: replication + 1, of: settings.reps };
  }

  const reps = settings.reps;
  const middle = middleDay(samples[0].map((sample) => sample.within30));
  const seed = replicationSeed(settings, middle);
  const draws = generateFloodDay(seed, model, scenario, settings.profiles);
  const runs = rungSet.map((rung) => runFlood({
    draws, model, profiles: settings.profiles, scenario, defences: rung.defences, aiPlaneUp: settings.aiPlaneUp, timeline: true
  }));

  return {
    settings,
    scenario,
    callers: { genuine: callers.genuine / reps, nuisance: callers.nuisance / reps, rogue: callers.rogue / reps },
    quiet: { within30: intervalOf(quiet.map((sample) => sample.within30)) },
    rungs: rungSet.map((rung, index) => summarise(rung, samples[index], index > 0 ? samples[index - 1] : null, samples[0])),
    representative: { replication: middle, runs }
  };
}

/** The whole study at once, for tests and scripts. A screen uses `studySteps`. */
export const runStudy = (settings: StudySettings, model: NetworkModel = calibratedModel(), rungSet: readonly Rung[] = rungs): Study => {
  const steps = studySteps(settings, model, rungSet);
  for (;;) {
    const next = steps.next();
    if (next.done) return next.value;
  }
};

export interface MatrixCell {
  preset: PresetId;
  rung: RungId;
  within30: Measure;
  emergenciesNotReached: Measure;
  slowLaneNotReached: Measure;
  slowLanePersons: Measure;
  /** The share of the genuine callers who cannot be located that never got through. */
  unlocatableNotReached: Measure;
}

export interface Matrix {
  settings: StudySettings;
  presets: PresetId[];
  rungs: RungId[];
  cells: MatrixCell[];
}

/** One preset's row of the matrix at a time, so that a screen can let the browser breathe between rows. */
export function* matrixSteps(settings: StudySettings, model: NetworkModel = calibratedModel()): Generator<MatrixCell[], void, void> {
  assertSettings(settings);
  for (const preset of presets) {
    const scenario = scenarioFor({ ...settings, presetId: preset.id });
    const samples: Sample[][] = rungs.map(() => []);
    for (let replication = 0; replication < settings.reps; replication += 1) {
      const draws = generateFloodDay(replicationSeed({ ...settings, presetId: preset.id }, replication), model, scenario, settings.profiles);
      rungs.forEach((rung, index) => {
        samples[index].push(sampleOf(runFlood({ draws, model, profiles: settings.profiles, scenario, defences: rung.defences, aiPlaneUp: settings.aiPlaneUp })));
      });
    }
    yield rungs.map((rung, index) => {
      const summary = summarise(rung, samples[index], index > 0 ? samples[index - 1] : null, samples[0]);
      return {
        preset: preset.id, rung: rung.id, within30: summary.within30, emergenciesNotReached: summary.emergenciesNotReached,
        slowLaneNotReached: summary.inSlowLane.notReached, slowLanePersons: summary.inSlowLane.persons,
        unlocatableNotReached: summary.unlocatable.notReached
      };
    });
  }
}

/** Every flood against every rung: which defence works against which attack, and which attack nothing here stops. */
export const runMatrix = (settings: StudySettings, model: NetworkModel = calibratedModel()): Matrix => {
  const cells: MatrixCell[] = [];
  for (const row of matrixSteps(settings, model)) cells.push(...row);
  return { settings, presets: presets.map((preset) => preset.id), rungs: rungs.map((rung) => rung.id), cells };
};

/** What one setting of an assumption gives at the chosen rung. */
export interface SensitivityPoint {
  /** The share of genuine callers reached within 30 s. */
  within30: number;
  emergenciesNotReached: number;
  /** Genuine callers per day who were held in a slow lane, cut off by a throttle or released by mistake on a flag, and never got a person: what the rung's own measure cost. */
  casualties: number;
}

export interface SensitivityRow {
  id: string;
  label: string;
  low: { label: string } & SensitivityPoint;
  high: { label: string } & SensitivityPoint;
  /** The spread of the share reached within 30 s between the low and the high setting. */
  swing: number;
  /** The spread of the callers hurt by the rung's own measure: how far the price moves. */
  priceSwing: number;
}

export interface Sensitivity {
  rung: RungId;
  settings: StudySettings;
  base: SensitivityPoint;
  rows: SensitivityRow[];
}

const withArchetypes = (profiles: FloodProfiles, change: (profile: ArchetypeProfile) => ArchetypeProfile): FloodProfiles => ({
  ...profiles,
  archetypes: Object.fromEntries(archetypeIds.map((id) => [id, change(profiles.archetypes[id])])) as Record<ArchetypeId, ArchetypeProfile>
});

const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

interface Knob {
  id: string;
  label: string;
  lowLabel: string;
  highLabel: string;
  apply(profiles: FloodProfiles, side: "low" | "high"): FloodProfiles;
}

/** The assumptions the result may hang on, each moved one at a time to a low and a high value. */
const knobs: readonly Knob[] = [
  {
    id: "unflagged-seconds", label: "Operator seconds on an unflagged rogue call", lowLabel: "half", highLabel: "double",
    apply: (profiles, side) => withArchetypes(profiles, (profile) => ({
      ...profile, operatorSeconds: { ...profile.operatorSeconds, mean: profile.operatorSeconds.mean * (side === "low" ? 0.5 : 2) }
    }))
  },
  {
    id: "flagged-seconds", label: "Operator seconds on a flagged call", lowLabel: "half", highLabel: "double",
    apply: (profiles, side) => withArchetypes(profiles, (profile) => ({
      ...profile, flaggedSeconds: { ...profile.flaggedSeconds, mean: profile.flaggedSeconds.mean * (side === "low" ? 0.5 : 2) }
    }))
  },
  {
    id: "evasion", label: "Share of the campaign that evades its signature", lowLabel: "half", highLabel: "double",
    apply: (profiles, side) => withArchetypes(profiles, (profile) => ({
      ...profile, signatureRecall: 1 - clamp((1 - profile.signatureRecall) * (side === "low" ? 0.5 : 2), 0, 0.95)
    }))
  },
  {
    id: "genuine-no-position", label: "Genuine calls with no usable position", lowLabel: "1 %", highLabel: "15 %",
    apply: (profiles, side) => {
      const none = side === "low" ? 0.01 : 0.15;
      const position = profiles.genuine.position;
      const placed = position.handset + position.network;
      return {
        ...profiles,
        genuine: { ...profiles.genuine, position: { handset: (1 - none) * (position.handset / placed), network: (1 - none) * (position.network / placed), none } }
      };
    }
  },
  {
    id: "approval", label: "Supervisor approves a lane", lowLabel: "1 min", highLabel: "10 min",
    apply: (profiles, side) => ({ ...profiles, operations: { ...profiles.operations, supervisorApprovalSeconds: side === "low" ? 60 : 600 } })
  },
  {
    id: "false-dispatch-rate", label: "False dispatches from unlocated hoaxes", lowLabel: "0.5 %", highLabel: "10 %",
    apply: (profiles, side) => ({ ...profiles, operations: { ...profiles.operations, falseDispatchRate: side === "low" ? 0.005 : 0.1 } })
  },
  {
    id: "overload-level", label: "Service level that counts as an overload", lowLabel: "50 %", highLabel: "85 %",
    apply: (profiles, side) => ({
      ...profiles, operations: { ...profiles.operations, overload: { ...profiles.operations.overload, serviceLevelBelow: side === "low" ? 0.5 : 0.85 } }
    })
  },
  {
    id: "overload-volume", label: "Volume above the usual that counts as a surge", lowLabel: "×1.2", highLabel: "×2",
    apply: (profiles, side) => ({
      ...profiles, operations: { ...profiles.operations, overload: { ...profiles.operations.overload, arrivalsAbove: side === "low" ? 1.2 : 2 } }
    })
  },
  {
    id: "detector-calls", label: "Calls the detector needs", lowLabel: "6", highLabel: "30",
    apply: (profiles, side) => ({
      ...profiles, operations: { ...profiles.operations, detector: { ...profiles.operations.detector, minMatches: side === "low" ? 6 : 30 } }
    })
  },
  {
    id: "buckets", label: "How finely a call's origin is described", lowLabel: "100 buckets", highLabel: "1,000",
    apply: (profiles, side) => ({ ...profiles, operations: { ...profiles.operations, signatureBuckets: side === "low" ? 100 : 1_000 } })
  },
  {
    id: "shared-origin", label: "Genuine callers who share the campaign's origin", lowLabel: "0.25 %", highLabel: "10 %",
    apply: (profiles, side) => ({ ...profiles, genuine: { ...profiles.genuine, campaignSignatureShare: side === "low" ? 0.0025 : 0.1 } })
  },
  {
    id: "release-bias", label: "How often an operator trusts a wrong flag", lowLabel: "2 %", highLabel: "50 %",
    apply: (profiles, side) => ({ ...profiles, operations: { ...profiles.operations, releaseBias: side === "low" ? 0.02 : 0.5 } })
  },
  {
    id: "silent-share", label: "Genuine callers who cannot speak", lowLabel: "0.2 %", highLabel: "2 %",
    apply: (profiles, side) => ({ ...profiles, genuine: { ...profiles.genuine, silentShare: side === "low" ? 0.002 : 0.02 } })
  },
  {
    id: "lane-share", label: "Slow lane's guaranteed share of service", lowLabel: "2 %", highLabel: "30 %",
    apply: (profiles, side) => ({ ...profiles, operations: { ...profiles.operations, lane: { ...profiles.operations.lane, fairShare: side === "low" ? 0.02 : 0.3 } } })
  },
  {
    id: "call-in-delay", label: "Surge call-in delay", lowLabel: "15 min", highLabel: "90 min",
    apply: (profiles, side) => ({
      ...profiles, operations: { ...profiles.operations, callIn: { ...profiles.operations.callIn, delaySeconds: side === "low" ? 900 : 5_400 } }
    })
  },
  {
    id: "patience", label: "How long a genuine caller waits before hanging up", lowLabel: "45 s", highLabel: "2 min",
    apply: (profiles, side) => ({ ...profiles, genuine: { ...profiles.genuine, patience: { ...profiles.genuine.patience, mean: side === "low" ? 45 : 120 } } })
  },
  {
    id: "redial", label: "Genuine callers who dial again", lowLabel: "half as many", highLabel: "all",
    apply: (profiles, side) => ({
      ...profiles,
      genuine: {
        ...profiles.genuine,
        redial: {
          ...profiles.genuine.redial,
          probabilityUnit: side === "low" ? profiles.genuine.redial.probabilityUnit / 2 : 1,
          probabilityOther: side === "low" ? profiles.genuine.redial.probabilityOther / 2 : 1
        }
      }
    })
  }
];

/** How many assumptions the sensitivity moves, so that a screen can say how far it has got. */
export const sensitivityKnobCount = knobs.length;

const meanOf = (settings: StudySettings, rung: Rung, model: NetworkModel): SensitivityPoint => {
  const scenario = scenarioFor(settings);
  let within30 = 0;
  let emergencies = 0;
  let casualties = 0;
  for (let replication = 0; replication < settings.reps; replication += 1) {
    const draws = generateFloodDay(replicationSeed(settings, replication), model, scenario, settings.profiles);
    const sample = sampleOf(runFlood({ draws, model, profiles: settings.profiles, scenario, defences: rung.defences, aiPlaneUp: settings.aiPlaneUp }));
    within30 += sample.within30;
    emergencies += sample.emergenciesNotReached;
    casualties += sample.casualties;
  }
  return { within30: within30 / settings.reps, emergenciesNotReached: emergencies / settings.reps, casualties: casualties / settings.reps };
};

/**
 * Which unknown the answer hangs on. Each assumption is moved alone to a low and a high value, and at the chosen rung both the
 * share of genuine callers reached within 30 s and the number of genuine callers hurt by the rung's own measure are read
 * again. The rows are ordered by how far the first moves; the screen also orders them by how far the second moves.
 */
export function* sensitivitySteps(
  settings: StudySettings, rungId: RungId, model: NetworkModel = calibratedModel()
): Generator<{ base: SensitivityPoint } | { row: SensitivityRow }, void, void> {
  assertSettings(settings);
  const rung = rungById(rungId);
  yield { base: meanOf(settings, rung, model) };
  for (const knob of knobs) {
    const low = meanOf({ ...settings, profiles: knob.apply(settings.profiles, "low") }, rung, model);
    const high = meanOf({ ...settings, profiles: knob.apply(settings.profiles, "high") }, rung, model);
    yield {
      row: {
        id: knob.id, label: knob.label,
        low: { label: knob.lowLabel, ...low },
        high: { label: knob.highLabel, ...high },
        swing: Math.abs(high.within30 - low.within30),
        priceSwing: Math.abs(high.casualties - low.casualties)
      }
    };
  }
}

export const runSensitivity = (settings: StudySettings, rungId: RungId, model: NetworkModel = calibratedModel()): Sensitivity => {
  let base: SensitivityPoint = { within30: 0, emergenciesNotReached: 0, casualties: 0 };
  const rows: SensitivityRow[] = [];
  for (const step of sensitivitySteps(settings, rungId, model)) {
    if ("base" in step) base = step.base;
    else rows.push(step.row);
  }
  rows.sort((a, b) => b.swing - a.swing);
  return { rung: rungId, settings, base, rows };
};
