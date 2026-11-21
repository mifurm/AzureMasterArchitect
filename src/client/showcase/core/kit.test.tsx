import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n";
import { Bar, Callout, ProvenanceBadge, ProvenanceLegend, Segmented, Slider, Stat, Toggle } from "./kit";
import { formatClock, useSimClock } from "./clock";
import { createVoiceEngine, estimateSpeechMs } from "./voice";

afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear(); });
const wrap = (ui: React.ReactElement) => render(<I18nProvider>{ui}</I18nProvider>);

describe("showcase kit", () => {
  it("labels every provenance kind and explains it in the legend", () => {
    wrap(<ProvenanceLegend />);
    for (const label of ["MEASURED", "MODELLED", "PUBLISHED", "TARGET", "PILOT WILL MEASURE"]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
  });

  it("renders stats, sliders, toggles, segmented controls and bars accessibly", () => {
    const onSlide = vi.fn();
    const onToggle = vi.fn();
    const onSeg = vi.fn();
    wrap(<>
      <Stat label="Alarm delay" value="41 s" sub="modelled median" provenance="modelled" tone="good" />
      <Slider label="Interpreter connect time" value={150} min={30} max={300} unit=" s" onChange={onSlide} />
      <Toggle label="Speak the call" checked={false} onChange={onToggle} />
      <Segmented label="Speed" value="1" options={[{ value: "1", label: "1×" }, { value: "2", label: "2×" }]} onChange={onSeg} />
      <Bar value={30} max={60} label="half" trailing="30" />
      <Callout tone="bad" title="Failure">Something broke.</Callout>
    </>);
    expect(screen.getByText("Alarm delay")).toBeInTheDocument();
    expect(screen.getByText("MODELLED")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Interpreter connect time/), { target: { value: "200" } });
    expect(onSlide).toHaveBeenCalledWith(200);
    fireEvent.click(screen.getByLabelText("Speak the call"));
    expect(onToggle).toHaveBeenCalledWith(true);
    fireEvent.click(screen.getByRole("radio", { name: "2×" }));
    expect(onSeg).toHaveBeenCalledWith("2");
    expect(screen.getByRole("alert")).toHaveTextContent("Something broke.");
  });

  it("supports the badge outside a legend", () => {
    wrap(<ProvenanceBadge kind="unmeasured" />);
    expect(screen.getByText("PILOT WILL MEASURE")).toHaveAttribute("title");
  });
});

describe("simulation clock", () => {
  beforeEach(() => vi.useFakeTimers());

  it("advances at the chosen speed and stops at the end", async () => {
    const onEnd = vi.fn();
    const { result } = renderHook(() => useSimClock({ endMs: 4000, tickMs: 50, onEnd }));
    act(() => { result.current.setSpeed(2); result.current.start(); });
    await act(async () => { vi.advanceTimersByTime(1000); });
    expect(result.current.nowMs).toBeGreaterThan(1800);
    expect(result.current.nowMs).toBeLessThan(2200);
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(result.current.nowMs).toBe(4000);
    expect(result.current.running).toBe(false);
    expect(onEnd).toHaveBeenCalledTimes(1);
    act(() => result.current.reset());
    expect(result.current.nowMs).toBe(0);
  });

  it("formats clock values", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(75_400)).toBe("1:15");
    expect(formatClock(75_400, true)).toBe("1:15.4");
  });
});

describe("voice engine", () => {
  it("falls back to an estimated pause when no system voice exists", async () => {
    vi.useFakeTimers();
    const synth = { getVoices: () => [], speak: vi.fn(), cancel: vi.fn() } as unknown as SpeechSynthesis;
    const engine = createVoiceEngine({ synth, Utterance: class {} as unknown as typeof SpeechSynthesisUtterance });
    expect(engine.hasVoiceFor("uk")).toBe(false);
    let finished = false;
    void engine.speak("Допоможіть, будь ласка", "uk").then(() => { finished = true; });
    await vi.advanceTimersByTimeAsync(estimateSpeechMs("Допоможіть, будь ласка"));
    expect(finished).toBe(true);
    expect(synth.speak).not.toHaveBeenCalled();
  });

  it("speaks with a matching voice and resolves on end", async () => {
    const voice = { lang: "fi-FI", name: "Satu" } as SpeechSynthesisVoice;
    class FakeUtterance { text: string; voice?: SpeechSynthesisVoice; lang = ""; rate = 1; pitch = 1; onend?: () => void; onerror?: () => void; constructor(text: string) { this.text = text; } }
    const synth = {
      getVoices: () => [voice],
      speak: vi.fn((utterance: FakeUtterance) => queueMicrotask(() => utterance.onend?.())),
      cancel: vi.fn()
    } as unknown as SpeechSynthesis;
    const engine = createVoiceEngine({ synth, Utterance: FakeUtterance as unknown as typeof SpeechSynthesisUtterance });
    expect(engine.hasVoiceFor("fi")).toBe(true);
    await engine.speak("Hätäkeskus", "fi", { role: "operator" });
    expect(synth.speak).toHaveBeenCalledTimes(1);
  });
});
