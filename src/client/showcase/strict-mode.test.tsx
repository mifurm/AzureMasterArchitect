import { StrictMode } from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { labs } from "./registry";
import { BenchmarkLab } from "./truth";

// main.tsx wraps the app in StrictMode, so every effect runs twice in development. Labs must survive that.
describe("showcase labs under React Strict Mode", () => {
  beforeEach(() => {
    localStorage.clear();
    window.scrollTo = vi.fn();
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("offline"));
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it.each(labs.map((entry) => [entry.meta.id, entry] as const))("renders %s", (_id, entry) => {
    const { Component } = entry;
    render(<StrictMode><I18nProvider><Component /></I18nProvider></StrictMode>);
    expect(screen.getAllByRole("heading").length).toBeGreaterThan(0);
  });

  it("finishes a benchmark run instead of staying on Running…", async () => {
    render(<StrictMode><I18nProvider><BenchmarkLab defaultCallsPerLanguage={2} /></I18nProvider></StrictMode>);
    fireEvent.click(screen.getByRole("button", { name: "Run the benchmark" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Export JSON" })).toBeEnabled(), { timeout: 10_000 });
    expect(screen.getByRole("button", { name: "Run the benchmark" })).toBeEnabled();
  });
});
