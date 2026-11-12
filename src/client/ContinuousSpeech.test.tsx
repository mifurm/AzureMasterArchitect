import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SimulationSession } from "../shared/types";
import { api } from "./api";
import { clearPendingTurns, readPendingTurns, queuePendingTurn } from "./call-outbox";
import { ContinuousSpeech } from "./ContinuousSpeech";
import { I18nProvider } from "./i18n";

const sdk = vi.hoisted(() => {
  const instances: Array<{
    recognizing?: (sender: unknown, event: unknown) => void;
    recognized?: (sender: unknown, event: unknown) => void;
    canceled?: (sender: unknown, event: unknown) => void;
    authorizationToken: string;
    close: ReturnType<typeof vi.fn>;
    startContinuousRecognitionAsync: ReturnType<typeof vi.fn>;
    stopContinuousRecognitionAsync: ReturnType<typeof vi.fn>;
  }> = [];
  const audioClose = vi.fn();
  const construct = vi.fn(function () {
    const instance = {
      authorizationToken: "initial",
      close: vi.fn(),
      startContinuousRecognitionAsync: vi.fn((done: () => void) => done()),
      stopContinuousRecognitionAsync: vi.fn((done: () => void) => done())
    };
    instances.push(instance);
    return instance;
  });
  const config = () => ({ addTargetLanguage: vi.fn(), close: vi.fn() });
  return {
    instances, audioClose,
    SpeechRecognizer: construct,
    TranslationRecognizer: vi.fn(function (...args: unknown[]) { return Reflect.construct(construct, args); }),
    SpeechConfig: { fromEndpoint: vi.fn(config), fromAuthorizationToken: vi.fn(config) },
    SpeechTranslationConfig: { fromEndpoint: vi.fn(config), fromAuthorizationToken: vi.fn(config) },
    AudioConfig: { fromStreamInput: vi.fn(() => ({ close: audioClose })) },
    ResultReason: { RecognizedSpeech: 3, TranslatedSpeech: 7 },
    OutputFormat: { Detailed: 1 },
    PropertyId: { SpeechServiceResponse_JsonResult: 5 }
  };
});
vi.mock("microsoft-cognitiveservices-speech-sdk", () => sdk);

const session: SimulationSession = {
  id: "live-session", scenarioId: "synthetic", workflowMode: "live",
  status: "active", createdAt: "", updatedAt: "", stepIndex: 0,
  transcript: [], facts: [], guidance: [], locations: [], resources: [], audit: [],
  manualMode: false, dispatchApproved: false, dispatchRejected: false
};
const stopTrack = vi.fn();
const stream = { getTracks: () => [{ stop: stopTrack }] };
const onSessionChange = vi.fn();
const onListeningChange = vi.fn();
const onStart = vi.fn();
const getUserMedia = vi.fn();

function mount(existing: SimulationSession | undefined = session) {
  return render(<I18nProvider><ContinuousSpeech session={existing} onStart={onStart}
    onSessionChange={onSessionChange} onListeningChange={onListeningChange} /></I18nProvider>);
}
async function start(sameLanguage = false) {
  if (sameLanguage) fireEvent.change(screen.getByLabelText("Operator working language"), { target: { value: "fi" } });
  fireEvent.click(screen.getByLabelText("I confirm that all spoken content is synthetic and contains no real personal data."));
  fireEvent.click(screen.getByRole("button", { name: "Start continuous microphone" }));
  await waitFor(() => expect(screen.getByText("Live capture status: Microphone listening")).toBeInTheDocument());
  return sdk.instances.at(-1)!;
}
function result(id: string, text: string, translation?: string, confidence?: number) {
  return { result: {
    resultId: id, text, reason: translation ? 7 : 3, offset: 25_000_000, duration: 12_000_000,
    translations: { get: (target: string) => target === "en" ? translation : undefined },
    properties: { getProperty: () => JSON.stringify(confidence === undefined ? {} : { NBest: [{ Confidence: confidence }] }) }
  } };
}
function unloadWouldWarn() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

