import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "../server/domain/simulation";
import { scenarios } from "../server/data/scenarios";
import { api } from "./api";
import { CallEvidence } from "./CallEvidence";
import { I18nProvider } from "./i18n";

describe("call evidence", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => { cleanup(); vi.restoreAllMocks(); });
  it("shows assess-act-check-adjust evidence and actual nearest-rank processing percentiles", () => {
    const session = createSession(scenarios[0]);
    session.gaps = [{ id: "fact:test", kind: "fact", status: "resolved", assessment: "Conflict retained",
      action: "Human confirmation", check: "Source inspected", adjustment: "Continue human review", sourceLineIds: ["source-1"] }];
    session.latency = [1, 2, 3, 4, 100].map((durationMs, index) => ({
      id: String(index), stage: "transcript-processing", durationMs, timestamp: session.createdAt, exceeded: false
    }));
    render(<I18nProvider><CallEvidence session={session} /></I18nProvider>);
    expect(screen.getByText(/p50=3ms.*p95=100ms/)).toBeInTheDocument();
    expect(screen.getByText(/Human confirmation/)).toBeInTheDocument();
    expect(screen.getByText(/Source inspected/)).toBeInTheDocument();
    expect(screen.getByText(/source-1/)).toBeInTheDocument();
    expect(screen.getByText("No approved operational latency threshold is claimed.")).toBeInTheDocument();
  });

  it("surfaces recording load failures without claiming there are no attached recordings", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(api, "recordings").mockRejectedValue(new Error("Recording storage unavailable"));
    render(<I18nProvider><CallEvidence session={createSession(scenarios[0])} /></I18nProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Refresh recording evidence" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Recording storage unavailable");
    expect(screen.queryByText("No recording is attached to this call.")).not.toBeInTheDocument();
  });

  it("requires an explicit human reason for final gap review", async () => {
    const session = createSession(scenarios[0]);
    session.callClosed = true;
    session.gaps = [{ id: "location", kind: "location", status: "resolved", assessment: "Reviewed location", sourceLineIds: [] }];
    const reassess = vi.fn().mockResolvedValue(true);
    render(<I18nProvider><CallEvidence session={session} onReassess={reassess} /></I18nProvider>);
    const button = screen.getByRole("button", { name: "Reassess resolved gaps" });
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Gap-review reason"), { target: { value: "I inspected the source and resolved gaps." } });
    fireEvent.click(button);
    await waitFor(() => expect(reassess).toHaveBeenCalledWith("I inspected the source and resolved gaps."));
  });
});
