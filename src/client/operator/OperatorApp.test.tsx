import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryApi } from "./testing/memory-api";

// The workstation talks to the server through `api`; here that is the server's own state machine held in memory.
const holder = vi.hoisted(() => ({ api: {} as Record<string, unknown> }));
vi.mock("../api", () => ({ api: new Proxy({}, { get: (_target, key) => holder.api[key as string] }) }));

import { App } from "../App";
import { languageStorageKey, translate } from "../i18n";

let memory: ReturnType<typeof createMemoryApi>;

const advance = (seconds: number) => act(async () => { await vi.advanceTimersByTimeAsync(seconds * 1000); });
const button = (name: string | RegExp) => screen.getByRole("button", { name });

/** Opens the workstation straight into the first ringing call and answers it. */
const answerFirstCall = async () => {
  render(<App initialMode="operator" />);
  await advance(0.2);
  fireEvent.click(screen.getAllByRole("button", { name: /Answer next call/ })[0]);
  await advance(0.2);
};

const alertButton = () => screen.queryByRole("button", { name: /^Alert MED-214/ });

/** Lets the scripted call play until the assistant proposes a unit and waits for the operator. */
const untilProposal = async () => {
  for (let step = 0; step < 24 && !alertButton(); step++) await advance(3);
  return screen.getByRole("button", { name: /^Alert MED-214/ });
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.parse("2026-11-29T18:30:00Z"));
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  memory = createMemoryApi();
  holder.api = memory.api;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("112 operator workstation", () => {
  it("opens with a call ringing and states plainly that telephony and ERICA are simulated", async () => {
    render(<App initialMode="operator" />);
    await advance(0.2);
    expect(document.title).toBe("(1) 112 operator workstation | Northstar 112");
    expect(screen.getByRole("heading", { name: "Work queue" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Answer next call/ })[0]).toBeEnabled();
    const status = screen.getByRole("contentinfo", { name: "System status" });
    expect(within(status).getByText("Telephony").parentElement).toHaveTextContent("Simulated");
    expect(within(status).getByText("ERICA").parentElement).toHaveTextContent("Simulated");
    expect(status).not.toHaveTextContent(/connected/i);
    expect(memory.counts.create).toBe(0);
  });

  it("calls its maps schematic wherever it runs, also where the platform has a street map configured", async () => {
    // The workstation draws its own maps and never asks the platform for a base map, so what it says must not follow the platform's setting.
    holder.api = { ...memory.api, fleetConfiguration: async () => ({ clientId: "street-map", contacts: {} }) };
    render(<App initialMode="operator" />);
    await advance(0.2);
    const status = screen.getByRole("contentinfo", { name: "System status" });
    expect(within(status).getByText("Maps").parentElement).toHaveTextContent("Schematic");
    expect(status).not.toHaveTextContent("Azure Maps");
    fireEvent.click(screen.getByRole("button", { name: /^Shift/ }));
    await advance(0.5);
    const systems = screen.getByRole("heading", { name: "Systems" }).closest("section")!;
    expect(within(systems).getByText("Maps").parentElement).toHaveTextContent("Schematic");
    expect(systems).not.toHaveTextContent("Azure Maps");
  });

  it("answers the call and shows each line when it is said, not before", async () => {
    await answerFirstCall();
    expect(memory.counts.create).toBe(1);
    // The tab title counts only calls still waiting, so answering the one that was ringing clears it.
    expect(document.title).toBe("112 operator workstation | Northstar 112");
    const transcript = screen.getByRole("log", { name: "Live transcript" });
    await advance(4);
    expect(transcript).toHaveTextContent("Hätäkeskus, mikä on hätänä?");
    expect(transcript).toHaveTextContent("Rintaani sattuu kovasti");
    expect(transcript).not.toHaveTextContent("Olen hereillä");
    await advance(14);
    expect(transcript).toHaveTextContent("Olen hereillä");
  });

  it("announces each call that arrives, and counts the waiting calls in the tab title", async () => {
    render(<App initialMode="operator" />);
    await advance(0.2);
    // The call that rings as the shift opens is an arrival like any other.
    expect(screen.getByText("Incoming call: +358 40 555 0112")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^User menu/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Training controls/ }));
    fireEvent.click(screen.getByRole("button", { name: /Lost property enquiry/ }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await advance(0.2);
    expect(screen.getByText("Incoming call: 112 text message")).toBeInTheDocument();
    expect(screen.queryByText("Incoming call: +358 40 555 0112")).not.toBeInTheDocument();
    expect(document.title).toBe("(2) 112 operator workstation | Northstar 112");
  });

  it("holds and resumes the call with H, and answers with A", async () => {
    render(<App initialMode="operator" />);
    await advance(0.2);
    fireEvent.keyDown(document.body, { key: "a" });
    await advance(0.2);
    expect(screen.getAllByText("On call").length).toBeGreaterThan(0);
    fireEvent.keyDown(document.body, { key: "h" });
    await advance(0.2);
    expect(screen.getAllByText("On hold").length).toBeGreaterThan(0);
    fireEvent.keyDown(document.body, { key: "h" });
    await advance(0.2);
    expect(screen.queryByText("On hold")).not.toBeInTheDocument();
  });

  it("asks before ending a call with X: the question opens on keeping the call, and Escape keeps it", async () => {
    await answerFirstCall();
    expect(screen.getByRole("button", { name: /^End call/ })).toHaveAttribute("aria-keyshortcuts", "X");
    fireEvent.keyDown(document.body, { key: "x" });
    await advance(0.2);
    const dialog = screen.getByRole("dialog", { name: "End this call?" });
    expect(within(dialog).getByRole("button", { name: "Keep the call open" })).toHaveFocus();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    await advance(0.2);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getAllByText("On call").length).toBeGreaterThan(0);
  });

  it("keeps the way to the demo shut while a call is open", async () => {
    render(<App initialMode="operator" />);
    await advance(0.2);
    const openMenu = () => fireEvent.click(screen.getByRole("button", { name: /^User menu/ }));
    openMenu();
    expect(screen.getByRole("menuitem", { name: "Guided demo" })).toBeEnabled();
    fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });
    fireEvent.click(screen.getAllByRole("button", { name: /Answer next call/ })[0]);
    await advance(0.2);
    openMenu();
    expect(screen.getByRole("menuitem", { name: "Guided demo" })).toBeDisabled();
  });

  it("lets the operator confirm what the assistant only suggested", async () => {
    await answerFirstCall();
    await advance(8);
    const row = () => document.querySelector('[data-fact="incident"]')!;
    expect(row().getAttribute("aria-label")).toMatch(/Suggested/);
    fireEvent.click(screen.getByRole("button", { name: "Confirm fact: Incident" }));
    await advance(0.2);
    expect(row().getAttribute("aria-label")).toMatch(/Confirmed by you/);
    expect(screen.queryByRole("button", { name: "Confirm fact: Incident" })).not.toBeInTheDocument();
  });

  it("alerts a unit only after a proposal, and only in two deliberate steps", async () => {
    await answerFirstCall();
    const alert = await untilProposal();
    expect(memory.sessions.size).toBe(1);
    const session = () => [...memory.sessions.values()][0];
    expect(session().dispatchApproved).toBe(false);

    fireEvent.click(alert);
    await advance(0.1);
    expect(session().dispatchApproved).toBe(false);
    expect(button(/^Confirm alert MED-214/)).toBeInTheDocument();

    fireEvent.keyDown(button(/^Confirm alert MED-214/), { key: "Escape" });
    await advance(0.1);
    expect(screen.queryByRole("button", { name: /^Confirm alert/ })).not.toBeInTheDocument();
    expect(session().dispatchApproved).toBe(false);
    // Cancelling leaves the keyboard on Alert, not at the top of the page.
    expect(button(/^Alert MED-214/)).toHaveFocus();

    fireEvent.click(button(/^Alert MED-214/));
    await advance(0.1);
    // A double-click on Alert must not send it: the confirm button ignores input for a moment after arming.
    fireEvent.click(button(/^Confirm alert MED-214/));
    await advance(0.1);
    expect(session().dispatchApproved).toBe(false);
    await advance(0.7);
    fireEvent.click(button(/^Confirm alert MED-214/));
    await advance(0.5);
    expect(session().dispatchApproved).toBe(true);
    expect(screen.getAllByText(/Alerted MED-214/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Simulated: nothing was sent to ERICA or a real unit/)).toBeInTheDocument();
    // The Alert button is gone, so the keyboard moves to the result instead of falling to the top of the page.
    expect(screen.getByText(/Simulated: nothing was sent to ERICA or a real unit/).closest('[role="status"]')).toHaveFocus();
  });

  it("says on the Alert button that the alert is on its way, and says nothing was sent when the server cannot be reached", async () => {
    await answerFirstCall();
    await untilProposal();
    const send = memory.api.approveDispatch as (...args: unknown[]) => Promise<unknown>;
    let outcome: "slow" | "unreachable" = "slow";
    holder.api = {
      ...memory.api,
      approveDispatch: async (...args: unknown[]) => {
        await new Promise(resolve => setTimeout(resolve, 3000));
        if (outcome === "unreachable") throw new TypeError("Failed to fetch");
        return send(...args);
      }
    };
    fireEvent.click(button(/^Alert MED-214/));
    await advance(1);
    fireEvent.click(button(/^Confirm alert MED-214/));
    await advance(0.5);
    // While the request runs the button says so, instead of staying a disabled "Alert" that looks as if nothing happened.
    const sending = button(/^Alerting MED-214/);
    expect(sending).toBeDisabled();
    expect(sending).toHaveAttribute("aria-busy", "true");
    expect([...memory.sessions.values()][0].dispatchApproved).toBe(false);
    await advance(3);
    expect([...memory.sessions.values()][0].dispatchApproved).toBe(true);

    // A second call, with the server unreachable: the words are the operator's, not the browser's.
    outcome = "unreachable";
    fireEvent.click(screen.getByRole("button", { name: /^User menu/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Training controls/ }));
    fireEvent.click(screen.getByRole("button", { name: /Fall, reduced responsiveness/ }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await advance(0.2);
    fireEvent.click(screen.getAllByRole("button", { name: /\+358 45 555 0143/ })[0]);
    await advance(1);
    fireEvent.click(await untilProposal());
    await advance(0.8);
    fireEvent.click(button(/^Confirm alert MED-214/));
    await advance(3.5);
    expect(screen.getByText("The server could not be reached. Nothing was sent; try again.")).toBeInTheDocument();
    expect(screen.queryByText("Failed to fetch")).not.toBeInTheDocument();
    expect(button(/^Alert MED-214/)).toBeEnabled();
  });

  it("arms the alert with Shift+Enter instead of sending it; when it lapses it says so and keeps the keyboard on Alert", async () => {
    await answerFirstCall();
    await untilProposal();
    fireEvent.keyDown(document.body, { key: "Enter", shiftKey: true });
    await advance(0.1);
    expect(button(/^Confirm alert MED-214/)).toBeInTheDocument();
    expect([...memory.sessions.values()][0].dispatchApproved).toBe(false);
    // The clock is on the button that stops the alert, in words as well as a bar (reduced motion removes the bar).
    const cancel = () => screen.getByRole("button", { name: /^Cancel/ });
    expect(within(cancel()).getByText("10 s")).toBeInTheDocument();
    expect(within(cancel()).getByText("10 s")).toHaveAttribute("title", "Cancels in 10 s");
    // The footer legend says what Enter does now: it confirms the alert, not a fact.
    expect(within(screen.getByRole("list", { name: "Keyboard shortcuts" })).getByText("Confirm alert")).toBeInTheDocument();
    await advance(7);
    expect(button(/^Confirm alert MED-214/)).toBeInTheDocument();
    expect(within(cancel()).getByText("3 s")).toBeInTheDocument();
    await advance(4);
    expect(screen.queryByRole("button", { name: /^Confirm alert/ })).not.toBeInTheDocument();
    expect(screen.getAllByText("Alert not sent: the confirmation timed out.").length).toBeGreaterThan(0);
    expect(button(/^Alert MED-214/)).toHaveFocus();
    expect([...memory.sessions.values()][0].dispatchApproved).toBe(false);
  });

  it("refuses to reject a proposal without a reason, then rejects with one and carries on by hand", async () => {
    await answerFirstCall();
    await untilProposal();
    fireEvent.click(button(/^Reject proposal and continue by hand/));
    await advance(0.1);
    const dialog = screen.getByRole("dialog", { name: "Reject the proposal" });
    const reject = within(dialog).getByRole("button", { name: "Reject and continue by hand" });
    expect(reject).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: "The caller can now be reached by the duty doctor." } });
    expect(reject).toBeEnabled();
    fireEvent.click(reject);
    await advance(0.5);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect([...memory.sessions.values()][0]).toMatchObject({ dispatchRejected: true, manualMode: true });

    // The proposal is over: the unit says it was turned down, and the card says what is left to do rather than ending there.
    const proposal = screen.getByRole("region", { name: "Response proposal" });
    expect(within(proposal).getByText("You rejected the proposal")).toBeInTheDocument();
    expect(within(proposal).getByText(/The caller can now be reached by the duty doctor\./)).toBeInTheDocument();
    expect(within(proposal).getByText(/Rejected by you/)).toBeInTheDocument();
    expect(within(proposal).queryByText("Recommended")).not.toBeInTheDocument();

    // What is done by hand goes in the log, in the operator's own words.
    fireEvent.change(screen.getByLabelText("Add a note to the call log"), { target: { value: "Phoned the duty doctor." } });
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    await advance(0.5);
    const transcript = screen.getByRole("log", { name: "Live transcript" });
    expect(transcript).toHaveTextContent("Phoned the duty doctor.");
    expect(transcript).not.toHaveTextContent("[Manual fallback note]");

    // And the response is the operator's to write: the record opens with that field ready.
    fireEvent.click(within(proposal).getByRole("button", { name: "Record the response" }));
    await advance(0.2);
    expect(screen.getByRole("textbox", { name: "Response" })).toHaveFocus();
  });

  it("leaves the response of a rejected proposal for the operator to write, and says the record's own line came from the rejection", async () => {
    await answerFirstCall();
    await untilProposal();
    fireEvent.click(button(/^Reject proposal and continue by hand/));
    await advance(0.1);
    const dialog = screen.getByRole("dialog", { name: "Reject the proposal" });
    fireEvent.change(within(dialog).getByLabelText("Reason"), { target: { value: "The caller can now be reached by the duty doctor." } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Reject and continue by hand" }));
    await advance(0.5);

    fireEvent.click(screen.getByRole("tab", { name: /^Incident record/ }));
    await advance(0.2);
    const pane = screen.getByRole("tabpanel", { name: /Incident record/ });
    // The record must not go on saying that an ambulance was proposed.
    expect(pane).not.toHaveTextContent("ALS ambulance proposed");
    expect(pane).toHaveTextContent("Proposal rejected by human operator. Response by hand: not recorded.");
    expect(within(pane).getByText("Set by your rejection")).toBeInTheDocument();
    expect(pane.querySelector(".op-rec-warn")).toHaveTextContent("Response");

    fireEvent.click(within(pane).getByRole("button", { name: "Edit: Response" }));
    await advance(0.1);
    fireEvent.change(screen.getByRole("textbox", { name: "Response" }), { target: { value: "Duty ambulance alerted by phone at 18:42." } });
    fireEvent.click(within(pane).getByRole("button", { name: "Save" }));
    await advance(1);
    expect(pane.querySelector(".op-rec-warn")).not.toHaveTextContent("Response");
    expect(within(pane).queryByText("Set by your rejection")).not.toBeInTheDocument();
    expect(within(pane).getByText("Edited by you")).toBeInTheDocument();
    // Saving puts the keyboard back on the pencil it came from, which the box had replaced.
    expect(within(pane).getByRole("button", { name: "Edit: Response" })).toHaveFocus();
  });

  it("gives the keyboard to the box when a fact is edited, so what is typed never reaches the shortcuts", async () => {
    await answerFirstCall();
    await advance(8);
    fireEvent.keyDown(document.body, { key: "f" });
    await advance(0.1);
    const row = document.activeElement as HTMLElement;
    expect(row).toHaveAttribute("data-fact", "incident");
    fireEvent.keyDown(row, { key: "e" });
    await advance(0.3);
    const box = screen.getByRole("textbox", { name: /^Reviewed value/ });
    expect(box).toHaveFocus();
    // H holds the call, but not while the operator is typing a word with an h in it.
    fireEvent.keyDown(box, { key: "h" });
    await advance(0.2);
    expect(screen.queryByText("On hold")).not.toBeInTheDocument();
    fireEvent.keyDown(box, { key: "Escape" });
    await advance(0.3);
    expect(screen.queryByRole("textbox", { name: /^Reviewed value/ })).not.toBeInTheDocument();
    expect(document.querySelector('[data-fact="incident"]')).toHaveFocus();
  });

  it("does not offer to edit the address as a fact: the address is verified in the Location panel", async () => {
    await answerFirstCall();
    await advance(25);
    const row = document.querySelector<HTMLElement>('[data-fact="location"]');
    expect(row).not.toBeNull();
    expect(within(row!).queryByRole("button", { name: /^Edit:/ })).not.toBeInTheDocument();
    row!.focus();
    fireEvent.keyDown(row!, { key: "e" });
    await advance(0.2);
    expect(screen.queryByRole("textbox", { name: /^Reviewed value/ })).not.toBeInTheDocument();
  });

  it("keeps the keyboard for an armed alert: Enter confirms from anywhere, and the keys that would lose the alert are set aside", async () => {
    await answerFirstCall();
    await untilProposal();
    fireEvent.keyDown(document.body, { key: "Enter", shiftKey: true });
    await advance(0.8);
    // H would put the call on hold and drop the alert, A would answer another call, F would move to a fact, X would ask to end the call, ? would run the clock out behind a dialog. None of them does.
    fireEvent.keyDown(document.body, { key: "h" });
    fireEvent.keyDown(document.body, { key: "a" });
    fireEvent.keyDown(document.body, { key: "f" });
    fireEvent.keyDown(document.body, { key: "x" });
    fireEvent.keyDown(document.body, { key: "?" });
    await advance(0.2);
    expect(screen.queryByText("On hold")).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(button(/^Confirm alert MED-214/)).toBeInTheDocument();
    const legend = within(screen.getByRole("list", { name: "Keyboard shortcuts" }));
    expect(legend.getByText("Confirm alert")).toBeInTheDocument();
    expect(legend.queryByText("Hold")).not.toBeInTheDocument();
    expect(legend.queryByText("Answer")).not.toBeInTheDocument();
    // The keyboard is on the transcript, not on the button, and Enter still means what the legend says.
    fireEvent.keyDown(screen.getByRole("log", { name: "Live transcript" }), { key: "Enter" });
    await advance(0.5);
    expect([...memory.sessions.values()][0].dispatchApproved).toBe(true);
  });

  it("lets the operator turn the single-letter shortcuts off, and stops listing them", async () => {
    await answerFirstCall();
    fireEvent.keyDown(document.body, { key: "?" });
    await advance(0.2);
    const help = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
    fireEvent.click(within(help).getByRole("switch", { name: "Single-letter shortcuts" }));
    fireEvent.click(within(help).getAllByRole("button", { name: "Close" })[0]);
    await advance(0.2);
    fireEvent.keyDown(document.body, { key: "h" });
    await advance(0.2);
    expect(screen.queryByText("On hold")).not.toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Keyboard shortcuts" })).queryByText("Hold")).not.toBeInTheDocument();
    // Keys with a name go on working: Shift+Enter still arms an alert once there is one.
    await untilProposal();
    fireEvent.keyDown(document.body, { key: "Enter", shiftKey: true });
    await advance(0.1);
    expect(button(/^Confirm alert MED-214/)).toBeInTheDocument();
  });

  it("moves between the choices of a segmented control with the arrow keys, as radio buttons do", async () => {
    render(<App initialMode="operator" />);
    await advance(0.2);
    const group = screen.getByRole("radiogroup", { name: "Interface language" });
    const english = within(group).getByRole("radio", { name: "EN" });
    expect(english).toBeChecked();
    // Only the chosen one is a stop of the tab order, so Tab passes the group once.
    expect(within(group).getByRole("radio", { name: "FI" })).toHaveAttribute("tabindex", "-1");
    english.focus();
    fireEvent.keyDown(english, { key: "ArrowLeft" });
    await advance(0.2);
    expect(within(group).getByRole("radio", { name: "SV" })).toBeChecked();
    expect(within(group).getByRole("radio", { name: "SV" })).toHaveFocus();
  });

  it("ends the call, reviews the record and closes the incident into the day's history", async () => {
    await answerFirstCall();
    fireEvent.click(await untilProposal());
    await advance(0.7);
    fireEvent.click(button(/^Confirm alert MED-214/));
    await advance(0.5);

    fireEvent.click(button(/^End call/));
    await advance(0.1);
    fireEvent.click(within(screen.getByRole("dialog", { name: "End this call?" })).getByRole("button", { name: "End call" }));
    await advance(0.5);
    expect(screen.getAllByRole("button", { name: /Review and close incident/ }).length).toBeGreaterThan(0);

    fireEvent.click(screen.getAllByRole("button", { name: /Review and close incident/ })[0]);
    await advance(0.1);
    const dialog = screen.getByRole("dialog", { name: "Review and close incident" });
    const approve = within(dialog).getByRole("button", { name: /Approve record and close incident/ });
    for (const box of within(dialog).queryAllByRole("checkbox")) fireEvent.click(box);
    fireEvent.change(within(dialog).getByLabelText("Review note and unresolved information"), { target: { value: "Onset time to be asked again by the crew." } });
    expect(approve).toBeEnabled();
    fireEvent.click(approve);
    await advance(0.5);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect([...memory.sessions.values()][0].record?.status).toBe("approved");
    expect(screen.getByRole("heading", { name: /^Recent/ })).toBeInTheDocument();
  });

  it("takes an editor away when the incident closes, so what was typed into it can never reopen the record", async () => {
    await answerFirstCall();
    fireEvent.click(await untilProposal());
    await advance(0.7);
    fireEvent.click(button(/^Confirm alert MED-214/));
    await advance(0.5);
    fireEvent.click(button(/^End call/));
    await advance(0.1);
    fireEvent.click(within(screen.getByRole("dialog", { name: "End this call?" })).getByRole("button", { name: "End call" }));
    await advance(0.5);
    // In wrap-up the record can be written: start on one field and leave it unsaved.
    fireEvent.click(screen.getByRole("button", { name: "Edit: Hazards" }));
    await advance(0.1);
    fireEvent.change(screen.getByRole("textbox", { name: "Hazards" }), { target: { value: "Gas smell reported by the neighbour." } });
    const revision = [...memory.sessions.values()][0].record?.revision;

    fireEvent.click(screen.getAllByRole("button", { name: /Review and close incident/ })[0]);
    await advance(0.1);
    const dialog = screen.getByRole("dialog", { name: "Review and close incident" });
    for (const box of within(dialog).queryAllByRole("checkbox")) fireEvent.click(box);
    fireEvent.change(within(dialog).getByLabelText("Review note and unresolved information"), { target: { value: "Onset time to be asked again by the crew." } });
    fireEvent.click(within(dialog).getByRole("button", { name: /Approve record and close incident/ }));
    await advance(0.5);

    // The incident is closed: the box is gone with the right to write, and the record is exactly as it was approved.
    expect(screen.queryByRole("textbox", { name: "Hazards" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edit: Hazards" })).not.toBeInTheDocument();
    const record = [...memory.sessions.values()][0].record;
    expect(record).toMatchObject({ status: "approved", revision });
    expect(record?.hazards).not.toContain("Gas smell");
  });

  it("leaves the keyboard on the call, not on the page, when the Answer button that was used disables itself", async () => {
    render(<App initialMode="operator" />);
    await advance(0.2);
    const answer = screen.getAllByRole("button", { name: /Answer next call/ })[0];
    answer.focus();
    fireEvent.click(answer);
    await advance(0.5);
    expect(screen.getByRole("tab", { name: /^Live call/ })).toHaveFocus();
  });

  it("takes the keyboard to the safe choice of the Restart question and gives it back, and Escape still closes the dialog once focus is lost", async () => {
    render(<App initialMode="operator" />);
    await advance(0.2);
    fireEvent.click(screen.getByRole("button", { name: /^User menu/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Training controls/ }));
    await advance(0.1);
    const dialog = screen.getByRole("dialog", { name: "Training controls" });
    const restart = within(dialog).getByRole("button", { name: "Restart the shift" });
    restart.focus();
    fireEvent.click(restart);
    await advance(0.1);
    expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancel" }));
    await advance(0.1);
    expect(within(dialog).getByRole("button", { name: "Restart the shift" })).toHaveFocus();
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(document.body, { key: "Escape" });
    await advance(0.1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("says on a proposed unit that this shift has already alerted it elsewhere, and still leaves the decision to the operator", async () => {
    await answerFirstCall();
    fireEvent.click(await untilProposal());
    await advance(0.7);
    fireEvent.click(button(/^Confirm alert MED-214/));
    await advance(0.5);
    const first = [...memory.sessions.values()][0];
    const incident = `112-${new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Helsinki", year: "2-digit", month: "2-digit", day: "2-digit" }).format(new Date(first.createdAt)).replaceAll("-", "")}`;

    fireEvent.click(screen.getByRole("button", { name: /^User menu/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Training controls/ }));
    fireEvent.click(screen.getByRole("button", { name: /Fall, reduced responsiveness/ }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    await advance(0.2);
    fireEvent.click(screen.getAllByRole("button", { name: /\+358 45 555 0143/ })[0]);
    await advance(1);
    fireEvent.click(await untilProposal());
    await advance(0.1);
    // The same unit is proposed again, because the scenario brings its own units; the card says it is not new.
    const note = screen.getByText(/Already alerted to 112-\d{6}-\d{5} at \d{2}:\d{2}:\d{2}\. Check that it is free\./);
    expect(note.textContent).toContain(incident);
    expect(button(/^Confirm alert MED-214/)).toBeInTheDocument();
  });

  it("goes on a break: no call can be answered until the operator is available again", async () => {
    render(<App initialMode="operator" />);
    await advance(0.2);
    fireEvent.click(screen.getByRole("button", { name: /^Availability: Available/ }));
    await advance(0.1);
    fireEvent.click(screen.getByRole("menuitemradio", { name: /Break/ }));
    await advance(0.2);
    expect(screen.getAllByText("You are on a break").length).toBeGreaterThan(0);
    for (const answer of screen.getAllByRole("button", { name: /Answer next call/ })) expect(answer).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Back to available" }));
    await advance(0.2);
    expect(screen.getAllByRole("button", { name: /Answer next call/ })[0]).toBeEnabled();
  });

  it("shows the language the operator chose, and the Finnish text names the same things", async () => {
    render(<App initialMode="operator" />);
    await advance(0.2);
    fireEvent.click(screen.getByRole("radio", { name: "FI" }));
    await advance(0.1);
    expect(screen.getByRole("heading", { name: "Työjono" })).toBeInTheDocument();
    expect(within(screen.getByRole("contentinfo", { name: "Järjestelmän tila" })).getByText("Puhelinjärjestelmä").parentElement).toHaveTextContent("Simuloitu");
  });
});

describe("operator pages", () => {
  const openPage = async (name: string) => {
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`^${name}`) }));
    await advance(0.5);
  };

  it("lists the saved incidents with their status and opens one to read its record", async () => {
    await answerFirstCall();
    await untilProposal();
    await openPage("Incidents");
    const table = screen.getByRole("table");
    const link = within(table).getByRole("button", { name: /^112-\d{6}-\d{5}$/ });
    // What the call was is the record's own classification, with the address beneath it: not the name of an exercise.
    const first = within(table).getAllByRole("row")[1];
    expect(first).toHaveTextContent(/chest pain/i);
    expect(first).toHaveTextContent("Mannerheimintie 20");
    expect(first).not.toHaveTextContent(/Hidden emergency|Chest pain enquiry/);
    fireEvent.click(link);
    await advance(0.5);
    expect(screen.getByRole("heading", { level: 2, name: link.textContent! })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Incident record/ })).toBeInTheDocument();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search incidents" }), { target: { value: "no such incident" } });
    expect(screen.getByText("No incident matches the filter.")).toBeInTheDocument();
  });

  it("tells an incident left behind from one still on the desk, and one closed from both", async () => {
    // A call from an earlier shift whose record was never closed, and a session nobody has answered.
    const left = await memory.api.createSession("fi-chest-pain");
    await memory.api.advance(left.id);
    await answerFirstCall();
    await untilProposal();
    await openPage("Incidents");
    const statusOf = (row: HTMLElement) => within(row).getAllByRole("cell")[4].textContent;
    const rows = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows().map(statusOf).sort()).toEqual(["Left open", "On call"]);
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Filter by status" })).getByRole("radio", { name: /^Closed/ }));
    expect(screen.getByText("No incident matches the filter.")).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Filter by status" })).getByRole("radio", { name: /^Open/ }));
    expect(rows()).toHaveLength(2);
  });

  it("filters the synthetic fleet by station and by availability", async () => {
    render(<App initialMode="operator" />);
    await advance(0.2);
    await openPage("Units");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search units" }), { target: { value: "Turku" } });
    const ids = within(screen.getByRole("table")).getAllByRole("row").slice(1).map(row => row.textContent);
    expect(ids).toHaveLength(3);
    expect(ids.every(text => text?.includes("Turku"))).toBe(true);
    fireEvent.change(screen.getByRole("searchbox", { name: "Search units" }), { target: { value: "" } });
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Filter by availability" })).getByRole("radio", { name: "Unavailable" }));
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every(row => row.textContent?.includes("Unavailable"))).toBe(true);
  });

  it("counts a unit the shift alerted as alerted, not as available", async () => {
    await answerFirstCall();
    fireEvent.click(await untilProposal());
    await advance(0.7);
    fireEvent.click(button(/^Confirm alert MED-214/));
    await advance(0.5);
    await openPage("Units");
    const stats = screen.getByText("from this workstation").closest(".op-stat")!;
    expect(stats).toHaveTextContent("1");
    fireEvent.change(screen.getByRole("searchbox", { name: "Search units" }), { target: { value: "MED-214" } });
    expect(within(screen.getByRole("table")).getByText("Alerted")).toBeInTheDocument();
  });

  it("summarises the shift and keeps ERICA and telephony marked as simulated", async () => {
    await answerFirstCall();
    await advance(2);
    await openPage("Shift");
    expect(screen.getByRole("heading", { name: "Contacts this shift" })).toBeInTheDocument();
    expect(within(screen.getByRole("table")).getAllByRole("row")[1]).toHaveTextContent("On call");
    const systems = screen.getByRole("heading", { name: "Systems" }).closest("section")!;
    expect(within(systems).getByText("ERICA").parentElement).toHaveTextContent("Simulated");
    expect(within(systems).getByText("Telephony").parentElement).toHaveTextContent("Simulated");
  });
});

