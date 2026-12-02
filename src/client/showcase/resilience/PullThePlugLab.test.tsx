import { cleanup, configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { dependencyNames, type DependencyName } from "../../../shared/ministry/resilience/topology";
import { defaultLatencyAssumptions, modelLatency } from "../../../shared/ministry/resilience/sovereignty";
import { failureModes } from "../../../shared/ministry/resilience/failure-modes";
import { createAiPlane, type AiPlane } from "../../../server/ministry/resilience/pipeline";
import { I18nProvider } from "../../i18n";
import { PullThePlugLab } from "./PullThePlugLab";
import { pullThePlugMeta } from "./index";
import { TransportError, type ResilienceTransport } from "./transport";

// The lab streams a call in real time (a turn every 5 to 120 ms) and these tests wait for the page to catch up. A loaded CI
// runner needs far longer than the default second for that, so every wait here gets five seconds and every test twenty.
configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20_000 });

afterEach(() => {
  cleanup();
  localStorage.clear();
});

const quickLatency = Object.fromEntries(dependencyNames.map((name) => [name, { baseMs: 2, jitterMs: 2 }])) as Record<DependencyName, { baseMs: number; jitterMs: number }>;

/** The real AI plane with short timeouts, reached through the same interface the HTTP transport implements. */
const inProcessTransport = (plane: AiPlane): ResilienceTransport => ({
  getState: async () => plane.state(),
  setChaos: async (action) => {
    if ("reset" in action) plane.reset();
    else if ("wan" in action) plane.setWan(action.wan);
    else if ("routing" in action) plane.setRouting(action.routing);
    else plane.setMode(action.dependency, action.hub, action.mode);
    return plane.state();
  },
  sendTurn: (turn) => plane.processTurn(turn),
  transfer: async (request) => {
    const response = plane.transferCall(request.callId, request.toCentre, request);
    if (!response) throw new TransportError("Unknown call.", 404);
    return response;
  },
  correct: async (request) => {
    const response = plane.correct(request);
    if (!response) throw new TransportError("Unknown call.", 404);
    return response;
  }
});

const planeOptions = {
  timeoutMs: 60, backoffMs: 2, breakerCooldownMs: 300, failFastMs: 1, slowExtraMs: 120, slowThresholdMs: 1_000, latency: quickLatency,
  defaultReplicationLagMs: 0
};

let plane: AiPlane;
beforeEach(() => {
  plane = createAiPlane(planeOptions);
});

const renderLab = (props: { transport?: ResilienceTransport; turnIntervalMs?: number } = {}) =>
  render(
    <I18nProvider>
      <PullThePlugLab transport={props.transport ?? inProcessTransport(plane)} turnIntervalMs={props.turnIntervalMs ?? 5} pollIntervalMs={40} />
    </I18nProvider>
  );

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const click = async (name: string) => {
  const target = button(name);
  await waitFor(() => expect(target).toBeEnabled());
  fireEvent.click(target);
};
const operationalBadge = () => screen.getByRole("status", { name: "Operational plane" });
const banner = () => screen.getByRole("status", { name: "Operator banner" });
const stat = (label: string) => {
  const tile = screen.getByText(label).closest(".k-stat");
  if (!(tile instanceof HTMLElement)) throw new Error(`No stat ${label}`);
  return within(tile);
};

