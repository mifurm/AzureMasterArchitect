import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CallManifest, CallRecognition } from "../../../shared/voice/types";
import type { CallTemplate } from "../shift/model";
import { CallAudio, type CallAudioOptions } from "./callAudio";

const call: CallTemplate = { scenarioId: "en-road-accident", channel: "voice", number: "+358 40 555 0151", language: "English", label: "Road accident" };
const written: CallTemplate = { scenarioId: "en-non-urgent", channel: "text", number: "112 Suomi app", language: "English", label: "Lost property enquiry" };

const manifest: CallManifest = {
  scenarioId: "en-road-accident", quality: "realistic", channel: "voice", renderId: "a".repeat(32), audioUrl: `/api/voice/audio/${"a".repeat(32)}.wav`,
  durationSec: 80, sampleRate: 24_000, environment: "Roadside",
  lines: [{ id: "en-acc-1", speaker: "Operator", startSec: 0, endSec: 2.4, voice: "en-US-Grant:MAI-Voice-2.1" }],
  cues: [{ fromSec: 1, toSec: 20, text: "Traffic noise" }, { fromSec: 10, toSec: 14, text: "Car horn" }],
  models: { speech: ["MAI-Voice-2.1"], transcription: "MAI-Transcribe-2.5" },
  recognition: { state: "pending", url: `/api/voice/recognition/${"a".repeat(32)}` }
};
const recognition: CallRecognition = {
  renderId: manifest.renderId, state: "ready", model: "MAI-Transcribe-2.5",
  lines: [{ id: "en-acc-2", heard: "There was a crash", agreement: 0.5 }]
};

const fakeElement = () => {
  const listeners = new Map<string, () => void>();
  const element = {
    src: "", currentTime: 0, paused: true, ended: false, readyState: 4, volume: 1, muted: false, preload: "",
    play: vi.fn(async () => { element.paused = false; }),
    pause: vi.fn(() => { element.paused = true; }),
    addEventListener: (name: string, listener: () => void) => { listeners.set(name, listener); }
  };
  return { element, handle: element as unknown as HTMLAudioElement, fire: (name: string) => listeners.get(name)?.() };
};

const fakeStorage = () => {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => { values.set(key, value); } } as unknown as Storage;
};

const setup = (overrides: Partial<NonNullable<CallAudioOptions["api"]>> = {}, storage = fakeStorage()) => {
  const media = fakeElement();
  const api = {
    status: vi.fn(async () => ({ available: true, models: { speech: "MAI-Voice-2.1", transcription: "MAI-Transcribe-2.5" } })),
    call: vi.fn(async () => manifest),
    audio: vi.fn(async () => new Blob(["riff"])),
    recognition: vi.fn(async () => recognition),
    ...overrides
  };
  const audio = new CallAudio({ api, element: media.handle, storage });
  return { audio, api, media, storage };
};

