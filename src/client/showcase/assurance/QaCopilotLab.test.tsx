import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { QA_DEFAULT_SEED, criticalCallIds, runQaStudy } from "../../../shared/ministry/assurance/qa";
import { I18nProvider } from "../../i18n";
import { QaCopilotLab } from "./QaCopilotLab";
import { segmentText, segmentTone } from "./qa-segments";

afterEach(() => { cleanup(); localStorage.clear(); });

const mount = () => render(<I18nProvider><QaCopilotLab /></I18nProvider>);
const tile = (container: HTMLElement, label: string): HTMLElement => {
  const found = Array.from(container.querySelectorAll<HTMLElement>(".k-stat")).find((element) => element.querySelector(".k-stat-label")?.textContent === label);
  if (!found) throw new Error(`No tile labelled ${label}`);
  return found;
};
const scores = (container: HTMLElement): number[] =>
  Array.from(container.querySelectorAll(".asu-calls tbody tr")).map((row) => Number(row.querySelector(".asu-score b")?.textContent));

describe("QA copilot lab", () => {
  const study = runQaStudy({ seed: QA_DEFAULT_SEED });
  const worstId = [...study.reviews].sort((left, right) => left.score - right.score || left.callId.localeCompare(right.callId))[0].callId;

  it("renders a meaningful state without interaction, with every number computed and tagged", () => {
    const { container } = mount();
    expect(container.firstElementChild).toHaveAttribute("data-lab", "qa-copilot");
    expect(screen.getByText(/Synthetic calls — measures the mechanism; Mittari 4 needs real outcome data from STM\/THL/)).toBeInTheDocument();

    expect(tile(container, "Copilot coverage")).toHaveTextContent("100%");
    expect(tile(container, "Copilot coverage")).toHaveTextContent("48 of 48 calls reviewed");
    expect(tile(container, "Manual sample coverage")).toHaveTextContent("1 of 48");
    expect(tile(container, "Mean call score")).toHaveTextContent(String(Math.round(study.score.mean)));
    expect(tile(container, "Risk-assessment relevance (osuvuus)")).toHaveTextContent(`${Math.round(study.triage.relevance.value * 100)}%`);
    expect(tile(container, "Agreement with a blinded reviewer (κ)")).toHaveTextContent((study.agreement.kappa ?? 0).toFixed(2));
    expect(tile(container, "Median alarm delay, EMS class A")).toHaveTextContent(`${Math.round(study.alarm.medianSeconds ?? 0)} s`);
    expect(tile(container, "Median alarm delay, EMS class A")).toHaveTextContent("TARGET");
    for (const element of container.querySelectorAll(".k-stat")) expect(element.querySelector(".k-badge"), element.textContent ?? "").not.toBeNull();

    expect(container.querySelectorAll(".asu-calls tbody tr")).toHaveLength(48);
    expect(screen.getByRole("heading", { level: 4, name: new RegExp(worstId) })).toBeInTheDocument();
    expect(container.querySelectorAll(".asu-transcript .asu-mark").length).toBeGreaterThan(0);
    expect(screen.getByRole("img", { name: /Strip chart of call scores by operator/ })).toBeInTheDocument();
    expect(container.querySelectorAll(".asu-heat .cell")).toHaveLength(16);
    expect(screen.getByText("Coaching suggestions from failed items")).toBeInTheDocument();
    expect(screen.getByText(/WRK-006/)).toBeInTheDocument();
    expect(container.querySelectorAll(".asu-coach").length).toBeGreaterThan(0);
  });

  it("sorts the calls by score and opens a call with its evidence highlighted", () => {
    const { container } = mount();
    const ascending = scores(container);
    expect(ascending).toEqual([...ascending].sort((left, right) => left - right));
    fireEvent.click(screen.getByRole("button", { name: /^Score/ }));
    const descending = scores(container);
    expect(descending).toEqual([...descending].sort((left, right) => right - left));
    expect(descending[0]).toBeGreaterThanOrEqual(ascending[ascending.length - 1] - 1);

    const failing = study.reviews.find((review) => review.failed.includes("R1") && review.callId !== worstId);
    if (!failing) throw new Error("expected a call that failed R1");
    fireEvent.click(screen.getByRole("button", { name: `Open call ${failing.callId}` }));
    expect(screen.getByRole("heading", { level: 4, name: new RegExp(failing.callId) })).toBeInTheDocument();

    const drill = container.querySelector(".asu-drill") as HTMLElement;
    const r1 = within(drill).getByRole("button", { name: /R1/ });
    expect(within(r1.closest("li") as HTMLElement).getByText("FAIL")).toBeInTheDocument();
    fireEvent.click(r1);
    expect(r1).toHaveAttribute("aria-pressed", "true");
    const marks = drill.querySelectorAll(".asu-transcript .asu-mark");
    expect(marks.length).toBeGreaterThan(0);
    for (const mark of marks) expect(mark.getAttribute("title")).toBe("R1");
    expect(drill.querySelector(".asu-transcript .asu-mark-gap")).not.toBeNull();
    fireEvent.click(r1);
    expect(r1).toHaveAttribute("aria-pressed", "false");
  });

  it("draws another synthetic month and recomputes every number from the new seed", () => {
    const { container } = mount();
    fireEvent.click(screen.getByRole("button", { name: "Draw another synthetic month" }));
    expect(screen.getByText("Seed 3")).toBeInTheDocument();
    const next = runQaStudy({ seed: QA_DEFAULT_SEED + 1 });
    expect(tile(container, "Risk-assessment relevance (osuvuus)")).toHaveTextContent(`${Math.round(next.triage.relevance.value * 100)}%`);
    expect(tile(container, "Mean call score")).toHaveTextContent(String(Math.round(next.score.mean)));
    expect(tile(container, "Copilot coverage")).toHaveTextContent("100%");
    const nextWorst = [...next.reviews].sort((left, right) => left.score - right.score || left.callId.localeCompare(right.callId))[0].callId;
    expect(screen.getByRole("heading", { level: 4, name: new RegExp(nextWorst) })).toBeInTheDocument();
  });

  it("lets the editable assumptions change the computed answers", () => {
    const { container } = mount();
    fireEvent.change(screen.getByLabelText(/Manual QA sample/), { target: { value: "10" } });
    expect(tile(container, "Manual sample coverage")).toHaveTextContent("5 of 48");
    expect(tile(container, "Manual sample coverage")).toHaveTextContent("10% sample");

    fireEvent.change(screen.getByLabelText(/Wording the copilot's lexicon cannot read/), { target: { value: "20" } });
    const noisy = runQaStudy({ seed: QA_DEFAULT_SEED, manualSampleRate: 0.1, lexiconGapRate: 0.2 });
    expect(screen.getByText(new RegExp(`agrees on ${(noisy.truth.observed * 100).toFixed(1)}%`))).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/Reviewer misses a true pass/), { target: { value: "30" } });
    const noisier = runQaStudy({ seed: QA_DEFAULT_SEED, manualSampleRate: 0.1, lexiconGapRate: 0.2, reviewerNoise: { missRate: 0.3, leniencyRate: 0.05 } });
    expect(tile(container, "Agreement with a blinded reviewer (κ)")).toHaveTextContent(`${Math.round(noisier.agreement.observed * 100)}% observed agreement`);
  });

  it("shows a triage grid whose cells add up to the EMS calls and a variance chart with every call", () => {
    const { container } = mount();
    const cells = Array.from(container.querySelectorAll(".asu-heat .cell")).map((cell) => Number(cell.textContent));
    expect(cells.reduce((total, value) => total + value, 0)).toBe(study.triage.total);
    expect(container.querySelectorAll(".asu-strip .dot")).toHaveLength(48);
    expect(container.querySelectorAll(".asu-strip .dot.critical")).toHaveLength(criticalCallIds(study.corpus.calls, study.reviews).size);
    expect(container.querySelectorAll(".asu-strip .mean")).toHaveLength(8);
    expect(screen.getByText("Assessed class ↓")).toBeInTheDocument();
  });

  it("expands the coaching list on request", () => {
    const { container } = mount();
    if (study.coaching.length <= 6) return;
    expect(container.querySelectorAll(".asu-coach")).toHaveLength(6);
    fireEvent.click(screen.getByRole("button", { name: new RegExp(`Show all ${study.coaching.length} suggestions`) }));
    expect(container.querySelectorAll(".asu-coach")).toHaveLength(study.coaching.length);
  });
});

