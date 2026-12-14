import { calibratedModel, intervalOf, type Interval, type NetworkModel } from "../capacity/queue-sim.js";
import { runFlood, type FloodRun, type GroupStats } from "./engine.js";
import { presetById, presets, rungById, rungs, type PresetId, type Rung, type RungId } from "./ladder.js";
import { defaultProfiles, generateFloodDay, type FloodProfiles, type FloodScenario } from "./traffic.js";
import { archetypeIds, callerKinds, type ArchetypeId, type ArchetypeProfile, type Wave } from "./types.js";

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
}

export const defaultStudySettings: StudySettings = {
  presetId: "ai-voice", intensity: 1, noPositionShare: null, aiPlaneUp: true, profiles: defaultProfiles, reps: 6, seed: "northstar-flood"
};

export const assertSettings = (settings: StudySettings): void => {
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
    ...(settings.noPositionShare === null ? {} : { noPositionShare: settings.noPositionShare })
  }));
  return { baseline: preset.baseline, waves };
};

/** One measure over the replications: the mean and the 95 % interval of the mean. */
export type Measure = Interval;

export interface RungSummary {
  rung: Rung;
  /** Of the genuine callers whose first call fell in the flood's window: the share who had a person on the line within 30 s of dialling. */
  within30: Measure;
  /** The share who never got a person: hung up on their last try, still waiting at the end, or released by mistake. */
  notReached: Measure;
  /** Genuine callers whose call would have become a task, and who were not reached. A count, not a share. */
  emergenciesNotReached: Measure;
  /** Seconds from first dial to an answer, 95th percentile, over the callers who were reached. Read it with `notReached`. */
  p95TimeToReach: Measure;
  /** Genuine callers who cannot be placed on a map. */
  unlocatable: { persons: Measure; notReached: Measure };
  /** Genuine callers who were put in the slow lane: the price of a lane. */
  inSlowLane: { persons: Measure; notReached: Measure };
  /** The share of operator time spent on rogue callers over the day. */
  rogueShare: Measure;
  /** Genuine callers who could not speak and were released as part of a campaign, over the day. */
  releasedWrongly: Measure;
  /** Answered rogue calls that name a real address and claim an emergency. */
  humanJudgementCalls: Measure;
  peakAssistedSessions: Measure;
  peakWaiting: Measure;
  /** What the Agency's own statistic would show: of every call answered in the day, the share answered within 30 s. */
  agencyWithin30: Measure;
  /** The seconds of the day at which each step first happened, the median over the days in which it happened; null when it never did. */
  timing: { overloadDeclaredAt: number | null; firstDetectionAt: number | null; firstApprovalAt: number | null; callInAt: number | null; firstThrottleAt: number | null };
}

export interface Study {
  settings: StudySettings;
  scenario: FloodScenario;
  /** Who is in the day, averaged over the replications. */
  callers: { genuine: number; nuisance: number; rogue: number; attempts: number };
  /** The same day without the flood and without any defence, for reference. */
  quiet: { within30: Measure; p95TimeToReach: Measure };
  rungs: RungSummary[];
  /** The replication with the median share reached within 30 s as today, run again with a timeline for every rung. */
  representative: { replication: number; runs: FloodRun[] };
}

const share = (part: number, whole: number): number => (whole === 0 ? 0 : part / whole);
const lost = (group: GroupStats): number => group.gaveUp + group.stillWaiting + group.releasedWrongly;

