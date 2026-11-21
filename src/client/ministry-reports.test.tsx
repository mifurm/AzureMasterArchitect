import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "./api";
import { I18nProvider } from "./i18n";
import { EvaluationDashboard, ExecutiveDashboard } from "./ministry-reports";
import { evaluationScenarios } from "../server/data/scenarios";
import { evaluateScenarios } from "../server/domain/evaluation";
import { buildExecutiveReport } from "../server/data/reporting";

const evaluation = evaluateScenarios(evaluationScenarios);
const executive = buildExecutiveReport(evaluation, new Date("2026-11-21T10:00:00Z"));

describe("evidence-based reports", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(api, "analytics").mockRejectedValue(new Error("offline"));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows the evaluation as a provenance ledger with pilot questions kept separate from results", () => {
    render(<I18nProvider><EvaluationDashboard report={evaluation} /></I18nProvider>);
    expect(screen.getByRole("heading", { name: "POC evaluation report" })).toBeInTheDocument();
    for (const title of [
      "Replayed through the real policy code",
      "Extraction and read-back benchmark",
      "Modelled from editable assumptions",
      "Published by the Finnish authorities",
      "What the pilot has to measure"
    ]) expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();

    const pilot = screen.getByRole("heading", { name: "What the pilot has to measure" }).closest("article") as HTMLElement;
    expect(within(pilot).getAllByText("Pilot will measure").length).toBe(evaluation.summary.pilotMeasurements);
    expect(within(pilot).getAllByText("PILOT WILL MEASURE").length).toBeGreaterThan(0);
    expect(screen.queryByText(/average vs\. baseline/i)).not.toBeInTheDocument();
  });

  it("marks Sámi as not offered instead of showing an invented accuracy", () => {
    render(<I18nProvider><EvaluationDashboard report={evaluation} /></I18nProvider>);
    const row = screen.getByRole("rowheader", { name: "Sámi" }).closest("tr") as HTMLElement;
    expect(within(row).getByText("not offered")).toBeInTheDocument();
    expect(within(row).getAllByText("—").length).toBeGreaterThanOrEqual(2);
  });

  it("opens the executive view with the modelled headline, its range and the published anchors", () => {
    render(<I18nProvider><ExecutiveDashboard report={executive} /></I18nProvider>);
    expect(screen.getByRole("heading", { name: "Operational value at a glance" })).toBeInTheDocument();
    const hero = screen.getByRole("region", { name: "Headline value" });
    expect(within(hero).getByRole("heading", { level: 2 })).toHaveTextContent(
      `${Math.round(executive.value.operatorHoursPerDay.p50).toLocaleString("en-GB")} operator hours a day`
    );
    expect(within(hero).getByText("MODELLED")).toBeInTheDocument();
    expect(within(hero).getAllByRole("img").length).toBe(3);

    const published = screen.getByRole("heading", { name: "Where 112 stands today" }).closest("section") as HTMLElement;
    expect(within(published).getAllByText("PUBLISHED").length).toBeGreaterThanOrEqual(executive.published.length);
    expect(within(published).getByText("5,330")).toBeInTheDocument();
    expect(within(published).getByText("6,100")).toBeInTheDocument();
  });

  it("lists what the pilot must measure and no fabricated hospital or centre tables", () => {
    render(<I18nProvider><ExecutiveDashboard report={executive} /></I18nProvider>);
    const pilot = screen.getByRole("heading", { name: "What the pilot has to measure" }).closest("section") as HTMLElement;
    expect(within(pilot).getAllByRole("listitem")).toHaveLength(executive.pilotWillMeasure.length);
    expect(screen.queryByText(/pre-alert/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Centre performance/i)).not.toBeInTheDocument();
  });
});
