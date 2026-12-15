import { describe, expect, it } from "vitest";
import { createFormat } from "../capacity/format";
import { pointsLabel, pointsText, shareText } from "./show";

const fmt = createFormat("en-GB");

describe("figures that do not claim more than the simulation knows", () => {
  it("shows a share just under 100 % as over 99.9 %, and an exact 100 % too: a few simulated days do not prove that nobody is left out", () => {
    expect(shareText(fmt, 0.99996, 1)).toBe(">99.9%");
    expect(shareText(fmt, 0.9951, 0)).toBe(">99%");
    expect(shareText(fmt, 1, 1)).toBe(">99.9%");
    expect(shareText(fmt, 1, 0)).toBe(">99%");
    expect(shareText(fmt, 0.9984, 1)).toBe("99.8%");
  });

  it("shows a share that is small but not zero as under the least it can show, never as 0.0 %", () => {
    expect(shareText(fmt, 0.00004, 1)).toBe("<0.1%");
    expect(shareText(fmt, 0, 1)).toBe("0.0%");
    expect(shareText(fmt, 0.0042, 1)).toBe("0.4%");
  });

  it("writes a difference in points with its sign, and a true minus", () => {
    expect(pointsText(fmt, 0.204)).toBe("+20");
    expect(pointsText(fmt, -0.031)).toBe("−3");
    expect(pointsText(fmt, 0.001)).toBe("±0");
    expect(pointsText(fmt, 0.0123, 1)).toBe("+1.2");
  });

  it("gives the unit its singular for one point and its plural for the rest", () => {
    const tr = (text: string): string => text;
    expect(pointsLabel(fmt, tr, 0.012)).toBe("+1 point");
    expect(pointsLabel(fmt, tr, -0.01)).toBe("−1 point");
    expect(pointsLabel(fmt, tr, 0.204)).toBe("+20 points");
    expect(pointsLabel(fmt, tr, 0.001)).toBe("±0 points");
  });
});
