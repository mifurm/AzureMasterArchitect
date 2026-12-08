import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getScenario } from "../../../server/data/scenarios";
import { createMemoryApi } from "../testing/memory-api";
import type { AudioTimeline, CallAudioPort } from "./audioPort";
import { shiftTemplates, type CallTemplate } from "./model";
import { assistLatencySeconds } from "./playback";
import { ShiftStore } from "./store";

const template = (scenarioId: string): CallTemplate => {
  const found = shiftTemplates.find(item => item.scenarioId === scenarioId);
  if (!found) throw new Error(`No template for ${scenarioId}`);
  return found;
};

const seconds = (value: number) => vi.advanceTimersByTimeAsync(value * 1000);

/** A call audio that records what the shift asks of it and plays at whatever position the test sets. */
const fakeAudio = (options: { late?: boolean } = {}) => {
  const events: string[] = [];
  let position: number | undefined;
  let attach: ((timeline: AudioTimeline) => void) | undefined;
  const timeline: AudioTimeline = {
    lines: (getScenario("fi-chest-pain")?.steps.flatMap(step => step.transcript) ?? []).map(line => (
      { id: line.id, speaker: line.speaker, startSec: line.atSeconds + 1, endSec: line.atSeconds + 4, voice: "fi-FI-Harper:MAI-Voice-2.1" }
    ))
  };
  const port: CallAudioPort = {
    prepare: (callId, call) => { events.push(`prepare ${callId} ${call.scenarioId}`); },
    unlock: () => { events.push("unlock"); },
    start: async (callId, _call, late) => { events.push(`start ${callId}`); attach = late; return options.late ? undefined : timeline; },
    position: () => position,
    setPlaying: (callId, playing) => { events.push(`playing ${callId} ${playing}`); },
    end: callId => { events.push(`end ${callId}`); },
    endAll: () => { events.push("endAll"); }
  };
  return { port, events, timeline, play: (at: number | undefined) => { position = at; }, join: (late: AudioTimeline) => attach?.(late) };
};

describe("the voice of the shift's calls", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse("2026-12-08T08:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const setup = (audio = fakeAudio()) => {
    const store = new ShiftStore(createMemoryApi().api, { autoArrivals: false, audio: audio.port });
    store.start();
    return { store, audio, state: () => store.getState() };
  };

  it("prepares the voice of a call while it rings, and of no written contact", () => {
    const { store, audio } = setup();
    store.inject(template("fi-chest-pain"));
    store.inject(template("en-non-urgent"));
    expect(audio.events).toEqual(["prepare call-1 fi-chest-pain"]);
  });

  it("unlocks the sound inside the answer, before anything is awaited, and plans the script by when each voice is heard", async () => {
    const { store, audio, state } = setup();
    store.inject(template("fi-chest-pain"));
    const answering = store.answer("call-1");
    expect(audio.events.at(-1)).toBe("unlock");
    await answering;
    const script = state().runtime["call-1"].script ?? [];
    expect(script[0].lines.map(line => line.atSeconds)).toEqual([1, 4]);
    expect(script[0].commitAt).toBe(4 + 3 + assistLatencySeconds);
  });

  it("lets the voice lead: the script is where the audio is, and waits while the audio waits", async () => {
    const { store, audio, state } = setup();
    store.inject(template("fi-chest-pain"));
    await store.answer("call-1");
    audio.play(5);
    await seconds(1);
    expect(state().runtime["call-1"].spoken.map(line => line.id)).toEqual(["fi-1", "fi-2"]);
    await seconds(60);
    expect(state().runtime["call-1"].spoken.map(line => line.id)).toEqual(["fi-1", "fi-2"]);
    audio.play(12);
    await seconds(1);
    expect(state().runtime["call-1"].spoken.map(line => line.id)).toEqual(["fi-1", "fi-2", "fi-3"]);
  });

  it("plays the voice at normal speed only, and tells it where the script is when it has to catch up", async () => {
    const { store, audio } = setup();
    store.inject(template("fi-chest-pain"));
    await store.answer("call-1");
    await seconds(1);
    expect(audio.events).toContain("playing call-1 true");
    store.setSpeed(2);
    await seconds(1);
    expect(audio.events.at(-1)).toBe("playing call-1 false");
    store.setSpeed(1);
    await seconds(1);
    expect(audio.events.at(-1)).toBe("playing call-1 true");
  });

  it("pauses the voice with the call, and ends it with the call and with the shift", async () => {
    const { store, audio } = setup();
    store.inject(template("fi-chest-pain"));
    await store.answer("call-1");
    store.hold("call-1");
    expect(audio.events.at(-1)).toBe("playing call-1 false");
    store.resume("call-1");
    store.endCall("call-1");
    expect(audio.events.at(-1)).toBe("end call-1");
    store.reset();
    expect(audio.events).toContain("endAll");
  });

  it("goes on without a voice that is not ready, and takes it in where the script is when it arrives", async () => {
    const { store, audio, state } = setup(fakeAudio({ late: true }));
    store.inject(template("fi-chest-pain"));
    await store.answer("call-1");
    expect(state().runtime["call-1"].script?.[0].lines.map(line => line.atSeconds)).toEqual([0, 3]);
    await seconds(10);
    audio.join(audio.timeline);
    expect(state().runtime["call-1"].script?.[0].lines.map(line => line.atSeconds)).toEqual([1, 4]);
    expect(state().runtime["call-1"].spoken.length).toBeGreaterThan(0);
  });
});