const median = (values: readonly number[]): number | null => {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** The numbers one simulated day gives for one rung. */
interface Sample {
  within30: number;
  notReached: number;
  emergenciesNotReached: number;
  p95TimeToReach: number;
  unlocatablePersons: number;
  unlocatableNotReached: number;
  slowLanePersons: number;
  slowLaneNotReached: number;
  rogueShare: number;
  releasedWrongly: number;
  humanJudgementCalls: number;
  peakAssistedSessions: number;
  peakWaiting: number;
  agencyWithin30: number;
  overloadDeclaredAt: number | null;
  firstDetectionAt: number | null;
  firstApprovalAt: number | null;
  callInAt: number | null;
  firstThrottleAt: number | null;
}

export const sampleOf = (run: FloodRun): Sample => {
  const window = run.genuine.window;
  let answered = 0;
  let within30 = 0;
  for (const kind of callerKinds) {
    answered += run.byKind[kind].answeredAttempts;
    within30 += run.byKind[kind].answeredWithin30;
  }
  const { mitigation } = run;
  const first = (values: { at: number }[]): number | null => (values.length ? Math.min(...values.map((item) => item.at)) : null);
  return {
    within30: share(window.reachedWithin30, window.persons),
    notReached: share(lost(window), window.persons),
    emergenciesNotReached: lost(run.genuineNeedingUnit.window),
    p95TimeToReach: window.timeToReach.p95,
    unlocatablePersons: run.genuineNoPosition.window.persons,
    unlocatableNotReached: share(lost(run.genuineNoPosition.window), run.genuineNoPosition.window.persons),
    slowLanePersons: run.genuineInSlowLane.window.persons,
    slowLaneNotReached: share(lost(run.genuineInSlowLane.window), run.genuineInSlowLane.window.persons),
    rogueShare: run.operator.rogueShare,
    releasedWrongly: run.genuine.day.releasedWrongly,
    humanJudgementCalls: run.humanJudgementCalls,
    peakAssistedSessions: run.peakAssistedSessions,
    peakWaiting: run.operator.peakWaiting,
    agencyWithin30: share(within30, answered) * 100,
    overloadDeclaredAt: mitigation.overloadDeclaredAt,
    firstDetectionAt: first(mitigation.detections),
    firstApprovalAt: first(mitigation.approvals),
    callInAt: mitigation.callInAt,
    firstThrottleAt: first(mitigation.throttles)
  };
};

const summarise = (rung: Rung, samples: readonly Sample[]): RungSummary => {
  const interval = (pick: (sample: Sample) => number): Measure => intervalOf(samples.map(pick));
  const when = (pick: (sample: Sample) => number | null): number | null => {
    const seen = samples.flatMap((sample) => { const value = pick(sample); return value === null ? [] : [value]; });
    return seen.length * 2 >= samples.length ? median(seen) : null;
  };
  return {
    rung,
    within30: interval((sample) => sample.within30),
    notReached: interval((sample) => sample.notReached),
    emergenciesNotReached: interval((sample) => sample.emergenciesNotReached),
    p95TimeToReach: interval((sample) => sample.p95TimeToReach),
    unlocatable: { persons: interval((sample) => sample.unlocatablePersons), notReached: interval((sample) => sample.unlocatableNotReached) },
    inSlowLane: { persons: interval((sample) => sample.slowLanePersons), notReached: interval((sample) => sample.slowLaneNotReached) },
    rogueShare: interval((sample) => sample.rogueShare),
    releasedWrongly: interval((sample) => sample.releasedWrongly),
    humanJudgementCalls: interval((sample) => sample.humanJudgementCalls),
    peakAssistedSessions: interval((sample) => sample.peakAssistedSessions),
    peakWaiting: interval((sample) => sample.peakWaiting),
    agencyWithin30: interval((sample) => sample.agencyWithin30),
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

/**
 * Fires the flood at every rung of the ladder on the same simulated days. Each day is drawn once and replayed under every
 * defence, so a difference between two rungs is caused by the defence alone, and the interval of a difference is narrow.
 */
export const runStudy = (settings: StudySettings, model: NetworkModel = calibratedModel(), rungSet: readonly Rung[] = rungs): Study => {
  assertSettings(settings);
  const scenario = scenarioFor(settings);
  const quietScenario: FloodScenario = { baseline: scenario.baseline, waves: [] };
  const samples: Sample[][] = rungSet.map(() => []);
  const quiet: Sample[] = [];
  const callers = { genuine: 0, nuisance: 0, rogue: 0, attempts: 0 };

  for (let replication = 0; replication < settings.reps; replication += 1) {
    const seed = replicationSeed(settings, replication);
    const draws = generateFloodDay(seed, model, scenario, settings.profiles);
    for (let person = 0; person < draws.persons; person += 1) {
      const kind = callerKinds[draws.kind[person]];
      if (kind === "genuine") callers.genuine += 1;
      else if (kind === "nuisance") callers.nuisance += 1;
      else callers.rogue += 1;
    }
    callers.attempts += draws.attempts;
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
  }

  const reps = settings.reps;
  const asToday = samples[0].map((sample) => sample.within30);
  const middle = [...asToday.keys()].sort((a, b) => asToday[a] - asToday[b])[(reps - 1) >> 1];
  const seed = replicationSeed(settings, middle);
  const draws = generateFloodDay(seed, model, scenario, settings.profiles);
  const runs = rungSet.map((rung) => runFlood({
    draws, model, profiles: settings.profiles, scenario, defences: rung.defences, aiPlaneUp: settings.aiPlaneUp, timeline: true
  }));

  return {
    settings,
    scenario,
    callers: {
      genuine: callers.genuine / reps, nuisance: callers.nuisance / reps, rogue: callers.rogue / reps, attempts: callers.attempts / reps
    },
    quiet: { within30: intervalOf(quiet.map((sample) => sample.within30)), p95TimeToReach: intervalOf(quiet.map((sample) => sample.p95TimeToReach)) },
    rungs: rungSet.map((rung, index) => summarise(rung, samples[index])),
    representative: { replication: middle, runs }
  };
};

export interface MatrixCell {
  preset: PresetId;
  rung: RungId;
  within30: Measure;
  emergenciesNotReached: Measure;
  slowLaneNotReached: Measure;
  slowLanePersons: Measure;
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
      const summary = summarise(rung, samples[index]);
      return {
        preset: preset.id, rung: rung.id, within30: summary.within30, emergenciesNotReached: summary.emergenciesNotReached,
        slowLaneNotReached: summary.inSlowLane.notReached, slowLanePersons: summary.inSlowLane.persons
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

export interface SensitivityRow {
  id: string;
  label: string;
  low: { label: string; within30: number; emergenciesNotReached: number };
  high: { label: string; within30: number; emergenciesNotReached: number };
  /** The spread of the share reached within 30 s between the low and the high setting. */
  swing: number;
}

export interface Sensitivity {
  rung: RungId;
  settings: StudySettings;
  base: { within30: number; emergenciesNotReached: number };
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

const meanOf = (settings: StudySettings, rung: Rung, model: NetworkModel): { within30: number; emergenciesNotReached: number } => {
  const scenario = scenarioFor(settings);
  let within30 = 0;
  let emergencies = 0;
  for (let replication = 0; replication < settings.reps; replication += 1) {
    const draws = generateFloodDay(replicationSeed(settings, replication), model, scenario, settings.profiles);
    const sample = sampleOf(runFlood({ draws, model, profiles: settings.profiles, scenario, defences: rung.defences, aiPlaneUp: settings.aiPlaneUp }));
    within30 += sample.within30;
    emergencies += sample.emergenciesNotReached;
  }
  return { within30: within30 / settings.reps, emergenciesNotReached: emergencies / settings.reps };
};

/**
 * Which unknown the answer hangs on. Each assumption is moved alone to a low and a high value and the share of genuine callers
 * reached within 30 s is read again at the chosen rung; the rows are ordered by how far it moves.
 */
export function* sensitivitySteps(
  settings: StudySettings, rungId: RungId, model: NetworkModel = calibratedModel()
): Generator<{ base: { within30: number; emergenciesNotReached: number } } | { row: SensitivityRow }, void, void> {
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
        swing: Math.abs(high.within30 - low.within30)
      }
    };
  }
}

export const runSensitivity = (settings: StudySettings, rungId: RungId, model: NetworkModel = calibratedModel()): Sensitivity => {
  let base = { within30: 0, emergenciesNotReached: 0 };
  const rows: SensitivityRow[] = [];
  for (const step of sensitivitySteps(settings, rungId, model)) {
    if ("base" in step) base = step.base;
    else rows.push(step.row);
  }
  rows.sort((a, b) => b.swing - a.swing);
  return { rung: rungId, settings, base, rows };
};
