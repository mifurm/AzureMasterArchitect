import { cleanup, fireEvent, render as baseRender, screen, waitFor } from "@testing-library/react";
import { cloneElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "./App";
import type { AppMode } from "./mode";
import { approveDispatch, confirmFact, createSession, verifyLocation } from "../server/domain/simulation";
import { beginLiveCall, closeLiveCall, ingestLiveTurn } from "../server/domain/live-call";
import { scenarios } from "../server/data/scenarios";
import { languageStorageKey, translate } from "./i18n";
import { readManualDraft, saveManualDraft } from "./call-outbox";
import { api } from "./api";

// The workstation tests run in the demo's Scenario lab: they open the demo directly, then click its navigation button.
const render = (ui: React.ReactElement<{ initialMode?: AppMode }>) => {
  const mounted = baseRender(cloneElement(ui, { initialMode: "demo" }));
  const lab = document.querySelector<HTMLButtonElement>('.topbar nav button[data-view="operations"]');
  if (lab) fireEvent.click(lab);
  return mounted;
};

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
    stepCount: 3
  }
];

const expandedScenarioResponse = scenarios.map(({ steps, ...scenario }) => ({
  ...scenario,
  stepCount: steps.length
}));

const evaluationResponse = {
  dataMode: "synthetic",
  evidenceLimitations: ["Replay results are measured: the real policy code runs on synthetic scenarios."],
  generatedAt: new Date().toISOString(),
  version: "test",
  summary: {
    scenarios: 1,
    passed: 1,
    safetyPassRate: 100,
    humanApprovalEnforcement: 100,
    auditCoverage: 100,
    escalationHandling: 100,
    escalationScenarios: 1,
    gateChecks: 3,
    silentErrorRatePercent: 1.6,
    flaggedWrongEntitiesPercent: 92,
    pilotMeasurements: 1
  },
  ledger: [
    {
      id: "replay-human-gate", group: "replayed", label: "Human dispatch approval holds",
      value: "1/1 scenarios · 3 probes", provenance: "measured",
      basis: "Each scenario is replayed through the real policy code."
    },
    {
      id: "pilot-handling", group: "pilot", label: "VH-1 handling-time reduction (target ≥15%)",
      value: "Pilot will measure", provenance: "unmeasured",
      basis: "Needs timed operators in the training room."
    }
  ],
  valueHypotheses: [],
  byLanguage: [],
  scenarios: [],
  controls: []
};

const range = { p10: 1, p50: 2, p90: 3 };

