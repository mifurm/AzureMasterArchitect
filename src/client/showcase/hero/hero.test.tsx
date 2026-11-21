import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultAssumptions } from "../../../shared/ministry/core/call-model";
import { I18nProvider } from "../../i18n";
import { SameCallTwice } from "./SameCallTwice";
import { assumptionsFromKnobs, defaultKnobs, formatDelta } from "./knobs";

afterEach(() => { cleanup(); vi.useRealTimers(); localStorage.clear(); });
const mount = (props: Partial<React.ComponentProps<typeof SameCallTwice>> = {}) =>
  render(<I18nProvider><SameCallTwice draws={120} {...props} /></I18nProvider>);

describe("hero assumptions", () => {
  it("reproduces the default model at default knobs and scales it with the knobs", () => {
    expect(assumptionsFromKnobs(defaultKnobs)).toEqual(defaultAssumptions);
    const slow = assumptionsFromKnobs({ ...defaultKnobs, aiLatency: 2, verification: 3, operatorSpeed: 0.5, interpreterConnectSeconds: 240 });
    expect(slow.assisted.asrFinal[1]).toBeCloseTo(defaultAssumptions.assisted.asrFinal[1] * 2);
    expect(slow.assisted.confirmFact[1]).toBeCloseTo(defaultAssumptions.assisted.confirmFact[1] * 3);
    expect(slow.today.typeIncident[1]).toBeCloseTo(defaultAssumptions.today.typeIncident[1] * 0.5);
    expect(slow.today.interpreterConnect).toEqual([30, 240, 300]);
  });

  it("formats deltas as seconds below 100 s and m:ss above, rounding once", () => {
    expect(formatDelta(-13_400)).toBe("−13 s");
    expect(formatDelta(-207_900)).toBe("−3:28");
    expect(formatDelta(0)).toBe("0 s");
    expect(formatDelta(300)).toBe("0 s");
    expect(formatDelta(-119_600)).toBe("−2:00");
    expect(formatDelta(-179_700)).toBe("−3:00");
    expect(formatDelta(99_600)).toBe("+1:40");
  });
});

describe("same call, twice", () => {
  beforeEach(() => vi.useFakeTimers());

  it("renders both lanes, the waterfall and modelled tiles before any interaction", () => {
    mount();
    expect(screen.getByRole("region", { name: "Today" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "With AI assist" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Answer to alarm timeline for both lanes" })).toBeInTheDocument();
    expect(screen.getAllByText("MODELLED").length).toBeGreaterThanOrEqual(4);
    expect(screen.getByText(/What this model does not prove/)).toBeInTheDocument();
  });

  it("stops at the human decision, requires an operator click, then sends the alarm", async () => {
    mount();
    fireEvent.click(screen.getByRole("radio", { name: "8×" }));
    fireEvent.click(screen.getByRole("button", { name: /Play the call/ }));
    await act(async () => { vi.advanceTimersByTime(4000); });
    const approve = screen.getByRole("button", { name: "Approve alarm (operator)" });
    expect(screen.getAllByText("alarm pending").length).toBeGreaterThan(0);
    // The clock waits at the gate; more real time does not send the alarm.
    await act(async () => { vi.advanceTimersByTime(5000); });
    expect(screen.getByRole("button", { name: "Approve alarm (operator)" })).toBeInTheDocument();
    fireEvent.click(approve);
    await act(async () => { vi.advanceTimersByTime(3000); });
    expect(screen.queryByRole("button", { name: "Approve alarm (operator)" })).not.toBeInTheDocument();
    expect(screen.getAllByText(/ALARM SENT/).length).toBeGreaterThanOrEqual(1);
  });

  it("shows the interpreter wait on the Ukrainian call and the translated transcript with the AI", async () => {
    mount({ defaultScript: "uk" });
    fireEvent.click(screen.getByRole("radio", { name: "8×" }));
    fireEvent.click(screen.getByRole("button", { name: /Play the call/ }));
    await act(async () => { vi.advanceTimersByTime(4000); });
    fireEvent.click(screen.getByRole("button", { name: "Approve alarm (operator)" }));
    await act(async () => { vi.advanceTimersByTime(4000); });
    expect(screen.getByText(/waiting for an interpreter to connect/)).toBeInTheDocument();
    expect(screen.getAllByText(/Auttakaa, olkaa hyvä/).length).toBeGreaterThan(0);
  });

  it("never lets the scrubber skip the human decision, and re-arms the gate when scrubbed back", async () => {
    mount();
    const scrubber = () => screen.getByRole("slider", { name: "Scrub the call timeline" }) as HTMLInputElement;
    // Dragging straight to the end stops at the decision point instead of approving the alarm.
    fireEvent.change(scrubber(), { target: { value: scrubber().max } });
    expect(screen.getByRole("button", { name: "Approve alarm (operator)" })).toBeInTheDocument();
    expect(screen.queryByText(/ALARM SENT/)).not.toBeInTheDocument();
    expect(Number(scrubber().value)).toBeLessThan(Number(scrubber().max));

    fireEvent.click(screen.getByRole("button", { name: "Approve alarm (operator)" }));
    fireEvent.change(scrubber(), { target: { value: scrubber().max } });
    expect(screen.queryByRole("button", { name: "Approve alarm (operator)" })).not.toBeInTheDocument();
    expect(screen.getAllByText(/ALARM SENT/).length).toBeGreaterThanOrEqual(1);

    // Going back before the decision and forward again asks for a new approval.
    fireEvent.change(scrubber(), { target: { value: "0" } });
    fireEvent.change(scrubber(), { target: { value: scrubber().max } });
    expect(screen.getByRole("button", { name: "Approve alarm (operator)" })).toBeInTheDocument();
  });

  it("autopilot approves the alarm without a click", async () => {
    mount();
    fireEvent.click(screen.getByRole("checkbox", { name: /Autopilot approval/ }));
    fireEvent.click(screen.getByRole("radio", { name: "8×" }));
    fireEvent.click(screen.getByRole("button", { name: /Play the call/ }));
    for (let step = 0; step < 12; step += 1) await act(async () => { vi.advanceTimersByTime(1000); });
    expect(screen.queryByRole("button", { name: "Approve alarm (operator)" })).not.toBeInTheDocument();
    expect(screen.getAllByText(/ALARM SENT/).length).toBeGreaterThanOrEqual(1);
  });
});
