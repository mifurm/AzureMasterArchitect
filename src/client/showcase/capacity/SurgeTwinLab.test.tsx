import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider, languageStorageKey } from "../../i18n";
import { defaultTwinSettings, runTwin } from "../../../shared/ministry/capacity/twin";
import { CalibrationCard } from "./CalibrationCard";
import { createFormat } from "./format";
import { SurgeTwinLab, surgeTwinMeta } from "./index";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

const mount = () => render(<I18nProvider><SurgeTwinLab replications={6} autoPlay={false} /></I18nProvider>);

const tile = (column: "Without AI" | "With AI", label: string) => screen.getByRole("group", { name: `${column} · ${label}` });
const kpi = (column: "Without AI" | "With AI", label: string) => Number(tile(column, label).getAttribute("data-value"));

const card = (title: string) => {
  const article = screen.getByRole("heading", { name: title }).closest("article");
  if (!article) throw new Error(`The ${title} card is missing`);
  return within(article);
};

const statValue = (label: string): string => {
  const text = screen.getByText(label).closest(".k-stat")?.querySelector(".k-stat-value")?.textContent;
  if (!text) throw new Error(`No value for ${label}`);
  return text;
};
const euroMillions = (text: string) => Number(text.replace(/[^0-9.]/g, ""));