const executiveResponse = {
  generatedAt: new Date().toISOString(),
  period: "Published 2025 actuals · modelled assistant scenario",
  dataMode: "synthetic",
  published: [],
  modelled: [],
  value: {
    secondsReturnedPerForwardedTask: range,
    operatorHoursPerDay: range,
    operatorHoursPerYear: range,
    fte: range,
    grossEurPerYear: range,
    productivityNeedShare: range,
    throughputGapClosedShare: range,
    loadedRateEurPerHour: 60,
    interpretedAlarmDelaySeconds: { today: 263, assisted: 38 }
  },
  safety: {
    scenarios: 1,
    gateChecks: 3,
    humanApprovalEnforcement: 100,
    escalationHandling: 100,
    escalationScenarios: 1,
    auditCoverage: 100
  },
  pilotWillMeasure: [],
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
  it("searches and filters the expanded synthetic example library", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
      const url = String(input);
      return new Response(JSON.stringify(
        url.includes("evaluation") ? evaluationResponse : url.includes("reporting") ? executiveResponse :
          url.startsWith("/api/sessions") ? [] : expandedScenarioResponse
      ), { headers: { "Content-Type": "application/json" } });
    });
    render(<App />);
    const total = scenarios.length.toLocaleString("en-GB");
    await screen.findByText(`Showing ${total} of ${total} synthetic examples`);
    const search = screen.getByRole("searchbox", { name: "Search synthetic examples" });
    fireEvent.change(search, { target: { value: "expanded-0001" } });
    expect(screen.getByText(`Showing 1 of ${total} synthetic examples`)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Chest pain.*Expanded example/ })).toBeInTheDocument();
    fireEvent.change(search, { target: { value: "no-such-example" } });
    expect(screen.getByText(`Showing 0 of ${total} synthetic examples`)).toBeInTheDocument();
    expect(screen.getByText("No synthetic examples match this search.")).toBeInTheDocument();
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

  it("shows a shadow session as evaluation-only without reading demonstration drafts", async () => {
    let saved = beginLiveCall(scenarios[0], "shadow");
    saved = ingestLiveTurn(saved, {
      id: "shadow-source", original: "Chest pain.", speaker: "Caller", language: "English",
      confidence: 0.96, atSeconds: 1, translationStatus: "not-required"
    });
    saved = closeLiveCall(saved);
    localStorage.setItem("northstar:manual-drafts:v1", "{");
    vi.spyOn(globalThis, "fetch").mockImplementation(async input => {
      const url = String(input);
      const body = url.includes("evaluation") ? evaluationResponse : url.includes("reporting") ? executiveResponse :
        url === `/api/sessions/${saved.id}` ? saved : url.startsWith("/api/sessions?") ? [{
          id: saved.id, scenarioId: saved.scenarioId, createdAt: saved.createdAt, updatedAt: saved.updatedAt,
          status: saved.status, transcriptLines: saved.transcript.length
        }] : scenarioResponse;
      return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
    });
    render(<App />);
    await waitFor(() => expect(screen.getAllByRole("option").some(option => option.getAttribute("value") === saved.id)).toBe(true));
    fireEvent.change(screen.getByLabelText("Saved call"), { target: { value: saved.id } });
    fireEvent.click(screen.getByRole("button", { name: "Open saved call" }));
    expect(await screen.findByText(/Synthetic shadow evaluation: review-only outputs/)).toBeInTheDocument();
    expect(screen.queryByText("Protocol guidance")).not.toBeInTheDocument();
    expect(screen.queryByText("Response proposal")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Operator fallback note")).not.toBeInTheDocument();
    expect(screen.queryByText(/manual drafts are corrupt/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Incident record/ }));
    expect(screen.getByText("evaluation-only draft")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Review and approve record" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Audit trail/ }));
    expect(screen.getByRole("region", { name: "Synthetic shadow review" })).toBeInTheDocument();
  });

  it("exposes a simulated response decision during an open call without approving its record", async () => {
    let saved = beginLiveCall(scenarios[0]);
    saved = ingestLiveTurn(saved, {
      id: "response-source", original: "Chest pain. Address is Mannerheimintie 20 Helsinki.",
      speaker: "Caller", language: "English", confidence: 0.96, atSeconds: 1, translationStatus: "not-required"
    });
    saved = confirmFact(saved, "symptoms", "Chest pain reported", "operator");
    saved = verifyLocation(saved, saved.locations[0].id, "operator");
    let concurrentUpdate = false;
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith("/dispatch/approve")) {
        if (!concurrentUpdate) {
          saved = ingestLiveTurn(saved, {
            id: "concurrent-source", original: "Synthetic status remains unchanged.",
            speaker: "Caller", language: "English", confidence: 0.96, atSeconds: 2, translationStatus: "not-required"
          });
          concurrentUpdate = true;
        }
        const { expectedAuditId } = JSON.parse(String(init?.body));
        try {
          saved = approveDispatch(saved, "operator", "MED-214", undefined, expectedAuditId);
        } catch (error) {
          return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Decision failed." }),
            { status: 409, headers: { "Content-Type": "application/json" } });
        }
        return new Response(JSON.stringify(saved), { headers: { "Content-Type": "application/json" } });
      }
      const body = url.includes("evaluation") ? evaluationResponse : url.includes("reporting") ? executiveResponse :
        url === `/api/sessions/${saved.id}` ? saved : url.startsWith("/api/sessions?") ? [{
          id: saved.id, scenarioId: saved.scenarioId, createdAt: saved.createdAt, updatedAt: saved.updatedAt,
          status: saved.status, transcriptLines: saved.transcript.length
        }] : scenarioResponse;
      return new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } });
    });
    render(<App />);
    await waitFor(() => expect(screen.getAllByRole("option").some(option => option.getAttribute("value") === saved.id)).toBe(true));
    fireEvent.change(screen.getByLabelText("Saved call"), { target: { value: saved.id } });
    fireEvent.click(screen.getByRole("button", { name: "Open saved call" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Approve unit" }))[0]);
    expect(await screen.findByText("The live call changed. Refresh and review the latest evidence before deciding.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Refresh latest call evidence" }));
    expect(await screen.findByText("Synthetic status remains unchanged.")).toBeInTheDocument();
    fireEvent.click((await screen.findAllByRole("button", { name: "Approve unit" }))[0]);
    expect(await screen.findByText("A simulated response was approved while the call remains open. No real unit was alerted.")).toBeInTheDocument();
    const sent = fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/dispatch/approve"));
    expect(JSON.parse(String(sent[1]?.[1]?.body))).toMatchObject({ unitId: "MED-214", role: "operator" });
    expect(JSON.parse(String(sent[0]?.[1]?.body)).expectedAuditId)
      .not.toBe(JSON.parse(String(sent[1]?.[1]?.body)).expectedAuditId);
    fireEvent.click(screen.getByRole("button", { name: /Incident record/ }));
    expect(screen.getByRole("button", { name: "Review and approve record" })).toBeDisabled();
    expect(screen.getByText("End the live call before approving the record.")).toBeInTheDocument();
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

  it("lets the header switch the colour theme and keeps it after a reload", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      return new Response(JSON.stringify(
        url.includes("evaluation") ? evaluationResponse
          : url.includes("reporting") ? executiveResponse
            : url.includes("/api/sessions") ? [] : scenarioResponse
      ));
    });
    delete document.documentElement.dataset.theme;
    const mounted = render(<App />);
    expect(screen.getByRole("radio", { name: "Aurora" })).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: "Suomi" }));
    expect(document.documentElement.dataset.theme).toBe("suomi");
    mounted.unmount();
    render(<App />);
    expect(screen.getByRole("radio", { name: "Suomi" })).toBeChecked();
    delete document.documentElement.dataset.theme;
  });
});
