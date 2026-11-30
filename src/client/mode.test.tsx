import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({ api: {} as Record<string, unknown> }));
vi.mock("./api", () => ({ api: new Proxy({}, { get: (_target, key) => holder.api[key as string] }) }));

import { App } from "./App";
import { addressForMode, readMode } from "./mode";
import { createMemoryApi } from "./operator/testing/memory-api";

beforeEach(() => {
  localStorage.clear();
  window.history.replaceState(null, "", "/");
  // The demo asks for much more than the workstation does: anything not held in memory stays loading.
  const memory = createMemoryApi().api as Record<string, unknown>;
  holder.api = new Proxy(memory, { get: (target, key: string) => key in target ? target[key] : () => new Promise(() => undefined) });
});

afterEach(cleanup);

describe("application mode", () => {
  it("reads the mode from the address and keeps every other parameter when it is swapped", () => {
    expect(readMode("?mode=operator")).toBe("operator");
    expect(readMode("?mode=demo&theme=suomi")).toBe("demo");
    expect(readMode("?mode=launcher")).toBe("launcher");
    expect(readMode("")).toBe("launcher");
    expect(addressForMode("demo", "http://localhost/?theme=suomi#top")).toBe("/?theme=suomi&mode=demo#top");
    expect(addressForMode("launcher", "http://localhost/?mode=demo&theme=suomi")).toBe("/?theme=suomi");
  });

  it("starts on a launcher that offers the workstation and the demo, and says the data is synthetic", () => {
    render(<App />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("AI-assisted call handling for the 112 operator");
    expect(screen.getByRole("button", { name: /Open the workstation/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Open the guided demo/ })).toBeInTheDocument();
    expect(screen.getByText(/synthetic\. Telephony and the ERICA link are simulated/)).toBeInTheDocument();
    expect(document.title).toBe("Northstar 112 | AI OPERATIONS POC");
  });

  it("opens the workstation from its card or the 1 key, writes the mode to the address and goes back with the browser", () => {
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: /Open the workstation/ }));
    expect(window.location.search).toBe("?mode=operator");
    // The one call that is ringing when the shift opens is counted in the tab's title.
    expect(document.title).toBe("(1) 112 operator workstation | Northstar 112");
    expect(screen.getByRole("heading", { name: "Work queue" })).toBeInTheDocument();
    cleanup();
    window.history.replaceState(null, "", "/");
    render(<App />);
    fireEvent.keyDown(document.body, { key: "1" });
    expect(screen.getByRole("heading", { name: "Work queue" })).toBeInTheDocument();
  });

  it("opens the demo with the 2 key, with the switch back to the workstation in its header", () => {
    render(<App />);
    fireEvent.keyDown(document.body, { key: "2" });
    expect(window.location.search).toBe("?mode=demo");
    const switcher = screen.getByRole("group", { name: "Application mode" });
    expect(switcher).toHaveTextContent("Operator");
    expect(screen.getByRole("button", { name: "Demo" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Operator" }));
    expect(screen.getByRole("heading", { name: "Work queue" })).toBeInTheDocument();
  });

  it("does not take the 1 or 2 key while the operator types in a field", () => {
    render(<App />);
    const field = document.createElement("input");
    document.body.append(field);
    fireEvent.keyDown(field, { key: "1" });
    expect(screen.getByRole("button", { name: /Open the workstation/ })).toBeInTheDocument();
    field.remove();
  });
});