describe("the call desk", () => {
  const confirmKeys = () => [...screen.getByRole("group", { name: "To confirm" }).querySelectorAll<HTMLElement>("[data-fact]")].map(row => row.dataset.fact);

  it("puts what still needs confirming at the top and moves on to the next fact after a confirmation", async () => {
    await answerFirstCall();
    await advance(8);
    expect(confirmKeys()[0]).toBe("incident");
    const next = confirmKeys()[1];
    expect(next).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Confirm fact: Incident" }));
    await advance(0.2);
    expect(confirmKeys()).not.toContain("incident");
    expect(document.querySelector(`[data-fact="${next}"]`)).toHaveClass("is-cursor");
  });

  it("confirms with Enter and leaves the keyboard on the next fact to confirm", async () => {
    await answerFirstCall();
    await advance(8);
    fireEvent.keyDown(document.body, { key: "f" });
    await advance(0.1);
    const first = document.querySelector<HTMLElement>('[data-fact="incident"]')!;
    expect(document.activeElement).toBe(first);
    fireEvent.keyDown(first, { key: "Enter" });
    await advance(0.3);
    expect(document.activeElement).toHaveAttribute("data-fact", confirmKeys()[0]);
    expect(document.activeElement).not.toBe(first);
  });

  it("keeps one fact row in the tab order, so the keyboard is not spent on every button of every row", async () => {
    await answerFirstCall();
    await advance(8);
    const stops = [...document.querySelectorAll<HTMLElement>(".op-facts-list [data-fact], .op-facts-list [data-fact] button")].filter(element => element.tabIndex >= 0);
    expect(stops.length).toBeGreaterThan(1);
    expect(new Set(stops.map(element => element.closest("[data-fact]"))).size).toBe(1);
    expect((stops[0].closest("[data-fact]") as HTMLElement).dataset.fact).toBe("incident");
    // Arrow keys move the stop with the cursor.
    fireEvent.keyDown(document.body, { key: "f" });
    await advance(0.1);
    fireEvent.keyDown(document.querySelector<HTMLElement>('[data-fact="incident"]')!, { key: "ArrowDown" });
    await advance(0.1);
    const next = [...document.querySelectorAll<HTMLElement>(".op-facts-list [data-fact]")].find(row => row.tabIndex === 0)!;
    expect(next.dataset.fact).not.toBe("incident");
  });

  it("makes the unit markers on the map one stop for the keyboard, with the arrows moving among them", async () => {
    await answerFirstCall();
    await untilProposal();
    const group = screen.getByRole("group", { name: "Units around the incident" });
    const pins = [...group.querySelectorAll<SVGGElement>("[data-unit]")];
    expect(pins.length).toBeGreaterThan(1);
    expect(pins.filter(pin => pin.tabIndex === 0).map(pin => pin.dataset.unit)).toEqual(["MED-214"]);
    pins.find(pin => pin.dataset.unit === "MED-214")!.focus();
    fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
    expect(document.activeElement).not.toBe(pins.find(pin => pin.dataset.unit === "MED-214"));
    expect(pins).toContain(document.activeElement);
  });

  it("writes what the operator confirmed into the transcript as their own entry, in the language of the screen", async () => {
    await answerFirstCall();
    await advance(8);
    fireEvent.click(screen.getByRole("button", { name: "Confirm fact: Incident" }));
    await advance(0.3);
    const transcript = screen.getByRole("log", { name: "Live transcript" });
    expect(transcript).toHaveTextContent("Confirmed incident: Severe chest pain");
    expect(transcript).not.toHaveTextContent("[Human confirmation");
    fireEvent.click(screen.getByRole("radio", { name: "FI" }));
    await advance(0.1);
    const finnish = screen.getByRole("log", { name: "Reaaliaikainen litterointi" });
    expect(finnish).toHaveTextContent("Vahvistettu tehtävä: Voimakas rintakipu");
    expect(finnish).not.toHaveTextContent("Human confirmation");
  });

  it("shows the priority as the assistant's suggestion until the incident is confirmed", async () => {
    await answerFirstCall();
    await advance(8);
    const header = screen.getByRole("region", { name: /^Call 112-/ });
    expect(within(header).getByText("(suggested)")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Confirm fact: Incident" }));
    await advance(0.2);
    expect(within(header).queryByText("(suggested)")).not.toBeInTheDocument();
  });

  it("asks where the incident is before anything else while the address is ambiguous", async () => {
    render(<App initialMode="operator" />);
    await advance(0.2);
    fireEvent.click(screen.getByRole("button", { name: /^User menu/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Training controls/ }));
    fireEvent.click(screen.getByRole("button", { name: /Accident, ambiguous location/ }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    fireEvent.click(screen.getByRole("button", { name: /\+358 41 555 0177/ }));
    await advance(10);
    expect(screen.getByText("Ask next · location")).toBeInTheDocument();
    expect(screen.getByText("Which municipality is Old Church in: Helsinki or Turku?")).toBeInTheDocument();
    expect(screen.getByText("Then, in the protocol")).toBeInTheDocument();
  });

  it("folds the units that were not alerted into one line once a unit is alerted", async () => {
    await answerFirstCall();
    fireEvent.click(await untilProposal());
    await advance(0.7);
    fireEvent.click(button(/^Confirm alert MED-214/));
    await advance(0.5);
    const summary = screen.getByText("2 other units were considered");
    const details = summary.closest("details")!;
    expect(details).not.toHaveAttribute("open");
    expect(within(details).getByText("MED-330")).toBeInTheDocument();
    expect(within(details).getByText("MED-107")).toBeInTheDocument();
  });

  it("keeps the call on a strip while another page is open, and returns to it", async () => {
    await answerFirstCall();
    fireEvent.click(screen.getByRole("button", { name: /^Incidents/ }));
    await advance(0.5);
    const strip = screen.getByRole("region", { name: "Call in progress" });
    expect(strip).toHaveTextContent("On call");
    fireEvent.click(within(strip).getByRole("button", { name: /Return to call/ }));
    await advance(0.2);
    expect(screen.queryByRole("region", { name: "Call in progress" })).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Work queue" })).toBeInTheDocument();
  });

  it("leaves the simulator's own steps out of the audit trail and says so", async () => {
    await answerFirstCall();
    await advance(25);
    fireEvent.click(screen.getByRole("tab", { name: /^Audit trail/ }));
    await advance(0.2);
    const panel = screen.getByRole("tabpanel", { name: /Audit trail/ });
    expect(panel).not.toHaveTextContent(/Scenario advanced/);
    expect(panel).toHaveTextContent(/simulator steps? (is|are) part of the verified chain but not listed/);
  });

  describe("a response waiting for the operator", () => {
    const ringLostProperty = async () => {
      fireEvent.click(screen.getByRole("button", { name: /^User menu/ }));
      fireEvent.click(screen.getByRole("menuitem", { name: /Training controls/ }));
      fireEvent.click(screen.getByRole("button", { name: /Lost property enquiry/ }));
      fireEvent.click(screen.getByRole("button", { name: "Done" }));
      await advance(0.2);
    };

    it("is not left for another call: A does not answer while a proposal waits", async () => {
      await answerFirstCall();
      await untilProposal();
      await ringLostProperty();
      fireEvent.keyDown(document.body, { key: "a" });
      await advance(0.3);
      expect(memory.counts.create).toBe(1);
      expect(alertButton()).toBeInTheDocument();
      // The legend does not offer a key that has been set aside.
      expect(within(screen.getByRole("list", { name: "Keyboard shortcuts" })).queryByText("Answer")).not.toBeInTheDocument();
    });

    it("asks before a call action pauses it, and says afterwards that the assistant is off", async () => {
      await answerFirstCall();
      await untilProposal();
      const ask = () => {
        fireEvent.click(screen.getByRole("button", { name: "More call actions" }));
        fireEvent.click(screen.getByRole("menuitem", { name: "Ask the caller to repeat" }));
      };
      ask();
      await advance(0.1);
      const dialog = screen.getByRole("dialog", { name: "Turn the assistant off?" });
      expect(dialog).toHaveTextContent("The proposed response (MED-214) is paused");
      fireEvent.click(within(dialog).getByRole("button", { name: "Keep the assistant on" }));
      await advance(0.2);
      expect([...memory.sessions.values()][0].manualMode).toBeFalsy();
      expect(alertButton()).toBeInTheDocument();

      ask();
      await advance(0.1);
      fireEvent.click(within(screen.getByRole("dialog", { name: "Turn the assistant off?" })).getByRole("button", { name: "Switch it off and continue" }));
      await advance(0.5);
      expect([...memory.sessions.values()][0].manualMode).toBe(true);
      expect(screen.getByText("The assistant is off for this call. Turn AI assist back on to resume proposals.")).toBeInTheDocument();
      // The audit trail says what happened in the operator's words, not as a code.
      fireEvent.click(screen.getByRole("tab", { name: /^Audit trail/ }));
      await advance(0.2);
      const trail = screen.getByRole("tabpanel", { name: /Audit trail/ });
      expect(trail).toHaveTextContent("Asked the caller to repeat");
      expect(trail).not.toHaveTextContent("request-repeat");
    });

    it("is said off the Calls page too: the strip, its announcement and the rail all carry it", async () => {
      await answerFirstCall();
      await untilProposal();
      fireEvent.click(screen.getByRole("button", { name: /^Incidents/ }));
      await advance(0.5);
      const strip = screen.getByRole("region", { name: "Call in progress" });
      expect(within(strip).getAllByText("Awaiting your decision").length).toBeGreaterThan(0);
      expect(within(strip).getByRole("status")).toHaveTextContent("A response proposal is waiting for your decision.");
      expect(within(screen.getByRole("navigation", { name: "Primary navigation" })).getByRole("img", { name: "Awaiting your decision" })).toBeInTheDocument();
      // And the tab says which page is open.
      expect(document.title).toBe("Incidents | Northstar 112");
    });

    it("is named as undecided when the incident is closed over it, so the record does not pass for a decision", async () => {
      await answerFirstCall();
      await untilProposal();
      fireEvent.click(button(/^End call/));
      await advance(0.1);
      fireEvent.click(within(screen.getByRole("dialog", { name: "End this call?" })).getByRole("button", { name: "End call" }));
      await advance(0.5);
      fireEvent.click(screen.getAllByRole("button", { name: /Review and close incident/ })[0]);
      await advance(0.1);
      const dialog = screen.getByRole("dialog", { name: "Review and close incident" });
      // The proposal is an open item of the record, and the review says what that means.
      expect(dialog).toHaveTextContent("The proposed response was not decided, so no unit was alerted from this system.");
      for (const box of within(dialog).queryAllByRole("checkbox")) fireEvent.click(box);
      fireEvent.change(within(dialog).getByLabelText("Review note and unresolved information"), { target: { value: "No decision was taken on the proposal." } });
      fireEvent.click(within(dialog).getByRole("button", { name: /Approve record and close incident/ }));
      await advance(0.5);
      expect([...memory.sessions.values()][0].record?.status).toBe("approved");
      const header = screen.getByRole("region", { name: /^Call 112-/ });
      expect(within(header).getByText("Closed without a decision")).toBeInTheDocument();
      expect(screen.getByText("Not decided")).toBeInTheDocument();
      expect(screen.getByText("The incident was closed without a decision on this response. No unit was alerted from this system.")).toBeInTheDocument();
      // The record says what became of the proposal, not that it still needs approval.
      expect(screen.queryByText(/dispatch requires operator approval/)).not.toBeInTheDocument();
      // What the assistant suggested and nobody confirmed is left as it was, and called that rather than something still to do.
      fireEvent.click(screen.getByRole("tab", { name: /^Live call/ }));
      await advance(0.1);
      const facts = screen.getByRole("region", { name: "Facts" });
      expect(facts).toHaveTextContent("left unconfirmed");
      expect(facts).not.toHaveTextContent("to confirm");
      fireEvent.click(screen.getByRole("tab", { name: /^Incident record/ }));
      await advance(0.2);
      expect(screen.getByRole("tabpanel", { name: /Incident record/ })).toHaveTextContent("ALS ambulance proposed; closed without an operator decision");
      // The shift and the register say the same thing about it as the call does.
      fireEvent.click(screen.getByRole("button", { name: /^Shift/ }));
      await advance(0.5);
      expect(within(screen.getByRole("region", { name: "Contacts this shift" })).getAllByRole("row")[1]).toHaveTextContent("Closed without a decision");
      fireEvent.click(screen.getByRole("button", { name: /^Incidents/ }));
      await advance(0.5);
      expect(within(screen.getByRole("table")).getAllByRole("row")[1]).toHaveTextContent("Not alerted");
    });
  });

  it("opens a note box on request while the assistant is on, and writes the note into the log", async () => {
    await answerFirstCall();
    await advance(8);
    expect(screen.queryByRole("textbox", { name: "Add a note to the call log" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add a note to the call log" }));
    await advance(0.1);
    fireEvent.change(screen.getByRole("textbox", { name: "Add a note to the call log" }), { target: { value: "Called the caller's neighbour." } });
    fireEvent.click(screen.getByRole("button", { name: "Add note" }));
    await advance(0.5);
    expect(screen.getByRole("log", { name: "Live transcript" })).toHaveTextContent("Called the caller's neighbour.");
    // The assistant stays on: a note is not a hand-over.
    expect([...memory.sessions.values()][0].manualMode).toBeFalsy();
    fireEvent.click(screen.getByRole("tab", { name: /^Audit trail/ }));
    await advance(0.2);
    expect(screen.getByRole("tabpanel", { name: /Audit trail/ })).toHaveTextContent("Operator note added");
  });

  it("says in the record that a fact was confirmed by the operator, not that they edited it", async () => {
    await answerFirstCall();
    await untilProposal();
    fireEvent.click(screen.getByRole("button", { name: "Confirm fact: Patient" }));
    await advance(0.3);
    fireEvent.click(screen.getByRole("tab", { name: /^Incident record/ }));
    await advance(0.2);
    const pane = screen.getByRole("tabpanel", { name: /Incident record/ });
    expect(pane).toHaveTextContent("Confirmed by you");
    expect(pane).not.toHaveTextContent("Edited by you");
  });

  it("keeps one filled Answer next call button on the idle screen, and none while a call is on the desk", async () => {
    render(<App initialMode="operator" />);
    await advance(0.2);
    const filled = () => screen.getAllByRole("button", { name: /Answer next call/ }).filter(answer => answer.classList.contains("primary"));
    expect(screen.getAllByRole("button", { name: /Answer next call/ })).toHaveLength(1);
    expect(filled()).toHaveLength(1);
    fireEvent.click(screen.getAllByRole("button", { name: /Answer next call/ })[0]);
    await advance(0.2);
    expect(filled()).toHaveLength(0);
  });

  it("makes Answer next call the next thing to do once the line is closed and callers are waiting", async () => {
    await answerFirstCall();
    await advance(60);
    fireEvent.click(button(/^End call/));
    await advance(0.1);
    fireEvent.click(within(screen.getByRole("dialog", { name: "End this call?" })).getByRole("button", { name: "End call" }));
    await advance(0.5);
    const answer = screen.getAllByRole("button", { name: /Answer next call/ })[0];
    expect(answer).toBeEnabled();
    expect(answer).toHaveClass("ready");
    expect(answer).not.toHaveClass("primary");
  });

  it("says so in the top bar when the training speed is not real time", async () => {
    render(<App initialMode="operator" />);
    await advance(0.2);
    expect(screen.queryByRole("button", { name: /^Speed/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^User menu/ }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Training controls/ }));
    fireEvent.click(screen.getByRole("radio", { name: "4×" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(screen.getByRole("button", { name: /^Speed 4×/ })).toBeInTheDocument();
  });

  it("counts what is settled without calling it confirmed, and says where each fact came from", async () => {
    await answerFirstCall();
    await advance(30);
    const facts = screen.getByRole("region", { name: "Facts" });
    expect(facts).toHaveTextContent(/\d+ to confirm · \d+ settled/);
    expect(facts).not.toHaveTextContent(/\d+ confirmed/);
    expect(within(facts).getByRole("listitem", { name: /^Consciousness: .*Stated by caller/ })).toBeInTheDocument();
    // The callback number came with the call; nobody said it, so no line of the transcript carries it.
    expect(within(facts).getByRole("listitem", { name: /^Callback: .*From caller ID/ })).toBeInTheDocument();
    expect(within(screen.getByRole("log", { name: "Live transcript" })).queryByRole("button", { name: /^Callback:/ })).not.toBeInTheDocument();
  });

  it("shows the words a fact was taken from and marks that line in the transcript", async () => {
    await answerFirstCall();
    await advance(8);
    fireEvent.click(screen.getByRole("button", { name: "Show where this was said: Incident" }));
    await advance(0.1);
    expect(document.querySelector(".op-tx-line.lit")).toHaveTextContent("My chest hurts badly");
    expect(document.querySelector('[data-fact="incident"] q')).toHaveTextContent("My chest hurts badly and it is difficult to breathe.");
  });

  it("says the assistant matched the address until the operator confirms it with the caller", async () => {
    await answerFirstCall();
    await untilProposal();
    expect(screen.getAllByText("Address matched").length).toBeGreaterThan(0);
    expect(screen.queryByText("Location verified by you")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Confirm with caller: / }));
    await advance(0.3);
    expect(screen.getAllByText("Location verified by you").length).toBeGreaterThan(0);
    expect(screen.queryByText("Address matched")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Confirm with caller/ })).not.toBeInTheDocument();
  });

  it("words the second step of the alert in full, with the unit, the address and the arrival time picked out", async () => {
    await answerFirstCall();
    const alert = await untilProposal();
    // Before the press the same place already says where the unit would go.
    expect(document.querySelector(".op-armed-msg.preview .op-sentence:not(.op-ghost)")).toHaveTextContent("MED-214 would go to Mannerheimintie 20, Helsinki. ETA 4 min.");
    fireEvent.click(alert);
    await advance(0.1);
    const message = document.getElementById("op-armed-msg")!;
    const spoken = message.querySelector(".op-sentence:not(.op-ghost)")!;
    expect(spoken).toHaveTextContent("Alert MED-214 to Mannerheimintie 20, Helsinki? ETA 4 min.");
    expect([...spoken.querySelectorAll("b")].map(item => item.textContent)).toEqual(["MED-214", "Mannerheimintie 20, Helsinki", "4\u00A0min"]);
    // What is not drawn is not read either: the other state's sentence is only there to size this one.
    expect(message.querySelector(".op-ghost")).toHaveAttribute("aria-hidden", "true");
    expect(button(/^Confirm alert MED-214/)).toHaveAttribute("aria-describedby", "op-armed-msg");
  });

  it("says once, after the alert, that nothing was sent, and names who decided", async () => {
    await answerFirstCall();
    fireEvent.click(await untilProposal());
    await advance(0.7);
    fireEvent.click(button(/^Confirm alert MED-214/));
    await advance(0.5);
    expect(screen.getByText("You alerted")).toBeInTheDocument();
    expect(screen.getAllByText(/Simulated: nothing was sent to ERICA/)).toHaveLength(1);
  });

  describe("an ambiguous address", () => {
    const takeTheAmbiguousCall = async () => {
      render(<App initialMode="operator" />);
      await advance(0.2);
      fireEvent.click(screen.getByRole("button", { name: /^User menu/ }));
      fireEvent.click(screen.getByRole("menuitem", { name: /Training controls/ }));
      fireEvent.click(screen.getByRole("button", { name: /Accident, ambiguous location/ }));
      fireEvent.click(screen.getByRole("button", { name: "Done" }));
      fireEvent.click(screen.getByRole("button", { name: /\+358 41 555 0177/ }));
      await advance(10);
    };

    it("fits the map to the candidates and says how far apart they are", async () => {
      await takeTheAmbiguousCall();
      const map = screen.getByRole("group", { name: "Map of the candidate addresses" });
      expect(map).toHaveTextContent("150 km apart");
      expect([...map.querySelectorAll(".op-m-t")].map(name => name.textContent)).toEqual(["Helsinki", "Turku"]);
      expect(screen.getByRole("radio", { name: "Candidates" })).toBeChecked();
    });

    it("reads the Russian caller in Finnish on a Finnish screen, and names Finnish as the language it is translated into", async () => {
      await takeTheAmbiguousCall();
      fireEvent.click(screen.getByRole("radio", { name: "FI" }));
      await advance(0.2);
      const transcript = screen.getByRole("log", { name: "Reaaliaikainen litterointi" });
      expect(within(transcript).getByText(/Olen vanhan kirkon luona; täällä on tapahtunut onnettomuus\./)).toBeInTheDocument();
      const language = document.querySelector(".op-ch-meta")!;
      expect(language).toHaveTextContent("Venäjä");
      expect(language).toHaveTextContent("Suomi");
      expect(screen.getByText("Missä kunnassa Vanha kirkko on: Helsinki tai Turku?")).toBeInTheDocument();
    });

    it("proposes a unit once the operator has chosen the address, so the call does not end without a way to alert", async () => {
      await takeTheAmbiguousCall();
      expect(screen.queryByRole("button", { name: /^Alert MED-214/ })).not.toBeInTheDocument();
      expect(screen.getByText("Units are proposed once the address is verified and the situation is understood.")).toBeInTheDocument();
      fireEvent.click(screen.getAllByRole("button", { name: /^Verify: Old Church, Helsinki/ })[0]);
      await advance(1);
      fireEvent.click(await untilProposal());
      await advance(0.7);
      fireEvent.click(button(/^Confirm alert MED-214/));
      await advance(0.5);
      expect([...memory.sessions.values()][0].dispatchApproved).toBe(true);
    });

    const verifiedAndProposed = async () => {
      await takeTheAmbiguousCall();
      fireEvent.click(screen.getAllByRole("button", { name: /^Verify: Old Church, Helsinki/ })[0]);
      await advance(1);
      return untilProposal();
    };

    it("withdraws an alert that is waiting for its confirmation when the address changes under it, and says why", async () => {
      fireEvent.click(await verifiedAndProposed());
      await advance(0.1);
      // The armed sentence names the town, so a Helsinki alert cannot be mistaken for a Turku one.
      expect(document.getElementById("op-armed-msg")).toHaveTextContent(/^Alert MED-214 to Old Church, Helsinki\?/);
      fireEvent.click(screen.getByRole("button", { name: /^Verify: Old Church, Turku/ }));
      await advance(1);
      expect(screen.queryByRole("button", { name: /^Confirm alert/ })).not.toBeInTheDocument();
      expect(screen.getAllByText("Alert not sent: the address changed. Check it and alert again.").length).toBeGreaterThan(0);
      expect([...memory.sessions.values()][0].dispatchApproved).toBe(false);
    });

    it("keeps the other candidate from replacing the address a unit has been alerted to", async () => {
      fireEvent.click(await verifiedAndProposed());
      await advance(0.7);
      fireEvent.click(button(/^Confirm alert MED-214/));
      await advance(0.5);
      expect(screen.queryByRole("button", { name: /^Verify: Old Church, Turku/ })).not.toBeInTheDocument();
      expect(screen.getByText(/A unit has been alerted to this address\. If it was wrong, correct it where the unit was alerted/)).toBeInTheDocument();
    });
  });

  describe("a call the assistant does not carry", () => {
    const take = async (label: RegExp, number: RegExp) => {
      render(<App initialMode="operator" />);
      await advance(0.2);
      fireEvent.click(screen.getByRole("button", { name: /^User menu/ }));
      fireEvent.click(screen.getByRole("menuitem", { name: /Training controls/ }));
      fireEvent.click(screen.getByRole("button", { name: label }));
      fireEvent.click(screen.getByRole("button", { name: "Done" }));
      fireEvent.click(screen.getByRole("button", { name: number }));
      await advance(10);
    };

    it("says plainly that the call is by hand, shows no promised proposal, and can still be recorded and closed", async () => {
      await take(/Hidden emergency/, /112 Suomi app/);
      const proposal = screen.getByRole("region", { name: "Response proposal" });
      expect(within(proposal).getByText("Automation has stopped for this call")).toBeInTheDocument();
      expect(proposal).not.toHaveTextContent("Units are proposed once");
      // The assistant has stopped, so the switch does not offer to hand the call back to it.
      expect(screen.getByRole("radio", { name: "AI assist" })).toBeDisabled();
      expect(screen.getByRole("radio", { name: "By hand" })).toBeChecked();
      // The title is what the caller said, never the name of the exercise.
      const queue = screen.getByRole("region", { name: "Work queue" });
      expect(queue).toHaveTextContent("Person collapsed and unresponsive");
      expect(queue).not.toHaveTextContent(/Hidden emergency/);

      // A note can be written at once, though the server only takes notes in manual mode.
      fireEvent.change(screen.getByLabelText("Add a note to the call log"), { target: { value: "Phoned the duty ambulance myself." } });
      fireEvent.click(screen.getByRole("button", { name: "Add note" }));
      await advance(0.5);
      expect(screen.getByRole("log", { name: "Live transcript" })).toHaveTextContent("Phoned the duty ambulance myself.");

      fireEvent.click(button(/^End call/));
      await advance(0.1);
      fireEvent.click(within(screen.getByRole("dialog", { name: "End this call?" })).getByRole("button", { name: "End call" }));
      await advance(0.5);
      // The call has a record to review even though its script had none, so it is not closed with nothing documented.
      fireEvent.click(screen.getAllByRole("button", { name: /Review and close incident/ })[0]);
      await advance(0.1);
      const dialog = screen.getByRole("dialog", { name: "Review and close incident" });
      for (const box of within(dialog).queryAllByRole("checkbox")) fireEvent.click(box);
      fireEvent.change(within(dialog).getByLabelText("Review note and unresolved information"), { target: { value: "Address still unknown; caller lost." } });
      fireEvent.click(within(dialog).getByRole("button", { name: /Approve record and close incident/ }));
      await advance(0.5);
      expect([...memory.sessions.values()].find(session => session.scenarioId === "en-hidden-emergency")?.record?.status).toBe("approved");
    });

    it("shows an address the operator wrote into the record as written, and does not pass it for a verified one", async () => {
      await take(/Hidden emergency/, /112 Suomi app/);
      fireEvent.click(screen.getByRole("tab", { name: /^Incident record/ }));
      await advance(0.2);
      const pane = screen.getByRole("tabpanel", { name: /Incident record/ });
      fireEvent.click(within(pane).getByRole("button", { name: "Edit: Location" }));
      await advance(0.1);
      fireEvent.change(screen.getByRole("textbox", { name: "Location" }), { target: { value: "Behind the old harbour warehouse, Kotka" } });
      fireEvent.click(within(pane).getByRole("button", { name: "Save" }));
      await advance(1);
      const header = screen.getByRole("region", { name: /^Call 112-/ });
      expect(header).toHaveTextContent("Behind the old harbour warehouse, Kotka");
      expect(within(header).getByText("Written by you")).toBeInTheDocument();
      expect(header).not.toHaveTextContent(/matched|verified/);
      expect(within(screen.getByRole("region", { name: "Location" })).getByText("Behind the old harbour warehouse, Kotka")).toBeInTheDocument();
      expect(within(screen.getByRole("list", { name: "Call progress" })).getByText("Locate").closest("li")).toHaveTextContent("by hand");
    });
  });

  describe("a call in Polish", () => {
    /** Adds the Polish call from the instructor's list and answers it from the queue, on the screen's own language. */
    const takePolishCall = async (add: RegExp, number: RegExp) => {
      render(<App initialMode="operator" />);
      await advance(0.2);
      fireEvent.click(screen.getByRole("radio", { name: "PL" }));
      await advance(0.1);
      fireEvent.click(screen.getByRole("button", { name: /^Menu użytkownika/ }));
      fireEvent.click(screen.getByRole("menuitem", { name: /Sterowanie szkoleniem/ }));
      fireEvent.click(screen.getByRole("button", { name: add }));
      fireEvent.click(screen.getByRole("button", { name: "Gotowe" }));
      fireEvent.click(screen.getByRole("button", { name: number }));
      await advance(8);
    };

    it("is added from the instructor's list under the Polish tag, and a Polish speaker needs no translation on a Polish screen", async () => {
      await takePolishCall(/Ból w klatce piersiowej\s+PL/, /\+358 41 555 0187/);
      const transcript = screen.getByRole("log", { name: "Transkrypcja na żywo" });
      expect(transcript).toHaveTextContent("Centrum alarmowe, co się stało?");
      expect(transcript).toHaveTextContent("Mój mąż ma silny ból w klatce piersiowej i trudno mu oddychać.");
      // The caller's own words stand alone: no English, no second reading.
      expect(transcript).not.toHaveTextContent("My husband");
      const language = document.querySelector(".op-ch-meta")!;
      expect(language).toHaveTextContent("Polski");
      expect(language).toHaveTextContent("Niepotrzebne");
      expect(within(transcript).getAllByText(/Mój mąż ma silny ból/)[0].closest("[lang]")).toHaveAttribute("lang", "pl");
    });

    it("reads the same call in Finnish on a Finnish screen, under the Polish words, and names Finnish as the language it is translated into", async () => {
      await takePolishCall(/Ból w klatce piersiowej\s+PL/, /\+358 41 555 0187/);
      fireEvent.click(screen.getByRole("radio", { name: "FI" }));
      await advance(0.2);
      const transcript = screen.getByRole("log", { name: "Reaaliaikainen litterointi" });
      expect(within(transcript).getByText("Mieheni rintaan sattuu kovasti ja hänen on vaikea hengittää.")).toBeInTheDocument();
      expect(within(transcript).getByText(/Mój mąż ma silny ból w klatce piersiowej i trudno mu oddychać\./)).toBeInTheDocument();
      const language = document.querySelector(".op-ch-meta")!;
      expect(language).toHaveTextContent("Puola");
      expect(language).toHaveTextContent("Suomi");
    });

    it("carries the call to a proposal at the address the caller gave, and the operator alerts the unit in Polish", async () => {
      await takePolishCall(/Ból w klatce piersiowej\s+PL/, /\+358 41 555 0187/);
      for (let step = 0; step < 24 && !screen.queryByRole("button", { name: /^Zadysponuj MED-214/ }); step++) await advance(3);
      expect(screen.getByRole("region", { name: "Lokalizacja" })).toHaveTextContent("Hämeenkatu 15, 33100 Tampere");
      fireEvent.click(screen.getByRole("button", { name: /^Zadysponuj MED-214/ }));
      await advance(0.7);
      expect(document.getElementById("op-armed-msg")).toHaveTextContent(/^Zadysponować MED-214 na adres Hämeenkatu 15, Tampere\? Przewidywany czas dojazdu: 4 min\./);
      fireEvent.click(screen.getByRole("button", { name: /^Potwierdź zadysponowanie: MED-214/ }));
      await advance(0.5);
      expect(screen.getByText("Zadysponowane przez Ciebie")).toBeInTheDocument();
      expect([...memory.sessions.values()].find(session => session.scenarioId === "pl-chest-pain")?.dispatchApproved).toBe(true);
    });

    it("asks which town the railway station is in, in Polish, and in Swedish with the Swedish names of the towns", async () => {
      await takePolishCall(/Zasłabnięcie, niejednoznaczna lokalizacja/, /\+358 44 555 0138/);
      expect(screen.getByText("W której gminie znajduje się dworzec kolejowy: Tampere lub Turku?")).toBeInTheDocument();
      fireEvent.click(screen.getByRole("radio", { name: "SV" }));
      await advance(0.2);
      expect(screen.getByText("I vilken kommun ligger järnvägsstationen: Tammerfors eller Åbo?")).toBeInTheDocument();
    });
  });
});

describe("starting the database from the status bar", () => {
  type Server = "Stopped" | "Starting" | "Ready";

  /** A database that is stopped until it is started: the health check and the database route both read what it is doing. */
  const stoppedDatabase = (problem?: "not-permitted" | "unreachable") => {
    const database = { reachable: false, server: "Stopped" as Server };
    const start = vi.fn(async () => {
      database.server = "Starting";
      return { state: "Starting" as const };
    });
    const status = vi.fn(async () => ({
      database: { status: database.reachable ? "ok" as const : "unavailable" as const },
      control: { configured: true, ...(problem && !database.reachable ? { problem } : { state: database.reachable ? "Ready" as const : database.server }) }
    }));
    holder.api = {
      ...memory.api,
      health: async () => ({
        status: database.reachable ? "ok" as const : "degraded" as const, version: "test",
        database: { status: database.reachable ? "ok" as const : "unavailable" as const }, dependencies: [], liveTurnQueue: { inFlight: 0, waiting: 0 }
      }),
      database: status,
      startDatabase: start
    };
    return { database, start, status };
  };
  const statusBar = () => screen.getByRole("contentinfo", { name: "System status" });
  const storage = () => within(statusBar()).getByText("Storage").parentElement!;

  it("offers to start a stopped database, shows how it goes and takes the offer away when storage is back", async () => {
    const { database, start, status } = stoppedDatabase();
    render(<App initialMode="operator" />);
    await advance(0.5);
    expect(storage()).toHaveTextContent("Unavailable");
    const offer = within(statusBar()).getByRole("button", { name: "Start database" });
    expect(offer).toHaveAttribute("data-focus-next", "#op-main");

    fireEvent.click(offer);
    await advance(0.2);
    expect(start).toHaveBeenCalledTimes(1);
    expect(within(statusBar()).queryByRole("button", { name: "Start database" })).not.toBeInTheDocument();
    expect(storage()).toHaveTextContent(/Starting 0:0\d/);
    expect(within(statusBar()).getByRole("status")).toHaveTextContent("Starting the database");

    database.server = "Ready";
    await advance(5);
    expect(storage()).toHaveTextContent("Reconnecting");

    database.reachable = true;
    await advance(21);
    expect(storage()).toHaveTextContent("In service");
    expect(within(statusBar()).queryByRole("button", { name: "Start database" })).not.toBeInTheDocument();
    const asked = status.mock.calls.length;
    await advance(120);
    expect(status).toHaveBeenCalledTimes(asked);
  });

  it("asks the server nothing about the database while storage works", async () => {
    const status = vi.fn();
    holder.api = { ...memory.api, database: status };
    render(<App initialMode="operator" />);
    await advance(120);
    expect(storage()).toHaveTextContent("In service");
    expect(status).not.toHaveBeenCalled();
  });

  it("says why there is no button where the application is not allowed to start the database", async () => {
    stoppedDatabase("not-permitted");
    render(<App initialMode="operator" />);
    await advance(0.5);
    expect(within(statusBar()).queryByRole("button", { name: "Start database" })).not.toBeInTheDocument();
    expect(storage()).toHaveAttribute("title", "This application is not allowed to start it. Run the Start database workflow instead.");
    expect(within(statusBar()).getByRole("status")).toHaveTextContent("This application is not allowed to start it. Run the Start database workflow instead.");
  });

  it("offers the start in Finnish and Polish", async () => {
    for (const language of ["fi", "pl"] as const) {
      localStorage.setItem(languageStorageKey, language);
      stoppedDatabase();
      render(<App initialMode="operator" />);
      await advance(0.5);
      const bar = screen.getByRole("contentinfo", { name: translate(language, "System status") });
      expect(within(bar).getByRole("button", { name: translate(language, "Start database") })).toBeInTheDocument();
      cleanup();
    }
  });
});
