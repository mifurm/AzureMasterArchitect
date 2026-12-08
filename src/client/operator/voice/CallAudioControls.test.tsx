import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getScenario } from "../../../server/data/scenarios";
import type { CallManifest, CallRecognition } from "../../../shared/voice/types";
import { createMemoryApi } from "../testing/memory-api";

const holder = vi.hoisted(() => ({ api: {} as Record<string, unknown> }));
vi.mock("../../api", () => ({ api: new Proxy({}, { get: (_target, key) => holder.api[key as string] }) }));

import { App } from "../../App";
import { CallAudio } from "./callAudio";

const advance = (seconds: number) => act(async () => { await vi.advanceTimersByTimeAsync(seconds * 1000); });

const lines = (getScenario("fi-chest-pain")?.steps.flatMap(step => step.transcript) ?? []).map(line => (
  { id: line.id, speaker: line.speaker, startSec: line.atSeconds, endSec: line.atSeconds + 2.5, voice: "fi-FI-Harper:MAI-Voice-2.1" }
));
const manifest: CallManifest = {
  scenarioId: "fi-chest-pain", quality: "realistic", channel: "voice", renderId: "b".repeat(32), audioUrl: `/api/voice/audio/${"b".repeat(32)}.wav`,
  durationSec: 40, sampleRate: 24_000, environment: "Home", lines,
  cues: [{ fromSec: 2, toSec: 30, text: "Heavy breathing" }],
  models: { speech: ["MAI-Voice-2.1"], transcription: "MAI-Transcribe-2.5" },
  recognition: { state: "ready", url: `/api/voice/recognition/${"b".repeat(32)}` }
};
const recognition: CallRecognition = {
  renderId: manifest.renderId, state: "ready", model: "MAI-Transcribe-2.5",
  lines: [{ id: "fi-2", heard: "Rintani sattuu kovasti ja", agreement: 0.5 }, { id: "fi-4", heard: "Olen hereillä. Mannerheimintie 20 Helsingissä. Olen Elina Korhonen, 58-vuotias.", agreement: 1 }]
};

const media = () => {
  const listeners = new Map<string, () => void>();
  const element = {
    src: "", currentTime: 0, paused: true, ended: false, readyState: 4, volume: 1, muted: false, preload: "",
    play: vi.fn(async () => { element.paused = false; }),
    pause: vi.fn(() => { element.paused = true; }),
    addEventListener: (name: string, listener: () => void) => { listeners.set(name, listener); }
  };
  return { element, fire: (name: string) => listeners.get(name)?.() };
};

describe("call audio in the operator workstation", () => {
  let player: ReturnType<typeof media>;
  let audio: CallAudio;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.parse("2026-12-08T08:00:00Z"));
    localStorage.clear();
    window.history.replaceState(null, "", "/");
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: vi.fn(() => "blob:call"), revokeObjectURL: vi.fn() }));
    holder.api = createMemoryApi().api;
    player = media();
    audio = new CallAudio({
      element: player.element as unknown as HTMLAudioElement,
      api: {
        status: async () => ({ available: true, models: { speech: "MAI-Voice-2.1", transcription: "MAI-Transcribe-2.5" } }),
        call: async () => manifest,
        audio: async () => new Blob(["riff"]),
        recognition: async () => recognition
      }
    });
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  const answer = async () => {
    render(<App initialMode="operator" audio={audio} />);
    await advance(0.2);
    fireEvent.click(screen.getAllByRole("button", { name: /Answer next call/ })[0]);
    await advance(0.6);
  };

  it("plays the call that is answered, and shows where the caller is and what else can be heard", async () => {
    await answer();
    expect(player.element.play).toHaveBeenCalled();
    expect(player.element.src).toBe("blob:call");
    player.element.currentTime = 3.4;
    await advance(0.5);
    player.fire("timeupdate");
    await advance(0.1);
    const strip = document.querySelector(".op-tx-sound");
    expect(strip).toHaveTextContent("Home");
    expect(strip).toHaveTextContent("Heavy breathing");
    expect(screen.getByText("Rintaani sattuu kovasti ja minun on vaikea hengittää.")).toBeInTheDocument();
  });

  it("shows what the recogniser heard only for a line it did not get right", async () => {
    await answer();
    player.element.currentTime = 17;
    await advance(1);
    const heard = document.querySelectorAll(".op-heard");
    expect(heard).toHaveLength(1);
    expect(heard[0]).toHaveTextContent("Recogniser heard");
    expect(heard[0]).toHaveTextContent("Rintani sattuu kovasti ja");
    expect(heard[0]).toHaveTextContent("50");
  });

  it("is switched on and off from the call controls and with M, and the choice is kept", async () => {
    await answer();
    fireEvent.click(screen.getByRole("button", { name: "Call audio" }));
    const menu = screen.getByRole("menu", { name: "Call audio" });
    expect(within(menu).getByRole("menuitemradio", { name: /Hear the call/ })).toHaveAttribute("aria-checked", "true");
    expect(within(menu).getByText("Calls can contain simulated screams and loud sounds.")).toBeInTheDocument();
    fireEvent.click(within(menu).getByRole("menuitemradio", { name: "Loud" }));
    expect(audio.getSnapshot().preferences.volume).toBe("high");
    expect(player.element.volume).toBe(1);

    fireEvent.keyDown(document.body, { key: "m" });
    expect(audio.getSnapshot().preferences.enabled).toBe(false);
    expect(player.element.pause).toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "m" });
    expect(audio.getSnapshot().preferences.enabled).toBe(true);
    expect(JSON.parse(localStorage.getItem("northstar112.operator-audio") ?? "{}")).toMatchObject({ enabled: true, volume: "high" });
  });

  it("draws nothing about sound where the page has no call audio", async () => {
    render(<App initialMode="operator" />);
    await advance(0.2);
    fireEvent.click(screen.getAllByRole("button", { name: /Answer next call/ })[0]);
    await advance(0.6);
    expect(screen.queryByRole("button", { name: "Call audio" })).not.toBeInTheDocument();
    expect(document.querySelector(".op-tx-sound")).toBeNull();
  });
});
