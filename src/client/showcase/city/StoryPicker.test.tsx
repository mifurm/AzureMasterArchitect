import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n";
import { StoryPicker } from "./StoryPicker";

afterEach(() => { cleanup(); localStorage.clear(); });

describe("the choice of call", () => {
  it("moves the focus along the calls with the arrow keys, Home and End, without choosing one and without leaving the chapter", () => {
    const pick = vi.fn();
    const keys = vi.fn();
    // The Showcase reads the arrow keys on the window as a move to another chapter.
    window.addEventListener("keydown", keys);
    render(<I18nProvider><StoryPicker value="emergency" onPick={pick} /></I18nProvider>);
    const [first, second, third] = screen.getAllByRole("button");
    first.focus();
    fireEvent.keyDown(first, { key: "ArrowRight" });
    expect(second).toHaveFocus();
    fireEvent.keyDown(second, { key: "ArrowLeft" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "ArrowLeft" });
    expect(third).toHaveFocus();
    fireEvent.keyDown(third, { key: "Home" });
    expect(first).toHaveFocus();
    fireEvent.keyDown(first, { key: "End" });
    expect(third).toHaveFocus();
    expect(pick).not.toHaveBeenCalled();
    expect(keys).not.toHaveBeenCalled();

    // Other keys are nobody's business here.
    fireEvent.keyDown(third, { key: "Escape" });
    expect(keys).toHaveBeenCalledTimes(1);
    window.removeEventListener("keydown", keys);
  });
});
