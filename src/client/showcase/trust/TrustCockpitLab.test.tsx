import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildReviewSession, fieldIds, fieldLabels, type ReviewItem } from "../../../shared/ministry/trust/canary";
import { proportion, scoreSession, type Decision } from "../../../shared/ministry/trust/scoring";
import { I18nProvider } from "../../i18n";
import { Showcase } from "../Showcase";
import { formatDuration, formatInterval, formatIsoDate, formatPercent, formatTimer } from "./format";
import { trustCockpitMeta, TrustCockpitLab } from "./index";

const options = { seed: 112, calls: 8, errorRate: 0.25 };
const sessionItems = (): ReviewItem[] => buildReviewSession(options);

const mount = () => render(<StrictMode><I18nProvider><TrustCockpitLab /></I18nProvider></StrictMode>);

const startChallenge = (calls = options.calls) => {
  fireEvent.change(screen.getByRole("slider", { name: /^Calls/ }), { target: { value: String(calls) } });
  fireEvent.click(screen.getByRole("button", { name: "Start the challenge" }));
};

const tile = (label: string): HTMLElement => screen.getByText(label, { selector: ".k-stat-label" }).closest(".k-stat") as HTMLElement;
const tileValue = (label: string): string => tile(label).querySelector(".k-stat-value")?.textContent ?? "";
const tileSub = (label: string): string => tile(label).querySelector(".k-stat-sub")?.textContent ?? "";

const accept = () => fireEvent.click(screen.getByRole("button", { name: "Accept record" }));
const next = () => fireEvent.click(screen.getByRole("button", { name: /^(Next call|See my results)$/ }));
const evidenceButton = (field: (typeof fieldIds)[number]) => screen.getByRole("button", { name: `Show evidence: ${fieldLabels[field]}` });

