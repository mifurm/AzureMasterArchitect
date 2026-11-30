import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n";
import { Dialog } from "./Dialog";
import { useKeyboardContinuity } from "./continuity";

/** In steps, each inside its own act, because React renders between timers in a browser but only when an act ends in a test. */
const advance = async (milliseconds: number) => {
  for (let left = milliseconds; left > 0; left -= 100) await act(async () => { await vi.advanceTimersByTimeAsync(Math.min(100, left)); });
};

/** A control that does its work and then goes away, as Answer next call, Approve and Back to the list do. */
function Disappearing({ how, next }: { how: "disable" | "remove" | "hide"; next?: string }) {
  useKeyboardContinuity();
  const [done, setDone] = useState(false);
  return (
    <div className="op-app">
      <main id="op-main" tabIndex={-1}>
        {!(done && how === "remove") && (
          <button type="button" id="origin" data-focus-next={next} disabled={done && how === "disable"} hidden={done && how === "hide"} onClick={() => window.setTimeout(() => setDone(true), 250)}>Do it</button>
        )}
        <button type="button" id="elsewhere">Elsewhere</button>
        <button type="button" id="successor">Successor</button>
      </main>
    </div>
  );
}

const press = (element: HTMLElement) => {
  element.focus();
  fireEvent.keyDown(element, { key: "Enter" });
  fireEvent.click(element);
};

beforeEach(() => vi.useFakeTimers());
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("keyboard continuity", () => {
  it.each(["disable", "remove"] as const)("hands the keyboard to the main region when the control goes away (%s)", async how => {
    render(<Disappearing how={how} />);
    press(document.getElementById("origin")!);
    await advance(1000);
    expect(document.activeElement).toBe(document.getElementById("op-main"));
  });

  it("hands it to the control's declared successor instead, when there is one", async () => {
    render(<Disappearing how="disable" next="#successor" />);
    press(document.getElementById("origin")!);
    await advance(1000);
    expect(document.activeElement).toBe(document.getElementById("successor"));
  });

  it("never takes focus the operator has put somewhere else in the meantime", async () => {
    render(<Disappearing how="disable" />);
    press(document.getElementById("origin")!);
    await advance(100);
    document.getElementById("elsewhere")!.focus();
    await advance(1000);
    expect(document.activeElement).toBe(document.getElementById("elsewhere"));
  });

  it("does nothing for a control that stays, and stops watching after a few seconds", async () => {
    render(<Disappearing how="disable" />);
    const origin = document.getElementById("origin")!;
    origin.focus();
    fireEvent.keyDown(origin, { key: "Enter" });
    await advance(5000);
    expect(document.activeElement).toBe(origin);
    // Long after the watch has ended, a control that goes away is not the net's business.
    fireEvent.click(origin);
    await advance(1000);
    expect(document.activeElement).not.toBe(document.getElementById("op-main"));
  });
});

describe("dialog focus", () => {
  function Question({ onClose }: { onClose(): void }) {
    const [asked, setAsked] = useState(false);
    return (
      <div className="op-app">
        <main id="op-main" tabIndex={-1}>
          <Dialog title="Restart" onClose={onClose} footer={<button type="button" data-autofocus>Done</button>}>
            {asked ? <button type="button" onClick={() => setAsked(false)}>Cancel</button> : <button type="button" id="ask" onClick={() => setAsked(true)}>Restart the shift</button>}
          </Dialog>
        </main>
      </div>
    );
  }

  it("brings focus back inside when the control that had it is replaced, and Escape keeps working wherever focus has landed", async () => {
    const close = vi.fn();
    render(<I18nProvider><Question onClose={close} /></I18nProvider>);
    const ask = screen.getByRole("button", { name: "Restart the shift" });
    ask.focus();
    fireEvent.click(ask);
    await advance(0);
    // The pressed button is gone: focus is inside the dialog, not on the page behind it.
    expect(screen.getByRole("dialog").contains(document.activeElement)).toBe(true);
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("returns focus to the main region when what opened the dialog is no longer there", () => {
    function Opening() {
      const [open, setOpen] = useState(false);
      const [gone, setGone] = useState(false);
      return (
        <div className="op-app">
          <main id="op-main" tabIndex={-1}>
            {!gone && <button type="button" onClick={() => setOpen(true)}>Open</button>}
            {open && <Dialog title="Help" onClose={() => setOpen(false)}><button type="button" onClick={() => setGone(true)}>Remove the opener</button></Dialog>}
          </main>
        </div>
      );
    }
    render(<I18nProvider><Opening /></I18nProvider>);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.click(opener);
    fireEvent.click(screen.getByRole("button", { name: "Remove the opener" }));
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.activeElement).toBe(document.getElementById("op-main"));
  });
});
