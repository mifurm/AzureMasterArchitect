import type { CallManifest, LineRecognition, VoiceChannel, VoiceQuality } from "../../../shared/voice/types";
import { hasVoice, type AudioTimeline, type CallAudioPort } from "../shift/audioPort";
import type { CallTemplate } from "../shift/model";
import { voiceApi } from "./api";

export type VolumeLevel = "low" | "medium" | "high";
const volumes: Record<VolumeLevel, number> = { low: 0.3, medium: 0.65, high: 1 };

export interface AudioPreferences {
  enabled: boolean;
  volume: VolumeLevel;
  quality: VoiceQuality;
}

/** What the call on the line sounds like to the operator, right now. */
export type AudioStatus = "off" | "silent" | "preparing" | "ready" | "playing" | "paused" | "blocked" | "unavailable";

export interface AudioSnapshot {
  preferences: AudioPreferences;
  /** The call these details belong to: the one whose voice was last played or asked for. */
  callId?: string;
  status: AudioStatus;
  environment?: string;
  /** What is audible besides speech, as English captions, while it lasts. */
  cues: readonly string[];
  recognition: Readonly<Record<string, LineRecognition>>;
  recogniser?: string;
}

interface Prepared {
  key: string;
  manifest: CallManifest;
  url: string;
}

interface Voice {
  template: CallTemplate;
  attach(timeline: AudioTimeline): void;
  prepared?: Prepared;
}

const storageKey = "northstar112.operator-audio";
const defaults: AudioPreferences = { enabled: true, volume: "medium", quality: "realistic" };
/** How long answering a call waits for its voice before the call goes on without it. */
const startWaitMs = 2_500;
const keptCalls = 6;
/** How long the script waits for a voice that was asked to play and has not made a sound yet (decoding, a slow network). */
const startGraceMs = 3_000;
const silentWav = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=";

const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const channelOf = (template: CallTemplate): VoiceChannel => template.channel === "ecall" ? "ecall" : "voice";

const readPreferences = (storage?: Storage): AudioPreferences => {
  try {
    const stored = JSON.parse(storage?.getItem(storageKey) ?? "null") as Partial<AudioPreferences> | null;
    return {
      enabled: typeof stored?.enabled === "boolean" ? stored.enabled : defaults.enabled,
      volume: stored?.volume === "low" || stored?.volume === "high" || stored?.volume === "medium" ? stored.volume : defaults.volume,
      quality: stored?.quality === "clear" || stored?.quality === "poor" || stored?.quality === "realistic" ? stored.quality : defaults.quality
    };
  } catch {
    return defaults;
  }
};

export interface CallAudioOptions {
  api?: Pick<typeof voiceApi, "status" | "call" | "audio" | "recognition">;
  element?: HTMLAudioElement;
  storage?: Storage;
}

/**
 * Plays the voice of the shift's calls through one audio element, which the browser unlocks once for the page.
 * The server renders a call into one audio file; this keeps the file in step with the script (the shift follows the
 * audio while it plays), pauses it with the call, and tells the screen what the operator is hearing.
 */
export class CallAudio implements CallAudioPort {
  private readonly api: NonNullable<CallAudioOptions["api"]>;
  private readonly element: HTMLAudioElement;
  private readonly storage?: Storage;
  private preferences: AudioPreferences;
  private snapshot: AudioSnapshot;
  private readonly listeners = new Set<() => void>();
  private readonly prepared = new Map<string, Promise<Prepared | undefined>>();
  private readonly voices = new Map<string, Voice>();
  private playingId?: string;
  private focusId?: string;
  private status: AudioStatus = "silent";
  private cues: string[] = [];
  private recognition: Record<string, LineRecognition> = {};
  private recogniser?: string;
  private unlocked = false;
  private requestedAt?: number;
  private serviceChecked?: { at: number; ok: boolean };

