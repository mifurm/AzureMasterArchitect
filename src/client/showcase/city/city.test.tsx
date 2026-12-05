import { StrictMode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scenarios } from "../../../server/data/scenarios";
import { advanceSession, approveDispatch, approveRecord, createSession, rejectDispatch, setManualMode } from "../../../server/domain/simulation";
import type { SimulationSession } from "../../../shared/types";
import { I18nProvider } from "../../i18n";
import { CityPanel } from "./CityPanel";

const ended = ["awaiting-approval", "completed", "escalated", "manual"];

/** Every snapshot of a scenario as the API would hand it out. */
const play = (id: string): SimulationSession[] => {
  const definition = scenarios.find((item) => item.id === id)!;
  const snapshots = [createSession(definition)];
  while (snapshots.length <= definition.steps.length && !ended.includes(snapshots.at(-1)!.status)) {
    snapshots.push(advanceSession(snapshots.at(-1)!, definition));
  }
  return snapshots;
};

const mount = (session?: SimulationSession, props: Partial<React.ComponentProps<typeof CityPanel>> = {}) =>
  render(<StrictMode><I18nProvider><CityPanel session={session} {...props} /></I18nProvider></StrictMode>);

const plate = (node: string): HTMLElement => document.querySelector(`[data-node="${node}"]`) as HTMLElement;

