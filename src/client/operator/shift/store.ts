import type { RecordReview, Scenario, SimulationSession, TranscriptLine } from "../../../shared/types";
import { isStaleSession } from "../../session-guard";
import {
  callsToOverflow, incidentNumber, isOpen, isWaiting, maxWaitingCalls, nextArrivalDelay, nextToAnswer, overflowCentreFor, seededRandom,
  templateAt, type CallTemplate, type ShiftCall
} from "./model";
import { hasVoice, type AudioTimeline, type CallAudioPort } from "./audioPort";
import { dueStep, planScript, spokenLines, type ScriptStep } from "./playback";

/**
 * What the operator reads when a request fails. A request that never reached the server (fetch rejects with a TypeError:
 * "Failed to fetch", "Load failed") says that nothing was sent; the server's own refusals are shown as it wrote them.
 */
export const failureText = (caught: unknown, fallback: string): string =>
  caught instanceof TypeError ? "The server could not be reached. Nothing was sent; try again."
    : caught instanceof Error ? caught.message : fallback;

/** The part of the API the shift itself needs; every other operator action is passed to `act` as a function. */
export interface ShiftApi {
  createSession(scenarioId: string): Promise<SimulationSession>;
  scenario(id: string): Promise<Scenario>;
  advance(sessionId: string): Promise<SimulationSession>;
  approveRecord(sessionId: string, review: RecordReview): Promise<SimulationSession>;
}

/** Whether the operator takes calls; being on a call or in wrap-up is derived from the calls, not stored. */
export type Presence = "ready" | "break";
export type Speed = 1 | 2 | 4;

export interface Notice {
  id: number;
  tone: "info" | "warning" | "error";
  /** What happened; the page turns the code into a sentence in the interface language. */
  code: "overflowed" | "queue-full" | "answer-failed" | "assist-off" | "incident-closed";
  params?: Record<string, string | number>;
  at: number;
}

export interface CallRuntime {
  /** `connecting` while the session is created; `live` once the call can advance. */
  phase: "connecting" | "live";
  scenario?: Scenario;
  script?: ScriptStep[];
  session?: SimulationSession;
  /** Lines the caller or operator has already said whose step the server has not committed yet. */
  spoken: TranscriptLine[];
  /** Operations (advance, confirm, approve...) running or queued for this call. */
  pending: number;
  /** The last action the server refused, shown until the next one succeeds. */
  error?: string;
  heldAt?: number;
}

export interface ShiftState {
  calls: ShiftCall[];
  runtime: Record<string, CallRuntime>;
  /** The call the workspace shows; it can be a held or finished call, not only the one on the line. */
  focusId?: string;
  presence: Presence;
  autoArrivals: boolean;
  speed: Speed;
  notices: Notice[];
}

export interface ShiftOptions {
  now?: () => number;
  seed?: number;
  /** The operator's own centre, which an overflowed call never goes back to. */
  centre?: string;
  tickMs?: number;
  autoArrivals?: boolean;
  /** Plays the voice of the calls. Without it the calls are written, as they were before they had a voice. */
  audio?: CallAudioPort;
}

const noticeLifetimeMs = 9_000;
/** After a non-urgent contact is resolved the caller hangs up on their own, a moment after the last word. */
const hangUpDelayMs = 2_500;
/** A failed advance waits this long before it is tried again. */
const retryAfterMs = 3_000;

const initialState = (autoArrivals: boolean): ShiftState => ({
  calls: [], runtime: {}, presence: "ready", autoArrivals, speed: 1, notices: []
});

/** A finished emergency call still needs a human to review its record; a contained non-urgent one does not. */
export const needsRecordReview = (session?: SimulationSession): boolean =>
  !!session?.record && session.record.status !== "approved";

/**
 * The simulated shift of one operator: calls arrive, wait, are answered, played from their scenario script,
 * worked on through the real API, ended and closed. It owns no React and takes its clock and API by injection,
 * so the same code runs in the page and under fake timers in tests.
 */
export class ShiftStore {
  private state: ShiftState;
  private readonly listeners = new Set<() => void>();
  private timer?: ReturnType<typeof setInterval>;
  private readonly chains = new Map<string, Promise<unknown>>();
  private readonly scenarios = new Map<string, Promise<Scenario>>();
  /** Script clocks tick every few hundred milliseconds, so they live outside the state React renders. */
  private readonly clocks = new Map<string, { scriptMs: number; lastTickAt: number }>();
  private readonly resolvedAt = new Map<string, number>();
  private readonly failedAt = new Map<string, number>();
  private random: () => number;
  private readonly seed: number;
  private nextArrivalAt = 0;
  private templateCursor = 0;
  private sequence = 0;
  private noticeSequence = 0;
  private readonly clock: () => number;
  private readonly centre: string;
  private readonly tickMs: number;
  private readonly audio?: CallAudioPort;