  constructor(options: CallAudioOptions = {}) {
    this.api = options.api ?? voiceApi;
    this.element = options.element ?? new Audio();
    this.storage = options.storage ?? (typeof localStorage === "undefined" ? undefined : localStorage);
    this.preferences = readPreferences(this.storage);
    this.element.preload = "auto";
    this.element.volume = volumes[this.preferences.volume];
    this.element.addEventListener("timeupdate", () => this.refreshCues());
    this.element.addEventListener("ended", () => this.setStatus("ready"));
    this.element.addEventListener("error", () => { if (this.playingId) this.setStatus("unavailable"); });
    this.snapshot = this.build();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  getSnapshot = (): AudioSnapshot => this.snapshot;

  private build(): AudioSnapshot {
    const voice = this.focusId ? this.voices.get(this.focusId) : undefined;
    return {
      preferences: this.preferences,
      callId: this.focusId,
      status: this.preferences.enabled ? this.status : "off",
      environment: voice?.prepared?.manifest.environment,
      cues: this.cues,
      recognition: this.recognition,
      recogniser: this.recogniser
    };
  }

  private emit() {
    this.snapshot = this.build();
    for (const listener of this.listeners) listener();
  }

  private setStatus(status: AudioStatus) {
    if (this.status === status) return;
    this.status = status;
    this.emit();
  }

  private refreshCues() {
    const voice = this.playingId ? this.voices.get(this.playingId) : undefined;
    const now = this.element.currentTime;
    const next = voice?.prepared
      ? [...new Set(voice.prepared.manifest.cues.filter(cue => now >= cue.fromSec && now <= cue.toSec).map(cue => cue.text))].slice(-3)
      : [];
    if (next.join("|") === this.cues.join("|")) return;
    this.cues = next;
    this.emit();
  }

  setEnabled(enabled: boolean) {
    this.preferences = { ...this.preferences, enabled };
    this.save();
    if (!enabled) {
      this.element.pause();
      this.cues = [];
    } else {
      for (const [callId, voice] of this.voices) if (!voice.prepared) void this.connect(callId, voice);
    }
    this.emit();
  }

  setVolume(volume: VolumeLevel) {
    this.preferences = { ...this.preferences, volume };
    this.element.volume = volumes[volume];
    this.save();
    this.emit();
  }

  setQuality(quality: VoiceQuality) {
    this.preferences = { ...this.preferences, quality };
    this.save();
    this.emit();
  }

  private save() {
    try { this.storage?.setItem(storageKey, JSON.stringify(this.preferences)); } catch { /* a page that cannot store its settings still plays */ }
  }

  private async serviceAvailable(): Promise<boolean> {
    if (!this.serviceChecked || Date.now() - this.serviceChecked.at > 60_000) {
      const status = await this.api.status();
      this.serviceChecked = { at: Date.now(), ok: Boolean(status?.available) };
    }
    return this.serviceChecked.ok;
  }

  private load(template: CallTemplate): Promise<Prepared | undefined> {
    const quality = this.preferences.quality;
    const channel = channelOf(template);
    const key = `${template.scenarioId}|${quality}|${channel}`;
    let pending = this.prepared.get(key);
    if (!pending) {
      pending = (async (): Promise<Prepared | undefined> => {
        if (!await this.serviceAvailable()) return undefined;
        const manifest = await this.api.call(template.scenarioId, quality, channel);
        const blob = manifest ? await this.api.audio(manifest.audioUrl) : undefined;
        return manifest && blob ? { key, manifest, url: URL.createObjectURL(blob) } : undefined;
      })().catch(() => undefined);
      this.prepared.set(key, pending);
      void pending.then(result => {
        if (!result) this.prepared.delete(key);
        else this.trim();
      });
    }
    return pending;
  }

  private trim() {
    while (this.prepared.size > keptCalls) {
      const [oldest] = this.prepared.keys();
      const evicted = this.prepared.get(oldest);
      this.prepared.delete(oldest);
      void evicted?.then(result => {
        const inUse = result && [...this.voices.values()].some(voice => voice.prepared?.url === result.url);
        if (result && !inUse) URL.revokeObjectURL(result.url);
      });
    }
  }

  prepare(_callId: string, template: CallTemplate) {
    if (this.preferences.enabled && hasVoice(template)) void this.load(template);
  }

  unlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    const element = this.element;
    // A page may start sound only after a gesture, and an element a gesture has played once may be played again later.
    if (this.playingId) return;
    element.muted = true;
    element.src = silentWav;
    void Promise.resolve(element.play())
      .then(() => { if (!this.playingId) element.pause(); })
      .catch(() => { this.unlocked = false; })
      .finally(() => { element.muted = false; });
  }

