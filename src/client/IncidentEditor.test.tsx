import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { IncidentRecord } from "../shared/types";
import { I18nProvider } from "./i18n";
import { IncidentEditor } from "./IncidentEditor";

const record: IncidentRecord = {
  id: "record-test", classification: "Synthetic test", summary: "Original statement",
  location: "Synthetic location", caller: "Synthetic caller", people: "Unknown",
  hazards: "Unknown", response: "No decision", completeness: 70, status: "draft",
  unconfirmedFields: ["People", "Hazards"], revision: 3, fieldSources: { summary: ["source-turn"] }
};

describe("incident correction and independent review", () => {
  beforeEach(() => localStorage.clear());
  afterEach(cleanup);

  it("saves only changed fields against the captured draft revision", async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    render(<I18nProvider><IncidentEditor record={record} role="operator" canEdit liveOpen={false} busy={false}
      onSave={onSave} onApprove={vi.fn()} /></I18nProvider>);
    fireEvent.change(screen.getByLabelText("Summary"), { target: { value: "Reviewed correction" } });
    fireEvent.click(screen.getByRole("button", { name: "Save record corrections" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ summary: "Reviewed correction" }, 3));
  });

  it("preserves unsaved typing and original base revision across provider updates and a rejected save", async () => {
    const onSave = vi.fn().mockResolvedValue(false);
    const onApprove = vi.fn();
    const view = render(<I18nProvider><IncidentEditor record={record} role="operator" canEdit liveOpen={false} busy={false}
      onSave={onSave} onApprove={onApprove} /></I18nProvider>);
    fireEvent.change(screen.getByLabelText("Summary"), { target: { value: "Unsaved correction" } });
    view.rerender(<I18nProvider><IncidentEditor record={{ ...record, summary: "A new provider draft", revision: 4 }}
      role="operator" canEdit liveOpen={false} busy={false} onSave={onSave} onApprove={onApprove} /></I18nProvider>);
    expect(screen.getByLabelText("Summary")).toHaveValue("Unsaved correction");
    fireEvent.click(screen.getByRole("button", { name: "Save record corrections" }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ summary: "Unsaved correction" }, 3));
    expect(screen.getByLabelText("Summary")).toHaveValue("Unsaved correction");
    fireEvent.click(screen.getByRole("button", { name: "Reload latest draft" }));
    await waitFor(() => expect(screen.getByLabelText("Summary")).toHaveValue("A new provider draft"));
  });

  it("requires every uncertainty and a note before separate approval", async () => {
    const onApprove = vi.fn().mockResolvedValue(true);
    render(<I18nProvider><IncidentEditor record={record} role="operator" canEdit liveOpen={false} busy={false}
      onSave={vi.fn()} onApprove={onApprove} /></I18nProvider>);
    const approve = screen.getByRole("button", { name: "Review and approve record" });
    expect(approve).toBeDisabled();
    for (const checkbox of screen.getAllByRole("checkbox")) fireEvent.click(checkbox);
    expect(approve).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Review note and unresolved information"), {
      target: { value: "Remaining people and hazards are explicitly unknown." }
    });
    expect(approve).toBeEnabled();
    fireEvent.click(approve);
    await waitFor(() => expect(onApprove).toHaveBeenCalledWith({
      role: "operator", acknowledgedFields: ["People", "Hazards"],
      note: "Remaining people and hazards are explicitly unknown.", expectedRevision: 3
    }));
  });

  it("keeps a live record unapproved and non-operational viewers read-only", () => {
    const props = { record: { ...record, unconfirmedFields: [] }, role: "operator" as const, canEdit: true,
      liveOpen: true, busy: false, onSave: vi.fn(), onApprove: vi.fn() };
    const view = render(<I18nProvider><IncidentEditor {...props} /></I18nProvider>);
    expect(screen.getByRole("button", { name: "Review and approve record" })).toBeDisabled();
    view.rerender(<I18nProvider><IncidentEditor {...props} role="quality" canEdit={false} liveOpen={false} /></I18nProvider>);
    expect(screen.getByLabelText("Summary")).toHaveAttribute("readonly");
    expect(screen.getByRole("button", { name: "Review and approve record" })).toBeDisabled();
  });
});
