import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { evaluationScenarios } from "../../../server/data/scenarios";
import { evaluateScenarios } from "../../../server/domain/evaluation";
import { buildEvidencePack } from "../../../shared/ministry/assurance/evidence-pack";
import { I18nProvider } from "../../i18n";
import { EvidencePackLab } from "./EvidencePackLab";

const healthBody = {
  status: "ok", service: "northstar-112-poc", version: "0.1.0", mode: "simulation", timestamp: "2026-11-21T04:24:00.000Z",
  dependencies: [{ name: "azure-speech", state: "closed", consecutiveFailures: 0 }],
  liveTurnQueue: { inFlight: 0, waiting: 0 }
};
const evaluationBody = JSON.parse(JSON.stringify(evaluateScenarios(evaluationScenarios))) as { summary: Record<string, number> };

const reply = (body: unknown, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 500, json: () => Promise.resolve(body) } as Response);
const readBlob = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsText(blob);
});

const createObjectURL = vi.fn((_blob: Blob) => "blob:evidence-pack");
const revokeObjectURL = vi.fn();
const downloads: string[] = [];

beforeEach(() => {
  Object.defineProperty(URL, "createObjectURL", { value: createObjectURL, configurable: true, writable: true });
  Object.defineProperty(URL, "revokeObjectURL", { value: revokeObjectURL, configurable: true, writable: true });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function click(this: HTMLAnchorElement) { downloads.push(this.download); });
  vi.stubGlobal("fetch", vi.fn((url: string) => (url.includes("health") ? reply(healthBody) : reply(evaluationBody))));
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  downloads.length = 0;
  localStorage.clear();
});

const mount = () => render(<I18nProvider><EvidencePackLab /></I18nProvider>);
const tile = (container: HTMLElement, label: string): HTMLElement => {
  const found = Array.from(container.querySelectorAll<HTMLElement>(".k-stat")).find((element) => element.querySelector(".k-stat-label")?.textContent === label);
  if (!found) throw new Error(`No tile labelled ${label}`);
  return found;
};
const generate = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Generate evidence pack" }));
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/^Generated /));
};