describe("Pull the plug lab", () => {
  it("renders a meaningful initial state: schematic, failure table, modelled latency, capacity and published availability", async () => {
    const { container } = renderLab();
    expect(container.querySelector("[data-lab='pull-the-plug']")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Pull the plug" })).toBeInTheDocument();
    expect(screen.getByText("Synthetic only: scripted calls, no audio, no personal data")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Schematic of the AI plane above the operational plane" })).toBeInTheDocument();
    expect(screen.getByText(/AI PLANE: advisory, may fail/)).toBeInTheDocument();
    expect(screen.getByText(/OPERATIONAL PLANE: telephony, ERICA, dispatch/)).toBeInTheDocument();

    for (const mode of failureModes) expect(screen.getByText(mode.failure)).toBeInTheDocument();
    expect(screen.getByText("Operational plane independent of AI plane")).toBeInTheDocument();

    const hub = modelLatency(defaultLatencyAssumptions("azure-local-hub"));
    expect(screen.getByText(`p50 ${Math.round(hub.p50)} · p95 ${Math.round(hub.p95)} · p99 ${Math.round(hub.p99)} ms`)).toBeInTheDocument();
    expect(screen.getAllByText("MODELLED").length).toBeGreaterThan(3);

    expect(screen.getByText("241 calls")).toBeInTheDocument();
    expect(screen.getByText("145 calls")).toBeInTheDocument();
    expect(screen.getAllByText("166%").length).toBeGreaterThan(0);
    expect(screen.getByText("96")).toBeInTheDocument();
    expect(screen.getByText("Not sized for the loss of one hub")).toBeInTheDocument();

    expect(screen.getByText("99.69%")).toBeInTheDocument();
    expect(screen.getByText("99.29%")).toBeInTheDocument();
    expect(screen.getAllByText("PUBLISHED").length).toBeGreaterThan(2);

    await waitFor(() => expect(operationalBadge()).toHaveTextContent("Operational plane: UP"));
    expect(operationalBadge()).toHaveTextContent("checked in 1 response");
    expect(banner()).toHaveTextContent("No call in progress");
    expect(screen.getAllByText("circuit closed")).toHaveLength(10);
  });

  it("shows the transcript-unavailable banner while the operational plane stays UP when ASR is killed", async () => {
    renderLab();
    await click("Kill ASR on both hubs");
    await waitFor(() => expect(button("Kill asr on hub A")).toHaveAttribute("aria-pressed", "true"));
    await click("Start call at Oulu");

    await waitFor(() => expect(banner()).toHaveTextContent("Transcript unavailable. Continue the call and confirm addresses, numbers and symptoms by voice."));
    expect(operationalBadge()).toHaveTextContent("Operational plane: UP");
    await screen.findByText(/Heard on the line \(scripted audio, not AI\)/);
    expect(screen.getAllByText("transcript unavailable").length).toBeGreaterThan(0);
    expect(screen.getByLabelText(/^asr: failed/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^erica-adapter: ok/)).toBeInTheDocument();
    expect(screen.getByText("firing now")).toBeInTheDocument();
    expect(stat("AI assistance").getByText("Unavailable")).toBeInTheDocument();
  });

  it("tells the operator to continue with ERICA and the caller when both hubs are gone, and the operational plane is still UP", async () => {
    renderLab();
    await click("Kill both hubs");
    await click("Start call at Oulu");
    await waitFor(() => expect(banner()).toHaveTextContent("AI unavailable — continue with ERICA and the caller."));
    expect(operationalBadge()).toHaveTextContent("Operational plane: UP");
    expect(screen.getByLabelText(/^asr: failed/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^extraction: skipped/)).toBeInTheDocument();
  });

  it("shows the failover indicator when hub A is killed, then the real circuit opening with a countdown", async () => {
    // The countdown exists only while a circuit is open. With the 300 ms cooldown of the other tests that is a window a loaded
    // runner can miss, so this one keeps the circuit open well past the call. Stay under 10 s: the label reads "10.0 s" after.
    plane = createAiPlane({ ...planeOptions, breakerCooldownMs: 5_000 });
    renderLab({ turnIntervalMs: 60 });
    await click("Kill hub A");
    await click("Start call at Oulu");

    const indicator = screen.getByRole("status", { name: "Failover indicator" });
    await waitFor(() => expect(indicator).toHaveTextContent("Served by hub B, failed over from hub A"));
    expect(stat("Serving hub").getByText("B")).toBeInTheDocument();
    expect(operationalBadge()).toHaveTextContent("Operational plane: UP");
    expect(stat("AI assistance").getByText("Degraded")).toBeInTheDocument();

    await waitFor(() => expect(screen.getAllByText(/circuit open, probe in \d\.\d s/).length).toBeGreaterThan(0));
    expect(plane.state().dependencies.filter((entry) => entry.hub === "A" && entry.breaker.state === "open").length).toBeGreaterThan(0);
  });

  it("lists the missing context when the call overflows with replication lag", async () => {
    renderLab({ turnIntervalMs: 40 });
    await click("Start call at Oulu");
    await screen.findByText(/#2 · /);

    fireEvent.change(screen.getByLabelText(/Replication lag between hubs/), { target: { value: "6000" } });
    await click("Overflow this call Oulu → Vaasa");

    const missing = await screen.findByLabelText("Missing AI context");
    const lines = within(missing).getAllByRole("listitem").map((item) => item.textContent ?? "");
    expect(lines[0]).toMatch(/^Transcript turns? 0/);
    expect(lines.every((line) => line.includes("not replicated to hub B"))).toBe(true);
    expect(stat("Turns carried").getByText(/^0 \/ \d+$/)).toBeInTheDocument();
    expect(screen.getAllByText("AI context for this call is incomplete (see list). Continue with ERICA and the caller; nothing was reconstructed.").length).toBeGreaterThan(1);
    expect(screen.queryByText("Nothing missing")).not.toBeInTheDocument();

    await screen.findByText("finished");
    expect(screen.queryByText("The resilience API is not responding")).not.toBeInTheDocument();
    expect(plane.sessions.list()[0]).toMatchObject({ centre: "vaasa", ownerHub: "B" });
  });

  it("carries everything over when replication has no lag", async () => {
    renderLab({ turnIntervalMs: 40 });
    await click("Start call at Oulu");
    await screen.findByText(/#2 · /);
    await click("Overflow this call Oulu → Vaasa");
    await screen.findByText("Nothing missing");
    expect(screen.queryByLabelText("Missing AI context")).not.toBeInTheDocument();
    expect(button("Overflow this call Oulu → Vaasa")).toBeDisabled();
  });

  it("reports a fully lost replication link as everything missing", async () => {
    renderLab({ turnIntervalMs: 40 });
    await click("Start call at Oulu");
    await screen.findByText(/#2 · /);
    fireEvent.click(screen.getByLabelText(/Replication link lost/));
    await click("Overflow this call Oulu → Vaasa");
    const missing = await screen.findByLabelText("Missing AI context");
    expect(within(missing).getAllByRole("listitem")[0]).toHaveTextContent("Replication to hub B is lost");
  });

  it("measures time to degrade and time to recover from server timestamps during a live call", async () => {
    renderLab({ turnIntervalMs: 120 });
    await click("Start call at Oulu");
    await screen.findByText(/#0 · /);
    await click("Kill ASR on both hubs");
    await waitFor(() => expect(stat("Time to degrade").getByText(/^\d+ ms$|^\d\.\d s$/)).toBeInTheDocument());
    expect(stat("Time to recover").getByText("\u2014")).toBeInTheDocument();

    await click("Restore everything");
    await waitFor(() => expect(stat("Time to recover").getByText(/^\d+ ms$|^\d\.\d s$/)).toBeInTheDocument());
  });

  it("flags an extraction the evidence does not support instead of showing it as a fact", async () => {
    renderLab({ turnIntervalMs: 20 });
    await click("Corrupt extraction on both hubs");
    await click("Start call at Oulu");
    await waitFor(() => expect(banner()).toHaveTextContent("Suggestion flagged: not supported by the call evidence. Nothing was written."));
    expect((await screen.findAllByText(/^flagged, not written/)).length).toBeGreaterThan(0);
    expect(screen.queryByText(/^draft incident/)).not.toBeInTheDocument();
  });

  it("records an operator correction, shows it as operator-confirmed and carries it over with the call", async () => {
    renderLab({ turnIntervalMs: 40 });
    expect(screen.getByRole("button", { name: "Record correction" })).toBeDisabled();
    await click("Start call at Oulu");
    await screen.findByText(/#3 · /);
    fireEvent.change(screen.getByLabelText("Corrected value"), { target: { value: "Aleksis Kiven katu 41, Helsinki" } });
    fireEvent.click(screen.getByRole("button", { name: "Record correction" }));

    const list = await screen.findByLabelText("Operator corrections");
    expect(list).toHaveTextContent("location: Aleksis Kiven katu 14, Helsinki \u2192 Aleksis Kiven katu 41, Helsinki");
    expect(within(list).getByText("operator-confirmed")).toBeInTheDocument();
    expect(screen.getByLabelText("Corrected value")).toHaveValue("");

    await click("Overflow this call Oulu → Vaasa");
    await screen.findByText("Nothing missing");
    expect(stat("Corrections carried").getByText("1 / 1")).toBeInTheDocument();
  });

  it("stops streaming turns when the call is stopped", async () => {
    renderLab({ turnIntervalMs: 100 });
    await click("Start call at Oulu");
    await screen.findByText(/#0 · /);
    fireEvent.click(button("Stop call"));
    await screen.findByText("stopped");
    // A turn already in flight when the call stopped may still land; none may start afterwards.
    await new Promise((resolve) => setTimeout(resolve, 250));
    const turnsAtStop = plane.sessions.get(plane.state().sessions[0].callId)!.nextTurnIndex;
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(plane.sessions.get(plane.state().sessions[0].callId)!.nextTurnIndex).toBe(turnsAtStop);
    expect(screen.getByRole("button", { name: "Start call at Oulu" })).toBeEnabled();
  });

  it("routes the AI plane to the EU cloud, where a WAN cut takes the AI away", async () => {
    renderLab({ turnIntervalMs: 20 });
    await waitFor(() => expect(operationalBadge()).toHaveTextContent("Operational plane: UP"));
    fireEvent.click(screen.getByRole("radio", { name: "EU cloud region" }));
    await waitFor(() => expect(plane.state().routing).toBe("eu-cloud"));
    await click("Cut WAN");
    await click("Start call at Oulu");
    await waitFor(() => expect(banner()).toHaveTextContent("AI unavailable — continue with ERICA and the caller."));
    expect(operationalBadge()).toHaveTextContent("Operational plane: UP");
    expect(screen.getByText("link cut: models and policy frozen")).toBeInTheDocument();
    expect(screen.getByText("WAN is cut right now")).toBeInTheDocument();
    const transcription = screen.getByRole("rowheader", { name: "Live transcription" }).closest("tr");
    expect(within(transcription as HTMLElement).getByText("stops")).toBeInTheDocument();
  });

  it("recomputes the modelled latency when an assumption is edited", async () => {
    renderLab();
    const before = defaultLatencyAssumptions("azure-local-hub");
    const edited = { ...before, inferenceMs: { ...before.inferenceMs, mean: 800 } };
    fireEvent.change(screen.getByLabelText(/Inference time, mean/), { target: { value: "800" } });
    const expected = modelLatency(edited);
    await screen.findByText(`p50 ${Math.round(expected.p50)} · p95 ${Math.round(expected.p95)} · p99 ${Math.round(expected.p99)} ms`);
    fireEvent.click(screen.getByRole("button", { name: "Reset assumptions to defaults" }));
    const original = modelLatency(before);
    await screen.findByText(`p50 ${Math.round(original.p50)} · p95 ${Math.round(original.p95)} · p99 ${Math.round(original.p99)} ms`);
  });

  it("sizes each hub for the loss of one on request", async () => {
    renderLab();
    expect(screen.getByText("Not sized for the loss of one hub")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Size each hub for the loss of one" }));
    expect(screen.getByText("Sized for the loss of one hub")).toBeInTheDocument();
    expect(screen.getAllByText("241 calls")).toHaveLength(2);
    expect(stat("Calls without AI after the loss").getByText("0")).toBeInTheDocument();
    expect(screen.getAllByText("50%").length).toBeGreaterThan(0);
    expect(screen.getAllByText("100%").length).toBeGreaterThan(0);
  });

  it("shows an explicit error and fabricates nothing when the API is unreachable", async () => {
    const failure = new TransportError("The resilience API is unreachable (Failed to fetch).");
    const unreachable: ResilienceTransport = {
      getState: () => Promise.reject(failure),
      setChaos: () => Promise.reject(failure),
      sendTurn: () => Promise.reject(failure),
      transfer: () => Promise.reject(failure),
      correct: () => Promise.reject(failure)
    };
    renderLab({ transport: unreachable });
    expect(await screen.findByText("The resilience API is not responding")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("The resilience API is unreachable (Failed to fetch).");
    expect(operationalBadge()).toHaveTextContent("Operational plane: NOT VERIFIED");
    expect(operationalBadge()).toHaveTextContent("No response to base a claim on.");
    expect(button("Kill both hubs")).toBeDisabled();
    expect(screen.queryByLabelText(/^asr:/)).not.toBeInTheDocument();
    expect(screen.getByText(failureModes[0].failure)).toBeInTheDocument();
  });

  it("stops the call and refuses to claim the operational plane is up when a turn request fails", async () => {
    const base = inProcessTransport(plane);
    let turns = 0;
    const flaky: ResilienceTransport = {
      ...base,
      sendTurn: (turn) => (++turns > 2 ? Promise.reject(new TransportError("The resilience API is unreachable (offline).")) : base.sendTurn(turn))
    };
    renderLab({ transport: flaky });
    await click("Start call at Oulu");
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("offline"));
    await waitFor(() => expect(operationalBadge()).toHaveTextContent("NOT VERIFIED"));
    expect(screen.getByText("interrupted")).toBeInTheDocument();
  });
});

describe("pullThePlugMeta", () => {
  it("describes the lab for the showcase shell", () => {
    expect(pullThePlugMeta).toMatchObject({
      id: "pull-the-plug", title: "Pull the plug", kpi: "ERICA availability \u2265 99.996% per month",
      tagline: "Kill the AI mid-call: the call, ERICA and dispatch never notice."
    });
    expect(pullThePlugMeta.notes.message.length).toBeGreaterThan(80);
    expect(pullThePlugMeta.notes.transition.length).toBeGreaterThan(80);
  });
});
