import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CityRecording } from "../../../shared/ministry/city/recording";
import { I18nProvider } from "../../i18n";
import { Showcase } from "../Showcase";
import { AgentCityLab } from "./AgentCityLab";
import { CityPanel } from "./CityPanel";
import * as loader from "./recordingLoader";
import recorded from "./recordings.json";

const recording = recorded as unknown as CityRecording;

const plate = (node: string): HTMLElement => document.querySelector(`[data-node="${node}"]`) as HTMLElement;

/** Plays time forward in small slices, each in its own act, so that the effects React schedules get their turn. */
const run = async (milliseconds: number) => {
  for (let elapsed = 0; elapsed < milliseconds; elapsed += 250) {
    await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  }
};

beforeEach(() => { localStorage.clear(); window.scrollTo = vi.fn(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("the recorded run", () => {
  it("plays the emergency from the recording, waits for the person at each decision, and offers to replay", async () => {
    render(<StrictMode><I18nProvider><AgentCityLab /></I18nProvider></StrictMode>);
    // The recording is a separate chunk: until it has arrived the city says so, and it never claims to be live.
    expect(screen.getByText("Recorded run")).toBeInTheDocument();
    expect(within(document.querySelector(".cty-bar") as HTMLElement).queryByText("MEASURED")).not.toBeInTheDocument();
    const start = await screen.findByRole("button", { name: /Play the recorded call/ });
    expect(screen.getByText(/Played from a recording of the real API made on/)).toBeInTheDocument();

    vi.useFakeTimers();
    fireEvent.click(start);
    await run(500);
    expect(plate("assist")).toHaveTextContent("Lines");
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "idle");

    // The scenario's own steps follow on their own, at the pace of a live call.
    await run(8000);
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "waiting");
    expect(plate("operator")).toHaveTextContent("Your decision");
    // Then it waits for a person, for as long as it takes.
    await run(12_000);
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "waiting");
    expect(document.querySelector(".cty-barrier")).not.toHaveClass("open");

    fireEvent.click(screen.getByRole("button", { name: "Approve the unit (recorded)" }));
    await run(4500);
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "open");
    expect(document.querySelector(".cty-barrier")).toHaveClass("open");
    expect(plate("operator")).toHaveTextContent("Your review");

    fireEvent.click(screen.getByRole("button", { name: "Accept the record (recorded)" }));
    await run(1000);
    expect(plate("record")).toHaveTextContent("Accepted by a person");
    expect(screen.queryByRole("button", { name: /\(recorded\)/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Replay this call/ }));
    await run(1000);
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "idle");
    expect(plate("assist")).toHaveTextContent("Lines");
    expect(screen.queryByRole("button", { name: /Replay this call/ })).not.toBeInTheDocument();
  });

  it("plays the non-urgent contact to the record a person accepts, and the hidden emergency to its handover with nobody to decide anything", async () => {
    render(<I18nProvider><AgentCityLab /></I18nProvider>);
    await screen.findByRole("button", { name: /Play the recorded call/ });
    fireEvent.click(screen.getByRole("button", { name: "Non-urgent contact" }));
    expect(screen.getByText(/finishes it on its own, inside its approved script/)).toBeInTheDocument();
    const start = await screen.findByRole("button", { name: /Play the recorded call/ });

    vi.useFakeTimers();
    fireEvent.click(start);
    await run(5000);
    expect(plate("nonurgent")).toHaveTextContent("Contact closed");
    expect(plate("triage")).toHaveTextContent("Not needed on this call");
    // The agent needed nobody to say its lines. The draft it left waits for a person, here as in the live demo.
    expect(plate("record")).toHaveTextContent("Draft waiting for review");
    expect(plate("operator")).toHaveTextContent("Your review");
    expect(screen.queryByRole("button", { name: /Approve the unit/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Replay this call/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Accept the record \(recorded\)/ }));
    await run(1500);
    expect(plate("record")).toHaveTextContent("Accepted by a person");
    expect(plate("operator")).toHaveTextContent("Free for emergencies");
    expect(screen.getByRole("button", { name: /Replay this call/ })).toBeInTheDocument();

    vi.useRealTimers();
    fireEvent.click(screen.getByRole("button", { name: "Hidden emergency" }));
    const again = await screen.findByRole("button", { name: /Play the recorded call/ });
    vi.useFakeTimers();
    fireEvent.click(again);
    await run(1500);
    expect(plate("nonurgent")).toHaveTextContent("Stopped: a person has the call");
    expect(document.querySelector(".cty-handover")).toHaveTextContent("POL-ESCALATE-002");
    expect(screen.queryByRole("button", { name: /\(recorded\)/ })).not.toBeInTheDocument();
  });

  it("shows the recording's own refusals and chain check in the proof, and offers no live question to ask", () => {
    const last = recording.stories.emergency.steps.at(-1)!.session;
    render(<I18nProvider><CityPanel recorded recording={recording} session={last} /></I18nProvider>);
    fireEvent.click(screen.getByRole("tab", { name: "Test the gate" }));
    expect(screen.queryByRole("button", { name: "Ask the server" })).not.toBeInTheDocument();
    const answers = screen.getAllByRole("listitem").filter((item) => item.className === "held");
    expect(answers).toHaveLength(recording.probes.length);
    for (const answer of answers) expect(within(answer).getByText("Recorded")).toBeInTheDocument();
    expect(screen.getAllByText("HTTP 403")).toHaveLength(2);

    fireEvent.click(screen.getByRole("tab", { name: "Ledger" }));
    expect(screen.queryByRole("button", { name: "Verify the audit chain" })).not.toBeInTheDocument();
    const chain = screen.getByText(/When this run was recorded, the server verified this call's whole audit chain/);
    expect(chain).toHaveTextContent(`${recording.stories.emergency.audit.eventCount} events`);
    expect(chain).toHaveTextContent("The table lists the events played so far.");
  });

  it("gives each recorded call the verdict on its own audit chain, never another call's", () => {
    for (const [name, story] of Object.entries(recording.stories)) {
      const { unmount } = render(<I18nProvider><CityPanel recorded recording={recording} session={story.steps.at(-1)!.session} /></I18nProvider>);
      fireEvent.click(screen.getByRole("tab", { name: "Ledger" }));
      const chain = screen.getByText(/When this run was recorded, the server verified this call's whole audit chain/);
      expect(chain, name).toHaveTextContent(`${story.audit.eventCount} events`);
      expect(chain, name).toHaveTextContent(story.audit.storedHead.slice(0, 10));
      unmount();
    }
  });

  it("keeps the arrow keys on its tabs to itself, so the showcase does not move on to another chapter", async () => {
    render(<I18nProvider><Showcase initialLab="agent-city" /></I18nProvider>);
    const tab = await screen.findByRole("tab", { name: "Authority" });
    tab.focus();
    fireEvent.keyDown(tab, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Ledger" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(screen.getByRole("tab", { name: "Ledger" }), { key: "ArrowLeft" });
    fireEvent.keyDown(screen.getByRole("tab", { name: "Authority" }), { key: "ArrowLeft" });
    // Still in the lab: its own heading is on the page, and the tablist wrapped round to the last tab.
    expect(screen.getByRole("heading", { name: "The five agents at work" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "If asked" })).toHaveAttribute("aria-selected", "true");
    // Outside the tabs the showcase's own keys still work.
    fireEvent.keyDown(document.body, { key: "ArrowRight" });
    expect(screen.queryByRole("heading", { name: "The five agents at work" })).not.toBeInTheDocument();
  });
});

describe("when the recording cannot be fetched", () => {
  it("says so instead of waiting for ever, and loads it when asked again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    // The first fetch of the chunk fails, as it does when the connection or the server is gone; the next one goes through.
    vi.spyOn(loader, "loadRecording").mockRejectedValueOnce(new Error("Failed to fetch dynamically imported module"));
    render(<I18nProvider><AgentCityLab /></I18nProvider>);
    const notice = await screen.findByRole("alert");
    expect(notice).toHaveTextContent("The recording could not be loaded");
    expect(screen.queryByText("Loading the recording…")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Play the recorded call/ })).not.toBeInTheDocument();

    fireEvent.click(within(notice).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("button", { name: /Play the recorded call/ })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not remember a failed fetch: the loader asks the build for the chunk again, and then keeps what it got", async () => {
    vi.resetModules();
    let fetches = 0;
    vi.doMock("./recordings.json", () => {
      fetches += 1;
      if (fetches === 1) throw new Error("Failed to fetch dynamically imported module");
      return { default: recorded };
    });
    const fresh = await import("./recordingLoader");
    await expect(fresh.loadRecording()).rejects.toThrow();
    const again = await fresh.loadRecording();
    expect(again.stories.emergency.steps.length).toBeGreaterThan(0);
    // A fetch that went through is kept, so that the proof drawer and the player share one.
    expect(await fresh.loadRecording()).toBe(again);
    expect(fetches).toBe(2);
    vi.doUnmock("./recordings.json");
  });
});
