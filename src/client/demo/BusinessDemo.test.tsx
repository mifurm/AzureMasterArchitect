import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scenarios } from "../../server/data/scenarios";
import { advanceSession, approveDispatch, createSession, rejectDispatch } from "../../server/domain/simulation";
import type { SimulationSession } from "../../shared/types";
import { App } from "../App";
import { api } from "../api";

/** A small in-memory server for the guided demo, built on the real domain functions, so the calls behave as they do on the API. */
const unavailable = "Saved-call storage is temporarily unavailable. Nothing was saved. Try again shortly; the showcase and the views that do not save calls are not affected.";

const fakeServer = () => {
  const sessions = new Map<string, SimulationSession>();
  const created: string[] = [];
  /** Every request to create a call, answered or not. */
  const attempts: string[] = [];
  const failing = { create: false, advance: false, load: false, approve: false };
  let hold: { release(): void } | undefined;
  /** The answer to the demo's own data can be held back, to stand for a slow network. */
  let loadHold: { promise: Promise<void>; release(): void } | undefined;
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const listing = scenarios.map(({ steps, ...scenario }) => ({ ...scenario, stepCount: steps.length }));

  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (method === "GET" && url === "/api/scenarios") {
      // What a browser throws when nothing answers at all.
      if (failing.load) throw new TypeError("Failed to fetch");
      if (loadHold) await loadHold.promise;
      return json(listing);
    }
    if (method === "GET" && /^\/api\/(evaluation|reporting)/.test(url)) return json({});
    const one = url.match(/^\/api\/sessions\/([^/]+)(\/[a-z/-]+)?$/);
    if (method === "POST" && url === "/api/sessions") {
      const { scenarioId } = JSON.parse(String(init?.body));
      attempts.push(scenarioId);
      if (failing.create) return json({ error: unavailable }, 503);
      created.push(scenarioId);
      const session = createSession(scenarios.find((item) => item.id === scenarioId)!);
      sessions.set(session.id, session);
      // The first call can be held back, to stand for a slow request that is answered after the presenter moved on.
      if (hold === undefined && created.length === 1 && (globalThis as { __holdFirst?: boolean }).__holdFirst) {
        await new Promise<void>((resolve) => { hold = { release: resolve }; });
      }
      return json(session, 201);
    }
    if (one && method === "POST" && one[2] === "/advance") {
      if (failing.advance) return json({ error: unavailable }, 503);
      const session = sessions.get(one[1])!;
      const next = advanceSession(session, scenarios.find((item) => item.id === session.scenarioId)!);
      sessions.set(next.id, next);
      return json(next);
    }
    if (one && method === "POST" && one[2] === "/dispatch/approve") {
      if (failing.approve) throw new TypeError("Failed to fetch");
      const { role, unitId } = JSON.parse(String(init?.body));
      const next = approveDispatch(sessions.get(one[1])!, role, unitId);
      sessions.set(next.id, next);
      return json(next);
    }
    if (one && method === "POST" && one[2] === "/dispatch/reject") {
      const { role, reason } = JSON.parse(String(init?.body));
      const next = rejectDispatch(sessions.get(one[1])!, reason, role);
      sessions.set(next.id, next);
      return json(next);
    }
    if (one && method === "GET" && !one[2]) return json(sessions.get(one[1]));
    return json({}, 404);
  });
  return {
    spy, created, attempts, failing, release: () => hold?.release(),
    holdLoad: () => {
      let release!: () => void;
      const promise = new Promise<void>((resolve) => { release = resolve; });
      loadHold = { promise, release };
    },
    releaseLoad: () => loadHold?.release()
  };
};

const openBusinessDemo = async () => {
  render(<App initialMode="demo" />);
  const nav = await vi.waitFor(() => {
    const button = document.querySelector<HTMLButtonElement>('.topbar nav button[data-view="demo"]');
    if (!button) throw new Error("navigation not ready");
    return button;
  });
  fireEvent.click(nav);
  await screen.findByRole("group", { name: "Choose the call" });
};

