import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useHotkeys, type Hotkey } from "./useHotkeys";

function Harness({ hotkeys }: { hotkeys: Hotkey[] }) {
  useHotkeys(hotkeys);
  return <div><input aria-label="note" /><textarea aria-label="long note" /><button type="button">go</button></div>;
}

afterEach(cleanup);

describe("useHotkeys", () => {
  it("fires a single-key shortcut anywhere except in a text field", () => {
    const answer = vi.fn();
    const { getByLabelText, getByText } = render(<Harness hotkeys={[{ key: "a", handler: answer }]} />);
    fireEvent.keyDown(document.body, { key: "a" });
    fireEvent.keyDown(getByText("go"), { key: "A" });
    expect(answer).toHaveBeenCalledTimes(2);
    fireEvent.keyDown(getByLabelText("note"), { key: "a" });
    fireEvent.keyDown(getByLabelText("long note"), { key: "a" });
    expect(answer).toHaveBeenCalledTimes(2);
  });

  it("lets a key that cannot be typed fire inside a text field when it asks to", () => {
    const close = vi.fn();
    const { getByLabelText } = render(<Harness hotkeys={[{ key: "Escape", inText: true, handler: close }]} />);
    fireEvent.keyDown(getByLabelText("note"), { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("separates Shift+Enter from Enter and Ctrl or Command+K from a plain k", () => {
    const confirm = vi.fn();
    const alert = vi.fn();
    const palette = vi.fn();
    render(<Harness hotkeys={[
      { key: "Enter", handler: confirm },
      { key: "Enter", shift: true, handler: alert },
      { key: "k", mod: true, inText: true, handler: palette }
    ]} />);
    fireEvent.keyDown(document.body, { key: "Enter" });
    fireEvent.keyDown(document.body, { key: "Enter", shiftKey: true });
    fireEvent.keyDown(document.body, { key: "k" });
    fireEvent.keyDown(document.body, { key: "k", ctrlKey: true });
    fireEvent.keyDown(document.body, { key: "k", metaKey: true });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(alert).toHaveBeenCalledTimes(1);
    expect(palette).toHaveBeenCalledTimes(2);
  });

  it("matches a printable symbol such as ? however Shift is reported", () => {
    const help = vi.fn();
    render(<Harness hotkeys={[{ key: "?", handler: help }]} />);
    fireEvent.keyDown(document.body, { key: "?", shiftKey: true });
    fireEvent.keyDown(document.body, { key: "?" });
    expect(help).toHaveBeenCalledTimes(2);
  });

  it("skips a shortcut while it is switched off, and ignores Alt combinations", () => {
    const hold = vi.fn();
    const { rerender } = render(<Harness hotkeys={[{ key: "h", when: false, handler: hold }]} />);
    fireEvent.keyDown(document.body, { key: "h" });
    expect(hold).not.toHaveBeenCalled();
    rerender(<Harness hotkeys={[{ key: "h", when: true, handler: hold }]} />);
    fireEvent.keyDown(document.body, { key: "h", altKey: true });
    expect(hold).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: "h" });
    expect(hold).toHaveBeenCalledTimes(1);
  });

  it("stops listening when the component unmounts", () => {
    const handler = vi.fn();
    const { unmount } = render(<Harness hotkeys={[{ key: "a", handler }]} />);
    unmount();
    fireEvent.keyDown(document.body, { key: "a" });
    expect(handler).not.toHaveBeenCalled();
  });

  it("lets a handler decline a key, so the focused control keeps what it does with it", () => {
    const declined = vi.fn(() => false as const);
    const taken = vi.fn();
    const { getByText } = render(<Harness hotkeys={[{ key: "Enter", handler: declined }, { key: "Enter", handler: taken }]} />);
    const event = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    getByText("go").dispatchEvent(event);
    expect(declined).toHaveBeenCalledTimes(1);
    // The next shortcut for the same key is tried, and the key is prevented only because that one took it.
    expect(taken).toHaveBeenCalledTimes(1);
    expect(event.defaultPrevented).toBe(true);

    const alone = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    cleanup();
    render(<Harness hotkeys={[{ key: "Enter", handler: declined }]} />);
    document.body.dispatchEvent(alone);
    expect(alone.defaultPrevented).toBe(false);
  });

  it("can be told to leave single letters alone, and still answers to keys with a name", () => {
    localStorage.setItem("northstar112.operator-letter-keys", "off");
    try {
      const answer = vi.fn();
      const arm = vi.fn();
      const palette = vi.fn();
      render(<Harness hotkeys={[{ key: "a", handler: answer }, { key: "Enter", shift: true, handler: arm }, { key: "k", mod: true, handler: palette }]} />);
      fireEvent.keyDown(document.body, { key: "a" });
      fireEvent.keyDown(document.body, { key: "Enter", shiftKey: true });
      fireEvent.keyDown(document.body, { key: "k", ctrlKey: true });
      expect(answer).not.toHaveBeenCalled();
      expect(arm).toHaveBeenCalledTimes(1);
      expect(palette).toHaveBeenCalledTimes(1);
    } finally {
      localStorage.removeItem("northstar112.operator-letter-keys");
    }
  });

  it("leaves the keyboard to an open dialog, so a shortcut behind it cannot fire", () => {
    const answer = vi.fn();
    render(<Harness hotkeys={[{ key: "a", handler: answer }]} />);
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    document.body.append(dialog);
    fireEvent.keyDown(document.body, { key: "a" });
    expect(answer).not.toHaveBeenCalled();
    dialog.remove();
    fireEvent.keyDown(document.body, { key: "a" });
    expect(answer).toHaveBeenCalledTimes(1);
  });
});