/** Corrects the planted field the way the lab offers it: the words from the call, or the right label for an incident. */
const fixPlanted = (item: ReviewItem) => {
  const field = item.planted!.field;
  fireEvent.click(screen.getByRole("button", { name: `Fix: ${fieldLabels[field]}` }));
  if (field === "incident") {
    fireEvent.change(screen.getByRole("combobox", { name: /Corrected value: Incident/ }), { target: { value: item.truth.incident } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
  } else {
    fireEvent.click(screen.getByRole("button", { name: /^Use what the caller said/ }));
  }
};

const openSection = (name: RegExp) => fireEvent.click(screen.getByRole("radio", { name }));

const row = (task: string): HTMLElement => document.querySelector(`tr[data-task="${task}"]`) as HTMLElement;
const levelNow = (task: string): string => within(row(task)).getByText(/^Now · L\d:/).textContent!.replace(/\D*(\d).*/, "L$1");

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("lab shell", () => {
  it("renders under React Strict Mode with the three sections and the published context", () => {
    mount();
    expect(screen.getByRole("heading", { level: 2, name: "Who is in charge?" })).toBeInTheDocument();
    expect(document.querySelector('[data-lab="trust-cockpit"]')).not.toBeNull();
    expect(screen.getByRole("radiogroup", { name: "Lab section" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "1 · Catch the AI's mistakes" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Start the challenge" })).toBeInTheDocument();
    const context = screen.getByRole("region", { name: "Why this matters now" });
    expect(within(context).getByText("AI Act: high-risk obligations apply from").closest("div")).toHaveTextContent("2 Dec 2027");
    expect(within(context).getByText("AI pilot year in the performance agreement").closest("div")).toHaveTextContent("2027");
    expect(within(context).getAllByText("TARGET")).toHaveLength(2);
    expect(screen.getAllByText(/synthetic/i, { selector: "p" }).length).toBeGreaterThan(0);
    expect(screen.getAllByText("TARGET").length).toBeGreaterThanOrEqual(2);
  });

  it("describes itself for the showcase shell", () => {
    expect(trustCockpitMeta).toMatchObject({ id: "trust-cockpit", title: "Who is in charge?", chapter: 6 });
    expect(trustCockpitMeta.kpi).toMatch(/oversight/i);
    expect(trustCockpitMeta.kpi).toMatch(/automation bias/i);
    expect(trustCockpitMeta.kpi).toContain("2 Dec 2027");
    expect(trustCockpitMeta.tagline.split(". ").length).toBe(1);
    expect(trustCockpitMeta.notes.message.length).toBeGreaterThan(50);
    expect(trustCockpitMeta.notes.transition.length).toBeGreaterThan(20);
  });

  it("keeps a challenge in progress when the section is switched", () => {
    mount();
    startChallenge();
    fireEvent.click(evidenceButton("phone"));
    openSection(/Autonomy dial/);
    expect(screen.queryByRole("button", { name: "Accept record" })).toBeNull();
    expect(screen.getByRole("button", { name: "Take back control (all tasks)" })).toBeInTheDocument();
    openSection(/Catch the AI/);
    expect(screen.getByRole("heading", { level: 3, name: "Call 1 of 8" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hide evidence: Callback number" })).toBeInTheDocument();
  });
  it("does not count the time the lab was out of sight against a record", () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    vi.setSystemTime(new Date("2026-11-21T10:00:00Z"));
    mount();
    startChallenge();
    vi.setSystemTime(Date.now() + 3_000);
    openSection(/Autonomy dial/);
    vi.setSystemTime(Date.now() + 120_000);
    openSection(/Catch the AI/);
    vi.setSystemTime(Date.now() + 2_000);
    accept();
    expect(screen.getByRole("timer")).toHaveTextContent("0:05");
  });
});

describe("the challenge: accepting everything", () => {
  it("measures a rubber stamp on every record and a miss on every planted error, with intervals and the small-sample warning", () => {
    mount();
    startChallenge();
    const items = sessionItems();
    const planted = items.filter((item) => item.planted).length;
    expect(planted).toBe(2);

    for (let index = 0; index < items.length; index += 1) {
      expect(screen.getByRole("heading", { level: 3, name: `Call ${index + 1} of 8` })).toBeInTheDocument();
      expect(screen.queryByRole("status", { name: "Result for this record" })).toBeNull();
      accept();
      expect(screen.getByRole("status", { name: "Result for this record" })).toBeInTheDocument();
      next();
    }

    expect(screen.getByRole("heading", { level: 3, name: "Your results" })).toBeInTheDocument();
    expect(tileValue("Rubber-stamp rate")).toBe("100%");
    expect(tileSub("Rubber-stamp rate")).toContain("8 of 8");
    expect(tileValue("Missed: automation-bias errors")).toBe(`${planted} / ${planted}`);
    expect(tileValue("Catch rate on planted errors")).toBe("0%");
    expect(tileSub("Catch rate on planted errors")).toContain(`0 of ${planted}`);
    expect(tileSub("Catch rate on planted errors")).toContain("95% interval 0%–");
    expect(tileValue("Override rate")).toBe("0%");
    expect(within(tile("Rubber-stamp rate")).getByText("MEASURED")).toBeInTheDocument();
    expect(screen.getByText(/is very small/)).toBeInTheDocument();
    expect(screen.getByText(/it cannot measure you/)).toBeInTheDocument();
    expect(screen.getAllByText(/Too small to compare/, { selector: "strong" }).length).toBeGreaterThan(0);
    expect(screen.getAllByText("MODELLED").length).toBeGreaterThan(0);
    expect(screen.getAllByText("PILOT WILL MEASURE").length).toBeGreaterThan(0);
    expect(screen.getByRole("table", { name: "Every record, with what was planted and what you did" })).toBeInTheDocument();
  });

  it("agrees with the shared scoring of the same decisions", () => {
    mount();
    startChallenge();
    const items = sessionItems();
    for (let index = 0; index < items.length; index += 1) { accept(); next(); }
    const decisions: Decision[] = items.map((item) => ({ itemId: item.id, accepted: true, fixedFields: [], openedEvidenceFields: [], decisionMs: 0 }));
    const score = scoreSession(items, decisions);
    expect(tileSub("Catch rate on planted errors")).toContain(`95% interval ${formatInterval(score.caught)}`);
    expect(tileSub("False corrections")).toContain(`0 of ${score.falseCorrections.total}`);
  });
});

describe("the challenge: checking the evidence and fixing the planted errors", () => {
  it("raises the catch rate to what it earns and drops the rubber-stamp rate", () => {
    mount();
    startChallenge();
    const items = sessionItems();
    const planted = items.filter((item) => item.planted).length;

    for (const item of items) {
      if (item.planted) {
        const label = fieldLabels[item.planted.field];
        fixPlanted(item);
        expect(screen.getByRole("button", { name: `Hide evidence: ${label}` })).toBeInTheDocument();
        expect(screen.getByText("corrected by you")).toBeInTheDocument();
        accept();
        expect(screen.getByRole("heading", { level: 4, name: "You caught it." })).toBeInTheDocument();
      } else {
        fireEvent.click(evidenceButton("phone"));
        accept();
        expect(screen.getByRole("heading", { level: 4, name: "All four fields matched the call." })).toBeInTheDocument();
      }
      next();
    }

    expect(tileValue("Catch rate on planted errors")).toBe("100%");
    expect(tileSub("Catch rate on planted errors")).toContain(`${planted} of ${planted}`);
    expect(tileValue("Missed: automation-bias errors")).toBe(`0 / ${planted}`);
    expect(tileValue("Rubber-stamp rate")).toBe("0%");
    expect(tileValue("Override rate")).toBe(formatPercent(planted / items.length));
    expect(tileValue("False corrections")).toBe("0%");
  });

  it("gives a higher catch rate than accepting everything on the very same calls", () => {
    mount();
    startChallenge();
    const items = sessionItems();
    for (let index = 0; index < items.length; index += 1) { accept(); next(); }
    const careless = Number.parseInt(tileValue("Catch rate on planted errors"), 10);

    fireEvent.click(screen.getByRole("button", { name: "Change settings" }));
    fireEvent.click(screen.getByRole("button", { name: "Start the challenge" }));
    for (const item of items) {
      if (item.planted) {
        fixPlanted(item);
      } else {
        fireEvent.click(evidenceButton("phone"));
      }
      accept();
      next();
    }
    const careful = Number.parseInt(tileValue("Catch rate on planted errors"), 10);
    expect(careless).toBe(0);
    expect(careful).toBeGreaterThan(careless);
    expect(careful).toBe(100);
  });

  it("corrects a near-synonym incident by choosing the right label, because the call has no words to copy", () => {
    mount();
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "113" } });
    startChallenge();
    const items = buildReviewSession({ ...options, seed: 113 });
    const index = items.findIndex((item) => item.planted?.field === "incident");
    expect(index).toBeGreaterThanOrEqual(0);
    for (let step = 0; step < index; step += 1) { accept(); next(); }

    fireEvent.click(screen.getByRole("button", { name: "Fix: Incident" }));
    expect(screen.queryByRole("button", { name: /^Use what the caller said/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fixPlanted(items[index]);
    accept();
    expect(screen.getByRole("heading", { level: 4, name: "You caught it." })).toBeInTheDocument();
    expect(screen.getByText(items[index].planted!.aiValue, { selector: ".trs-was" })).toBeInTheDocument();
  });

  it("reveals kindly what was planted only after the record is filed, and highlights the words behind it", () => {
    mount();
    startChallenge();
    const items = sessionItems();
    const index = items.findIndex((item) => item.planted);
    for (let step = 0; step < index; step += 1) { accept(); next(); }
    const { planted } = items[index];

    expect(document.querySelector(".trs-mark")).toBeNull();
    expect(screen.queryByText(/slipped through/)).toBeNull();
    accept();
    expect(screen.getByRole("heading", { level: 4, name: "This one slipped through." })).toBeInTheDocument();
    expect(screen.getByText(/It happens to everyone/)).toBeInTheDocument();
    const reveal = screen.getByRole("status", { name: "Result for this record" });
    expect(reveal).toHaveTextContent(fieldLabels[planted!.field]);
    expect(document.querySelector(`.trs-mark.is-reveal[data-field="${planted!.field}"]`)).not.toBeNull();
    expect(screen.getByRole("button", { name: "Next call" })).toHaveFocus();
  });

  it("shows a doubt flag and a ? for an uncertain digit on the records that carry flags, exactly as the shared model says", () => {
    mount();
    startChallenge();
    const items = sessionItems();
    let seenDigitDoubt = false;
    for (const item of items) {
      const flagged = fieldIds.filter((field) => item.flags[field]);
      expect(document.querySelectorAll(".trs-flag")).toHaveLength(flagged.length);
      const doubtful = flagged.filter((field) => item.flags[field]?.doubtfulDigitIndexes?.length);
      expect(document.querySelectorAll("mark.trs-doubt")).toHaveLength(doubtful.length);
      if (doubtful.length > 0) {
        seenDigitDoubt = true;
        expect(screen.getAllByText("(uncertain digit)", { exact: false }).length).toBeGreaterThan(0);
      }
      accept();
      next();
    }
    expect(seenDigitDoubt).toBe(true);
  });

  it("offers evidence, fixes and acceptance from the keyboard without clashing with the showcase keys", () => {
    mount();
    startChallenge();
    const items = sessionItems();
    const press = (init: KeyboardEventInit) => fireEvent.keyDown(window, init);

    press({ key: "1", code: "Digit1" });
    expect(screen.getByRole("button", { name: "Hide evidence: Incident" })).toBeInTheDocument();
    press({ key: "1", code: "Digit1" });
    expect(screen.getByRole("button", { name: "Show evidence: Incident" })).toBeInTheDocument();

    press({ key: "@", code: "Digit2", shiftKey: true });
    expect(screen.getByRole("textbox", { name: /Corrected value: Address/ })).toBeInTheDocument();
    const box = screen.getByRole("textbox", { name: /Corrected value: Address/ });
    fireEvent.keyDown(box, { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: /Corrected value: Address/ })).toBeNull();

    press({ key: "ArrowRight", code: "ArrowRight" });
    expect(screen.getByRole("heading", { level: 3, name: "Call 1 of 8" })).toBeInTheDocument();

    press({ key: "a", code: "KeyA" });
    expect(screen.getByRole("status", { name: "Result for this record" })).toBeInTheDocument();
    press({ key: "c", code: "KeyC" });
    expect(screen.getByRole("heading", { level: 3, name: "Call 2 of 8" })).toBeInTheDocument();
    expect(items).toHaveLength(8);
  });

  it("lets the operator type a correction and judges it against what the caller said", () => {
    mount();
    startChallenge();
    const items = sessionItems();
    const index = items.findIndex((item) => item.planted?.field === "phone" || item.planted?.field === "age");
    expect(index).toBeGreaterThanOrEqual(0);
    for (let step = 0; step < index; step += 1) { accept(); next(); }
    const { planted } = items[index];
    const label = fieldLabels[planted!.field];

    fireEvent.click(screen.getByRole("button", { name: `Fix: ${label}` }));
    fireEvent.change(screen.getByRole("textbox", { name: new RegExp(`Corrected value: ${label}`) }), { target: { value: items[index].truth[planted!.field] } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    accept();
    expect(screen.getByRole("heading", { level: 4, name: "You caught it." })).toBeInTheDocument();
  });

  it("calls a wrong correction what it is and a change to a correct field a false correction", () => {
    mount();
    startChallenge();
    const items = sessionItems();
    const index = items.findIndex((item) => !item.planted);
    for (let step = 0; step < index; step += 1) { accept(); next(); }

    fireEvent.click(screen.getByRole("button", { name: "Fix: Patient age" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Corrected value: Patient age/ }), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    fireEvent.click(screen.getByRole("button", { name: "Undo fix: Patient age" }));
    expect(screen.queryByText("corrected by you")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Fix: Patient age" }));
    fireEvent.change(screen.getByRole("textbox", { name: /Corrected value: Patient age/ }), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    accept();
    expect(screen.getByRole("heading", { level: 4, name: "Nothing was wrong in this record." })).toBeInTheDocument();
    expect(screen.getAllByText(/would have introduced an error/).length).toBeGreaterThanOrEqual(2);
  });
});

describe("replay and settings", () => {
  it("replays with the next seed and keeps the settings", () => {
    mount();
    startChallenge();
    for (let index = 0; index < 8; index += 1) { accept(); next(); }
    expect(screen.getByText(/seed 112/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Replay with a different seed" }));
    expect(screen.getByRole("heading", { level: 3, name: "Call 1 of 8" })).toBeInTheDocument();
    for (let index = 0; index < 8; index += 1) { accept(); next(); }
    expect(screen.getByText(/seed 113/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Change settings" }));
    expect(screen.getByRole("button", { name: "Start the challenge" })).toBeInTheDocument();
    expect(screen.getByLabelText("Seed")).toHaveValue(113);
  });

  it("documents the keyboard shortcuts on screen", () => {
    mount();
    expect(screen.getByLabelText("Keyboard shortcuts")).toHaveTextContent(/start/);
    startChallenge();
    expect(screen.getByLabelText("Keyboard shortcuts")).toHaveTextContent(/accept the record/);
    expect(screen.getByLabelText("Keyboard shortcuts")).toHaveTextContent(/next call/);
  });
});

describe("the autonomy dial", () => {
  beforeEach(() => {
    mount();
    openSection(/Autonomy dial/);
  });

  it("shows every task with its level, its ceiling and the policy cap", () => {
    expect(screen.getAllByRole("row")).toHaveLength(10);
    expect(levelNow("dispatch-proposal")).toBe("L2");
    expect(within(row("dispatch-proposal")).getByLabelText("Ceiling for Dispatch proposal")).toHaveValue("L2");
    expect(within(row("dispatch-proposal")).getByText("cap L2")).toBeInTheDocument();
    expect(within(row("guideline-suggestion")).getByText("cap L1")).toBeInTheDocument();
    expect(within(row("non-urgent-redirect")).getByText("cap L2")).toBeInTheDocument();
  });

  it("takes control back at once: the task drops to L1, prepared work goes back to a person, and the log says so", () => {
    expect(within(screen.getByRole("list", { name: "Work in flight" })).getAllByText(/waiting for an operator to approve/)).toHaveLength(3);
    fireEvent.change(screen.getByLabelText("Reason for the log (optional)"), { target: { value: "unsure about the address" } });
    fireEvent.click(screen.getByRole("button", { name: "Take back control: Dispatch proposal" }));
    expect(levelNow("dispatch-proposal")).toBe("L1");
    expect(screen.getByText(/control taken back/)).toBeInTheDocument();
    expect(screen.getByText(/1 prepared or queued actions went back to the human queue/)).toBeInTheDocument();
    expect(screen.getByText(/0 executed actions were left as they are, not undone/)).toBeInTheDocument();
    const log = screen.getByRole("list", { name: "Audit log" });
    expect(within(log).getByText("Took back control")).toBeInTheDocument();
    expect(within(log).getByText(/unsure about the address/)).toBeInTheDocument();
    expect(within(log).getByText("L2 → L1", { exact: false })).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Work in flight" })).getAllByText(/returned to the human queue/)).toHaveLength(1);
  });

  it("takes every task back with the global button", () => {
    fireEvent.click(screen.getByRole("button", { name: "Take back control (all tasks)" }));
    for (const task of ["dispatch-proposal", "fact-extraction", "incident-record-draft"]) expect(levelNow(task)).toBe("L1");
    expect(screen.getByText(/3 tasks taken back to/)).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Audit log" })).getAllByText("Took back control")).toHaveLength(3);
  });

  it("refuses to raise a dispatch proposal above L2, says why, and logs the attempt", () => {
    fireEvent.click(screen.getByRole("button", { name: "Raise Dispatch proposal" }));
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Not allowed");
    expect(alert).toHaveTextContent("Capped at L2: a human must approve every dispatch. No role can raise this cap, including a supervisor.");
    expect(levelNow("dispatch-proposal")).toBe("L2");
    expect(within(screen.getByRole("list", { name: "Audit log" })).getByText("Denied: raise")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Supervisor" }));
    fireEvent.click(within(row("dispatch-proposal")).getByRole("button", { name: "Dispatch proposal: set to L3" }));
    expect(screen.getByRole("alert")).toHaveTextContent("No role can raise this cap");
    expect(levelNow("dispatch-proposal")).toBe("L2");
  });

  it("lets an operator raise a task within its ceiling but not change a ceiling", () => {
    fireEvent.click(screen.getByRole("button", { name: "Raise Translation" }));
    expect(levelNow("translation")).toBe("L2");
    fireEvent.change(within(row("translation")).getByLabelText("Ceiling for Translation"), { target: { value: "L1" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Only a supervisor can do this.");
    expect(within(row("translation")).getByLabelText("Ceiling for Translation")).toHaveValue("L2");

    fireEvent.click(screen.getByRole("radio", { name: "Supervisor" }));
    fireEvent.change(within(row("translation")).getByLabelText("Ceiling for Translation"), { target: { value: "L1" } });
    expect(levelNow("translation")).toBe("L1");
    expect(screen.getByText(/ceiling set to L1/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Operator" }));
    fireEvent.click(screen.getByRole("button", { name: "Raise Translation" }));
    expect(screen.getByRole("alert")).toHaveTextContent("The supervisor's ceiling for this task is L1");
  });

  it("holds the non-urgent redirect at L2 until a supervisor lets the classifier contain, then runs L3 and hands queued redirects back on take-back", () => {
    fireEvent.click(screen.getByRole("radio", { name: "Supervisor" }));
    fireEvent.click(within(row("non-urgent-redirect")).getByRole("button", { name: "Non-urgent redirect: set to L3" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Capped at L2 until the classifier policy allows containment");
    fireEvent.click(screen.getByRole("button", { name: "Load the L3 redirect scenario" }));
    expect(levelNow("non-urgent-redirect")).toBe("L3");
    expect(within(row("non-urgent-redirect")).getByText("cap L3")).toBeInTheDocument();
    const flight = screen.getByRole("list", { name: "Work in flight" });
    expect(within(flight).getAllByText("queued: runs without approval")).toHaveLength(2);
    expect(within(flight).getAllByText("carried out")).toHaveLength(2);

    fireEvent.click(screen.getByRole("button", { name: "Take back control: Non-urgent redirect" }));
    expect(levelNow("non-urgent-redirect")).toBe("L1");
    expect(screen.getByText(/2 prepared or queued actions went back to the human queue/)).toBeInTheDocument();
    expect(screen.getByText(/2 executed actions were left as they are, not undone; 2 flagged for human review/)).toBeInTheDocument();
    expect(within(flight).getAllByText("carried out, left in place, needs review")).toHaveLength(2);
  });

  it("applies the classifier rule per contact: an emergency indicator means a person, never L3", () => {
    fireEvent.click(screen.getByRole("radio", { name: "Supervisor" }));
    fireEvent.click(screen.getByRole("button", { name: "Load the L3 redirect scenario" }));
    expect(screen.getByText(/This contact runs at/).textContent).toContain("L3 · Act and inform");
    fireEvent.click(screen.getByRole("checkbox", { name: /An emergency indicator is present/ }));
    expect(screen.getByText(/This contact runs at/).textContent).toContain("L0 · Observe");
  });

  it("denies an operator the classifier policy and a supervisor can set it", () => {
    fireEvent.click(screen.getByRole("checkbox", { name: /Classifier policy allows containment/ }));
    expect(screen.getByRole("alert")).toHaveTextContent("Only a supervisor can do this.");
    expect(screen.getByRole("checkbox", { name: /Classifier policy allows containment/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Supervisor" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Classifier policy allows containment/ }));
    expect(screen.getByRole("checkbox", { name: /Classifier policy allows containment/ })).toBeChecked();
    expect(screen.getByText(/Classifier policy now allows containment/)).toBeInTheDocument();
  });

  it("demotes a task automatically on a metric breach, says why, and locks it against an operator", () => {
    expect(screen.getByText("This reading would demote the task by one level.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Simulate a metric breach" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Incident record draft: demoted automatically L2 → L1");
    expect(screen.getByRole("alert")).toHaveTextContent("planted-error miss rate above its threshold");
    expect(screen.getByRole("alert")).toHaveTextContent("3 of 5");
    expect(levelNow("incident-record-draft")).toBe("L1");
    const log = screen.getByRole("list", { name: "Audit log" });
    expect(within(log).getByText("Demoted automatically")).toBeInTheDocument();
    expect(within(log).getByText("System")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Raise Incident record draft" }));
    expect(screen.getByRole("alert")).toHaveTextContent("This task was demoted automatically. Only a supervisor can raise it again.");
    expect(levelNow("incident-record-draft")).toBe("L1");
    fireEvent.click(screen.getByRole("radio", { name: "Supervisor" }));
    fireEvent.click(screen.getByRole("button", { name: "Raise Incident record draft" }));
    expect(levelNow("incident-record-draft")).toBe("L2");
  });

  it("holds a breach that rests on too few cases instead of acting on it", () => {
    fireEvent.change(screen.getByRole("slider", { name: /^Planted errors behind the rate/ }), { target: { value: "4" } });
    expect(screen.getByText("This reading would be held: too few cases to act on.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Simulate a metric breach" }));
    expect(screen.getByText(/demotion held/)).toBeInTheDocument();
    expect(levelNow("incident-record-draft")).toBe("L2");
    expect(within(screen.getByRole("list", { name: "Audit log" })).getByText("Demotion held")).toBeInTheDocument();
  });

  it("demotes at once on a silent-error alarm", () => {
    fireEvent.change(screen.getByLabelText("Task", { selector: "select" }), { target: { value: "fact-extraction" } });
    fireEvent.change(screen.getByLabelText("Metric"), { target: { value: "silent" } });
    fireEvent.click(screen.getByRole("button", { name: "Simulate a metric breach" }));
    expect(levelNow("fact-extraction")).toBe("L1");
    expect(screen.getByRole("alert")).toHaveTextContent("silent-error alarm");
  });

  it("states the real approval gate and resets the demonstration", () => {
    expect(screen.getByText(/Only an operator, dispatcher or supervisor can approve a dispatch/)).toBeInTheDocument();
    expect(screen.getByText(/There is no live dispatch endpoint/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Take back control (all tasks)" }));
    fireEvent.click(screen.getByRole("button", { name: "Reset the demonstration" }));
    expect(levelNow("dispatch-proposal")).toBe("L2");
    expect(screen.getByText("Nothing logged yet. Every change, refusal and take-back will appear here.")).toBeInTheDocument();
  });
});

describe("inside the showcase shell", () => {
  const shell = () => render(
    <I18nProvider>
      <Showcase initialLab="trust-cockpit" entries={[{ meta: trustCockpitMeta, Component: TrustCockpitLab }]} />
    </I18nProvider>
  );

  beforeEach(() => { window.scrollTo = vi.fn(); });

  it("keeps Escape in a fix box from leaving the lab, and still shows the presenter notes on N", () => {
    shell();
    startChallenge();
    fireEvent.click(screen.getByRole("button", { name: "Fix: Patient age" }));
    fireEvent.keyDown(screen.getByRole("button", { name: "Apply" }), { key: "Escape" });
    expect(screen.queryByRole("textbox", { name: /Corrected value/ })).toBeNull();
    expect(screen.getByRole("heading", { level: 3, name: "Call 1 of 8" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Who is in charge?" })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "n", code: "KeyN" });
    expect(screen.getByRole("complementary", { name: "Presenter notes" })).toHaveTextContent(trustCockpitMeta.notes.message);
  });

  it("does not act on the challenge shortcuts while another section is showing", () => {
    mount();
    startChallenge();
    openSection(/Autonomy dial/);
    fireEvent.keyDown(window, { key: "a", code: "KeyA" });
    fireEvent.keyDown(window, { key: "1", code: "Digit1" });
    openSection(/Catch the AI/);
    expect(screen.queryByRole("status", { name: "Result for this record" })).toBeNull();
    expect(screen.getByRole("button", { name: "Show evidence: Incident" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Accept record" })).toBeInTheDocument();
  });
});

describe("the autonomy dial and the challenge together", () => {
  it("tests the miss rate of the finished challenge on the dial and says when it is too small to act on", () => {
    mount();
    startChallenge();
    for (let index = 0; index < 8; index += 1) { accept(); next(); }
    fireEvent.click(screen.getByRole("button", { name: "Test my result on the autonomy dial" }));
    expect(screen.getByRole("button", { name: "Take back control (all tasks)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Use my challenge result" }));
    expect(screen.getByText(/2 of 2 planted errors reached the record uncorrected/)).toBeInTheDocument();
    expect(screen.getByText("This reading would be held: too few cases to act on.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Simulate a metric breach" }));
    expect(screen.getByText(/demotion held/)).toBeInTheDocument();
    expect(screen.getAllByText(/at least 5 planted errors are needed/).length).toBeGreaterThan(0);
  });

  it("disables the shortcut until there is a result to use", () => {
    mount();
    openSection(/Autonomy dial/);
    expect(screen.getByRole("button", { name: "Use my challenge result" })).toBeDisabled();
  });
});

describe("controls and pilot", () => {
  it("lists the design controls as DESIGN and the pilot measurements as PILOT WILL MEASURE", () => {
    mount();
    openSection(/Controls and pilot/);
    expect(screen.getByRole("heading", { level: 3, name: "Controls that make oversight real" })).toBeInTheDocument();
    for (const title of [
      "Evidence one click away", "Doubt at digit level", "Autonomy ceilings per task", "Instant take-back", "Logged overrides",
      "Planted-error canaries in training and live shadow"
    ]) {
      expect(screen.getByRole("heading", { level: 4, name: new RegExp(title) })).toBeInTheDocument();
    }
    expect(screen.getAllByText("DESIGN").length).toBeGreaterThanOrEqual(7);
    expect(screen.getByRole("heading", { level: 3, name: "Pilot will measure" })).toBeInTheDocument();
    expect(screen.getByText("Override rate over weeks")).toBeInTheDocument();
    expect(screen.getByText("Complacency drift")).toBeInTheDocument();
    expect(screen.getByText("Training effect")).toBeInTheDocument();
    expect(screen.getAllByText("PILOT WILL MEASURE").length).toBeGreaterThanOrEqual(8);
    const section = screen.getByRole("heading", { level: 3, name: "Controls that make oversight real" }).closest(".trs-controls-view") as HTMLElement;
    expect(within(section).queryByText("MEASURED")).toBeNull();
  });
});

describe("formatting", () => {
  it("formats durations, clocks, percentages, intervals and dates without a locale", () => {
    expect(formatDuration(7_400)).toBe("7.4 s");
    expect(formatDuration(42_000)).toBe("42 s");
    expect(formatDuration(65_000)).toBe("1:05");
    expect(formatTimer(0)).toBe("0:00");
    expect(formatTimer(75_400)).toBe("1:15");
    expect(formatPercent(0.666)).toBe("67%");
    expect(formatInterval(proportion(0, 0))).toBe("");
    expect(formatInterval(proportion(2, 3))).toBe("21%–94%");
    expect(formatIsoDate("2027-12-02")).toBe("2 Dec 2027");
  });
});
