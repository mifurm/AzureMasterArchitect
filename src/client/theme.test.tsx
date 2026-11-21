import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider, languageStorageKey } from "./i18n";
import { defaultTheme, themeStorageKey, ThemeProvider } from "./theme";
import { ThemeGallery, ThemeSwitcher } from "./ThemePicker";

const mount = () => render(
  <StrictMode>
    <ThemeProvider><I18nProvider><ThemeSwitcher /><ThemeGallery /></I18nProvider></ThemeProvider>
  </StrictMode>
);
const applied = () => document.documentElement.dataset.theme;
const swatch = (name: string) => within(screen.getByRole("radiogroup")).getByRole("radio", { name });

beforeEach(() => {
  localStorage.clear();
  delete document.documentElement.dataset.theme;
  window.history.replaceState(null, "", "/");
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("UI theme provider and picker", () => {
  it("starts in the default theme without writing a preference nobody made", () => {
    mount();
    expect(applied()).toBe(defaultTheme);
    expect(swatch("Aurora")).toBeChecked();
    expect(localStorage.getItem(themeStorageKey)).toBeNull();
  });

  it("applies and remembers a chosen theme, including after a reload", () => {
    const first = mount();
    fireEvent.click(swatch("Suomi"));
    expect(applied()).toBe("suomi");
    expect(localStorage.getItem(themeStorageKey)).toBe("suomi");
    expect(screen.getByRole("radiogroup")).toHaveAccessibleName("Theme · Suomi");
    first.unmount();
    mount();
    expect(applied()).toBe("suomi");
    expect(swatch("Suomi")).toBeChecked();
  });

  it("lets the gallery cards choose a theme and shows which one is in use", () => {
    mount();
    const polar = screen.getByRole("button", { name: /Polar night/ });
    expect(polar).toHaveAttribute("aria-pressed", "false");
    expect(within(screen.getByRole("button", { name: /Aurora/ })).getByText("In use")).toBeInTheDocument();
    fireEvent.click(polar);
    expect(applied()).toBe("kaamos");
    expect(polar).toHaveAttribute("aria-pressed", "true");
    expect(swatch("Polar night")).toBeChecked();
  });

  it("falls back to the default theme when the saved value is not a known theme", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    localStorage.setItem(themeStorageKey, "neon");
    mount();
    expect(applied()).toBe(defaultTheme);
    expect(warn).toHaveBeenCalledWith("Unsupported saved UI theme:", "neon");
  });

  it("opens demo links in the theme named by ?theme= and keeps it for next time", () => {
    localStorage.setItem(themeStorageKey, "kesa");
    window.history.replaceState(null, "", "/?theme=kaamos");
    mount();
    expect(applied()).toBe("kaamos");
    expect(localStorage.getItem(themeStorageKey)).toBe("kaamos");
  });

  it("ignores an unknown ?theme= value", () => {
    localStorage.setItem(themeStorageKey, "kesa");
    window.history.replaceState(null, "", "/?theme=rainbow");
    mount();
    expect(applied()).toBe("kesa");
  });

  it("still switches theme when the browser refuses to store the preference", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    mount();
    fireEvent.click(swatch("Summer"));
    expect(applied()).toBe("kesa");
    expect(warn).toHaveBeenCalledWith("UI theme preference could not be saved:", expect.any(Error));
  });

  it("names the themes in Finnish and shows the Finnish name beside the translation elsewhere", () => {
    localStorage.setItem(languageStorageKey, "fi");
    const finnish = mount();
    expect(screen.getByRole("radiogroup")).toHaveAccessibleName("Teema · Revontuli");
    for (const name of ["Revontuli", "Suomi", "Kesä", "Kaamos"]) expect(swatch(name)).toBeInTheDocument();
    finnish.unmount();
    localStorage.setItem(languageStorageKey, "en");
    mount();
    expect(within(screen.getByRole("button", { name: /Summer/ })).getByText("Kesä")).toHaveAttribute("lang", "fi");
  });

  it("works without a provider by keeping the default theme", () => {
    render(<I18nProvider><ThemeSwitcher /></I18nProvider>);
    fireEvent.click(swatch("Suomi"));
    expect(localStorage.getItem(themeStorageKey)).toBeNull();
    expect(swatch("Aurora")).toBeChecked();
  });
});
