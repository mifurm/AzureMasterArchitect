import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import { createSession } from "../server/domain/simulation";
import { scenarios } from "../server/data/scenarios";
import { languageStorageKey, translate } from "./i18n";
import { readManualDraft, saveManualDraft } from "./call-outbox";
import { api } from "./api";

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
  beforeEach(() => {
    localStorage.clear();
    vi.spyOn(api, "fleetConfiguration").mockResolvedValue({ contacts: {} });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  it.each(["en", "fi", "sv"] as const)("shows the supplied business case and unvalidated value targets in %s", async language => {
    localStorage.setItem(languageStorageKey, language);
    vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
      const url = String(input);
      return new Response(JSON.stringify(
        url.includes("evaluation") ? evaluationResponse : url.includes("reporting") ? executiveResponse :
          url.startsWith("/api/sessions") ? [] : scenarioResponse
      ), { headers: { "Content-Type": "application/json" } });
    });
    render(<App />);
    await screen.findByRole("heading", { name: translate(language, "Finnish medical emergency — chest pain") });
    fireEvent.click(screen.getByRole("button", { name: new RegExp(translate(language, "Business demo")) }));
    expect(screen.getByText(translate(language, "Customer context and value hypothesis"))).toBeInTheDocument();
    expect(screen.getByText(translate(language, "Stakeholders: the agency Director-General is the executive sponsor; the Finnish Ministry of the Interior is the government stakeholder. Primary users are call takers and dispatch personnel. Affected callers include multilingual people and alternative-channel users."))).toBeInTheDocument();
    expect(screen.getByText(translate(language, "The 18-operator illustration assumes 2.7 million annual calls, 320 seconds per call, 15% lower handling time and 2,000 productive hours per FTE. It is not observed staffing capacity, measured savings or a hiring commitment."))).toBeInTheDocument();
    expect(screen.getByText(translate(language, "Available reproducible safety scenarios: {count}", { count: "1" }))).toBeInTheDocument();
    const ribbon = document.querySelector(".demo-value-ribbon");
    expect(ribbon).toHaveTextContent(translate(language, "handling-time target — unvalidated"));
    expect(ribbon).toHaveTextContent(translate(language, "safe non-urgent deflection target — unvalidated"));
    expect(ribbon).toHaveTextContent(translate(language, "reporting-effort target — unvalidated"));
    expect(ribbon).toHaveTextContent(translate(language, "dispatch approval required"));
    expect(ribbon).not.toHaveTextContent("100%");
    expect(ribbon).not.toHaveTextContent("14");
  });
  it("requires assertion review and reloads a stale fact draft before confirming the latest source", async () => {
    const saved = createSession(scenarios[0]);
    saved.facts = [{
      key: "symptoms", label: "Symptoms", value: "Chest pain mentioned; presence not established",
      status: "unconfirmed", assertion: "uncertain", confidence: 0.96,
      sourceLineId: "question-source", evidenceText: "Do you mean chest pain?"
    }];
    const advanced = {
      ...saved, updatedAt: new Date(Date.now() + 1000).toISOString(),
      audit: [...saved.audit, { ...saved.audit[0], id: "corrective-event" }],
      facts: [{ ...saved.facts[0], sourceLineId: "corrected-source", value: "Chest pain denied",
        assertion: "absent" as const, status: "conflict" as const, evidenceText: "No chest pain." }]
    };
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
      const url = String(input);
      const body = url.includes("evaluation") ? evaluationResponse : url.includes("reporting") ? executiveResponse :
        url.endsWith("/advance") || url.endsWith("/facts/symptoms/confirm") ? advanced :
        url === `/api/sessions/${saved.id}` ? saved : url.startsWith("/api/sessions?") ? [{
          id: saved.id, scenarioId: saved.scenarioId, createdAt: saved.createdAt, updatedAt: saved.updatedAt,
          status: saved.status, transcriptLines: 0
        }] : scenarioResponse;
      return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
    });
    render(<App />);
    await waitFor(() => expect(screen.getAllByRole("option").some(option => option.getAttribute("value") === saved.id)).toBe(true));
    fireEvent.change(screen.getByLabelText("Saved call"), { target: { value: saved.id } });
    fireEvent.click(screen.getByRole("button", { name: "Open saved call" }));
    const confirm = await screen.findByRole("button", { name: "Confirm fact" });
    expect(confirm).toBeDisabled();
    fireEvent.change(screen.getByDisplayValue(saved.facts[0].value), { target: { value: "Reviewed chest pain present" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Finding assertion: Symptoms" }), { target: { value: "present" } });
    expect(confirm).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Next event →" }));
    expect(await screen.findByText("The fact source changed. Reload this review before confirming.")).toBeInTheDocument();
    expect(confirm).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Reload latest fact" }));
    expect(screen.getByDisplayValue("Chest pain denied")).toBeInTheDocument();
    fireEvent.click(confirm);
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/facts/symptoms/confirm"))).toBe(true));
    const sent = fetchMock.mock.calls.find(([url]) => String(url).endsWith("/facts/symptoms/confirm"));
    expect(JSON.parse(String(sent?.[1]?.body))).toMatchObject({
      value: "Chest pain denied", assertion: "absent", expectedSourceLineId: "corrected-source"
    });
  });

  it("restores a synthetic operator draft, preserves it on failed submission, and clears it only on acknowledgement", async () => {
    const saved = createSession(scenarios[0]);
    saved.workflowMode = "live";
    saved.callClosed = false;
    saveManualDraft(saved.id, "Retained synthetic operator note.");
    let fail = true;
    vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
      const url = String(input);
      if (url.endsWith("/transcript/manual")) {
        return new Response(JSON.stringify(fail ? { error: "Network submission failed" } : saved),
          { status: fail ? 503 : 200, headers: { "Content-Type": "application/json" } });
      }
      if (url.endsWith("/manual")) {
        saved.manualMode = true;
        saved.status = "manual";
        return new Response(JSON.stringify(saved), { headers: { "Content-Type": "application/json" } });
      }
      const body = url.includes("evaluation") ? evaluationResponse : url.includes("reporting") ? executiveResponse :
        url === `/api/sessions/${saved.id}` ? saved : url.startsWith("/api/sessions?") ? [{
          id: saved.id, scenarioId: saved.scenarioId, createdAt: saved.createdAt, updatedAt: saved.updatedAt,
          status: saved.status, transcriptLines: 0
        }] : scenarioResponse;
      return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
    });
    render(<App />);
    await waitFor(() => expect(screen.getAllByRole("option").some(option => option.getAttribute("value") === saved.id)).toBe(true));
    fireEvent.change(screen.getByLabelText("Saved call"), { target: { value: saved.id } });
    fireEvent.click(screen.getByRole("button", { name: "Open saved call" }));
    const note = await screen.findByLabelText("Operator fallback note");
    await waitFor(() => expect(note).toHaveValue("Retained synthetic operator note."));
    expect(screen.getByRole("button", { name: "Add audited note" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: /^Manual mode$/ }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Add audited note" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Add audited note" }));
    expect(await screen.findByText("Network submission failed")).toBeInTheDocument();
    expect(note).toHaveValue("Retained synthetic operator note.");
    expect(readManualDraft(saved.id)).toBe("Retained synthetic operator note.");
    fail = false;
    fireEvent.click(screen.getByRole("button", { name: "Add audited note" }));
    await waitFor(() => expect(note).toHaveValue(""));
    expect(readManualDraft(saved.id)).toBe("");
  });

  it("loads the scenario workspace and exposes business and assurance views", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      return new Response(
        JSON.stringify(
          url.includes("evaluation")
            ? evaluationResponse
            : url.includes("reporting")
              ? executiveResponse
              : url.includes("/api/sessions")
                ? []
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

  it("opens a persisted call and exposes its transcript, audit, and export", async () => {
    const saved = createSession(scenarios[0]);
    saved.transcript = [{
      id: "saved-line", atSeconds: 1, speaker: "Caller",
      original: "Recovered synthetic conversation", confidence: 1, language: "Finnish"
    }];
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      const body = url.includes("evaluation") ? evaluationResponse
        : url.includes("reporting") ? executiveResponse
          : url === `/api/sessions/${saved.id}` ? saved
            : url.startsWith("/api/sessions?") ? [{
              id: saved.id, scenarioId: saved.scenarioId, createdAt: saved.createdAt,
              updatedAt: saved.updatedAt, status: saved.status, transcriptLines: 1
            }] : scenarioResponse;
      return new Response(JSON.stringify(body), {
        status: 200, headers: { "Content-Type": "application/json" }
      });
    });
    render(<App />);
    await screen.findByLabelText("Saved call");
    await waitFor(() => expect(screen.getAllByRole("option").some(
      (option) => option.getAttribute("value") === saved.id
    )).toBe(true));
    fireEvent.change(screen.getByLabelText("Saved call"), { target: { value: saved.id } });
    fireEvent.click(screen.getByRole("button", { name: "Open saved call" }));
    expect(await screen.findByText("Recovered synthetic conversation")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Export saved call" }))
      .toHaveAttribute("href", `/api/sessions/${saved.id}/export`);
    fireEvent.click(screen.getByRole("button", { name: /Audit trail/ }));
    expect(screen.getByText("Simulation session created")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(`/api/sessions/${saved.id}`, expect.any(Object));
    fireEvent.change(screen.getByLabelText("Interface language"), { target: { value: "fi" } });
    expect(await screen.findByRole("heading", { name: "Tallennettu päätöshistoria" })).toBeInTheDocument();
    expect(screen.getByText("Simulation session created")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reaaliaikainen tuki" }));
    expect(screen.getByText("Recovered synthetic conversation")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Vie tallennettu puhelu" }))
      .toHaveAttribute("href", `/api/sessions/${saved.id}/export`);
    expect(fetchMock.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(0);
  });

  it("surfaces saved-call loading failures instead of showing successful empty history", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.startsWith("/api/sessions")) {
        return new Response(JSON.stringify({ error: "Database unavailable" }), { status: 500 });
      }
      return new Response(JSON.stringify(
        url.includes("evaluation") ? evaluationResponse
          : url.includes("reporting") ? executiveResponse : scenarioResponse
      ));
    });
    render(<App />);
    expect(await screen.findByText("Database unavailable")).toBeInTheDocument();
  });

  it.each(["fi", "sv"] as const)("localizes all views in %s and restores the saved language", async (language) => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      return new Response(JSON.stringify(
        url.includes("evaluation") ? evaluationResponse
          : url.includes("reporting") ? executiveResponse
            : url.includes("/api/sessions") ? [] : scenarioResponse
      ));
    });
    const mounted = render(<App />);
    await screen.findByText("Finnish medical emergency — chest pain");
    fireEvent.change(screen.getByLabelText("Interface language"), {
      target: { value: language }
    });
    const text = (key: Parameters<typeof translate>[1]) => translate(language, key);
    expect(screen.getByRole("heading", { name: text("Finnish medical emergency — chest pain") }))
      .toBeInTheDocument();
    expect(screen.getByRole("button", { name: new RegExp(text("Start simulation")) }))
      .toBeInTheDocument();
    expect(screen.getByRole("region", { name: text("Azure AI Speech demo") }))
      .toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: text("Simulated role") }))
      .toHaveDisplayValue(text("112 call taker"));
    for (const [navigation, heading] of [
      ["Executive", "Operational value at a glance"],
      ["Evaluation", "POC evaluation report"],
      ["Assurance", "Architecture & assurance"],
      ["Roles", "Actors & role simulator"],
      ["Business demo", "Every second back."]
    ] as const) {
      fireEvent.click(screen.getByRole("button", { name: new RegExp(text(navigation)) }));
      expect(screen.getByRole("heading", { name: new RegExp(text(heading)) }))
        .toBeInTheDocument();
    }
    await waitFor(() => {
      expect(document.documentElement.lang).toBe(language);
      expect(document.title).toBe(`Northstar 112 | ${text("AI OPERATIONS POC")}`);
      expect(localStorage.getItem(languageStorageKey)).toBe(language);
    });
    mounted.unmount();
    render(<App />);
    expect(await screen.findByLabelText(text("Interface language"))).toHaveValue(language);
    await screen.findByRole("button", { name: new RegExp(text("Start simulation")) });
  });

  it("shows a warning when the language preference cannot be persisted", async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("Browser storage is disabled");
    });
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      return new Response(JSON.stringify(
        url.includes("evaluation") ? evaluationResponse
          : url.includes("reporting") ? executiveResponse
            : url.includes("/api/sessions") ? [] : scenarioResponse
      ));
    });
    render(<App />);
    expect(await screen.findByText("Language preference could not be saved in this browser."))
      .toHaveAttribute("role", "status");
    expect(console.warn).toHaveBeenCalled();
  });
});