beforeEach(() => {
  localStorage.clear();
  clearPendingTurns(session.id, "memory");
  sdk.instances.length = 0;
  getUserMedia.mockResolvedValue(stream);
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: { getUserMedia } });
  onStart.mockResolvedValue(session);
  vi.spyOn(api, "speechToken").mockResolvedValue({ token: "token", region: "swedencentral", expiresInSeconds: 600 });
  vi.spyOn(api, "appendLiveTurn").mockResolvedValue(session);
  vi.spyOn(api, "recordLatency").mockResolvedValue(session);
  vi.spyOn(api, "closeLiveCall").mockResolvedValue({ ...session, callClosed: true });
  vi.spyOn(api, "reportLiveFailure").mockResolvedValue({ ...session, manualMode: true });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(async () => {
  cleanup();
  await act(async () => {});
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("continuous session speech", () => {
  it("creates a synthetic shadow capture only when explicitly selected", async () => {
    onStart.mockResolvedValue({ ...session, assistanceMode: "shadow" });
    render(<I18nProvider><ContinuousSpeech onStart={onStart}
      onSessionChange={onSessionChange} onListeningChange={onListeningChange} /></I18nProvider>);
    fireEvent.change(screen.getByLabelText("Capture mode"), { target: { value: "shadow" } });
    expect(screen.getByText(/Shadow capture is synthetic only/)).toBeInTheDocument();
    await start();
    expect(onStart).toHaveBeenCalledWith("shadow");
    expect(screen.getByLabelText("Capture mode")).toBeDisabled();
  });

  it("keeps failed shadow turns out of persistent browser storage", async () => {
    const shadow = { ...session, assistanceMode: "shadow" as const };
    mount(shadow);
    const recognizer = await start();
    vi.mocked(api.appendLiveTurn).mockRejectedValueOnce(new Error("synthetic connection unavailable"));
    act(() => recognizer.recognized?.(null, result("shadow-turn", "Synthetic statement", "Synthetic translation", 0.9)));
    expect(await screen.findByRole("alert")).toHaveTextContent("synthetic connection unavailable");
    expect(readPendingTurns(session.id, "memory")).toHaveLength(1);
    expect(localStorage.getItem(`northstar:call-outbox:v1:${session.id}`)).toBeNull();
    expect(screen.getByText(/Unsaved shadow transcript turns stay in page memory/)).toBeInTheDocument();
    vi.mocked(api.appendLiveTurn).mockResolvedValue(shadow);
    vi.mocked(api.recordLatency).mockResolvedValue(shadow);
    fireEvent.click(screen.getByRole("button", { name: "Retry pending evidence" }));
    await waitFor(() => expect(readPendingTurns(session.id, "memory")).toHaveLength(0));
    expect(vi.mocked(api.appendLiveTurn).mock.calls[1][1]).toEqual(vi.mocked(api.appendLiveTurn).mock.calls[0][1]);
    expect(localStorage.getItem(`northstar:call-outbox:v1:${session.id}`)).toBeNull();
  });

  it("requires synthetic consent and persists two translated finals separately from provisional text", async () => {
    mount();
    expect(screen.getByRole("button", { name: "Start continuous microphone" })).toBeDisabled();
    const recognizer = await start();
    expect(sdk.SpeechTranslationConfig.fromAuthorizationToken).toHaveBeenCalledWith("token", "swedencentral");
    const config = sdk.SpeechTranslationConfig.fromAuthorizationToken.mock.results[0].value;
    expect(config).toMatchObject({ speechRecognitionLanguage: "fi-FI", outputFormat: 1 });
    expect(config.addTargetLanguage).toHaveBeenCalledWith("en");
    act(() => recognizer.recognizing?.(null, result("interim", "Alustava")));
    expect(screen.getByLabelText("Provisional recognition (not saved)")).toHaveTextContent("Alustava");
    expect(api.appendLiveTurn).not.toHaveBeenCalled();
    act(() => recognizer.recognized?.(null, result("one", "Apua", "Help", 0.82)));
    fireEvent.change(screen.getByLabelText("Current microphone speaker"), { target: { value: "Operator" } });
    act(() => recognizer.recognized?.(null, result("two", "Missä?", "Where?")));
    await waitFor(() => expect(api.appendLiveTurn).toHaveBeenCalledTimes(2));
    expect(api.appendLiveTurn).toHaveBeenNthCalledWith(1, session.id, expect.objectContaining({
      original: "Apua", translated: "Help", translationLanguage: "English", language: "Finnish", speaker: "Caller",
      confidence: 0.82, atSeconds: 2.5, durationSeconds: 1.2, translationStatus: "translated"
    }));
    expect(api.appendLiveTurn).toHaveBeenNthCalledWith(2, session.id, expect.objectContaining({
      original: "Missä?", speaker: "Operator", confidence: 0
    }));
    expect(screen.getByText("No provider confidence supplied: manual verification required.")).toBeInTheDocument();
    expect(api.recordLatency).toHaveBeenCalledWith(session.id, expect.any(String), expect.any(Number));
    expect(screen.getByLabelText("Source recognition language")).toBeDisabled();
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(onStart).not.toHaveBeenCalled();
  });

  it("retains originals without inventing translations, and uses SpeechRecognizer for equal languages", async () => {
    mount();
    const recognizer = await start(true);
    expect(sdk.TranslationRecognizer).not.toHaveBeenCalled();
    act(() => recognizer.recognized?.(null, result("one", "Apua")));
    await waitFor(() => expect(api.appendLiveTurn).toHaveBeenCalled());
    expect(api.appendLiveTurn).toHaveBeenCalledWith(session.id,
      expect.objectContaining({ translationStatus: "not-required", confidence: 0 }));
    expect(vi.mocked(api.appendLiveTurn).mock.calls[0][1]).not.toHaveProperty("translated");
  });

  it("marks a missing requested translation unavailable", async () => {
    mount();
    const recognizer = await start();
    act(() => recognizer.recognized?.(null, result("one", "Alkuperäinen")));
    await waitFor(() => expect(api.appendLiveTurn).toHaveBeenCalled());
    expect(api.appendLiveTurn).toHaveBeenCalledWith(session.id,
      expect.objectContaining({ original: "Alkuperäinen", translationStatus: "unavailable" }));
    expect(screen.getByText("Translation unavailable; original preserved for manual handling.")).toBeInTheDocument();
  });

  it("saves before networking, retries in order with stable IDs, and closes only after final acknowledgements", async () => {
    mount();
    const recognizer = await start();
    vi.mocked(api.appendLiveTurn).mockImplementationOnce(async (id, input) => {
      expect(readPendingTurns(id)[0].id).toBe(input.id);
      throw new Error("offline");
    });
    act(() => {
      recognizer.recognized?.(null, result("one", "First"));
      recognizer.recognized?.(null, result("two", "Second"));
      recognizer.recognized?.(null, result("one", "First"));
    });
    await screen.findByRole("alert");
    const saved = readPendingTurns(session.id);
    expect(saved).toHaveLength(2);
    expect(api.appendLiveTurn).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "End live call" }));
    await waitFor(() => expect(screen.getByText("Live capture status: Microphone stopped")).toBeInTheDocument());
    expect(api.closeLiveCall).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Retry pending evidence" }));
    await waitFor(() => expect(api.closeLiveCall).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.appendLiveTurn).mock.calls.map((call) => call[1].id)).toEqual([
      saved[0].id, saved[0].id, saved[1].id
    ]);
    expect(readPendingTurns(session.id)).toHaveLength(0);
    expect(recognizer.stopContinuousRecognitionAsync).toHaveBeenCalledTimes(1);
    expect(stopTrack).toHaveBeenCalled();
    expect(sdk.audioClose).toHaveBeenCalled();
  });

  it("restores a durable outbox for explicit retry without microphone access", async () => {
    queuePendingTurn(session.id, {
      id: crypto.randomUUID(), original: "saved", language: "Finnish", speaker: "Caller",
      confidence: 0, atSeconds: 0, translationStatus: "unavailable"
    });
    mount();
    expect(screen.getByRole("button", { name: "Start continuous microphone" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry pending evidence" }));
    await waitFor(() => expect(readPendingTurns(session.id)).toHaveLength(0));
    expect(getUserMedia).not.toHaveBeenCalled();
  });

  it("explicitly closes a reloaded open live call once without acquiring the microphone", async () => {
    mount();
    expect(screen.getByRole("button", { name: "End live call" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "End live call" }));
    fireEvent.click(screen.getByRole("button", { name: "End live call" }));
    await waitFor(() => expect(api.closeLiveCall).toHaveBeenCalledTimes(1));
    expect(api.closeLiveCall).toHaveBeenCalledWith(session.id);
    await waitFor(() => expect(screen.getByRole("button", { name: "End live call" })).toBeDisabled());
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(onStart).not.toHaveBeenCalled();
    expect(sdk.instances).toHaveLength(0);
    expect(unloadWouldWarn()).toBe(false);
  });

  it("refuses reloaded-call closure while a transcript cannot be saved, then closes after explicit retry", async () => {
    const input = {
      id: crypto.randomUUID(), original: "saved before reload", language: "Finnish" as const,
      speaker: "Caller" as const, confidence: 0, atSeconds: 8, translationStatus: "unavailable" as const
    };
    queuePendingTurn(session.id, input);
    vi.mocked(api.appendLiveTurn).mockRejectedValueOnce(new Error("still offline"));
    mount();
    fireEvent.click(screen.getByRole("button", { name: "End live call" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("still offline");
    await waitFor(() => expect(screen.getByText("Live capture status: Microphone stopped")).toBeInTheDocument());
    expect(api.closeLiveCall).not.toHaveBeenCalled();
    expect(readPendingTurns(session.id)).toEqual([input]);
    expect(unloadWouldWarn()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Retry pending evidence" }));
    await waitFor(() => expect(api.closeLiveCall).toHaveBeenCalledTimes(1));
    expect(vi.mocked(api.appendLiveTurn).mock.calls.map((call) => call[1].id)).toEqual([input.id, input.id]);
    expect(readPendingTurns(session.id)).toEqual([]);
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(unloadWouldWarn()).toBe(false);
  });

  it("allows explicit closure after retrying a reload-restored queue, with unload warnings only while evidence is pending", async () => {
    queuePendingTurn(session.id, {
      id: crypto.randomUUID(), original: "queued", language: "Finnish", speaker: "Caller",
      confidence: 0, atSeconds: 0, translationStatus: "unavailable"
    });
    const view = mount();
    expect(unloadWouldWarn()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Retry pending evidence" }));
    await waitFor(() => expect(readPendingTurns(session.id)).toHaveLength(0));
    await waitFor(() => expect(screen.getByRole("button", { name: "End live call" })).toBeEnabled());
    expect(api.closeLiveCall).not.toHaveBeenCalled();
    expect(unloadWouldWarn()).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "End live call" }));
    await waitFor(() => expect(api.closeLiveCall).toHaveBeenCalledTimes(1));
    view.unmount();
    expect(unloadWouldWarn()).toBe(false);
  });

  it("surfaces reloaded-call closure errors and keeps the call retryable without starting audio", async () => {
    vi.mocked(api.closeLiveCall).mockRejectedValueOnce(new Error("close unavailable"));
    mount();
    fireEvent.click(screen.getByRole("button", { name: "End live call" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("close unavailable");
    await waitFor(() => expect(screen.getByRole("button", { name: "Retry pending evidence" })).toBeEnabled());
    expect(unloadWouldWarn()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Retry pending evidence" }));
    await waitFor(() => expect(api.closeLiveCall).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "End live call" })).toBeDisabled());
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(unloadWouldWarn()).toBe(false);
  });

  it("warns while capturing and removes the unload listener on unmount", async () => {
    const view = mount();
    expect(unloadWouldWarn()).toBe(false);
    await start();
    expect(unloadWouldWarn()).toBe(true);
    view.unmount();
    expect(unloadWouldWarn()).toBe(false);
    await waitFor(() => expect(stopTrack).toHaveBeenCalled());
  });

  it("stops and releases the microphone on unmount without closing the call", async () => {
    const view = mount();
    const recognizer = await start();
    view.unmount();
    await waitFor(() => expect(recognizer.close).toHaveBeenCalled());
    expect(stopTrack).toHaveBeenCalled();
    expect(onListeningChange).toHaveBeenLastCalledWith(false);
    expect(api.closeLiveCall).not.toHaveBeenCalled();
  });

  it("flushes a final delivered during stop before closing the call", async () => {
    mount();
    const recognizer = await start();
    recognizer.stopContinuousRecognitionAsync.mockImplementationOnce((done: () => void) => {
      recognizer.recognized?.(null, result("last", "Final during stop", "Last"));
      done();
    });
    fireEvent.click(screen.getByRole("button", { name: "End live call" }));
    await waitFor(() => expect(api.closeLiveCall).toHaveBeenCalledTimes(1));
    expect(api.appendLiveTurn).toHaveBeenCalledWith(session.id, expect.objectContaining({ original: "Final during stop" }));
    expect(vi.mocked(api.appendLiveTurn).mock.invocationCallOrder[0])
      .toBeLessThan(vi.mocked(api.closeLiveCall).mock.invocationCallOrder[0]);
  });

  it("releases permission-granted tracks even when unmounted during microphone startup", async () => {
    let grant!: (value: typeof stream) => void;
    getUserMedia.mockReturnValueOnce(new Promise((resolve) => { grant = resolve; }));
    const view = mount();
    fireEvent.click(screen.getByLabelText("I confirm that all spoken content is synthetic and contains no real personal data."));
    fireEvent.click(screen.getByRole("button", { name: "Start continuous microphone" }));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));
    view.unmount();
    await act(async () => { grant(stream); });
    await waitFor(() => expect(stopTrack).toHaveBeenCalled());
    expect(sdk.instances).toHaveLength(0);
  });

  it("reports denied microphone permission and stops safely", async () => {
    getUserMedia.mockRejectedValueOnce(new Error("Microphone denied"));
    mount();
    fireEvent.click(screen.getByLabelText("I confirm that all spoken content is synthetic and contains no real personal data."));
    fireEvent.click(screen.getByRole("button", { name: "Start continuous microphone" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Microphone denied");
    await waitFor(() => expect(onListeningChange).toHaveBeenLastCalledWith(false));
    expect(api.reportLiveFailure).toHaveBeenCalledWith(session.id, "Microphone denied");
    expect(api.closeLiveCall).not.toHaveBeenCalled();
  });

  it("stops on provider cancellation and visibly logs offline fallback failure", async () => {
    vi.mocked(api.reportLiveFailure).mockRejectedValueOnce(new Error("offline"));
    mount();
    const recognizer = await start();
    act(() => recognizer.canceled?.(null, { errorDetails: "Provider connection lost" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Provider connection lost");
    expect(await screen.findByText("Manual fallback could not be logged. Check connectivity and use manual mode.")).toBeInTheDocument();
    await waitFor(() => expect(recognizer.close).toHaveBeenCalled());
    expect(stopTrack).toHaveBeenCalled();
    expect(console.error).toHaveBeenCalled();
  });

  it("creates the live call via onStart when the selected session is not live", async () => {
    mount({ ...session, workflowMode: "scenario" });
    await start();
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("bases reopened recognition offsets on the latest saved turn end, not on wall-clock time", async () => {
    mount({ ...session, transcript: [
      { id: "later", atSeconds: 40, durationSeconds: 6, speaker: "Caller", original: "Earlier segment",
        confidence: 0, language: "Finnish", source: "speech" },
      { id: "earlier", atSeconds: 20, durationSeconds: 2, speaker: "Operator", original: "Older turn",
        confidence: 0, language: "Finnish", source: "speech" }
    ] });
    const recognizer = await start();
    act(() => recognizer.recognized?.(null, result("resumed", "New segment")));
    await waitFor(() => expect(api.appendLiveTurn).toHaveBeenCalledWith(session.id,
      expect.objectContaining({ original: "New segment", atSeconds: 48.5, durationSeconds: 1.2 })));
    expect(screen.getByText("Transcript times concatenate recognition segments after the previous saved turn; they are not wall-clock timestamps.")).toBeInTheDocument();
  });

  it("does not start a different session over a stopped, unclosed capture", async () => {
    const view = mount();
    const recognizer = await start();
    act(() => recognizer.canceled?.(null, { errorDetails: "provider offline" }));
    await waitFor(() => expect(screen.getByText("Live capture status: Microphone stopped")).toBeInTheDocument());
    view.rerender(<I18nProvider><ContinuousSpeech session={{ ...session, id: "different-session" }}
      onStart={onStart} onSessionChange={onSessionChange} onListeningChange={onListeningChange} /></I18nProvider>);
    expect(screen.getByRole("button", { name: "Start continuous microphone" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Start continuous microphone" }));
    expect(sdk.instances).toHaveLength(1);
    expect(onStart).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "End live call" }));
    await waitFor(() => expect(api.closeLiveCall).toHaveBeenCalledWith(session.id));
    expect(api.closeLiveCall).not.toHaveBeenCalledWith("different-session");
  });

  it("rechecks durable pending evidence at start even when the rendered count is stale", async () => {
    mount();
    queuePendingTurn(session.id, {
      id: crypto.randomUUID(), original: "pending", language: "Finnish", speaker: "Caller",
      confidence: 0, atSeconds: 0, translationStatus: "unavailable"
    });
    fireEvent.click(screen.getByLabelText("I confirm that all spoken content is synthetic and contains no real personal data."));
    fireEvent.click(screen.getByRole("button", { name: "Start continuous microphone" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Finish the previous capture");
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(readPendingTurns(session.id)).toHaveLength(1);
  });

  it("shows server recording rejection and never silently starts unrecorded capture", async () => {
    vi.stubGlobal("MediaRecorder", class { static isTypeSupported = () => true; });
    vi.spyOn(api, "createRecording").mockRejectedValueOnce(new Error("Synthetic recording is disabled on this server."));
    mount();
    fireEvent.click(screen.getByLabelText("Opt in to synthetic audio recording"));
    fireEvent.click(screen.getByLabelText("I confirm that all spoken content is synthetic and contains no real personal data."));
    fireEvent.click(screen.getByRole("button", { name: "Start continuous microphone" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Synthetic recording is disabled");
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(sdk.instances).toHaveLength(0);
  });

  it("shares one stream with recording, splits uploads, retries the same sequence, then completes before closing", async () => {
    let recorder: FakeRecorder;
    class FakeRecorder {
      static isTypeSupported = () => true;
      state = "inactive";
      ondataavailable?: (event: { data: Blob }) => void;
      onstop?: () => void;
      onerror?: () => void;
      constructor(public stream: MediaStream) { recorder = this; }
      start() { this.state = "recording"; }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob(["x".repeat(1024 * 1024 + 20)]) });
        this.onstop?.();
      }
    }
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    const metadata = {
      id: "recording", sessionId: session.id, contentType: "audio/webm;codecs=opus",
      createdAt: "", status: "active" as const, byteLength: 0, chunks: 0
    };
    vi.spyOn(api, "createRecording").mockResolvedValue(metadata);
    vi.spyOn(api, "appendRecording").mockRejectedValueOnce(new Error("offline")).mockResolvedValue(metadata);
    vi.spyOn(api, "completeRecording").mockResolvedValue({ ...metadata, status: "completed" });
    mount();
    fireEvent.click(screen.getByLabelText("Opt in to synthetic audio recording"));
    const recognizer = await start();
    expect(recorder!.stream).toBe(stream);
    expect(sdk.AudioConfig.fromStreamInput).toHaveBeenCalledWith(stream);
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    act(() => recognizer.recognized?.(null, result("recorded", "Recorded")));
    await waitFor(() => expect(api.appendLiveTurn).toHaveBeenCalledWith(session.id,
      expect.objectContaining({ recordingId: metadata.id })));
    fireEvent.click(screen.getByRole("button", { name: "End live call" }));
    await waitFor(() => expect(api.appendRecording).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Retry pending evidence" })).toBeEnabled());
    expect(api.completeRecording).not.toHaveBeenCalled();
    expect(api.closeLiveCall).not.toHaveBeenCalled();
    expect(unloadWouldWarn()).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Retry pending evidence" }));
    await waitFor(() => expect(api.closeLiveCall).toHaveBeenCalledTimes(1));
    const calls = vi.mocked(api.appendRecording).mock.calls;
    expect(calls.map((call) => call[2])).toEqual([0, 0, 1]);
    expect(calls[1][3].size).toBe(1024 * 1024);
    expect(calls[2][3].size).toBe(20);
    expect(api.completeRecording).toHaveBeenCalledTimes(1);
    expect(vi.mocked(api.completeRecording).mock.invocationCallOrder[0])
      .toBeLessThan(vi.mocked(api.closeLiveCall).mock.invocationCallOrder[0]);
    expect(unloadWouldWarn()).toBe(false);
  });

  it.each(["bytes", "chunks"] as const)("stops at the recording %s bound offline and retains admitted audio for explicit retry", async (bound) => {
    let recorder!: FakeRecorder;
    class FakeRecorder {
      static isTypeSupported = () => true;
      state = "inactive";
      ondataavailable?: (event: { data: Blob }) => void;
      onstop?: () => void;
      constructor() { recorder = this; }
      start() { this.state = "recording"; }
      stop() {
        this.state = "inactive";
        // A browser may deliver a final buffered event after the limit triggered stop.
        this.ondataavailable?.({ data: new Blob(["final buffered audio"]) });
        this.onstop?.();
      }
    }
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    const metadata = {
      id: "bounded-recording", sessionId: session.id, contentType: "audio/webm;codecs=opus",
      createdAt: "", status: "active" as const, byteLength: 0, chunks: 0
    };
    vi.spyOn(api, "createRecording").mockResolvedValue(metadata);
    vi.spyOn(api, "appendRecording").mockRejectedValueOnce(new Error("offline")).mockResolvedValue(metadata);
    vi.spyOn(api, "completeRecording").mockResolvedValue({ ...metadata, status: "completed" });
    mount();
    fireEvent.click(screen.getByLabelText("Opt in to synthetic audio recording"));
    const recognizer = await start();
    // Fail an initial upload before accumulating the rest of the recording.
    act(() => recorder.ondataavailable?.({ data: new Blob(["x"]) }));
    await waitFor(() => expect(api.appendRecording).toHaveBeenCalledTimes(1));
    await screen.findByText("offline");
    act(() => {
      if (bound === "bytes") {
        recorder.ondataavailable?.({ data: new Blob(["x".repeat(20 * 1024 * 1024 + 5)]) });
      } else {
        for (let i = 0; i < 1100; i++) recorder.ondataavailable?.({ data: new Blob(["x"]) });
      }
    });
    await waitFor(() => expect(screen.getByText("Live capture status: Microphone stopped")).toBeInTheDocument());
    expect(screen.getByText("Recording limit reached. Capture stopped; retry existing audio before ending the call. Audio beyond the limit is not saved.")).toBeInTheDocument();
    expect(recognizer.stopContinuousRecognitionAsync).toHaveBeenCalledTimes(1);
    expect(stopTrack).toHaveBeenCalled();
    expect(api.reportLiveFailure).toHaveBeenCalledTimes(1);
    expect(api.reportLiveFailure).toHaveBeenCalledWith(session.id, expect.stringContaining("20 MiB or 1000-chunk limit"));
    expect(api.appendRecording).toHaveBeenCalledTimes(1);
    expect(api.completeRecording).not.toHaveBeenCalled();
    expect(api.closeLiveCall).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Start continuous microphone" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry pending evidence" }));
    await waitFor(() => expect(api.completeRecording).toHaveBeenCalledTimes(1));
    const successfulUploads = vi.mocked(api.appendRecording).mock.calls.slice(1);
    const admittedBytes = successfulUploads.reduce((total, call) => total + call[3].size, 0);
    expect(admittedBytes).toBe(bound === "bytes" ? 20 * 1024 * 1024 : 1000);
    expect(successfulUploads).toHaveLength(bound === "bytes" ? 21 : 1000);
    expect(successfulUploads.every((call) => call[3].size <= 1024 * 1024)).toBe(true);
    expect(successfulUploads.map((call) => call[2])).toEqual(successfulUploads.map((_call, index) => index));
    expect(api.closeLiveCall).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("button", { name: "End live call" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "End live call" }));
    await waitFor(() => expect(api.closeLiveCall).toHaveBeenCalledTimes(1));
  });

  it("counts already uploaded bytes toward the total recording limit", async () => {
    let recorder!: FakeRecorder;
    class FakeRecorder {
      static isTypeSupported = () => true;
      state = "inactive";
      ondataavailable?: (event: { data: Blob }) => void;
      onstop?: () => void;
      constructor() { recorder = this; }
      start() { this.state = "recording"; }
      stop() { this.state = "inactive"; this.onstop?.(); }
    }
    vi.stubGlobal("MediaRecorder", FakeRecorder);
    const metadata = {
      id: "uploaded-recording", sessionId: session.id, contentType: "audio/webm;codecs=opus",
      createdAt: "", status: "active" as const, byteLength: 0, chunks: 0
    };
    vi.spyOn(api, "createRecording").mockResolvedValue(metadata);
    vi.spyOn(api, "appendRecording").mockResolvedValue(metadata);
    vi.spyOn(api, "completeRecording").mockResolvedValue({ ...metadata, status: "completed" });
    mount();
    fireEvent.click(screen.getByLabelText("Opt in to synthetic audio recording"));
    await start();
    act(() => recorder.ondataavailable?.({ data: new Blob(["x".repeat(19 * 1024 * 1024)]) }));
    await waitFor(() => expect(api.appendRecording).toHaveBeenCalledTimes(19));
    act(() => recorder.ondataavailable?.({ data: new Blob(["x".repeat(2 * 1024 * 1024)]) }));
    await waitFor(() => expect(screen.getByText("Live capture status: Microphone stopped")).toBeInTheDocument());
    expect(api.appendRecording).toHaveBeenCalledTimes(20);
    expect(vi.mocked(api.appendRecording).mock.calls.reduce((total, call) => total + call[3].size, 0)).toBe(20 * 1024 * 1024);
    expect(api.reportLiveFailure).toHaveBeenCalledTimes(1);
    expect(api.closeLiveCall).not.toHaveBeenCalled();
  });
});