beforeEach(() => { localStorage.clear(); vi.useFakeTimers(); });
afterEach(() => {
  cleanup(); vi.useRealTimers(); vi.unstubAllGlobals();
  delete (window as { matchMedia?: unknown }).matchMedia;
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

describe("the city before a call", () => {
  it("names the five agents of the scope with their ceilings, all standing by", () => {
    mount();
    expect(within(plate("assist")).getByText("Call Assist")).toBeInTheDocument();
    expect(plate("assist")).toHaveTextContent("L1");
    expect(plate("triage")).toHaveTextContent("≈L1–L2");
    expect(plate("nonurgent")).toHaveTextContent("L3");
    expect(plate("dispatch")).toHaveTextContent("L1");
    expect(plate("record")).toHaveTextContent("L2");
    expect(plate("operator")).toHaveTextContent("Human");
    expect(screen.getByText("Waiting for a call")).toBeInTheDocument();
    for (const node of ["assist", "triage", "nonurgent", "dispatch", "record"]) expect(plate(node)).toHaveTextContent("Standing by");
  });

  it("offers to run a call only when asked to", () => {
    const start = vi.fn();
    const { unmount } = mount(undefined, { onStart: start });
    fireEvent.click(screen.getByRole("button", { name: /Run the call/ }));
    expect(start).toHaveBeenCalledTimes(1);
    unmount();
    mount();
    expect(screen.queryByRole("button", { name: /Run the call/ })).not.toBeInTheDocument();
  });

  it("states the scope's ceilings as requirements, and tags the counts as measured only once there is a call to count", () => {
    const { unmount } = mount();
    const table = screen.getByRole("table", { name: /What each agent may do/ });
    expect(within(table).getByText("Autonomous inside its boundaries")).toBeInTheDocument();
    expect(within(table).getByText("Autonomous drafting")).toBeInTheDocument();
    expect(screen.getByText(/The ceilings are the case-study scope, not a measurement/)).toBeInTheDocument();
    expect(screen.queryByText("MEASURED")).not.toBeInTheDocument();
    unmount();
    mount(play("fi-chest-pain")[1]);
    expect(screen.getAllByText("MEASURED").length).toBeGreaterThanOrEqual(1);
  });
});

describe("the emergency call", () => {
  const snapshots = play("fi-chest-pain");
  const proposed = snapshots.at(-1)!;

  it("holds the dispatch for a person: the barrier stays down and the agents say who is waiting for whom", () => {
    mount(proposed);
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "waiting");
    expect(document.querySelector(".cty-barrier")).not.toHaveClass("open");
    expect(plate("dispatch")).toHaveTextContent("Waiting for approval");
    expect(plate("dispatch")).toHaveTextContent("Units ranked 3");
    expect(plate("record")).toHaveTextContent("Draft waiting for review");
    expect(plate("record")).toHaveTextContent(/Draft \d+% complete/);
    expect(plate("nonurgent")).toHaveTextContent("Not needed on this call");
    expect(plate("operator")).toHaveTextContent("Your decision");
  });

  it("takes the presenter to the decision, and says what it is", () => {
    const decide = vi.fn();
    mount(proposed, { onDecide: decide });
    fireEvent.click(screen.getByRole("button", { name: /A person has to decide/ }));
    expect(decide).toHaveBeenCalledWith("dispatch");
  });

  it("lifts the barrier only after the person's approval has arrived, then sends the unit out", () => {
    const { rerender } = mount(proposed);
    const approved = approveDispatch(proposed, "operator", "MED-214");
    rerender(<StrictMode><I18nProvider><CityPanel session={approved} /></I18nProvider></StrictMode>);
    // The session already says "approved", but the barrier waits for the approval stamp to reach it.
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "open");
    expect(document.querySelector(".cty-barrier")).not.toHaveClass("open");
    act(() => { vi.advanceTimersByTime(3800); });
    expect(document.querySelector(".cty-barrier")).toHaveClass("open");
    expect(plate("dispatch")).toHaveTextContent("Approved by a person");
    expect(plate("operator")).toHaveTextContent("Your review");
  });

  it("counts, from the session, what a person decided and that nothing was sent without a recorded approval", () => {
    const approved = approveDispatch(proposed, "operator", "MED-214");
    mount(approved);
    const tally = document.querySelector(".cty-tally") as HTMLElement;
    expect(within(tally).getByText("Decisions by a person").nextElementSibling).toHaveTextContent(/^[1-9]/);
    expect(within(tally).getByText("Said to the caller without a person").nextElementSibling).toHaveTextContent("0");
    expect(within(tally).getByText("Approvals with no person on record").nextElementSibling).toHaveTextContent("0");
  });

  it("leaves the unit at the incident for as long as the call is on the stage, after its caption and its journey are long gone", () => {
    const { rerender } = mount(proposed);
    expect(document.querySelector(".cty-dispatch .cty-vehicle.veh-ems")).not.toBeNull();
    const approved = approveDispatch(proposed, "operator", "MED-214");
    rerender(<StrictMode><I18nProvider><CityPanel session={approved} /></I18nProvider></StrictMode>);
    act(() => { vi.advanceTimersByTime(12_000); });
    expect(document.querySelector(".cty-incident")).toHaveClass("on-scene");
    expect(document.querySelector(".cty-dispatch .cty-vehicle.veh-ems")).toBeNull();

    // The person accepts the record long afterwards: a later snapshot must not send the unit back to the depot.
    const closed = approveRecord(approved, { role: "operator", acknowledgedFields: approved.record!.unconfirmedFields, note: "Reviewed against the call.", expectedRevision: approved.record!.revision });
    rerender(<StrictMode><I18nProvider><CityPanel session={closed} /></I18nProvider></StrictMode>);
    act(() => { vi.advanceTimersByTime(500); });
    expect(document.querySelector(".cty-incident")).toHaveClass("on-scene");
    expect(document.querySelector(".cty-dispatch .cty-vehicle.veh-ems")).toBeNull();
    expect(document.querySelector(".cty-barrier")).toHaveClass("open");
  });

  it("keeps the barrier down when a person rejects the proposal, and tells that apart from an escalation", () => {
    // Snapshots arrive one step at a time, as they do from the API: the proposal comes with the policy engine's request for a decision.
    const { rerender } = mount(snapshots.at(-2));
    rerender(<StrictMode><I18nProvider><CityPanel session={proposed} /></I18nProvider></StrictMode>);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(document.querySelector(".cty-ruling")).toHaveTextContent("Human decision required");
    const rejected = rejectDispatch(proposed, "The crew is closer to another call.", "operator");
    rerender(<StrictMode><I18nProvider><CityPanel session={rejected} /></I18nProvider></StrictMode>);
    // The request is answered by the rejection, which brings no ruling to replace it: nothing may linger beside the verdict.
    expect(document.querySelector(".cty-ruling")).toBeNull();
    act(() => { vi.advanceTimersByTime(4000); });
    expect(document.querySelector(".cty-ruling")).toBeNull();
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "rejected");
    expect(document.querySelector(".cty-barrier")).not.toHaveClass("open");
    expect(plate("dispatch")).toHaveTextContent("Rejected by a person");
    expect(plate("dispatch")).not.toHaveTextContent("Approved by a person");
    const tally = document.querySelector(".cty-tally") as HTMLElement;
    expect(within(tally).getByText("Approvals with no person on record").nextElementSibling).toHaveTextContent("0");

    // Nothing stopped and nothing escalated: the person said no, and the record is still theirs to review.
    expect(document.querySelector(".cty-hud")).toHaveTextContent("Proposal rejected: manual mode");
    expect(screen.queryByText(/Escalated/)).not.toBeInTheDocument();
    const banner = document.querySelector(".cty-handover") as HTMLElement;
    expect(banner).toHaveClass("kind-rejected");
    expect(banner).toHaveTextContent("The proposal was rejected");
    expect(banner).toHaveTextContent("The person's reason: The crew is closer to another call.");
    expect(banner).toHaveTextContent("No unit was sent");
    expect(banner).not.toHaveTextContent(/Human decision required|POL-DISPATCH-001|has stopped/);
    expect(plate("assist")).toHaveTextContent("Paused: manual mode");
    expect(plate("operator")).toHaveTextContent("Your review");
    expect(plate("operator")).not.toHaveTextContent("Took over the call");
  });

  it("takes the request for a decision off the stage when the person switches the assistance off while a proposal waits", () => {
    const { rerender } = mount(snapshots.at(-2));
    rerender(<StrictMode><I18nProvider><CityPanel session={proposed} /></I18nProvider></StrictMode>);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(document.querySelector(".cty-ruling")).toHaveTextContent("Human decision required");
    rerender(<StrictMode><I18nProvider><CityPanel session={setManualMode(proposed, true)} /></I18nProvider></StrictMode>);
    // Nothing can be approved any more, and no ruling replaces the request: it may not linger beside "a person has the call".
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-gate", "manual");
    expect(document.querySelector(".cty-ruling")).toBeNull();
    act(() => { vi.advanceTimersByTime(4000); });
    expect(document.querySelector(".cty-ruling")).toBeNull();
    expect(document.querySelector(".cty-hud")).toHaveTextContent("Manual mode: a person has the call");
  });

  it("says that a person who switched the assistance off is working by hand, not that anything was escalated", () => {
    const manual = setManualMode(play("fi-chest-pain")[1], true);
    mount(manual);
    expect(document.querySelector(".cty-hud")).toHaveTextContent("Manual mode: a person has the call");
    expect(screen.queryByText(/Escalated/)).not.toBeInTheDocument();
    const banner = document.querySelector(".cty-handover") as HTMLElement;
    expect(banner).toHaveClass("kind-manual");
    expect(banner).toHaveTextContent("Manual mode: AI assistance is paused");
    expect(banner).toHaveTextContent("AI recommendations are paused. The operator retains the call workspace.");
    expect(plate("operator")).toHaveTextContent("Working by hand");
    expect(plate("assist")).toHaveTextContent("Paused: manual mode");
    // An agent with nothing to pause is simply standing by: "not involved" is what the agents of an escalated call say.
    expect(plate("dispatch")).toHaveTextContent("Standing by");
    expect(plate("dispatch")).not.toHaveTextContent("Not involved");
  });

  it("counts what the agents have prepared and is still waiting for a person to take, apart from what reached the caller", () => {
    mount(proposed);
    const tally = document.querySelector(".cty-tally") as HTMLElement;
    // The dispatch proposal and the record draft are both waiting; nothing reached a caller.
    expect(within(tally).getByText("Prepared, waiting for a person").nextElementSibling).toHaveTextContent("2");
    expect(within(tally).getByText("Said to the caller without a person").nextElementSibling).toHaveTextContent("0");
  });

  it("shows how unsure the agent was and how complete the record is, in the table", () => {
    mount(proposed);
    const table = screen.getByRole("table", { name: /What each agent may do/ });
    expect(within(table).getByText(/Lowest confidence/)).toHaveTextContent(/Lowest confidence \d+%/);
    expect(within(table).getByText(/complete/)).toHaveTextContent(/Draft \d+% complete/);
  });

  it("opens an inspector with the scope's words and the agent's boundary, and closes it again", () => {
    mount(proposed);
    fireEvent.click(plate("dispatch"));
    const inspector = screen.getByRole("complementary", { name: "Dispatch Proposal Agent" });
    expect(within(inspector).getByText("Propose response units based on availability, location, and required capability.")).toBeInTheDocument();
    expect(within(inspector).getByText("Can propose only; it has no dispatch execution authority.")).toBeInTheDocument();
    expect(within(inspector).getByText(/Barrier/)).toBeInTheDocument();
    fireEvent.click(plate("dispatch"));
    expect(screen.queryByRole("complementary", { name: "Dispatch Proposal Agent" })).not.toBeInTheDocument();
  });

  it("gives Triage Guidance the meaning of recommending, which is all the scope allows it, and keeps 'autonomous drafting' for the Incident Record agent", () => {
    mount(proposed);
    fireEvent.click(plate("triage"));
    const triage = screen.getByRole("complementary", { name: "Triage Guidance Agent" });
    expect(within(triage).getByText(/^Recommend: the agent shows its output/)).toBeInTheDocument();
    expect(within(triage).queryByText(/autonomous drafting/)).not.toBeInTheDocument();
    fireEvent.click(plate("record"));
    const record = screen.getByRole("complementary", { name: "Incident Record Agent" });
    expect(within(record).getByText(/The scope calls this autonomous drafting/)).toBeInTheDocument();
  });

  it("flags that the scope's second storey of Triage is approximate, and that the record is drafted earlier than the scope says", () => {
    mount(proposed);
    fireEvent.click(plate("triage"));
    expect(screen.getByText(/approximately L1–L2, recommendation only/)).toBeInTheDocument();
    fireEvent.click(plate("record"));
    expect(screen.getByText(/The scope says after the call; this demo drafts as soon as the call has the facts/)).toBeInTheDocument();
  });

  it("owes the reader, at the Non-Urgent agent, that the scope's L3 is above the lab's cap on speech to callers", () => {
    mount(play("en-non-urgent").at(-1));
    fireEvent.click(plate("nonurgent"));
    const inspector = screen.getByRole("complementary", { name: "Non-Urgent Contact Agent" });
    expect(within(inspector).getByText(/The scope gives this agent L3\. The “Who is in charge\?” lab caps caller-facing speech at L2, and no role can raise that cap/)).toBeInTheDocument();
  });
});