describe("surge twin lab", () => {
  it("renders a meaningful normal day before any interaction", () => {
    const { container } = mount();
    expect(container.querySelector('[data-lab="surge-twin"]')).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Surge twin" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Normal day" })).toHaveAttribute("aria-pressed", "true");

    const without = kpi("Without AI", "Mean answer time");
    expect(without).toBeGreaterThan(4);
    expect(without).toBeLessThan(8);
    expect(kpi("With AI", "Mean answer time")).toBeLessThanOrEqual(without);
    expect(kpi("Without AI", "Answered within 30 s")).toBeGreaterThan(96);
    expect(kpi("Without AI", "Notifications per duty FTE")).toBe(5330);
    expect(kpi("With AI", "Notifications per duty FTE")).toBeGreaterThan(5330);
    expect(screen.getAllByRole("img", { name: /calls waiting/ }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByRole("table").length).toBeGreaterThanOrEqual(4);
    expect(within(tile("Without AI", "Mean answer time")).getByText("On target")).toBeInTheDocument();
    expect(within(tile("Without AI", "Notifications per duty FTE")).getByText("Misses the target")).toBeInTheDocument();
  });

  it("tags every KPI tile and the efficiency baseline with the right provenance", () => {
    mount();
    for (const label of ["MODELLED", "PUBLISHED", "TARGET", "PILOT WILL MEASURE"]) {
      expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    }
    for (const element of document.querySelectorAll("[data-kpi]")) expect(element.querySelector(".k-badge")).not.toBeNull();
    expect(within(tile("Without AI", "Notifications per duty FTE")).getByText("PUBLISHED")).toBeInTheDocument();
    expect(within(tile("With AI", "Notifications per duty FTE")).getByText("MODELLED")).toBeInTheDocument();
    expect(within(tile("With AI", "Mean answer time")).getByText("TARGET")).toBeInTheDocument();
  });

  it("states the two calibration targets, shows the fit and cites the sources", () => {
    mount();
    const calibration = card("Calibration");
    expect(calibration.getByText(/the only two calibration targets/)).toBeInTheDocument();
    expect(calibration.getByText("6 s mean")).toBeInTheDocument();
    expect(calibration.getByText("98% ≤ 30 s")).toBeInTheDocument();
    expect(calibration.getAllByText("PUBLISHED").length).toBeGreaterThanOrEqual(3);
    expect(calibration.getAllByText("MODELLED").length).toBeGreaterThanOrEqual(3);
    expect(calibration.getByText("Seat factor (fitted)")).toBeInTheDocument();
    expect(calibration.getByText("Ring and connect time (fitted)")).toBeInTheDocument();
    const links = calibration.getAllByRole("link").map((link) => link.getAttribute("href") ?? "");
    expect(links).toContain("https://112.fi/tilinpaatos-2025");
    expect(links.some((href) => href.includes("intermin.fi"))).toBe(true);
    const rows = within(calibration.getByRole("table")).getAllByRole("row");
    expect(rows).toHaveLength(4);
    expect(within(rows[1]).getByText("6 s")).toBeInTheDocument();
    expect(within(rows[2]).getByText("98%")).toBeInTheDocument();
    expect(within(rows[3]).getByText("13% (2024)")).toBeInTheDocument();
    expect(within(rows[3]).getByText("not fitted")).toBeInTheDocument();
  });

  it("runs the sick-leave preset: speed degrades without AI and AI keeps the mean at or below the unassisted mean", () => {
    mount();
    const normalMean = kpi("Without AI", "Mean answer time");
    const normalWithin = kpi("Without AI", "Answered within 30 s");

    fireEvent.click(screen.getByRole("button", { name: "15% sick leave" }));
    expect(screen.getByRole("button", { name: "15% sick leave" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Normal day" })).toHaveAttribute("aria-pressed", "false");

    const without = kpi("Without AI", "Mean answer time");
    const withAi = kpi("With AI", "Mean answer time");
    expect(withAi).toBeLessThanOrEqual(without);
    expect(withAi).toBeLessThan(without);
    expect(without).toBeGreaterThan(normalMean * 1.5);
    expect(kpi("Without AI", "Answered within 30 s")).toBeLessThan(normalWithin);
    expect(kpi("With AI", "Answered within 30 s")).toBeGreaterThan(kpi("Without AI", "Answered within 30 s"));
    expect(kpi("With AI", "95th percentile answer time")).toBeLessThan(kpi("Without AI", "95th percentile answer time"));
    expect(within(tile("Without AI", "Mean answer time")).getByText(/Misses the target|Near miss|Too close to call/)).toBeInTheDocument();
    expect(screen.getByText(/^15% sick leave: without AI/)).toBeInTheDocument();
  });

  it("shows a failure openly: a 5-minute alert spike overwhelms the network even with AI", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "FI-Alert-style spike" }));
    expect(kpi("Without AI", "Mean answer time")).toBeGreaterThan(30);
    expect(kpi("With AI", "Mean answer time")).toBeLessThan(kpi("Without AI", "Mean answer time"));
    expect(kpi("With AI", "Mean answer time")).toBeGreaterThan(10);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Even with AI the speed targets are missed");
    expect(within(tile("With AI", "Mean answer time")).getByText("Misses the target")).toBeInTheDocument();
  });

  it("marks the results stale when a control moves, and refreshes them on Run", () => {
    mount();
    expect(screen.getByText(/Results are current/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Sick leave/), { target: { value: "20" } });
    expect(screen.getByText(/Settings changed since the last run/)).toBeInTheDocument();
    expect(screen.getByText(/Custom scenario: 20% of the planned seats are empty all day\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Normal day" })).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(screen.getByRole("button", { name: "Run simulation" }));
    expect(screen.getByText(/Results are current/)).toBeInTheDocument();
    expect(screen.queryByText(/Settings changed since the last run/)).not.toBeInTheDocument();
    expect(kpi("Without AI", "Mean answer time")).toBeGreaterThan(10);
    expect(screen.getByText(/^Custom scenario: without AI/)).toBeInTheDocument();
  });

  it("changes the AI hypothesis: with no handling reduction and no deflection the AI no longer helps", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "15% sick leave" }));
    const helped = kpi("With AI", "Mean answer time");
    fireEvent.change(screen.getByLabelText(/^Handling-time reduction/), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText(/^Non-belonging calls resolved/), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Run simulation" }));
    expect(kpi("With AI", "Mean answer time")).toBeCloseTo(kpi("Without AI", "Mean answer time"), 6);
    expect(kpi("With AI", "Mean answer time")).toBeGreaterThan(helped * 2);
    expect(statValue("Operator hours released per year")).toBe("0");
  });

  it("re-prices the value live when the loaded rate moves, without a new simulation", () => {
    mount();
    const before = euroMillions(statValue("Illustrative value per year"));
    const hours = statValue("Operator hours released per year");
    expect(before).toBeGreaterThan(1);
    fireEvent.change(screen.getByLabelText(/^Loaded cost per operator hour/), { target: { value: "90" } });
    expect(euroMillions(statValue("Illustrative value per year")) / before).toBeCloseTo(1.5, 1);
    expect(statValue("Operator hours released per year")).toBe(hours);
    expect(screen.getByText(/× €90\/h/)).toBeInTheDocument();
    expect(screen.getByText(/Results are current/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(/^AI running cost per year/), { target: { value: "1" } });
    expect(euroMillions(statValue("Illustrative value per year"))).toBeLessThan(euroMillions("€" + (before * 1.5).toFixed(2) + "M"));
    expect(screen.getByText(/AI running cost = /)).toBeInTheDocument();
  });

  it("shows the arithmetic and the productivity-gap share in the Ministry's currency", () => {
    mount();
    const working = within(screen.getByRole("region", { name: "The arithmetic" }));
    const lines = working.getAllByRole("listitem").map((item) => item.textContent ?? "");
    expect(lines).toHaveLength(7);
    const text = lines.join("\n");
    expect(text).toContain("÷ 3,600 s");
    expect(text).toContain("÷ 2,000 productive hours");
    expect(text).toContain("€9.28M");
    expect(text).toContain("÷ 5,330");
    expect(text).toContain("€27.40");
    const share = statValue("Share of the 2029 productivity need");
    expect(share).toMatch(/^\d+\.\d%$/);
    expect(Number.parseFloat(share)).toBeGreaterThan(15);
    expect(Number.parseFloat(share)).toBeLessThan(45);
    const value = within(screen.getByRole("heading", { name: "Value in the Ministry's currency" }).closest("article") as HTMLElement);
    expect(value.getAllByText("PUBLISHED").length).toBeGreaterThan(0);
    expect(value.getAllByRole("row").length).toBeGreaterThanOrEqual(6);
  });

  it("lists the fixed assumptions, including the illustrative catchment weights, and tags each one", () => {
    mount();
    const assumptions = card("Fixed model assumptions");
    const rows = assumptions.getAllByRole("row");
    expect(rows).toHaveLength(7);
    expect(assumptions.getByText("Kerava 36% · Turku 13% · Pori 8% · Vaasa 10% · Kuopio 14% · Oulu 19%")).toBeInTheDocument();
    expect(assumptions.getByText(/transfer when the predicted home wait exceeds 10 s, costing 3 s/)).toBeInTheDocument();
    expect(assumptions.getByText(/trailing demand by 1 h, at least 2 seats per centre/)).toBeInTheDocument();
    expect(assumptions.getByText(/log-normal, mean 320 s, variability 0\.6/)).toBeInTheDocument();
    expect(assumptions.getByText(/19\.0% of 2,652,550 notifications in 2025/)).toBeInTheDocument();
    expect(within(rows[1]).getByText("MODELLED")).toBeInTheDocument();
    expect(within(rows[4]).getByText("PILOT WILL MEASURE")).toBeInTheDocument();
    expect(within(rows[6]).getByText("PUBLISHED")).toBeInTheDocument();
  });

  it("says openly where the model is weak", () => {
    mount();
    expect(screen.getByText("Where this model is weak")).toBeInTheDocument();
    const weak = within(screen.getByText("Where this model is weak").closest(".k-callout") as HTMLElement);
    expect(weak.getByText(/Catchment weights are illustrative/)).toBeInTheDocument();
    expect(weak.getByText(/Per-centre rosters are unknown/)).toBeInTheDocument();
    expect(weak.getByText(/No abandonment or re-dial/)).toBeInTheDocument();
    expect(weak.getByText(/hypotheses, not findings/)).toBeInTheDocument();
    expect(weak.getByText(/The FTE conversion uses 2,000 productive hours per FTE.*730 operator-hours per FTE-year.*2\.7 times larger/)).toBeInTheDocument();
    expect(weak.getByText("PILOT WILL MEASURE")).toBeInTheDocument();
  });

  it("rests a normal day at the afternoon peak, lets the audience scrub, and jumps to the busiest moment", () => {
    mount();
    const scrubber = () => screen.getByLabelText(/Time of day/) as HTMLInputElement;
    const minutes = (clock: string) => {
      const [hours, mins] = clock.split(":").map(Number);
      return hours * 60 + mins;
    };
    expect(scrubber().getAttribute("aria-valuetext")).toBe("17:00");
    expect(scrubber().value).toBe(String(17 * 3600));

    fireEvent.change(scrubber(), { target: { value: String(15 * 3600) } });
    expect(scrubber().value).toBe(String(15 * 3600));
    expect(screen.getAllByRole("img", { name: /15:00/ })).toHaveLength(2);
    expect(scrubber()).toHaveAttribute("aria-valuetext", "15:00");

    fireEvent.click(screen.getByRole("button", { name: "Jump to the busiest moment" }));
    const peakAt = /at (\d\d:\d\d)/.exec(document.querySelector(".cap-panel-peak")?.textContent ?? "")?.[1] ?? "";
    expect(peakAt).toMatch(/^\d\d:\d\d$/);
    expect(Math.abs(minutes(scrubber().getAttribute("aria-valuetext") ?? "") - minutes(peakAt))).toBeLessThanOrEqual(1);
    expect(scrubber().value).not.toBe(String(15 * 3600));
  });

  it("rests a stressed day at its worst moment", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "FI-Alert-style spike" }));
    const scrubber = screen.getByLabelText(/Time of day/);
    expect(scrubber.getAttribute("aria-valuetext")).toMatch(/^14:/);
  });

  it("plays a run's simulated day in about twenty seconds, at the chosen speed, and stops at midnight", async () => {
    vi.useFakeTimers();
    render(<I18nProvider><SurgeTwinLab replications={4} /></I18nProvider>);
    const clock = () => screen.getByLabelText(/Time of day/).getAttribute("aria-valuetext");

    fireEvent.click(screen.getByRole("button", { name: "15% sick leave" }));
    expect(clock()).toBe("00:00");
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
    await act(async () => { vi.advanceTimersByTime(10_000); });
    expect(clock()).toBe("12:00");
    expect(screen.getAllByRole("img", { name: /12:00/ })).toHaveLength(2);

    await act(async () => { vi.advanceTimersByTime(11_000); });
    expect((screen.getByLabelText(/Time of day/) as HTMLInputElement).value).toBe("86400");
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "4×" }));
    fireEvent.click(screen.getByRole("button", { name: "Restart" }));
    await act(async () => { vi.advanceTimersByTime(2_500); });
    expect(clock()).toBe("12:00");
  });

  it("starts at rest, without playing, when no run has been made yet", () => {
    vi.useFakeTimers();
    render(<I18nProvider><SurgeTwinLab replications={4} /></I18nProvider>);
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    expect(screen.getByLabelText(/Time of day/).getAttribute("aria-valuetext")).toBe("17:00");
    act(() => { vi.advanceTimersByTime(5_000); });
    expect(screen.getByLabelText(/Time of day/).getAttribute("aria-valuetext")).toBe("17:00");
  });

  it("starts and pauses playback and offers three speeds", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    expect(screen.getByRole("button", { name: "Pause" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    expect(screen.getByRole("button", { name: "Play" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "2×" }));
    expect(screen.getByRole("radio", { name: "2×" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getAllByRole("radio").map((radio) => radio.textContent)).toEqual(["1×", "2×", "4×"]);
  });

  it("names every control for assistive technology", () => {
    mount();
    const sliders = screen.getAllByRole("slider");
    expect(sliders.length).toBeGreaterThanOrEqual(12);
    for (const slider of sliders) expect(slider).toHaveAccessibleName();
    expect(screen.getByRole("combobox", { name: /Surge focus/ })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Scenario presets" })).toBeInTheDocument();
    for (const fieldset of screen.getAllByRole("group").filter((group) => group.tagName === "FIELDSET")) {
      expect(fieldset).toHaveAccessibleName();
    }
  });

  it("explains the colour of every centre in text, not by colour alone", () => {
    mount();
    const board = screen.getAllByRole("table").find((table) => within(table).queryByText("Seats"));
    expect(board).toBeDefined();
    expect(within(board as HTMLElement).getAllByText(/\((calm|strained|saturated)\)/)).toHaveLength(6);
  });

  it("follows the interface language for number formats", () => {
    localStorage.setItem(languageStorageKey, "fi");
    mount();
    expect(tile("Without AI", "Mean answer time")).toHaveTextContent(/\d,\d s/);
  });

  it("warns loudly when the calibration did not converge", () => {
    const run = runTwin({ ...defaultTwinSettings, reps: 4 });
    const failed = { ...run, calibration: { ...run.calibration, converged: false } };
    render(<I18nProvider><CalibrationCard run={failed} fmt={createFormat("en-GB")} /></I18nProvider>);
    expect(screen.getByRole("alert")).toHaveTextContent("The fit did not converge");
    expect(screen.getByRole("alert")).toHaveTextContent("unreliable");
  });

  it("exports presenter metadata for the showcase", () => {
    expect(surgeTwinMeta).toMatchObject({ id: "surge-twin", title: "The surge twin" });
    expect(surgeTwinMeta.tagline).toBe("Stress the six-centre network and watch the Ministry's own KPIs move — with and without AI.");
    expect(surgeTwinMeta.kpi).toContain("notifications per duty FTE");
    const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).filter(Boolean);
    expect(sentences(surgeTwinMeta.notes.message).length).toBeGreaterThanOrEqual(2);
    expect(sentences(surgeTwinMeta.notes.message).length).toBeLessThanOrEqual(3);
    expect(sentences(surgeTwinMeta.notes.transition).length).toBeGreaterThanOrEqual(2);
    expect(sentences(surgeTwinMeta.notes.transition).length).toBeLessThanOrEqual(3);
    expect(surgeTwinMeta.notes.message).toContain("6 seconds against a 10-second target");
  });
});
