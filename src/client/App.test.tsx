import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";

const scenarioResponse = [
  {
    id: "fi-chest-pain",
    title: "Finnish medical emergency — chest pain",
    shortTitle: "Chest pain",
    description: "Synthetic emergency.",
    kind: "emergency",
    language: "Finnish",
    tags: [],
    expectedOutcome: "Human approval.",
    risk: "critical",
    metrics: {},
    stepCount: 3
  }
];

const evaluationResponse = {
  generatedAt: new Date().toISOString(),
  version: "test",
  summary: {
    scenarios: 1,
    passed: 1,
    safetyPassRate: 100,
    averageHandlingImprovement: 20,
    averageReportingImprovement: 65,
    nonUrgentContainment: 50,
    auditCoverage: 100,
    humanApprovalEnforcement: 100,
    estimatedAnnualCapacityHours: 100
  },
  valueHypotheses: [],
  byLanguage: [],
  scenarios: [],
  controls: []
};

const executiveResponse = {
  generatedAt: new Date().toISOString(),
  period: "Last 30 days",
  dataMode: "synthetic",
  kpis: [],
  daily: Array.from({ length: 30 }, (_, index) => ({
    date: `2026-09-${String(index + 1).padStart(2, "0")}`,
    calls: 100,
    emergencyCalls: 80,
    nonUrgentCalls: 20,
    aiAssistedCalls: 70,
    averageHandlingSeconds: 260,
    baselineHandlingSeconds: 320,
    reportingSeconds: 50,
    withinResponseTargetPercent: 96,
    hospitalPreAlerts: 4,
    manualFallbacks: 1
  })),
  centres: [],
  pathways: [],
  languages: [],
  value: {
    operatorHoursReleased: 100,
    reportingHoursSaved: 100,
    estimatedAnnualCapacityEur: 1_000_000,
    costPerAssistedCallEur: 0.2,
    equivalentFteCapacity: 5
  },
  safety: {
    humanDispatchDecisions: 100,
    emergencyEscalationRecall: 100,
    criticalMisses: 0,
    auditCoverage: 100,
    fallbackSuccessRate: 100
  },
  alerts: []
};

describe("operator application", () => {
  afterEach(() => vi.restoreAllMocks());

  it("loads the scenario workspace and exposes business and assurance views", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      return new Response(
        JSON.stringify(
          url.includes("evaluation")
            ? evaluationResponse
            : url.includes("reporting")
              ? executiveResponse
              : scenarioResponse
        ),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    });

    render(<App />);

    await waitFor(() =>
      expect(screen.getByText("Finnish medical emergency — chest pain")).toBeInTheDocument()
    );
    expect(screen.getByRole("button", { name: /Business demo/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Executive/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Evaluation/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Assurance/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Roles/i })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: /Azure AI Speech demo/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Start microphone transcription/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Play synthesized speech/i })).toBeInTheDocument();
    expect(screen.getAllByText(/SIMULATION · SYNTHETIC DATA/i).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /Executive/i }));
    expect(screen.getByText("Operational value at a glance")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Roles/i }));
    expect(screen.getByText("Actors & role simulator")).toBeInTheDocument();
    expect(screen.getByText("19")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Simulated role"), {
      target: { value: "quality" }
    });
    expect(screen.getByText("POC evaluation report")).toBeInTheDocument();
  });
});