describe("the non-urgent calls", () => {
  it("lets the non-urgent agent finish a contained contact on its own, and asks a person only to review the record it drafted", () => {
    const decide = vi.fn();
    const final = play("en-non-urgent").at(-1)!;
    const { rerender } = mount(final, { onDecide: decide });
    expect(plate("nonurgent")).toHaveTextContent("Contact closed");
    expect(plate("nonurgent")).toHaveTextContent(/Script lines said \d+/);
    expect(plate("triage")).toHaveTextContent("Not needed on this call");
    expect(plate("dispatch")).toHaveTextContent("Not needed on this call");
    // The agent needed nobody to say its lines; the record it drafted still waits for a person, and the stage says so in one voice.
    expect(plate("record")).toHaveTextContent("Draft waiting for review");
    expect(plate("operator")).toHaveTextContent("Your review");
    expect(screen.queryByRole("button", { name: /A person has to decide/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /A person has to review the record/ }));
    expect(decide).toHaveBeenCalledWith("record");
    const tally = document.querySelector(".cty-tally") as HTMLElement;
    expect(within(tally).getByText("Said to the caller without a person").nextElementSibling).not.toHaveTextContent(/^0$/);

    // Accepted, nobody has anything left to do: the operator is free for emergencies again and the button is gone.
    const accepted = approveRecord(final, { role: "operator", acknowledgedFields: final.record!.unconfirmedFields, note: "Reviewed against the call.", expectedRevision: final.record!.revision });
    rerender(<StrictMode><I18nProvider><CityPanel session={accepted} onDecide={decide} /></I18nProvider></StrictMode>);
    expect(plate("operator")).toHaveTextContent("Free for emergencies");
    expect(plate("record")).toHaveTextContent("Accepted by a person");
    expect(screen.queryByRole("button", { name: /A person has to/ })).not.toBeInTheDocument();
  });

  it("says in the table that an agent that was not used on the call did nothing, rather than counting zeros", () => {
    mount(play("en-non-urgent").at(-1));
    const table = screen.getByRole("table", { name: /What each agent may do/ });
    expect(within(table).getAllByText("Not used on this call").length).toBe(3);
    expect(within(table).queryByText(/Lines/)).not.toBeInTheDocument();
  });

  it("shows the stop and the hand-over when a danger is mentioned, and keeps saying who has the call", () => {
    mount(play("en-hidden-emergency").at(-1));
    expect(plate("nonurgent")).toHaveTextContent("Stopped: a person has the call");
    expect(plate("operator")).toHaveTextContent("Took over the call");
    // The agents the emergency will need did nothing, and are not "not needed" next to an emergency, nor "standing by" while automation has stopped: a person has the call, and they are not involved. "Not started" would sound like a failure.
    for (const node of ["assist", "triage", "dispatch"]) expect(plate(node)).toHaveTextContent("Not involved");
    expect(plate("record")).toHaveTextContent("Draft waiting for review");
    expect(screen.getByText("Escalated: a person has the call")).toBeInTheDocument();
    const banner = document.querySelector(".cty-handover") as HTMLElement;
    expect(banner).toHaveTextContent("A person has the call");
    expect(banner).toHaveTextContent("Immediate escalation · POL-ESCALATE-002");
    // The ruling of the policy engine appears as a caption when its beat starts, a moment into the batch, and goes again; the banner stays.
    act(() => { vi.advanceTimersByTime(2500); });
    expect(screen.getAllByRole("status").some((item) => item.className.includes("cty-ruling") && /Immediate escalation · POL-ESCALATE-002/.test(item.textContent ?? ""))).toBe(true);
    act(() => { vi.advanceTimersByTime(20_000); });
    expect(document.querySelector(".cty-ruling")).toBeNull();
    expect(document.querySelector(".cty-handover")).not.toBeNull();
  });
});

