import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession } from "../server/domain/simulation";
import { scenarios } from "../server/data/scenarios";
import { api } from "./api";
import { CallEvidence } from "./CallEvidence";
import { I18nProvider, languageStorageKey } from "./i18n";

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

  it("requires review of the latest post-decision evidence before acknowledging it", async () => {
    const session = createSession(scenarios[0]);
    session.workflowMode = "live";
    session.dispatchApproved = true;
    session.gaps = [{ id: "dispatch:review", kind: "resource", status: "open",
      assessment: "New evidence", sourceLineIds: ["first"] }];
    const review = vi.fn().mockResolvedValue(true);
    const { rerender } = render(<I18nProvider><CallEvidence session={session} onReviewResponse={review} /></I18nProvider>);
    fireEvent.change(screen.getByLabelText("Response review note"), { target: { value: "Reviewed first update." } });
    rerender(<I18nProvider><CallEvidence session={{ ...session, gaps: [{
      ...session.gaps[0], sourceLineIds: ["first", "second"]
    }] }} onReviewResponse={review} /></I18nProvider>);
    expect(screen.getByRole("button", { name: "Review updated response evidence" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Reload latest response evidence" }));
    fireEvent.change(screen.getByLabelText("Response review note"), { target: { value: "Reviewed both updates." } });
    rerender(<I18nProvider><CallEvidence session={{ ...session, gaps: [{
      ...session.gaps[0], sourceLineIds: ["first", "second"]
    }] }} onReviewResponse={review} busy /></I18nProvider>);
    expect(screen.getByRole("button", { name: "Review updated response evidence" })).toBeDisabled();
    rerender(<I18nProvider><CallEvidence session={{ ...session, gaps: [{
      ...session.gaps[0], sourceLineIds: ["first", "second"]
    }] }} onReviewResponse={review} /></I18nProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Review updated response evidence" }));
    await waitFor(() => expect(review).toHaveBeenCalledWith("Reviewed both updates.", "second"));
  });

  it("records unrecognized synthetic reference findings and corrects reviews without double counting", async () => {
    const session = createSession(scenarios[0]);
    session.workflowMode = "live";
    session.assistanceMode = "shadow";
    session.callClosed = true;
    const onReview = vi.fn().mockResolvedValue(true);
    const view = render(<I18nProvider><CallEvidence session={session} onShadowReview={onReview} /></I18nProvider>);
    expect(screen.getByText("Current reviewed findings: 0")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Synthetic reference ID"), { target: { value: "case-1:turn-2" } });
    fireEvent.change(screen.getByLabelText("Reference language"), { target: { value: "Finnish" } });
    fireEvent.change(screen.getByLabelText("Output area"), { target: { value: "transcript" } });
    fireEvent.change(screen.getByLabelText("Reference finding"), { target: { value: "Breathing difficulty" } });
    fireEvent.change(screen.getByLabelText("Review outcome"), { target: { value: "omitted" } });
    fireEvent.change(screen.getByLabelText("Review explanation"), { target: { value: "No turn was recognized." } });
    fireEvent.click(screen.getByRole("button", { name: "Save synthetic review" }));
    await waitFor(() => expect(onReview).toHaveBeenCalledWith(expect.objectContaining({
      referenceId: "case-1:turn-2", referenceLanguage: "Finnish", area: "transcript",
      finding: "Breathing difficulty", outcome: "omitted"
    })));
    const first = {
      ...onReview.mock.calls[0][0], reviewedBy: "quality" as const, reviewedAt: session.createdAt
    };
    expect(first).not.toHaveProperty("sourceLineId");
    view.rerender(<I18nProvider><CallEvidence session={{ ...session, shadowReviews: [first] }}
      onShadowReview={onReview} /></I18nProvider>);
    expect(screen.getByText("Current reviewed findings: 1")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Correct this review" }));
    expect(screen.getByLabelText("Synthetic reference ID")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Review outcome"), { target: { value: "meaning-changed" } });
    fireEvent.change(screen.getByLabelText("Review explanation"), { target: { value: "A turn exists but its meaning differs." } });
    fireEvent.click(screen.getByRole("button", { name: "Save synthetic review" }));
    await waitFor(() => expect(onReview).toHaveBeenLastCalledWith(expect.objectContaining({
      supersedesId: first.id, outcome: "meaning-changed"
    })));
    const corrected = { ...onReview.mock.calls[1][0], reviewedBy: "quality" as const, reviewedAt: session.createdAt };
    view.rerender(<I18nProvider><CallEvidence session={{ ...session, shadowReviews: [first, corrected] }}
      onShadowReview={onReview} /></I18nProvider>);
    expect(screen.getByText("Current reviewed findings: 1")).toBeInTheDocument();
    expect(screen.getByText(/Finnish · n=1 · match: 0 · omitted: 0 · meaning-changed: 1/)).toBeInTheDocument();
  });

  it.each([["fi", "epävarma"], ["sv", "osäkert"]])("localizes uncertain shadow-review outcomes in %s", (language, label) => {
    localStorage.setItem(languageStorageKey, language);
    const session = { ...createSession(scenarios[0]), workflowMode: "live" as const,
      assistanceMode: "shadow" as const, callClosed: true };
    render(<I18nProvider><CallEvidence session={session} onShadowReview={vi.fn()} /></I18nProvider>);
    expect(screen.getByRole("option", { name: label })).toHaveValue("uncertain");
  });
});
