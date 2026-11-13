import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnalyticsDashboard } from "./AnalyticsDashboard";
import { I18nProvider, languageStorageKey, translate } from "./i18n";
import { api } from "./api";
import type { AnalyticsResponse } from "../shared/analytics";

const response = (): AnalyticsResponse => ({
  fabric: { status: "not-configured" },
  activity: {
    generatedAt: "2026-11-10T10:00:00Z", dataMode: "synthetic", source: "postgresql",
    totalSessions: 3, liveSessions: 1, completedSessions: 2, manualSessions: 0,
    dispatchApprovedSessions: 1, openGaps: 2, latencySamples: 0,
    latencyExceededSamples: 0, averageProcessingMs: null,
    daily: [{ date: "2026-11-10", sessions: 3, completed: 2, manual: 0 }]
  }
});
const mount = () => render(<I18nProvider><AnalyticsDashboard /></I18nProvider>);
afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

describe("gathered activity dashboard", () => {
  it.each(["en", "fi", "sv"] as const)("shows truthful activity and Fabric setup state in %s", async language => {
    localStorage.setItem(languageStorageKey, language);
    vi.spyOn(api, "analytics").mockResolvedValue(response());
    mount();
    await screen.findByText(translate(language, "Fabric workspace not configured"));
    expect(screen.getByText(translate(language, "Not measured"))).toBeInTheDocument();
    expect(screen.getByText(translate(language, "The activity visuals above query PostgreSQL directly; they are not Fabric-hosted visuals."))).toBeInTheDocument();
    expect(screen.queryByTitle(translate(language, "Microsoft Fabric reporting"))).not.toBeInTheDocument();
  });

  it("labels DocumentDB activity and does not claim PostgreSQL Fabric views exist", async () => {
    const data = response();
    data.activity.source = "documentdb";
    vi.spyOn(api, "analytics").mockResolvedValue(data);
    mount();
    await screen.findByText("Measured synthetic sessions from DocumentDB. Not live emergency-service performance.");
    expect(screen.getByText("Fabric SQL analytics views are unavailable with DocumentDB. No data has been sent to Fabric by this application.")).toBeInTheDocument();
    expect(screen.queryByText("The activity visuals above query PostgreSQL directly; they are not Fabric-hosted visuals.")).not.toBeInTheDocument();
  });

  it("reports load errors explicitly and retries to measured data", async () => {
    vi.spyOn(api, "analytics").mockRejectedValueOnce(new Error("Database unavailable")).mockResolvedValue(response());
    mount();
    expect(await screen.findByRole("alert")).toHaveTextContent("Database unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Refresh analytics" }));
    await screen.findByText("Fabric workspace not configured");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("loads an authenticated report and exposes an external sign-in link only when configured", async () => {
    const data = response();
    data.fabric = { status: "configured", reportUrl: "https://app.powerbi.com/reportEmbed?reportId=test&autoAuth=true" };
    vi.spyOn(api, "analytics").mockResolvedValue(data);
    mount();
    const frame = await screen.findByTitle("Microsoft Fabric reporting");
    expect(frame).toHaveAttribute("src", data.fabric.reportUrl);
    expect(screen.getByRole("link", { name: "Open Power BI report" })).toHaveAttribute("href", data.fabric.reportUrl);
    expect(screen.queryByText("Fabric workspace not configured")).not.toBeInTheDocument();
  });

  it("marks previously loaded activity when a refresh fails rather than claiming fresh data", async () => {
    vi.spyOn(api, "analytics").mockResolvedValueOnce(response()).mockRejectedValueOnce(new Error("Offline"));
    mount();
    await screen.findByText("Fabric workspace not configured");
    fireEvent.click(screen.getByRole("button", { name: "Refresh analytics" }));
    await screen.findByRole("alert");
    await waitFor(() => expect(screen.getByText(/Previously loaded data/)).toBeInTheDocument());
  });
});