describe("the sound of a call in the browser", () => {
  beforeEach(() => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:call"), revokeObjectURL: vi.fn() }));
  });

  it("keeps the operator's choices of sound for the next visit", () => {
    const { audio, media, storage } = setup();
    audio.setEnabled(false);
    audio.setVolume("high");
    audio.setQuality("poor");
    expect(media.element.volume).toBe(1);
    expect(new CallAudio({ element: fakeElement().handle, storage }).getSnapshot().preferences).toEqual({ enabled: false, volume: "high", quality: "poor" });
    expect(new CallAudio({ element: fakeElement().handle, storage: fakeStorage() }).getSnapshot().preferences).toEqual({ enabled: true, volume: "medium", quality: "realistic" });
  });

  it("fetches the call while it rings, hands the script its timeline and plays from where the script is", async () => {
    const { audio, api, media } = setup();
    audio.prepare("call-1", call);
    const timeline = await audio.start("call-1", call, vi.fn());
    expect(api.call).toHaveBeenCalledTimes(1);
    expect(api.call).toHaveBeenCalledWith("en-road-accident", "realistic", "voice");
    expect(timeline?.lines).toEqual(manifest.lines);
    expect(audio.getSnapshot()).toMatchObject({ callId: "call-1", status: "ready", environment: "Roadside" });

    expect(audio.position("call-1")).toBeUndefined();
    audio.setPlaying("call-1", true, 6);
    await Promise.resolve();
    expect(media.element.src).toBe("blob:call");
    expect(media.element.currentTime).toBe(6);
    expect(media.element.play).toHaveBeenCalledTimes(1);
    expect(audio.getSnapshot().status).toBe("playing");
    media.element.currentTime = 6.2;
    expect(audio.position("call-1")).toBe(6.2);
    audio.setPlaying("call-1", true, 6.3);
    expect(media.element.currentTime).toBe(6.2);
    expect(media.element.play).toHaveBeenCalledTimes(1);

    audio.setPlaying("call-1", false);
    expect(media.element.pause).toHaveBeenCalled();
    expect(audio.position("call-1")).toBeUndefined();
  });

  it("makes the script wait for a voice that is slow to start, but not for ever", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse("2026-12-08T08:00:00Z"));
    const { audio, media } = setup();
    await audio.start("call-1", call, vi.fn());
    media.element.play.mockImplementation(() => new Promise<void>(() => undefined));
    audio.setPlaying("call-1", true, 0);
    expect(audio.position("call-1")).toBe(0);
    vi.setSystemTime(Date.parse("2026-12-08T08:00:02Z"));
    expect(audio.position("call-1")).toBe(0);
    vi.setSystemTime(Date.parse("2026-12-08T08:00:04Z"));
    expect(audio.position("call-1")).toBeUndefined();
    vi.useRealTimers();
  });

  it("does not start a call over when its voice has said its last word", async () => {
    const { audio, media } = setup();
    await audio.start("call-1", call, vi.fn());
    audio.setPlaying("call-1", true, 0);
    await Promise.resolve();
    media.element.paused = true;
    media.element.ended = true;
    media.element.currentTime = 80;
    media.element.play.mockClear();
    audio.setPlaying("call-1", true, 80.1);
    expect(media.element.play).not.toHaveBeenCalled();
  });

  it("says which sounds are heard while they last, and what the recogniser wrote for a line", async () => {
    const { audio, media } = setup();
    await audio.start("call-1", call, vi.fn());
    audio.setPlaying("call-1", true, 11);
    await Promise.resolve();
    media.element.currentTime = 11;
    media.fire("timeupdate");
    expect(audio.getSnapshot().cues).toEqual(["Traffic noise", "Car horn"]);
    media.element.currentTime = 30;
    media.fire("timeupdate");
    expect(audio.getSnapshot().cues).toEqual([]);
    await vi.waitFor(() => expect(audio.getSnapshot().recognition["en-acc-2"]).toMatchObject({ heard: "There was a crash", agreement: 0.5 }));
    expect(audio.getSnapshot().recogniser).toBe("MAI-Transcribe-2.5");
  });

  it("leaves a written contact, a switched-off voice and an unavailable service silent, and says so", async () => {
    const quiet = setup();
    expect(await quiet.audio.start("call-1", written, vi.fn())).toBeUndefined();
    expect(quiet.audio.getSnapshot().status).toBe("silent");
    expect(quiet.api.call).not.toHaveBeenCalled();

    const off = setup();
    off.audio.setEnabled(false);
    expect(await off.audio.start("call-1", call, vi.fn())).toBeUndefined();
    expect(off.audio.getSnapshot().status).toBe("off");
    expect(off.api.call).not.toHaveBeenCalled();

    const down = setup({ status: vi.fn(async () => ({ available: false, models: { speech: "", transcription: "" } })) });
    expect(await down.audio.start("call-1", call, vi.fn())).toBeUndefined();
    expect(down.audio.getSnapshot().status).toBe("unavailable");
    expect(down.api.call).not.toHaveBeenCalled();
  });

  it("asks for a gesture when the browser refuses to play, and goes on after the next press", async () => {
    const { audio, media } = setup();
    await audio.start("call-1", call, vi.fn());
    media.element.play.mockRejectedValueOnce(new DOMException("blocked", "NotAllowedError"));
    audio.setPlaying("call-1", true, 0);
    await vi.waitFor(() => expect(audio.getSnapshot().status).toBe("blocked"));
    window.dispatchEvent(new Event("keydown"));
    expect(audio.getSnapshot().status).toBe("ready");
  });

  it("stops a call's voice when the call ends", async () => {
    const { audio, media } = setup();
    await audio.start("call-1", call, vi.fn());
    audio.setPlaying("call-1", true, 0);
    await Promise.resolve();
    audio.end("call-1");
    expect(media.element.pause).toHaveBeenCalled();
    expect(audio.getSnapshot()).toMatchObject({ callId: undefined, status: "silent", cues: [] });
  });
});
