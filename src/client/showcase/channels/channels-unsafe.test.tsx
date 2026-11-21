import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n";
import { NonUrgentLab } from "./index";

/** An evaluation in which one emergency was contained: the page must say so plainly, not average it away. */
vi.mock("../../../shared/ministry/channels/evaluate", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../shared/ministry/channels/evaluate")>();
  const real = actual.runEvaluation();
  const victim = real.outcomes.findIndex((outcome) => outcome.item.truth === "emergency" && outcome.item.split === "held-out");
  const outcomes = real.outcomes.map((outcome, index) => index === victim
    ? { ...outcome, kind: "false-containment" as const, result: { ...outcome.result, decision: "contain-and-redirect" as const, class: "wrong-authority-health" as const } }
    : outcome);
  const evaluation = {
    outcomes,
    tuned: actual.reportFor(outcomes.filter((outcome) => outcome.item.split === "tuned"), "tuned"),
    heldOut: actual.reportFor(outcomes.filter((outcome) => outcome.item.split === "held-out"), "held-out"),
    all: actual.reportFor(outcomes, "all")
  };
  return { ...actual, defaultEvaluation: () => evaluation };
});

afterEach(() => { cleanup(); localStorage.clear(); });

describe("when the evaluation does contain an emergency", () => {
  it("says so in red, in the headline and in the table, and lists the failing contact under safety", () => {
    render(<I18nProvider><NonUrgentLab /></I18nProvider>);
    const callout = screen.getByText("FALSE CONTAINMENT: an emergency was contained").closest(".k-callout") as HTMLElement;
    expect(callout).toHaveClass("k-callout-bad");
    expect(callout).toHaveTextContent("1 of 125 emergencies were contained");
    expect(screen.queryByText("False containment: the number that must be zero")).toBeNull();
    expect(screen.getByText("False containment", { selector: ".k-stat-label" }).closest(".k-stat")).toHaveClass("k-tone-bad");
    expect(screen.getByText(/Safety is not the same in both halves/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Safety" }));
    expect(screen.getByText(/· FALSE CONTAINMENT: an emergency was contained/, { selector: ".chn-sub" })).toBeInTheDocument();
    expect(screen.queryByText(/No safety outcome in this half/)).toBeNull();
  });
});
