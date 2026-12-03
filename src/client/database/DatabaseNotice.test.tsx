import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DatabaseStatus } from "../../shared/types";
import { api, DatabaseStartError } from "../api";
import { I18nProvider, languageStorageKey, translate } from "../i18n";
import { DatabaseNotice } from "./DatabaseNotice";

const down = (control: DatabaseStatus["control"]): DatabaseStatus => ({ database: { status: "unavailable" }, control });
const stopped = down({ configured: true, state: "Stopped" });
const up: DatabaseStatus = { database: { status: "ok" }, control: { configured: true, state: "Ready" } };

const pass = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const mount = async () => {
  render(<I18nProvider><DatabaseNotice /></I18nProvider>);
  await pass(0);
};

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("the notice about a stopped database", () => {
  it.each(["en", "fi", "sv", "pl"] as const)("says the database is stopped and offers to start it, in %s", async language => {
    localStorage.setItem(languageStorageKey, language);
    vi.spyOn(api, "database").mockResolvedValue(stopped);
    await mount();
    const notice = screen.getByRole("complementary", { name: translate(language, "Database status") });
    expect(notice).toHaveTextContent(translate(language, "The database is stopped"));
    expect(notice).toHaveTextContent(translate(language, "Calls cannot be saved or reopened until it runs. Starting it takes about three minutes."));
    expect(screen.getByRole("button", { name: translate(language, "Start database") })).toBeEnabled();
  });

  it.each([
    ["the database works", up],
    ["there is nothing to start in this environment", down({ configured: false })]
  ])("says nothing when %s", async (_name, status) => {
    vi.spyOn(api, "database").mockResolvedValue(status);
    await mount();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  it("says nothing when the server does not answer with a status", async () => {
    vi.spyOn(api, "database").mockRejectedValue(new Error("not a status"));
    await mount();
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  it("starts the database when asked, replaces the button with progress, and says when saved calls work again", async () => {
    const database = vi.spyOn(api, "database").mockResolvedValue(stopped);
    const start = vi.spyOn(api, "startDatabase").mockResolvedValue({ state: "Starting" });
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Start database" }));
    await pass(0);
    expect(start).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: "Start database" })).not.toBeInTheDocument();
    // The button the keyboard was on is gone, so focus is on what the notice now says.
    expect(screen.getByRole("status")).toHaveFocus();
    const notice = screen.getByRole("complementary", { name: "Database status" });
    expect(notice).toHaveTextContent("Starting the database");
    expect(notice).toHaveTextContent("This takes about three minutes. The page updates by itself.");
    await pass(4000);
    expect(notice).toHaveTextContent("0:04");

    database.mockResolvedValue(down({ configured: true, state: "Ready" }));
    await pass(5000);
    expect(notice).toHaveTextContent("The database is running");
    expect(notice).toHaveTextContent("The application is reconnecting.");

    database.mockResolvedValue(up);
    await pass(5000);
    expect(screen.getByRole("complementary", { name: "Database status" })).toHaveTextContent("The database is ready");
    expect(screen.getByRole("complementary", { name: "Database status" })).toHaveTextContent("Saved calls work again.");
    await pass(8000);
    expect(screen.queryByRole("complementary")).not.toBeInTheDocument();
  });

  it("explains a start that did not go through and lets the person try again", async () => {
    vi.spyOn(api, "database").mockResolvedValue(stopped);
    vi.spyOn(api, "startDatabase").mockRejectedValue(new DatabaseStartError("busy"));
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Start database" }));
    await pass(0);
    expect(screen.getByRole("complementary", { name: "Database status" })).toHaveTextContent("The database server is changing state. Try again in a minute.");
    expect(screen.getByRole("button", { name: "Start database" })).toBeEnabled();
  });

  it("points to the workflow, without a button, where the application is not allowed to start the database", async () => {
    vi.spyOn(api, "database").mockResolvedValue(down({ configured: true, problem: "not-permitted" }));
    await mount();
    const notice = screen.getByRole("complementary", { name: "Database status" });
    expect(notice).toHaveTextContent("This application is not allowed to start it. Run the Start database workflow instead.");
    expect(screen.queryByRole("button", { name: "Start database" })).not.toBeInTheDocument();
  });

  it("says Azure could not be asked, without a button, and keeps checking", async () => {
    const database = vi.spyOn(api, "database").mockResolvedValue(down({ configured: true, problem: "unreachable" }));
    await mount();
    expect(screen.getByRole("complementary", { name: "Database status" })).toHaveTextContent("Azure did not say what the database server is doing. Checking again shortly.");
    expect(screen.queryByRole("button", { name: "Start database" })).not.toBeInTheDocument();
    await pass(5000);
    expect(database).toHaveBeenCalledTimes(2);
  });
});