  constructor(private readonly api: ShiftApi, options: ShiftOptions = {}) {
    this.audio = options.audio;
    this.clock = options.now ?? Date.now;
    this.seed = options.seed ?? 112;
    this.random = seededRandom(this.seed);
    this.centre = options.centre ?? "Kerava";
    this.tickMs = options.tickMs ?? 250;
    this.state = initialState(options.autoArrivals ?? true);
  }

  getState = (): ShiftState => this.state;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private set(update: (state: ShiftState) => ShiftState) {
    this.state = update(this.state);
    for (const listener of this.listeners) listener();
  }

  private setCall(id: string, patch: Partial<ShiftCall>) {
    this.set(state => ({ ...state, calls: state.calls.map(call => call.id === id ? { ...call, ...patch } : call) }));
  }

  private setRuntime(id: string, runtime: CallRuntime) {
    this.set(state => ({ ...state, runtime: { ...state.runtime, [id]: runtime } }));
  }

  private updateRuntime(id: string, patch: Partial<CallRuntime>) {
    this.set(state => state.runtime[id]
      ? { ...state, runtime: { ...state.runtime, [id]: { ...state.runtime[id], ...patch } } }
      : state);
  }

  notify(tone: Notice["tone"], code: Notice["code"], params?: Notice["params"]) {
    const notice: Notice = { id: ++this.noticeSequence, tone, code, params, at: this.clock() };
    this.set(state => ({ ...state, notices: [...state.notices, notice].slice(-4) }));
  }

  dismissNotice(id: number) {
    this.set(state => ({ ...state, notices: state.notices.filter(notice => notice.id !== id) }));
  }