  private async connect(callId: string, voice: Voice): Promise<boolean> {
    const prepared = await this.load(voice.template);
    if (!prepared || this.voices.get(callId) !== voice) {
      if (this.voices.get(callId) === voice && this.focusId === callId) this.setStatus("unavailable");
      return false;
    }
    voice.prepared = prepared;
    if (this.focusId === callId) this.setStatus("ready");
    this.emit();
    void this.watchRecognition(prepared.manifest, callId);
    return true;
  }

  async start(callId: string, template: CallTemplate, attach: (timeline: AudioTimeline) => void): Promise<AudioTimeline | undefined> {
    const voice: Voice = { template, attach };
    this.voices.set(callId, voice);
    this.focusId = callId;
    this.cues = [];
    this.recognition = {};
    this.recogniser = undefined;
    if (!this.preferences.enabled) { this.setStatus("off"); this.emit(); return undefined; }
    if (!hasVoice(template)) { this.setStatus("silent"); this.emit(); return undefined; }
    this.setStatus("preparing");
    const connecting = this.connect(callId, voice);
    const first = await Promise.race([connecting, sleep(startWaitMs).then(() => "late" as const)]);
    if (first === "late") {
      void connecting.then(ok => { if (ok && voice.prepared && this.voices.get(callId) === voice) attach({ lines: voice.prepared.manifest.lines }); });
      return undefined;
    }
    return first && voice.prepared ? { lines: voice.prepared.manifest.lines } : undefined;
  }

  private async watchRecognition(manifest: CallManifest, callId: string) {
    const result = await this.api.recognition(manifest.recognition.url);
    if (!result || result.state !== "ready" || this.voices.get(callId)?.prepared?.manifest.renderId !== manifest.renderId) return;
    if (this.focusId === callId) {
      this.recognition = Object.fromEntries(result.lines.map(line => [line.id, line]));
      this.recogniser = result.model;
      this.emit();
    }
  }

  position(callId: string): number | undefined {
    const element = this.element;
    if (this.playingId !== callId || element.ended) return undefined;
    if (!element.paused && element.readyState >= 2) return element.currentTime;
    // Asked to play and not heard yet: the script waits for the first sound instead of running ahead of it, but not for long.
    const waiting = this.requestedAt !== undefined && element.paused && this.status !== "blocked" && Date.now() - this.requestedAt < startGraceMs;
    return waiting ? element.currentTime : undefined;
  }

  setPlaying(callId: string, playing: boolean, at = 0) {
    const voice = this.voices.get(callId);
    const element = this.element;
    if (!voice?.prepared) return;
    if (!playing || !this.preferences.enabled) {
      if (this.playingId === callId) {
        this.requestedAt = undefined;
        if (!element.paused) { element.pause(); this.setStatus("paused"); }
      }
      return;
    }
    this.focusId = callId;
    if (this.playingId !== callId) {
      element.pause();
      this.playingId = callId;
      this.cues = [];
    }
    if (element.src !== voice.prepared.url) element.src = voice.prepared.url;
    if (Math.abs(element.currentTime - at) > 0.4) element.currentTime = Math.max(0, at);
    // A voice that has said its last word stays finished: playing it again would start the call over.
    if (element.ended) return;
    if (element.paused) {
      this.requestedAt ??= Date.now();
      void Promise.resolve(element.play()).then(() => { this.requestedAt = undefined; this.setStatus("playing"); }).catch(() => this.blocked());
    } else if (this.status !== "playing") {
      this.setStatus("playing");
    }
  }

  /** The browser refused to start sound: the next press or click is a gesture, and the voice starts then. */
  private blocked() {
    this.requestedAt = undefined;
    this.setStatus("blocked");
    const retry = () => {
      window.removeEventListener("pointerdown", retry);
      window.removeEventListener("keydown", retry);
      if (this.status === "blocked") this.setStatus("ready");
    };
    window.addEventListener("pointerdown", retry, { once: true });
    window.addEventListener("keydown", retry, { once: true });
  }

  end(callId: string) {
    this.voices.delete(callId);
    if (this.playingId === callId) {
      this.element.pause();
      this.playingId = undefined;
      this.requestedAt = undefined;
    }
    if (this.focusId === callId) {
      this.focusId = undefined;
      this.cues = [];
      this.recognition = {};
      this.status = "silent";
    }
    this.emit();
  }

  endAll() {
    for (const callId of [...this.voices.keys()]) this.end(callId);
  }
}
