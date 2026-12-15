import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n";
import { TableScroll } from "./TableScroll";

/** jsdom has no layout: the widths the region reports and the observer that tells it to measure again are stood in for. */
const sizes = { scrollWidth: 0, clientWidth: 0 };

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  Object.defineProperty(HTMLElement.prototype, "scrollWidth", { configurable: true, get: () => sizes.scrollWidth });
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => sizes.clientWidth });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(HTMLElement.prototype, "scrollWidth");
  Reflect.deleteProperty(HTMLElement.prototype, "clientWidth");
});

const show = () => render(<I18nProvider><TableScroll label="Prices"><table><tbody><tr><td>x</td></tr></tbody></table></TableScroll></I18nProvider>);

describe("a table that scrolls sideways (RF-53)", () => {
  it("is a region, a stop for the keyboard and says so while a column is out of sight, by one rule: one pixel counts", () => {
    for (const [scrollWidth, clientWidth] of [[500, 300], [301, 300]]) {
      Object.assign(sizes, { scrollWidth, clientWidth });
      show();
      const region = screen.getByRole("region", { name: "Prices" });
      expect(region.getAttribute("tabindex"), `${scrollWidth} in ${clientWidth}`).toBe("0");
      expect(screen.getByText("Scroll sideways to see every column.")).toBeInTheDocument();
      cleanup();
    }
  });

  it("is neither a region nor a stop for the keyboard, and says nothing, while everything fits", () => {
    Object.assign(sizes, { scrollWidth: 300, clientWidth: 300 });
    const { container } = show();
    expect(screen.queryByRole("region")).toBeNull();
    expect(container.querySelector("[tabindex]")).toBeNull();
    expect(screen.queryByText("Scroll sideways to see every column.")).toBeNull();
    expect(screen.getByRole("table")).toBeInTheDocument();
  });
});