describe("evidence segmentation", () => {
  it("splits at every boundary and lets a gap outweigh support", () => {
    const segments = segmentText("Mannerheimintie 20, Helsinki", [
      { start: 0, end: 18, item: "R1", tone: "support" },
      { start: 0, end: 18, item: "R7", tone: "gap" },
      { start: 20, end: 28, item: "R7", tone: "support" }
    ]);
    expect(segments.map((segment) => segment.text)).toEqual(["Mannerheimintie 20", ", ", "Helsinki"]);
    expect(segmentTone(segments[0])).toBe("gap");
    expect(segments[0].marks.map((mark) => mark.item)).toEqual(["R1", "R7"]);
    expect(segmentTone(segments[1])).toBeUndefined();
    expect(segmentTone(segments[2])).toBe("support");
  });

  it("clips spans to the text and keeps unmarked text whole", () => {
    expect(segmentText("abc", [{ start: -4, end: 99, item: "R1", tone: "support" }])).toEqual([{ text: "abc", marks: [{ item: "R1", tone: "support" }] }]);
    expect(segmentText("abc", [])).toEqual([{ text: "abc", marks: [] }]);
    expect(segmentText("abc", [{ start: 2, end: 2, item: "R1", tone: "gap" }])).toEqual([{ text: "abc", marks: [] }]);
  });
});