/** Plays time forward in small slices, each in its own act, so that the effects React schedules after an answer get their turn. */
const run = async (milliseconds: number) => {
  for (let elapsed = 0; elapsed < milliseconds; elapsed += 250) {
    await act(async () => { await vi.advanceTimersByTimeAsync(250); });
  }
};

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(api, "fleetConfiguration").mockResolvedValue({ contacts: {} });
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  delete (globalThis as { __holdFirst?: boolean }).__holdFirst;
});

describe("the business demo's city", () => {
  it("offers the three calls, says what each will show, and plays the one that was chosen, so that every agent gets a turn", async () => {
    const server = fakeServer();
    await openBusinessDemo();
    const picker = screen.getByRole("group", { name: "Choose the call" });
    expect(within(picker).getAllByRole("button").map((button) => button.textContent)).toEqual(["Chest pain", "Non-urgent contact", "Hidden emergency"]);
    expect(within(picker).getByRole("button", { name: "Chest pain" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/Call Assist, Triage Guidance and Dispatch Proposal work the call/)).toBeInTheDocument();

    vi.useFakeTimers();
    fireEvent.click(within(picker).getByRole("button", { name: "Non-urgent contact" }));
    expect(within(picker).getByRole("button", { name: "Non-urgent contact" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/finishes it on its own, inside its approved script/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Run the story/ }));
    await run(8000);
    expect(server.created).toEqual(["en-non-urgent"]);
    expect(document.querySelector('[data-node="nonurgent"]')).toHaveTextContent("Contact closed");
    expect(document.querySelector('[data-node="dispatch"]')).toHaveTextContent("Not needed on this call");
    // Nobody was needed in the call. The record its agent drafted is what waits for a person, and the city asks for that and no dispatch.
    expect(document.querySelector('[data-node="operator"]')).toHaveTextContent("Your review");
    expect(screen.queryByRole("button", { name: /A person has to decide/ })).not.toBeInTheDocument();
    // The strip does not tick what nobody did: no guiding, locating, proposing or deciding happened. The record is what is left.
    const strip = [...document.querySelectorAll(".demo-stage-strip > div")];
    expect(strip.map((step) => step.className)).toEqual(["complete", "complete", "skipped", "skipped", "skipped", "skipped", "active"]);
    expect(within(strip[5] as HTMLElement).getByText("DECIDE")).toBeInTheDocument();
    expect(within(strip[5] as HTMLElement).getByText("Not needed on this call")).toBeInTheDocument();
    expect(strip[5]).not.toHaveTextContent("✓");
    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    scroll.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /A person has to review the record/ }));
    await run(300);
    expect(document.getElementById("record-pane")).not.toBeNull();
    expect(scroll.mock.contexts.some((element) => (element as Element).id === "record-pane")).toBe(true);
  });

  it("says on the strip that a person has the call when the automation stops, rather than leaving it at the stage where it stopped", async () => {
    fakeServer();
    await openBusinessDemo();
    vi.useFakeTimers();
    fireEvent.click(within(screen.getByRole("group", { name: "Choose the call" })).getByRole("button", { name: "Hidden emergency" }));
    fireEvent.click(screen.getByRole("button", { name: /Run the story/ }));
    await run(8000);
    expect(document.querySelector(".cty-hud")).toHaveTextContent("Escalated: a person has the call");
    const strip = [...document.querySelectorAll(".demo-stage-strip > div")];
    expect(strip.map((step) => step.className)).toEqual(["complete", "stopped", "stopped", "stopped", "stopped", "stopped", ""]);
    expect(within(strip[1] as HTMLElement).getByText("Stopped: a person has the call")).toBeInTheDocument();
    expect(strip[1]).not.toHaveTextContent("✓");
    expect(document.querySelector(".demo-stage-strip .active")).toBeNull();
    // The record is the one stage still ahead: its draft waits for a person to review it.
    expect(strip[6]).toHaveTextContent("The incident record is drafted and audited");
  });

  it("starts the call again from nothing when another one is chosen while one is running", async () => {
    const server = fakeServer();
    await openBusinessDemo();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /Run the story/ }));
    await run(1500);
    expect(document.querySelector('[data-node="assist"]')).toHaveTextContent("Lines");
    fireEvent.click(screen.getByRole("button", { name: "Hidden emergency" }));
    await run(1500);
    expect(server.created).toEqual(["fi-chest-pain", "en-hidden-emergency"]);
    expect(document.querySelector('[data-node="nonurgent"]')).toHaveTextContent("Stopped: a person has the call");
    expect(document.querySelector('[data-node="operator"]')).toHaveTextContent("Took over the call");
    expect(screen.queryByText(/Severe chest pain/)).not.toBeInTheDocument();
  });

  it("ignores the late answer of a call that was replaced in the meantime", async () => {
    (globalThis as { __holdFirst?: boolean }).__holdFirst = true;
    const server = fakeServer();
    await openBusinessDemo();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /Run the story/ }));
    await run(200);
    // While the first call is still being created, the city says so instead of showing an idle button.
    expect(screen.getByText("Starting the call…").closest(".cty-start")).toHaveClass("busy");
    fireEvent.click(screen.getByRole("button", { name: "Non-urgent contact" }));
    await run(1500);
    expect(document.querySelector(".cty-hud")).toHaveTextContent("Non-urgent contact");
    // The first request is answered now. Its call is no longer the one on the stage.
    server.release();
    await run(1500);
    expect(document.querySelector(".cty-hud")).toHaveTextContent("Non-urgent contact");
    expect(screen.queryByText("Emergency call")).not.toBeInTheDocument();
    expect(document.querySelector('[data-node="assist"]')).toHaveTextContent("Not needed on this call");
  });

  it("takes the presenter to each decision a person has to make, puts the keyboard there, and brings the city back to show what the decision set moving", async () => {
    fakeServer();
    await openBusinessDemo();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /Run the story/ }));
    await run(13000);
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "waiting");
    expect(document.querySelector(".cty-barrier")).not.toHaveClass("open");
    // A screen reader is told what the sighted presenter sees appear: the button that asks for a person's decision.
    expect(document.querySelector('.cty-extras > .sr-only[role="status"]')).toHaveTextContent("A person has to decide: the dispatch proposal is waiting.");
    expect(document.querySelector(".demo-stage-strip .active strong")).toHaveTextContent("DECIDE");

    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    const scrolledTo = (match: (element: Element) => boolean) => scroll.mock.contexts.some((element) => match(element as Element));
    scroll.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /A person has to decide/ }));
    expect(scrolledTo((element) => element.id === "response-proposal")).toBe(true);
    expect(document.activeElement).toBe(document.getElementById("response-proposal"));

    // The decision lands: the page returns to the city, where the barrier lifts and the unit leaves.
    scroll.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Approve unit" }));
    await run(4500);
    expect(scrolledTo((element) => element.classList.contains("cty-frame"))).toBe(true);
    // The Approve button is gone: the keyboard goes to the city rather than being left on nothing.
    expect(document.activeElement).toBe(document.querySelector(".cty-frame"));
    expect(document.querySelector(".demo-stage-strip .active strong")).toHaveTextContent("DOCUMENT");
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "open");
    expect(document.querySelector(".cty-barrier")).toHaveClass("open");
    expect(document.querySelector('[data-node="operator"]')).toHaveTextContent("Your review");

    scroll.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /A person has to review the record/ }));
    await run(300);
    expect(document.getElementById("record-pane")).not.toBeNull();
    expect(scrolledTo((element) => element.id === "record-pane")).toBe(true);
  });
  it("shows a rejected proposal as the person's decision, not as an escalation, with the reason the person wrote", async () => {
    fakeServer();
    await openBusinessDemo();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /Run the story/ }));
    await run(13000);
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "waiting");

    fireEvent.change(screen.getByLabelText("Rejection or alternative-unit reason"), { target: { value: "The crew is needed elsewhere." } });
    fireEvent.click(screen.getByRole("button", { name: "Reject proposal and continue manually" }));
    await run(4500);
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "rejected");
    expect(document.querySelector(".cty-hud")).toHaveTextContent("Proposal rejected: manual mode");
    expect(screen.queryByText(/Escalated/)).not.toBeInTheDocument();
    const banner = document.querySelector(".cty-handover") as HTMLElement;
    expect(banner).toHaveTextContent("The proposal was rejected");
    expect(banner).toHaveTextContent("The crew is needed elsewhere.");
    expect(banner).not.toHaveTextContent("has stopped");
    expect(document.querySelector('[data-node="dispatch"]')).toHaveTextContent("Rejected by a person");
    expect(document.querySelector('[data-node="operator"]')).toHaveTextContent("Your review");
  });

  it("says in plain words that an approval did not reach the server, keeps the proposal waiting, and takes the second press", async () => {
    const server = fakeServer();
    await openBusinessDemo();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /Run the story/ }));
    await run(13000);
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "waiting");

    server.failing.approve = true;
    fireEvent.click(screen.getByRole("button", { name: "Approve unit" }));
    await run(500);
    const banner = document.querySelector(".error-banner") as HTMLElement;
    expect(banner).toHaveTextContent("The server did not answer. Check that the API is running and the network is up.");
    expect(banner).not.toHaveTextContent(/Failed to fetch/);
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "waiting");

    server.failing.approve = false;
    fireEvent.click(screen.getByRole("button", { name: "Approve unit" }));
    await run(4500);
    expect(document.querySelector(".error-banner")).toBeNull();
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "open");
  });

  it("finds the panel of a decision whichever pane the presenter was looking at, and starts every call on the first pane", async () => {
    fakeServer();
    await openBusinessDemo();
    vi.useFakeTimers();
    const scroll = vi.mocked(Element.prototype.scrollIntoView);
    const scrolledTo = (id: string) => scroll.mock.contexts.some((element) => (element as Element).id === id);
    const tab = (index: number) => document.querySelectorAll<HTMLButtonElement>(".console-tabs button")[index];

    fireEvent.click(screen.getByRole("button", { name: /Run the story/ }));
    await run(13000);
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "waiting");

    // The presenter has the incident record open when the city asks for the dispatch decision: the decision's panel is not on that pane.
    fireEvent.click(tab(1));
    expect(document.getElementById("response-proposal")).toBeNull();
    scroll.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /A person has to decide/ }));
    await run(300);
    expect(document.getElementById("response-proposal")).not.toBeNull();
    expect(scrolledTo("response-proposal")).toBe(true);
    expect(document.activeElement).toBe(document.getElementById("response-proposal"));

    fireEvent.click(screen.getByRole("button", { name: "Approve unit" }));
    await run(4500);
    fireEvent.click(screen.getByRole("button", { name: /A person has to review the record/ }));
    await run(300);
    expect(document.getElementById("record-pane")).not.toBeNull();

    // The call is played again after the record pane was used: the new call starts on its first pane, where its decision is made.
    fireEvent.click(screen.getByRole("button", { name: /Replay the story/ }));
    await run(13000);
    expect(document.getElementById("record-pane")).toBeNull();
    expect(document.getElementById("response-proposal")).not.toBeNull();
    expect(tab(0)).toHaveClass("active");
    scroll.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /A person has to decide/ }));
    expect(scrolledTo("response-proposal")).toBe(true);
    expect(document.activeElement).toBe(document.getElementById("response-proposal"));
  });
});