describe("evidence pack lab", () => {
  const reference = buildEvidencePack({ generatedAt: "2026-11-21T00:00:00Z" });

  it("shows the control inventory with status chips before anything is generated", () => {
    const { container } = mount();
    expect(container.firstElementChild).toHaveAttribute("data-lab", "evidence-pack");
    expect(screen.getByText("An evidence inventory, not a conformity claim")).toBeInTheDocument();
    expect(screen.getByText("To be confirmed with counsel")).toBeInTheDocument();
    const articles = screen.getAllByRole("button", { name: /^Article \d+/ });
    expect(articles).toHaveLength(9);
    const nis2Count = (status: "implemented" | "partially" | "not-started") =>
      reference.nis2Controls.filter((c) => c.status === status).length;
    expect(screen.getAllByText("IMPLEMENTED")).toHaveLength(reference.summary.articles.implemented + nis2Count("implemented"));
    expect(screen.getAllByText("PARTIALLY")).toHaveLength(reference.summary.articles.partially + nis2Count("partially"));
    expect(screen.getAllByText("NOT STARTED")).toHaveLength(reference.summary.articles["not-started"] + nis2Count("not-started"));
    expect(screen.getByText("NIS2 / Finnish Cybersecurity Act (124/2025) controls")).toBeInTheDocument();
    expect(screen.getByText("Automated CI, AI red-team and chaos evidence")).toBeInTheDocument();
    expect(tile(container, "Implemented")).toHaveTextContent(String(reference.summary.articles.implemented));
    expect(tile(container, "Live checks passed")).toHaveTextContent("n/a");
    expect(tile(container, "Live checks passed")).toHaveTextContent("PILOT WILL MEASURE");
    for (const element of container.querySelectorAll(".k-stat")) expect(element.querySelector(".k-badge")).not.toBeNull();
    expect(screen.getByRole("button", { name: "Download Markdown" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Download JSON" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Not generated yet");
    expect(fetch).not.toHaveBeenCalled();
    expect(screen.getByText(/Live facts are read from \/api\/health and \/api\/evaluation/)).toBeInTheDocument();
  });

  it("reads the live system when it generates the pack and runs every live check", async () => {
    const { container } = mount();
    await generate();
    expect(fetch).toHaveBeenCalledWith("/api/health", expect.anything());
    expect(fetch).toHaveBeenCalledWith("/api/evaluation", expect.anything());
    expect(screen.getByText("northstar-112-poc 0.1.0")).toBeInTheDocument();
    expect(screen.getByText("Audit coverage")).toBeInTheDocument();
    const total = reference.articles.flatMap((article) => article.liveChecks).length;
    expect(tile(container, "Live checks passed")).toHaveTextContent(`${total}/${total}`);
    expect(tile(container, "Live checks passed")).toHaveTextContent("MEASURED");
    expect(screen.getByRole("button", { name: "Download Markdown" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Download JSON" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: /^Article 12/ }));
    const region = screen.getByRole("region", { name: /Article 12 Record-keeping/ });
    expect(within(region).getByText("src/server/data/audit-integrity.ts")).toBeInTheDocument();
    expect(within(region).getByText("PASS")).toBeInTheDocument();
    expect(within(region).getByText(/Tamper-evident, not write-once storage/)).toBeInTheDocument();
  });

  it("downloads the dossier as Markdown and as JSON through a Blob and an anchor", async () => {
    mount();
    await generate();
    fireEvent.click(screen.getByRole("button", { name: "Download Markdown" }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const markdown = createObjectURL.mock.calls[0][0];
    expect(markdown.type).toContain("text/markdown");
    const text = await readBlob(markdown);
    expect(text.startsWith("# Northstar 112: EU AI Act evidence pack")).toBe(true);
    expect(text).toContain("### Article 14: Human oversight");
    expect(downloads[0]).toMatch(/^northstar-112-ai-act-evidence-pack-\d{4}-\d{2}-\d{2}\.md$/);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:evidence-pack");
    expect(screen.getByRole("status")).toHaveTextContent("Markdown downloaded");

    fireEvent.click(screen.getByRole("button", { name: "Download JSON" }));
    const json = JSON.parse(await readBlob(createObjectURL.mock.calls[1][0])) as { articles: unknown[]; live: { available: boolean }; dataMode: string };
    expect(json.articles).toHaveLength(9);
    expect(json.live.available).toBe(true);
    expect(json.dataMode).toBe("synthetic");
    expect(downloads[1]).toMatch(/\.json$/);
    expect(screen.getByRole("status")).toHaveTextContent("JSON downloaded");
  });

  it("degrades to 'live facts unavailable' when the server does not answer, and still downloads", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));
    const { container } = mount();
    await generate();
    expect(screen.getByText("Live facts unavailable")).toBeInTheDocument();
    expect(tile(container, "Live checks passed")).toHaveTextContent("n/a");
    expect(tile(container, "Live checks passed")).toHaveTextContent("0 failed");
    fireEvent.click(screen.getByRole("button", { name: "Download JSON" }));
    const json = JSON.parse(await readBlob(createObjectURL.mock.calls[0][0])) as { live: { available: boolean; note: string }; articles: { liveChecks: { result: string }[] }[] };
    expect(json.live.available).toBe(false);
    expect(json.live.note).toContain("Live facts unavailable");
    expect(json.articles.flatMap((article) => article.liveChecks).every((check) => check.result === "unavailable")).toBe(true);
  });

  it("uses whatever the server did answer", async () => {
    vi.stubGlobal("fetch", vi.fn((url: string) => (url.includes("health") ? reply(healthBody) : reply({ error: "boom" }, false))));
    mount();
    await generate();
    expect(screen.getByText("northstar-112-poc 0.1.0")).toBeInTheDocument();
    expect(screen.queryByText("Audit coverage")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /^Article 12/ }));
    expect(within(screen.getByRole("region", { name: /Article 12/ })).getByText("UNAVAILABLE")).toBeInTheDocument();
  });

  it("lowers a status in the preview while a live check fails", async () => {
    const failing = { ...evaluationBody, summary: { ...evaluationBody.summary, auditCoverage: 80 } };
    vi.stubGlobal("fetch", vi.fn((url: string) => (url.includes("health") ? reply(healthBody) : reply(failing))));
    const { container } = mount();
    await generate();
    expect(screen.getByText("EFFECTIVE PARTIALLY")).toBeInTheDocument();
    expect(tile(container, "Live checks passed")).toHaveTextContent("1 failed");
    fireEvent.click(screen.getByRole("button", { name: /^Article 12/ }));
    expect(within(screen.getByRole("region", { name: /Article 12/ })).getByText("80% audit coverage")).toBeInTheDocument();
  });

  it("expands and collapses every article", () => {
    mount();
    expect(screen.queryAllByRole("region")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Expand all" }));
    expect(screen.getAllByRole("region")).toHaveLength(9);
    expect(screen.getAllByRole("button", { name: /^Article \d+/ }).every((button) => button.getAttribute("aria-expanded") === "true")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));
    expect(screen.queryAllByRole("region")).toHaveLength(0);
  });

  it("shows the autonomy matrix, the timeline and the open decisions", () => {
    const { container } = mount();
    expect(screen.getByText(/a human decides every emergency dispatch/)).toBeInTheDocument();
    expect(container.querySelectorAll(".asu-autonomy tbody tr")).toHaveLength(reference.autonomy.agents.length);
    expect(container.querySelectorAll(".asu-milestone")).toHaveLength(reference.timeline.milestones.length);
    expect(screen.getByText("DEC-01")).toBeInTheDocument();
    expect(screen.getByText("ARC-07")).toBeInTheDocument();
    expect(screen.getByText(/to 2 December 2027|Days to 2 December 2027/)).toBeInTheDocument();
  });
});