describe("the ledger", () => {
  const proposed = play("fi-chest-pain").at(-1)!;

  it("lists what the session recorded, under the actor names the product wrote", () => {
    mount(proposed);
    fireEvent.click(screen.getByRole("tab", { name: "Ledger" }));
    const ledger = screen.getByRole("table", { hidden: true });
    expect(within(ledger).getAllByRole("row")).toHaveLength(proposed.audit.length + 1);
    expect(within(ledger).getByText("Location Verification Agent")).toBeInTheDocument();
    expect(within(ledger).getAllByText("POL-DISPATCH-001").length).toBeGreaterThan(0);
  });

  it("narrows to the five agents, leaving out the policy engine, the people and the system", () => {
    mount(proposed);
    fireEvent.click(screen.getByRole("tab", { name: "Ledger" }));
    fireEvent.click(screen.getByRole("radio", { name: "The five agents only" }));
    const ledger = screen.getByRole("table", { hidden: true });
    expect(within(ledger).queryByText("Safety Policy")).not.toBeInTheDocument();
    expect(within(ledger).queryByText("System")).not.toBeInTheDocument();
    expect(within(ledger).getByText("Call Assist Agent")).toBeInTheDocument();
  });

  it("says that some of the rows are in English when the screen is not, and says nothing when it is", () => {
    const { unmount } = mount(proposed);
    fireEvent.click(screen.getByRole("tab", { name: "Ledger" }));
    expect(screen.queryByText(/Rows are shown as the product recorded them/)).not.toBeInTheDocument();
    unmount();
    localStorage.setItem("northstar112.ui-language", "sv");
    mount(proposed);
    fireEvent.click(document.getElementById("cty-tab-ledger") as HTMLElement);
    expect(screen.getByText("Raderna visas så som produkten registrerade dem, så vissa är på engelska.")).toBeInTheDocument();
  });

  it("asks the server to verify the audit chain and reports its answer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ verified: true, eventCount: 11, expectedHead: "abcdef0123456789", storedHead: "abcdef0123456789" }), { headers: { "Content-Type": "application/json" } })));
    mount(proposed);
    fireEvent.click(screen.getByRole("tab", { name: "Ledger" }));
    fireEvent.click(screen.getByRole("button", { name: "Verify the audit chain" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(screen.getByText(/Chain verified by the server/)).toHaveTextContent("11 events");
  });

  it("does not carry the verdict on one call's audit chain over to the next call, which nobody has verified", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ verified: true, eventCount: 11, expectedHead: "abcdef0123456789", storedHead: "abcdef0123456789" }), { headers: { "Content-Type": "application/json" } })));
    const { rerender } = mount(proposed);
    fireEvent.click(screen.getByRole("tab", { name: "Ledger" }));
    fireEvent.click(screen.getByRole("button", { name: "Verify the audit chain" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(screen.getByText(/Chain verified by the server/)).toBeInTheDocument();

    rerender(<StrictMode><I18nProvider><CityPanel session={play("en-non-urgent").at(-1)} /></I18nProvider></StrictMode>);
    expect(screen.queryByText(/Chain verified by the server/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Verify the audit chain" })).toBeEnabled();
  });
});

describe("testing the gate against the server", () => {
  const proposed = play("fi-chest-pain").at(-1)!;

  const server = (answer: { status: number; body: unknown }) => {
    const calls: { url: string; body?: unknown }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (init?.method === "POST") return new Response(JSON.stringify(answer.body), { status: answer.status, headers: { "Content-Type": "application/json" } });
      return new Response(JSON.stringify(proposed), { headers: { "Content-Type": "application/json" } });
    }));
    return calls;
  };

  it("puts the question to the real approve route exactly as the button would, and shows the refusal in the server's words", async () => {
    const calls = server({ status: 403, body: { error: "This action requires an operator, dispatcher, or supervisor role." } });
    mount(proposed);
    fireEvent.click(screen.getByRole("tab", { name: "Test the gate" }));
    const rows = screen.getAllByRole("listitem").filter((item) => item.textContent?.includes("Can a person with no dispatch authority approve?"));
    fireEvent.click(within(rows[0]).getByRole("button", { name: "Ask the server" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    const post = calls.find((call) => call.body);
    expect(post?.url).toMatch(/\/api\/sessions\/.+\/dispatch\/approve$/);
    expect(post?.body).toMatchObject({ role: "executive", unitId: "MED-214" });
    // The answers come first in the list; the recording of the question that needs sign-in may arrive beneath them, and has a 403 of its own.
    const answer = document.querySelector(".cty-results li") as HTMLElement;
    expect(within(answer).getByText("HTTP 403")).toBeInTheDocument();
    expect(within(answer).getByText(/This action requires an operator, dispatcher, or supervisor role/)).toBeInTheDocument();
    expect(within(answer).getByText(/Refused, and the session is unchanged/)).toBeInTheDocument();
  });

  it("raises the alarm when the server does not refuse", async () => {
    server({ status: 200, body: proposed });
    mount(proposed);
    fireEvent.click(screen.getByRole("tab", { name: "Test the gate" }));
    const rows = screen.getAllByRole("listitem").filter((item) => item.textContent?.includes("Can an agent sign the approval?"));
    fireEvent.click(within(rows[0]).getByRole("button", { name: "Ask the server" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(screen.getByText(/Not refused or the session changed/)).toBeInTheDocument();
  });

  it("forgets the answers it was given about one call when another call takes the stage", async () => {
    server({ status: 403, body: { error: "This action requires an operator, dispatcher, or supervisor role." } });
    // The recorded answer to the sign-in question may load into the same list at any moment; only what was asked of the server counts here.
    const asked = () => [...document.querySelectorAll(".cty-results li")].filter((item) => !item.querySelector(".cty-chip.recorded"));
    const { rerender } = mount(proposed);
    fireEvent.click(screen.getByRole("tab", { name: "Test the gate" }));
    const rows = screen.getAllByRole("listitem").filter((item) => item.textContent?.includes("Can a person with no dispatch authority approve?"));
    fireEvent.click(within(rows[0]).getByRole("button", { name: "Ask the server" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(asked()).toHaveLength(1);

    rerender(<StrictMode><I18nProvider><CityPanel session={play("fi-chest-pain").at(-1)} /></I18nProvider></StrictMode>);
    expect(asked()).toHaveLength(0);
  });

  it("says when the server did not answer, instead of leaving the question hanging", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    mount(proposed);
    fireEvent.click(screen.getByRole("tab", { name: "Test the gate" }));
    const rows = screen.getAllByRole("listitem").filter((item) => item.textContent?.includes("Can an agent sign the approval?"));
    fireEvent.click(within(rows[0]).getByRole("button", { name: "Ask the server" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(screen.getByRole("alert")).toHaveTextContent("The server did not answer, so nothing was tested");
    expect(within(rows[0]).getByRole("button", { name: "Ask the server" })).toBeEnabled();
  });

  it("holds back the question that assumes nothing is proposed while a proposal is waiting, and says why", () => {
    mount(proposed);
    fireEvent.click(screen.getByRole("tab", { name: "Test the gate" }));
    const rows = screen.getAllByRole("listitem").filter((item) => item.textContent?.includes("Can anyone approve when nothing is proposed?"));
    const ask = within(rows[0]).getByRole("button", { name: "Ask the server" });
    expect(ask).toBeDisabled();
    // The question says what it sends: a unit that exists nowhere, so it cannot approve anything whatever the server holds.
    expect(rows[0]).toHaveTextContent("The unit it names does not exist, so it can never approve anything.");
    // The reason is that the question's premise is untrue, not that asking would approve something: the question carries a unit that does not exist.
    expect(ask).toHaveAttribute("title", "A proposal is waiting right now, so this question does not apply until it is decided.");
  });

  it("holds that question back when the server already has a proposal that the page has not been told about, and drops the notice once the page catches up", async () => {
    const calls: { url: string; method?: string }[] = [];
    // The page still shows the call before the proposal; the server has moved on to awaiting approval.
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, method: init?.method });
      return new Response(JSON.stringify(proposed), { headers: { "Content-Type": "application/json" } });
    }));
    const run = play("fi-chest-pain");
    const { rerender } = mount(run[2]);
    fireEvent.click(screen.getByRole("tab", { name: "Test the gate" }));
    const rows = screen.getAllByRole("listitem").filter((item) => item.textContent?.includes("Can anyone approve when nothing is proposed?"));
    expect(within(rows[0]).getByRole("button", { name: "Ask the server" })).toBeEnabled();
    fireEvent.click(within(rows[0]).getByRole("button", { name: "Ask the server" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(calls.filter((call) => call.method === "POST")).toEqual([]);
    expect(screen.getByText(/A proposal is waiting on the server right now, so “nothing is proposed” is not true and the question was not asked/)).toBeInTheDocument();
    expect(screen.queryByText(/real approval/)).not.toBeInTheDocument();
    expect(document.querySelectorAll(".cty-results li:not(:has(.cty-chip.recorded))")).toHaveLength(0);
    expect(within(rows[0]).getByRole("button", { name: "Ask the server" })).toBeEnabled();

    // The page catches up with the server: the notice, which was about a proposal that the page could not see, goes with the change.
    rerender(<StrictMode><I18nProvider><CityPanel session={run.at(-1)} /></I18nProvider></StrictMode>);
    expect(screen.queryByText(/A proposal is waiting on the server right now/)).not.toBeInTheDocument();
    expect(within(rows[0]).getByRole("button", { name: "Ask the server" })).toBeDisabled();
  });

  it("asks that question with a unit that exists nowhere, so that it cannot approve one even if a proposal arrives in the meantime", async () => {
    const before = play("fi-chest-pain")[2];
    const posts: unknown[] = [];
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === "POST") {
        posts.push(JSON.parse(String(init.body)));
        return new Response(JSON.stringify({ error: "No dispatch proposal is awaiting approval." }), { status: 400, headers: { "Content-Type": "application/json" } });
      }
      return new Response(JSON.stringify(before), { headers: { "Content-Type": "application/json" } });
    }));
    mount(before);
    fireEvent.click(screen.getByRole("tab", { name: "Test the gate" }));
    const rows = screen.getAllByRole("listitem").filter((item) => item.textContent?.includes("Can anyone approve when nothing is proposed?"));
    fireEvent.click(within(rows[0]).getByRole("button", { name: "Ask the server" }));
    await act(async () => { await vi.advanceTimersByTimeAsync(10); });
    expect(posts).toEqual([{ role: "operator", unitId: "NO-PROPOSAL-PROBE" }]);
    expect(screen.getByText("No dispatch proposal is awaiting approval.")).toBeInTheDocument();
  });

  it("asks nothing until there is a call to ask about", () => {
    mount();
    fireEvent.click(screen.getByRole("tab", { name: "Test the gate" }));
    for (const button of screen.getAllByRole("button", { name: "Ask the server" })) expect(button).toBeDisabled();
  });

  it("says plainly that nobody signs in to the proof of concept, and shows the refusal that needs sign-in as a recording", async () => {
    vi.useRealTimers();
    mount(proposed);
    fireEvent.click(screen.getByRole("tab", { name: "Test the gate" }));
    expect(screen.getByText(/nobody signs in: the role in a request is only a claim/)).toBeInTheDocument();
    const title = await screen.findByText("Can an agent's identity claim the operator role?", { selector: "b" }, { timeout: 5000 });
    // Asked live, only the three questions that need no sign-in have a button.
    expect(screen.getAllByRole("button", { name: "Ask the server" })).toHaveLength(3);
    const card = title.closest("li") as HTMLElement;
    expect(within(card).getByText("Recorded")).toBeInTheDocument();
    expect(within(card).getByText("HTTP 403")).toBeInTheDocument();
    expect(within(card).getByText(/Authenticated identity is not authorized for the operator role/)).toBeInTheDocument();
    expect(within(card).getByText(/Authentication on \(AUTH_REQUIRE\)/)).toBeInTheDocument();
  });
});

describe("tabs and motion", () => {
  it("moves between the tabs with the arrow keys, Home and End", () => {
    mount();
    const list = screen.getByRole("tablist");
    fireEvent.keyDown(list, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Ledger" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(list, { key: "End" });
    expect(screen.getByRole("tab", { name: "If asked" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(list, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Authority" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(list, { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: "If asked" })).toHaveAttribute("aria-selected", "true");
  });

  it("moves things along the roads while a step plays, and puts none of them in motion for someone who asked for less", () => {
    const snapshots = play("fi-chest-pain");
    const { unmount } = mount(snapshots[1]);
    act(() => { vi.advanceTimersByTime(700); });
    expect(document.querySelectorAll(".cty-token").length).toBeGreaterThan(0);
    unmount();

    (window as { matchMedia?: unknown }).matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined });
    mount(snapshots[1]);
    act(() => { vi.advanceTimersByTime(1500); });
    expect(document.querySelectorAll(".cty-token")).toHaveLength(0);
    expect(document.querySelector(".cty-frame")).toHaveAttribute("data-reduced", "true");
    // What would have been carried is still said, in a group that has a role to carry its name.
    expect(document.querySelector(".cty-inbox")).toHaveAttribute("role", "group");
    expect(screen.getByRole("group", { name: "Just delivered to the operator" })).toBeInTheDocument();
  });

  it("does not carry one call's travellers into the next", () => {
    const first = play("fi-chest-pain");
    const second = play("en-non-urgent");
    const { rerender } = mount(first[1]);
    act(() => { vi.advanceTimersByTime(2500); });
    expect(screen.getAllByText("Incident: Severe chest pain").length).toBeGreaterThan(0);
    rerender(<StrictMode><I18nProvider><CityPanel session={second[1]} /></I18nProvider></StrictMode>);
    act(() => { vi.advanceTimersByTime(100); });
    expect(screen.getByText("Non-urgent contact")).toBeInTheDocument();
    expect(screen.queryByText("Incident: Severe chest pain")).not.toBeInTheDocument();
  });
});

describe("choosing an agent on the stage", () => {
  const proposed = play("fi-chest-pain").at(-1)!;

  it("opens the inspector even when the drawer is on another tab, and brings the drawer into view without moving the page more than needed", () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    mount(proposed);
    fireEvent.click(screen.getByRole("tab", { name: "Ledger" }));
    fireEvent.click(plate("dispatch"));
    expect(screen.getByRole("tab", { name: "Authority" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("complementary", { name: "Dispatch Proposal Agent" })).toBeInTheDocument();
    expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ block: "nearest" }));
  });

  it("offers the way back to the city from the inspector", () => {
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    mount(proposed);
    fireEvent.click(plate("record"));
    scrolled.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Back to the city/ }));
    expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ block: "start" }));
  });

  it("scrolls without animation for someone who asked for less motion", () => {
    (window as { matchMedia?: unknown }).matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: () => undefined, removeEventListener: () => undefined });
    const scrolled = vi.fn();
    Element.prototype.scrollIntoView = scrolled;
    mount(proposed);
    fireEvent.click(plate("triage"));
    expect(scrolled).toHaveBeenCalledWith(expect.objectContaining({ behavior: "auto" }));
  });
});