  start() {
    if (this.timer) return;
    if (!this.state.calls.length && this.state.autoArrivals && this.state.presence === "ready") this.arrive(this.clock());
    this.timer = setInterval(() => this.tick(), this.tickMs);
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  /** A fresh, empty shift: the operator keeps the desk, and the first call rings again. */
  reset() {
    this.audio?.endAll();
    this.chains.clear();
    this.clocks.clear();
    this.resolvedAt.clear();
    this.failedAt.clear();
    this.random = seededRandom(this.seed);
    this.templateCursor = 0;
    this.sequence = 0;
    this.set(state => ({ ...initialState(state.autoArrivals), presence: state.presence, speed: state.speed }));
    if (this.state.autoArrivals && this.state.presence === "ready") this.arrive(this.clock());
  }

  private arrive(now: number, template: CallTemplate = templateAt(this.templateCursor++)) {
    const sequence = ++this.sequence;
    const call: ShiftCall = { id: `call-${sequence}`, template, sequence, state: "waiting", arrivedAt: now };
    this.set(state => ({ ...state, calls: [...state.calls, call] }));
    if (hasVoice(template)) this.audio?.prepare(call.id, template);
    this.nextArrivalAt = now + nextArrivalDelay(this.random);
  }

  /** Puts a specific contact into the queue now, for an instructor or a demonstration. */
  inject(template: CallTemplate) {
    if (this.state.calls.filter(isWaiting).length >= maxWaitingCalls) {
      this.notify("warning", "queue-full");
      return;
    }
    this.arrive(this.clock(), template);
  }

  setPresence(presence: Presence) {
    this.set(state => ({ ...state, presence }));
    if (presence === "ready" && this.state.autoArrivals) this.nextArrivalAt = Math.min(this.nextArrivalAt, this.clock() + 4_000);
  }

  setAutoArrivals(autoArrivals: boolean) {
    this.set(state => ({ ...state, autoArrivals }));
    if (autoArrivals) this.nextArrivalAt = Math.min(this.nextArrivalAt || Infinity, this.clock() + 4_000);
  }

  setSpeed(speed: Speed) {
    this.set(state => ({ ...state, speed }));
  }

  focus(callId: string | undefined) {
    this.set(state => ({ ...state, focusId: callId }));
  }

  private activeCall(): ShiftCall | undefined {
    return this.state.calls.find(call => call.state === "active");
  }

  private tick() {
    const now = this.clock();
    const { calls, autoArrivals, presence, notices } = this.state;
    if (autoArrivals && presence === "ready" && now >= this.nextArrivalAt) {
      if (calls.filter(isWaiting).length < maxWaitingCalls) this.arrive(now);
      else this.nextArrivalAt = now + 5_000;
    }
    for (const call of callsToOverflow(calls, now)) {
      const centre = overflowCentreFor(this.centre, call.sequence);
      this.setCall(call.id, { state: "overflowed", overflowedAt: now, overflowCentre: centre });
      this.notify("info", "overflowed", { sequence: call.sequence, centre });
    }
    if (notices.some(notice => now - notice.at >= noticeLifetimeMs)) {
      this.set(state => ({ ...state, notices: state.notices.filter(notice => now - notice.at < noticeLifetimeMs) }));
    }
    this.play(now);
  }

  /** Moves the active call's script forward: speaks due lines and asks the server for a step once it is due. */
  private play(now: number) {
    const call = this.activeCall();
    if (!call) return;
    const runtime = this.state.runtime[call.id];
    const clock = this.clocks.get(call.id);
    if (!runtime || runtime.phase !== "live" || !runtime.script || !runtime.session || !clock) return;
    const session = runtime.session;
    // Transcription stops while assistance is off: the operator carries the call by hand.
    const paused = session.manualMode || session.status === "manual";
    const voiced = !paused && this.state.speed === 1;
    // While a voice is playing it leads: the script follows it, so what is written never gets ahead of what is said.
    const leading = voiced ? this.audio?.position(call.id) : undefined;
    if (leading !== undefined) clock.scriptMs = leading * 1000;
    else if (!paused) clock.scriptMs += (now - clock.lastTickAt) * this.state.speed;
    clock.lastTickAt = now;
    this.audio?.setPlaying(call.id, voiced, clock.scriptMs / 1000);
    if (paused) return;
    const seconds = clock.scriptMs / 1000;
    const spoken = spokenLines(runtime.script, seconds);
    if (spoken.length !== runtime.spoken.length) this.updateRuntime(call.id, { spoken });
    const due = dueStep(runtime.script, session.stepIndex, seconds);
    const retryAt = (this.failedAt.get(call.id) ?? -Infinity) + retryAfterMs;
    if (due !== undefined && runtime.pending === 0 && now >= retryAt) void this.advance(call.id);
    this.handleResolution(call, runtime, now);
  }

  /** A contained non-urgent contact ends itself; an emergency stays open until the operator ends it. */
  private handleResolution(call: ShiftCall, runtime: CallRuntime, now: number) {
    const session = runtime.session;
    if (!session || runtime.scenario?.kind !== "non-urgent" || session.status !== "completed" || runtime.pending > 0) return;
    const since = this.resolvedAt.get(call.id) ?? now;
    this.resolvedAt.set(call.id, since);
    if (now - since >= hangUpDelayMs) this.endCall(call.id);
  }

  private enqueue<T>(callId: string, work: () => Promise<T>): Promise<T> {
    this.updateRuntime(callId, { pending: (this.state.runtime[callId]?.pending ?? 0) + 1 });
    const previous = this.chains.get(callId) ?? Promise.resolve();
    const run = previous.then(work, work);
    const settled = run.then(() => undefined, () => undefined).then(() => {
      this.updateRuntime(callId, { pending: Math.max(0, (this.state.runtime[callId]?.pending ?? 1) - 1) });
    });
    this.chains.set(callId, settled);
    return run;
  }

  private apply(callId: string, next: SimulationSession) {
    const runtime = this.state.runtime[callId];
    if (!runtime || isStaleSession(runtime.session, next)) return;
    this.updateRuntime(callId, { session: next, error: undefined });
  }

  private advance(callId: string): Promise<void> {
    return this.enqueue(callId, async () => {
      const session = this.state.runtime[callId]?.session;
      if (!session) return;
      try {
        this.apply(callId, await this.api.advance(session.id));
        this.failedAt.delete(callId);
      } catch (caught) {
        this.failedAt.set(callId, this.clock());
        this.updateRuntime(callId, { error: failureText(caught, "The assistant could not advance the call.") });
      }
    });
  }

  /** Runs an operator action on the call's session, one at a time. Resolves true when the server accepted it. */
  async act(callId: string, operation: (session: SimulationSession) => Promise<SimulationSession>): Promise<boolean> {
    // A closed incident is history. Whatever the operator still had open on screen when it closed (an editor, a half-typed
    // fact) must not write to it: the server would take the write and reopen a record that was approved.
    if (this.state.calls.find(item => item.id === callId)?.state === "closed") {
      this.updateRuntime(callId, { error: "This incident is closed and can no longer be changed." });
      return false;
    }
    try {
      await this.enqueue(callId, async () => {
        const session = this.state.runtime[callId]?.session;
        if (!session) throw new Error("The call has no session yet.");
        this.apply(callId, await operation(session));
      });
      this.updateRuntime(callId, { error: undefined });
      return true;
    } catch (caught) {
      this.updateRuntime(callId, { error: failureText(caught, "Action failed.") });
      return false;
    }
  }

  dismissError(callId: string) {
    this.updateRuntime(callId, { error: undefined });
  }

  /** Replaces the call's session with the latest from the server (for example after a refresh). */
  receive(callId: string, session: SimulationSession) {
    this.apply(callId, session);
  }

  private loadScenario(id: string): Promise<Scenario> {
    let loaded = this.scenarios.get(id);
    if (!loaded) {
      loaded = this.api.scenario(id);
      this.scenarios.set(id, loaded);
      loaded.catch(() => this.scenarios.delete(id));
    }
    return loaded;
  }

  /** Answers a waiting call; whatever call was on the line goes on hold. Resolves false when it could not be answered. */
  async answer(callId: string): Promise<boolean> {
    const call = this.state.calls.find(item => item.id === callId);
    if (!call || call.state !== "waiting") return false;
    this.audio?.unlock();
    const now = this.clock();
    const previous = this.activeCall();
    const previousFocus = this.state.focusId;
    if (previous) this.hold(previous.id);
    this.setCall(callId, { state: "active", answeredAt: now });
    this.setRuntime(callId, { phase: "connecting", spoken: [], pending: 0 });
    this.set(state => ({ ...state, focusId: callId }));
    try {
      const [session, scenario] = await Promise.all([this.api.createSession(call.template.scenarioId), this.loadScenario(call.template.scenarioId)]);
      const timeline = hasVoice(call.template) ? await this.audio?.start(callId, call.template, late => this.attachTimeline(callId, late)) : undefined;
      this.clocks.set(callId, { scriptMs: 0, lastTickAt: this.clock() });
      this.updateRuntime(callId, { phase: "live", session, scenario, script: planScript(scenario, timeline) });
      this.setCall(callId, { sessionId: session.id });
      return true;
    } catch (caught) {
      // Nothing was saved, so the call goes back to ringing and the previous call returns to the line.
      this.audio?.end(callId);
      this.setCall(callId, { state: "waiting", answeredAt: undefined });
      this.set(state => {
        const { [callId]: _dropped, ...rest } = state.runtime;
        return { ...state, runtime: rest, focusId: previousFocus };
      });
      if (previous) this.resume(previous.id);
      this.notify("error", "answer-failed", { reason: failureText(caught, "The call could not be answered.") });
      return false;
    }
  }

  answerNext(): Promise<boolean> {
    const next = nextToAnswer(this.state.calls);
    return next ? this.answer(next.id) : Promise.resolve(false);
  }

  /** A voice that was not ready when the call was answered joins it where the script is. */
  private attachTimeline(callId: string, timeline: AudioTimeline) {
    const runtime = this.state.runtime[callId];
    if (runtime?.phase === "live" && runtime.scenario) this.updateRuntime(callId, { script: planScript(runtime.scenario, timeline) });
  }

  hold(callId: string) {
    const call = this.state.calls.find(item => item.id === callId);
    if (call?.state !== "active") return;
    this.audio?.setPlaying(callId, false);
    this.setCall(callId, { state: "held" });
    this.updateRuntime(callId, { heldAt: this.clock() });
  }

  resume(callId: string) {
    const call = this.state.calls.find(item => item.id === callId);
    if (call?.state !== "held") return;
    const previous = this.activeCall();
    if (previous) this.hold(previous.id);
    this.setCall(callId, { state: "active" });
    this.updateRuntime(callId, { heldAt: undefined });
    const clock = this.clocks.get(callId);
    if (clock) clock.lastTickAt = this.clock();
    this.set(state => ({ ...state, focusId: callId }));
  }

  /** Shows a call in the workspace; an open call that is on hold is put back on the line. */
  open(callId: string) {
    if (this.state.calls.find(call => call.id === callId)?.state === "held") this.resume(callId);
    else this.focus(callId);
  }

  /** Ends the line. A call with nothing to review closes at once; otherwise it waits for the record review. */
  endCall(callId: string) {
    const call = this.state.calls.find(item => item.id === callId);
    if (!call || !isOpen(call)) return;
    const now = this.clock();
    this.audio?.end(callId);
    this.clocks.delete(callId);
    this.resolvedAt.delete(callId);
    if (needsRecordReview(this.state.runtime[callId]?.session)) this.setCall(callId, { state: "ended", endedAt: now });
    else this.setCall(callId, { state: "closed", endedAt: now, closedAt: now });
  }

  /** Approves the incident record and closes the incident. Resolves false when the review was refused. */
  async closeIncident(callId: string, review: RecordReview): Promise<boolean> {
    const accepted = await this.act(callId, session => this.api.approveRecord(session.id, review));
    if (accepted) {
      this.setCall(callId, { state: "closed", closedAt: this.clock() });
      const session = this.state.runtime[callId]?.session;
      if (session) this.notify("info", "incident-closed", { number: incidentNumber(session.createdAt, session.id) });
    }
    return accepted;
  }

  /** Closes an ended call that has nothing to review. */
  markClosed(callId: string) {
    this.setCall(callId, { state: "closed", closedAt: this.clock() });
  }
}
