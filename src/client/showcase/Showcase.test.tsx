import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../i18n";
import { Showcase } from "./Showcase";

const mount = () => render(<I18nProvider><Showcase /></I18nProvider>);

describe("Showcase shell", () => {
  beforeEach(() => {
    localStorage.clear();
    window.scrollTo = vi.fn();
  });
  afterEach(cleanup);

  it("opens on an overview whose headline numbers carry their provenance", () => {
    mount();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Every operator-minute back.");
    const strip = screen.getByRole("region", { name: "Headline numbers" });
    expect(within(strip).getAllByText("PUBLISHED")).toHaveLength(2);
    expect(within(strip).getAllByText("MODELLED")).toHaveLength(2);
    expect(within(strip).getByText("5,330 → 6,100")).toBeInTheDocument();
  });

  it("walks the story with the arrow keys and returns to the overview with Escape", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: /Start the story/ }));
    expect(screen.getByRole("button", { name: /Your numbers/ })).toHaveAttribute("aria-current", "step");
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.getByRole("button", { name: /The same call, twice/ })).toHaveAttribute("aria-current", "step");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Every operator-minute back.");
  });

  it("shows presenter notes on demand", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: /Start the story/ }));
    expect(screen.queryByRole("complementary", { name: "Presenter notes" })).not.toBeInTheDocument();
    fireEvent.keyDown(window, { key: "n" });
    expect(screen.getByRole("complementary", { name: "Presenter notes" })).toBeInTheDocument();
  });
});