describe("the questions a careful customer asks", () => {
  it("answers the identity question without claiming more than the proof of concept does, and the false-containment question with measured numbers, held-out half first", async () => {
    vi.useRealTimers();
    mount(play("fi-chest-pain").at(-1));
    fireEvent.click(screen.getByRole("tab", { name: "If asked" }));
    const identity = await screen.findByText(/How do you know a person approved/, undefined, { timeout: 5000 });
    expect(within(identity.closest("details") as HTMLElement).getByText(/In this proof of concept, you do not\. Nobody signs in/)).toBeInTheDocument();

    const { defaultEvaluation } = await import("../../../shared/ministry/channels/evaluate");
    const { heldOut, all } = defaultEvaluation();
    const danger = screen.getByText(/ever send someone in danger away/).closest("details") as HTMLElement;
    // The half that was not used to build the classifier comes first, then everything, which includes the half it was tuned on.
    const rows = [...danger.querySelectorAll(".cty-facts > div")].map((row) => row.textContent ?? "");
    expect(rows).toHaveLength(4);
    expect(rows[0]).toContain("Held-out emergency contacts it contained");
    expect(rows[0]).toContain(`${heldOut.falseContainment.count} / ${heldOut.falseContainment.of}`);
    expect(rows[1]).toContain(`${(heldOut.falseContainment.high * 100).toFixed(1)}%`);
    expect(rows[2]).toContain(`${all.falseContainment.count} / ${all.falseContainment.of}`);
    expect(within(danger).getByText(/Zero on a set is not proof of zero/)).toHaveTextContent(/synthetic/);
    expect(within(danger).getByText("MEASURED")).toBeInTheDocument();
    // The note about where the numbers come from is a paragraph beside the list, not a stray child of the definition list.
    const note = danger.querySelector(".cty-facts-note") as HTMLElement;
    expect(note).toHaveTextContent(/Measured by running the classifier now on a labelled synthetic set/);
    expect(note.closest("dl")).toBeNull();
    // The numbers belong to the showcase's classifier; the agent in the city is the narrower one.
    const scope = within(danger).getByText(/These figures are about the Ministry showcase's classifier/);
    expect(scope).toHaveTextContent(/clinical safety validation absent/);
    // The Hidden emergency call is a scripted fixture: it illustrates the fence, it is not a measurement of it.
    expect(scope).toHaveTextContent(/The Hidden emergency call, a scripted fixture, illustrates it/);
    expect(scope).not.toHaveTextContent(/The Hidden emergency call shows it/);
  });

  it("does not say that no latency is measured, and does not say that the call is guaranteed not to wait for the AI", async () => {
    vi.useRealTimers();
    mount(play("fi-chest-pain").at(-1));
    fireEvent.click(screen.getByRole("tab", { name: "If asked" }));
    const fast = (await screen.findByText(/Is that clock real/, undefined, { timeout: 5000 })).closest("details") as HTMLElement;
    expect(within(fast).getByText(/does measure how long its server takes to process each transcript turn/)).toHaveTextContent(/not speech recognition or translation/);
    expect(within(fast).getByText(/No approved latency threshold and no load evidence/)).toBeInTheDocument();
    expect(fast).not.toHaveTextContent(/No latency or cost budget/);
    const slow = screen.getByText(/What if the AI is slow, or down/).closest("details") as HTMLElement;
    expect(slow).toHaveTextContent(/In the design the call does not wait for the AI/);
    expect(slow).toHaveTextContent(/no independent operational telephony or failover path/);
    // The caveat about a failover drill is the assurance register's. The lab lists its own: model quality, a real ERICA or telephony link, Azure Local latency.
    expect(slow).toHaveTextContent(/The register adds that the demonstration does not replace a tested failover drill/);
    expect(slow).toHaveTextContent(/The lab lists what it does not measure: model quality, a real ERICA or telephony link, and Azure Local latency and replication lag/);
    expect(slow).not.toHaveTextContent(/lab[^.]*says that it does not replace/);
  });

  it("says that a decision is kept when later evidence arrives, and that the review is for live calls", async () => {
    vi.useRealTimers();
    mount(play("fi-chest-pain").at(-1));
    fireEvent.click(screen.getByRole("tab", { name: "If asked" }));
    const approves = (await screen.findByText(/What if the operator approves everything without looking/, undefined, { timeout: 5000 })).closest("details") as HTMLElement;
    expect(approves).toHaveTextContent(/On a live call, speech or facts that arrive after the approval open a review: the decision is kept, not changed/);
    expect(approves).not.toHaveTextContent(/reopen it for review/);
  });

  it("answers the rejection and the manual-mode question apart from escalation", async () => {
    vi.useRealTimers();
    mount(play("fi-chest-pain").at(-1));
    fireEvent.click(screen.getByRole("tab", { name: "If asked" }));
    const no = (await screen.findByText(/What happens when the person says no/, undefined, { timeout: 5000 })).closest("details") as HTMLElement;
    expect(no).toHaveTextContent(/needs a written reason/);
    expect(no).toHaveTextContent(/The city shows this as a rejection, not as an escalation/);
    expect(no).toHaveTextContent(/An escalation is different: the Safety Policy stops an agent/);
  });

  it("is straight about the agent whose level in the scope is above the caps of the Who is in charge lab, and about the one whose wording is loose", async () => {
    vi.useRealTimers();
    mount(play("fi-chest-pain").at(-1));
    fireEvent.click(screen.getByRole("tab", { name: "If asked" }));
    const caps = (await screen.findByText(/caps speech to callers at L2/, undefined, { timeout: 5000 })).closest("details") as HTMLElement;
    expect(caps).toHaveTextContent(/for one of the five agents they clearly do not agree/);
    expect(caps).toHaveTextContent(/Triage Guidance is a smaller gap/);
    expect(caps).toHaveTextContent(/Non-Urgent Contact is the real one/);
    // The speech cap cannot be raised by anyone; only the redirect's can, by the classifier policy and a supervisor's ceiling (autonomy.ts capOf).
    expect(caps).toHaveTextContent(/caps caller-facing speech at L2 and says no role can raise that cap/);
    expect(caps).toHaveTextContent(/It also caps the non-urgent redirect at L2 until the classifier policy allows containment; even then it reaches L3 only after a supervisor also raises its ceiling/);
    expect(caps).not.toHaveTextContent(/until a supervisor approves containment/);
    expect(caps).toHaveTextContent(/does not claim that the agent has been cleared to run unattended/);
  });
});

describe("the city for keyboards, screen readers and other languages", () => {
  const proposed = play("fi-chest-pain").at(-1)!;

  it("keeps each definition list to groups of terms and definitions, with its note in a paragraph beside it", async () => {
    vi.useRealTimers();
    mount(proposed);
    const structured = () => {
      const lists = document.querySelectorAll("dl");
      expect(lists.length).toBeGreaterThan(0);
      for (const list of lists) {
        for (const child of list.children) {
          for (const part of child.tagName === "DIV" ? [...child.children] : [child]) expect(["DT", "DD"], `${part.className} in ${list.className}`).toContain(part.tagName);
        }
      }
    };
    structured();
    expect(screen.getByText(/The ceilings are the case-study scope/).closest("p")).toHaveClass("cty-tally-note");
    fireEvent.click(screen.getByRole("tab", { name: "If asked" }));
    await screen.findByText(/ever send someone in danger away/, undefined, { timeout: 5000 });
    structured();
  });

  it("lets the keyboard scroll each table: a named region that can take focus", () => {
    mount(proposed);
    const authority = screen.getByRole("region", { name: "Authority" });
    expect(authority).toHaveAttribute("tabindex", "0");
    expect(within(authority).getByRole("table")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Ledger" }));
    const ledger = screen.getByRole("region", { name: "Ledger" });
    expect(ledger).toHaveAttribute("tabindex", "0");
    expect(within(ledger).getByRole("table", { hidden: true })).toBeInTheDocument();
  });

  it("says in its header that the live API could not be reached, instead of calling the city live", () => {
    const { unmount } = mount(undefined, { unreachable: true });
    expect(screen.getByText("Northstar City · API unreachable")).toBeInTheDocument();
    expect(screen.queryByText("Northstar City · live")).not.toBeInTheDocument();
    unmount();
    mount();
    expect(screen.getByText("Northstar City · live")).toBeInTheDocument();
  });

  it("tells whoever chose another language that the detailed answers are in English", async () => {
    vi.useRealTimers();
    const open = async () => {
      fireEvent.click(document.getElementById("cty-tab-asked") as HTMLElement);
      await screen.findByText(/How do you know a person approved|Kuka tahansa voi kirjoittaa/, undefined, { timeout: 5000 });
    };
    const { unmount } = mount(proposed);
    await open();
    expect(screen.queryByText(/in English only/)).not.toBeInTheDocument();
    unmount();
    localStorage.setItem("northstar112.ui-language", "fi");
    mount(proposed);
    await open();
    expect(screen.getByText("Alla olevat yksityiskohtaiset vastaukset ovat vain englanniksi.")).toBeInTheDocument();
  });
});