describe("when the live call cannot be had", () => {
  it("says the call could not start, does not keep retrying by itself, and offers to try again or to play the recording", async () => {
    const server = fakeServer();
    server.failing.create = true;
    await openBusinessDemo();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /Run the story/ }));
    await run(12_000);
    const banner = screen.getByRole("alert");
    expect(banner).toHaveTextContent("The live call could not start");
    // The notice sits above the city: it is scrolled into view, not left off the top of the screen.
    expect(vi.mocked(Element.prototype.scrollIntoView).mock.contexts.some((element) => (element as Element).classList.contains("demo-failure"))).toBe(true);
    expect(banner).toHaveTextContent("Saved-call storage is temporarily unavailable");
    expect(banner).toHaveTextContent("The agents are standing by");
    expect(screen.queryByText("Starting the call…")).not.toBeInTheDocument();
    expect(server.attempts).toEqual(["fi-chest-pain"]);

    // Try again is a new call, and when the server is back it goes through.
    server.failing.create = false;
    fireEvent.click(within(banner).getByRole("button", { name: "Try the call again" }));
    await run(2000);
    expect(server.created).toEqual(["fi-chest-pain"]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(document.querySelector('[data-node="assist"]')).toHaveTextContent("Lines");
  });

  it("says the call was interrupted when it stops moving on, and keeps showing the last state it received", async () => {
    const server = fakeServer();
    await openBusinessDemo();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /Run the story/ }));
    await run(1500);
    expect(document.querySelector('[data-node="assist"]')).toHaveTextContent("Lines");
    server.failing.advance = true;
    await run(5000);
    const banner = screen.getByRole("alert");
    expect(banner).toHaveTextContent("The live call was interrupted");
    expect(banner).toHaveTextContent("The city shows the last state it received");
    expect(document.querySelector('[data-node="assist"]')).toHaveTextContent("Lines");
    // When the server comes back the call goes on and the banner goes away.
    server.failing.advance = false;
    await run(4000);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("plays the recording of the real API in place of the live call, marks it, and goes back to the live call when asked", async () => {
    const server = fakeServer();
    server.failing.create = true;
    await openBusinessDemo();
    fireEvent.click(screen.getByRole("button", { name: /Run the story/ }));
    const banner = await screen.findByRole("alert");
    fireEvent.click(within(banner).getByRole("button", { name: "Play the recorded run" }));
    expect(screen.getByText("Playing a recording of the real API")).toBeInTheDocument();
    expect(screen.getByText("Recorded run")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /Play the recorded call/ })).toBeInTheDocument();
    // No live workspace is mounted behind it, so nothing keeps asking the server.
    expect(document.querySelector(".demo-workspace .demo-placeholder")).not.toBeNull();

    server.failing.create = false;
    fireEvent.click(screen.getByRole("button", { name: "Back to the live call" }));
    await vi.waitFor(() => expect(server.created).toEqual(["fi-chest-pain"]));
    expect(screen.queryByText("Recorded run")).not.toBeInTheDocument();
  });

  it("opens the business demo when the API cannot be reached at all, says so in plain words, and plays the recording", async () => {
    const server = fakeServer();
    server.failing.load = true;
    await openBusinessDemo();
    const banner = await screen.findByRole("alert");
    expect(banner).toHaveTextContent("The demo cannot reach its API");
    expect(banner).toHaveTextContent("The server did not answer. Check that the API is running and the network is up.");
    expect(banner).not.toHaveTextContent("Failed to fetch");
    expect(screen.queryByText("POC service unavailable")).not.toBeInTheDocument();
    // A live call cannot be had without the API: the way on is the recording, and nothing pretends otherwise.
    expect(screen.queryByRole("button", { name: /Run the story/ })).not.toBeInTheDocument();
    expect(server.attempts).toEqual([]);
    // Nothing is known about the scenarios while the API is out of reach: the demo does not claim there are none.
    expect(screen.queryByText(/Available reproducible safety scenarios/)).not.toBeInTheDocument();

    // Trying again while it is still down says so, instead of looking as though nothing was pressed.
    fireEvent.click(within(banner).getByRole("button", { name: "Try again" }));
    expect(await within(banner).findByText("The API still does not answer.")).toBeInTheDocument();

    // The big button is the way to the recording too, and pressing it again takes the recording back to its start instead of doing nothing.
    const hero = document.querySelector<HTMLButtonElement>(".demo-launch")!;
    expect(hero).toHaveTextContent("Play the recorded run");
    fireEvent.click(hero);
    expect(screen.getByText("Playing a recording of the real API")).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: /Play the recorded call/ }));
    expect(document.querySelector('[data-node="assist"]')).toHaveTextContent("Lines");
    // The strip under the city follows the recording as it follows a live call, instead of staying at LISTEN while the API is down.
    expect(document.querySelector(".demo-stage-strip .active strong")).toHaveTextContent("UNDERSTAND");
    fireEvent.click(hero);
    expect(await screen.findByRole("button", { name: /Play the recorded call/ })).toBeInTheDocument();
    expect(document.querySelector('[data-node="assist"]')).toHaveTextContent("Standing by");
    expect(document.querySelector(".demo-stage-strip .active strong")).toHaveTextContent("LISTEN");

    // While it is still down, going back to the live call says so; when it is back, the call begins.
    fireEvent.click(screen.getByRole("button", { name: "Back to the live call" }));
    expect(await screen.findByText("The API still does not answer.")).toBeInTheDocument();
    expect(server.created).toEqual([]);
    server.failing.load = false;
    fireEvent.click(screen.getByRole("button", { name: "Back to the live call" }));
    await vi.waitFor(() => expect(server.created).toEqual(["fi-chest-pain"]));
    expect(screen.queryByText("Recorded run")).not.toBeInTheDocument();
    expect(screen.queryByText("The demo cannot reach its API")).not.toBeInTheDocument();
  });

  it("starts the story that is chosen when the API comes back, not the one that was chosen when it was asked for", async () => {
    const server = fakeServer();
    server.failing.load = true;
    await openBusinessDemo();
    const banner = await screen.findByRole("alert");
    // The API is back, but slow to answer: the presenter picks another call while "Try again" waits.
    server.failing.load = false;
    server.holdLoad();
    fireEvent.click(within(banner).getByRole("button", { name: "Try again" }));
    fireEvent.click(screen.getByRole("button", { name: "Hidden emergency" }));
    server.releaseLoad();
    await vi.waitFor(() => expect(server.created).toEqual(["en-hidden-emergency"]));
    expect(screen.getByRole("button", { name: "Hidden emergency" })).toHaveAttribute("aria-pressed", "true");
  });

  it("does not say 'Starting the call…' for ever when the server never answers, and takes the call when the answer finally comes", async () => {
    (globalThis as { __holdFirst?: boolean }).__holdFirst = true;
    const server = fakeServer();
    await openBusinessDemo();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /Run the story/ }));
    await run(5000);
    expect(screen.getByText("Starting the call…")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await run(6000);
    const banner = screen.getByRole("alert");
    expect(banner).toHaveTextContent("The live call could not start");
    expect(banner).toHaveTextContent("The server did not answer in time.");
    expect(screen.queryByText("Starting the call…")).not.toBeInTheDocument();

    server.release();
    await run(2000);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(document.querySelector('[data-node="assist"]')).toHaveTextContent("Lines");
  });

  it("does not let a call that is answered while the recording plays move the strip under it", async () => {
    (globalThis as { __holdFirst?: boolean }).__holdFirst = true;
    const server = fakeServer();
    await openBusinessDemo();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /Run the story/ }));
    await run(11_000);
    fireEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Play the recorded run" }));
    await run(500);
    server.release();
    await run(2000);
    expect(screen.getByText("Playing a recording of the real API")).toBeInTheDocument();
    expect(document.querySelector(".demo-stage-strip .active strong")).toHaveTextContent("LISTEN");
  });

  it("says that the demo keeps asking while the live call is interrupted", async () => {
    const server = fakeServer();
    await openBusinessDemo();
    vi.useFakeTimers();
    fireEvent.click(screen.getByRole("button", { name: /Run the story/ }));
    await run(1500);
    server.failing.advance = true;
    await run(5000);
    expect(screen.getByRole("alert")).toHaveTextContent("The demo keeps asking for the next step.");
  });
});
