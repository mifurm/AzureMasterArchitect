import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runBenchmarkSync, sweepWer } from "../../../shared/ministry/truth/benchmark";
import { I18nProvider } from "../../i18n";
import { conditionsFor, defaultAssumptions, policyFor } from "./assumptions";
import { BenchmarkLab } from "./BenchmarkLab";
import { percent, percentWithRange } from "./format";

const calls = 3;
const wrap = (ui: React.ReactElement) => render(<I18nProvider>{ui}</I18nProvider>);
const readBlob = (blob: Blob): Promise<string> => new Promise((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error);
  reader.readAsText(blob);
});
const tile = (label: string): HTMLElement => screen.getByText(label, { selector: ".k-stat-label" }).closest(".k-stat") as HTMLElement;
const tileValue = (label: string): string => tile(label).querySelector(".k-stat-value")!.textContent ?? "";
const run = async () => {
  fireEvent.click(screen.getByRole("button", { name: "Run the benchmark" }));
  await screen.findByText("Entity accuracy", { selector: ".k-stat-label" }, { timeout: 5000 });
};
const expectedFor = (overrides: Partial<ReturnType<typeof defaultAssumptions>> = {}) => {
  const assumptions = { ...defaultAssumptions(calls), ...overrides };
  return runBenchmarkSync({
    seed: assumptions.seed, callsPerLanguage: assumptions.callsPerLanguage,
    conditions: conditionsFor(assumptions), policy: policyFor(assumptions)
  });
};

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("BenchmarkLab before the first run", () => {
  it("shows what will be tested, the assumptions and what the benchmark cannot prove", () => {
    wrap(<BenchmarkLab defaultCallsPerLanguage={calls} />);
    expect(document.querySelector('[data-lab="benchmark"]')).not.toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Run the benchmark" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Run the benchmark" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Export JSON" })).toBeDisabled();

    expect(screen.getByText("What this does NOT prove")).toBeInTheDocument();
    expect(screen.getByText(/There is no real speech recogniser here/)).toBeInTheDocument();
    expect(screen.getByText(/replace the channel with pilot Azure Speech output/)).toBeInTheDocument();

    expect(screen.getByText("Assumed ASR error channel")).toBeInTheDocument();
    expect(screen.getByText(/NOT validated by native speakers/)).toBeInTheDocument();
    expect(screen.getAllByText("PILOT WILL MEASURE").length).toBeGreaterThan(0);
    expect(screen.getByLabelText(/Error recall/)).toHaveValue("0.7");
    expect(screen.getByLabelText(/Studio WER scale/)).toHaveValue("1");
  });

  it("lists the assumed word error rates that will be injected, per language and condition", () => {
    wrap(<BenchmarkLab defaultCallsPerLanguage={calls} />);
    const table = screen.getAllByRole("table")[0];
    const finnish = within(table).getByRole("row", { name: /Finnish/ });
    expect(within(finnish).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["6.0%", "10.8%", "18.0%", "24.0%"]);
  });
});

describe("BenchmarkLab run", () => {
  it("computes and displays measured numbers identical to the shared benchmark", async () => {
    wrap(<BenchmarkLab defaultCallsPerLanguage={calls} />);
    fireEvent.click(screen.getByRole("button", { name: "Run the benchmark" }));
    expect(screen.getByRole("progressbar", { name: "Benchmark progress" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Running…" })).toBeDisabled();
    await screen.findByText("Entity accuracy", { selector: ".k-stat-label" }, { timeout: 5000 });

    const expected = expectedFor();
    const { summary } = expected.overall;
    expect(tileValue("Entity accuracy")).toBe(percent(summary.accuracy.value));
    expect(tileValue("Silent errors")).toBe(percent(summary.silentErrorRate.value, 1));
    expect(tileValue("Flag burden")).toBe(percent(summary.flagBurden.value));
    expect(tileValue("Wrong entities caught")).toBe(percent(summary.catchRate.value));
    expect(tileValue("Realised WER")).toBe(percent(summary.wer.value, 1));
    expect(tileValue("Synthetic calls")).toBe(String(calls * 6));
    expect(tileValue("Utterances")).toBe(String(summary.utterances));
    expect(tileValue("Entities scored")).toBe(String(summary.entities));
    expect(summary.entities).toBe(calls * 6 * 4 * 4);
    expect(tileValue("Pipeline p50 / p95")).toMatch(/^[\d.]+ \/ [\d.]+ (µs|ms)$/);
    expect(tileValue("Cost per call")).toBe(`€${expected.cost.nativeCall.totalEur.toFixed(3)}`);

    expect(within(tile("Entity accuracy")).getByText("MEASURED")).toBeInTheDocument();
    expect(within(tile("Cost per call")).getByText("MODELLED")).toBeInTheDocument();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByRole("button", { name: "Export JSON" })).toBeEnabled();
  });

  it("shows a language by condition heat-grid whose cells carry their confidence intervals", async () => {
    wrap(<BenchmarkLab defaultCallsPerLanguage={calls} />);
    await run();
    const expected = expectedFor();
    const cell = expected.cells.find((entry) => entry.lang === "fi" && entry.condition === "telephony-8k")!;
    const button = screen.getByRole("button", { name: new RegExp(`^Finnish, Telephone line \\(8 kHz\\): entity accuracy ${percent(cell.summary.accuracy.value)},`) });
    expect(button).toHaveTextContent(percent(cell.summary.accuracy.value));
    expect(button.getAttribute("aria-label")).toMatch(/95% interval \d+–\d+%/);

    fireEvent.focus(button);
    const detail = screen.getByRole("status");
    expect(within(detail).getByRole("heading", { level: 4 })).toHaveTextContent("Finnish · Telephone line (8 kHz)");
    expect(detail).toHaveTextContent(percentWithRange(cell.summary.accuracy));
    expect(detail).toHaveTextContent(percentWithRange(cell.summary.silentErrorRate, 1));

    fireEvent.mouseEnter(screen.getByRole("button", { name: /^Arabic, Overlap and crying/ }));
    expect(screen.getByRole("status")).toHaveTextContent("Arabic · Overlap and crying");
  });

  it("offers every cell as an accessible table and every sweep point as a table", async () => {
    wrap(<BenchmarkLab defaultCallsPerLanguage={calls} />);
    await run();
    const tables = screen.getAllByRole("table", { hidden: true });
    const cellTable = tables.find((table) => within(table).queryByText("Caught by read-back", { selector: "th" }));
    expect(cellTable).toBeDefined();
    expect(within(cellTable!).getAllByRole("row", { hidden: true })).toHaveLength(1 + 24);
    const sweepTable = tables.find((table) => within(table).queryByText("Injected WER", { selector: "th" }));
    expect(within(sweepTable!).getAllByRole("row", { hidden: true })).toHaveLength(1 + 11);
    const sweep = sweepWer({ seed: 112, callsPerLanguage: calls, condition: conditionsFor(defaultAssumptions(calls))[1], policy: policyFor(defaultAssumptions(calls)) });
    expect(within(sweepTable!).getAllByRole("row", { hidden: true })[1]).toHaveTextContent(percentWithRange(sweep[0].summary.wer, 1));
  });

  it("compares silent errors with flag burden per condition and plots the WER sweep with its operating points", async () => {
    wrap(<BenchmarkLab defaultCallsPerLanguage={calls} />);
    await run();
    const safety = screen.getByRole("list", { name: "Silent errors and flag burden per channel condition" });
    expect(within(safety).getAllByText("Silent errors")).toHaveLength(4);
    expect(within(safety).getAllByText("Flag burden")).toHaveLength(4);
    expect(screen.getByText(/the number the design must drive to zero/)).toBeInTheDocument();

    const chart = screen.getByRole("img", { name: /Entity accuracy and silent-error rate against injected word error rate/ });
    expect(chart.querySelectorAll(".truth-operating")).toHaveLength(4);
    expect(chart.querySelector(".truth-line-accuracy")?.getAttribute("d")).toMatch(/^M[\d.]+,[\d.]+ L/);
    expect(chart.querySelectorAll("circle.truth-dot-accuracy")).toHaveLength(11);
    expect(within(chart.closest(".k-card") as HTMLElement).getByText(/EENA AI project, Finnish pilot/)).toBeInTheDocument();
    expect(within(chart.closest(".k-card") as HTMLElement).getByText("PUBLISHED")).toBeInTheDocument();
    expect(within(chart.closest(".k-card") as HTMLElement).getByRole("link", { name: /EENA AI Special Project final report/ })).toBeInTheDocument();
  });

  it("marks results stale when assumptions change and recomputes on demand", async () => {
    wrap(<BenchmarkLab defaultCallsPerLanguage={calls} />);
    await run();
    const before = tileValue("Silent errors");
    fireEvent.change(screen.getByLabelText(/Error recall/), { target: { value: "0.1" } });
    expect(screen.getByText("Assumptions changed")).toBeInTheDocument();
    expect(tileValue("Silent errors")).toBe(before);

    fireEvent.click(screen.getByRole("button", { name: "Run the benchmark" }));
    await waitFor(() => expect(screen.queryByText("Assumptions changed")).toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(screen.getByRole("button", { name: "Run the benchmark" })).toBeEnabled());
    const expected = expectedFor({ errorRecall: 0.1 });
    expect(tileValue("Silent errors")).toBe(percent(expected.overall.summary.silentErrorRate.value, 1));
    expect(expected.overall.summary.silentErrorRate.value).toBeGreaterThan(expectedFor().overall.summary.silentErrorRate.value);
  });

  it("lets the audience raise the false-alarm assumption and see the flag burden rise", async () => {
    wrap(<BenchmarkLab defaultCallsPerLanguage={calls} />);
    expect(screen.getByLabelText(/False alarm/)).toHaveValue("0.08");
    await run();
    const before = tileValue("Flag burden");
    fireEvent.change(screen.getByLabelText(/False alarm/), { target: { value: "0.2" } });
    fireEvent.click(screen.getByRole("button", { name: "Run the benchmark" }));
    await waitFor(() => expect(screen.queryByText("Assumptions changed")).toBeNull(), { timeout: 5000 });
    await waitFor(() => expect(screen.getByRole("button", { name: "Run the benchmark" })).toBeEnabled());
    const expected = expectedFor({ falseAlarm: 0.2 }).overall.summary.flagBurden.value;
    expect(tileValue("Flag burden")).toBe(percent(expected));
    expect(expected).toBeGreaterThan(expectedFor().overall.summary.flagBurden.value);
    expect(tileValue("Flag burden")).not.toBe(before);
  });

  it("re-runs with a different seed and number of calls", async () => {
    wrap(<BenchmarkLab defaultCallsPerLanguage={calls} />);
    fireEvent.change(screen.getByLabelText(/^Seed/), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText(/Calls per language/), { target: { value: "5" } });
    await run();
    expect(tileValue("Synthetic calls")).toBe("30");
    expect(tileValue("Entity accuracy")).toBe(percent(expectedFor({ seed: 7, callsPerLanguage: 5 }).overall.summary.accuracy.value));
  });

  it("exports the full result as JSON", async () => {
    let exported: Blob | undefined;
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true, value: vi.fn((blob: Blob) => { exported = blob; return "blob:benchmark"; })
    });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: revokeObjectURL });
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    try {
      wrap(<BenchmarkLab defaultCallsPerLanguage={calls} />);
      await run();
      fireEvent.click(screen.getByRole("button", { name: "Export JSON" }));
      expect(click).toHaveBeenCalledTimes(1);
      expect(exported).toBeInstanceOf(Blob);
      const parsed = JSON.parse(await readBlob(exported!));
      expect(parsed.result.overall.summary.entities).toBe(calls * 6 * 4 * 4);
      expect(parsed.result.cells).toHaveLength(24);
      expect(parsed.sweep).toHaveLength(11);
      expect(parsed.corpusDisclaimer).toMatch(/synthetic/i);
      expect(parsed.channelAssumptionsNote).toMatch(/ASSUMPTIONS/);
      expect(parsed.provenance).toMatch(/MEASURED/);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:benchmark");
    } finally {
      Reflect.deleteProperty(URL, "createObjectURL");
      Reflect.deleteProperty(URL, "revokeObjectURL");
    }
  });

  it("can be run again and keeps the provenance legend and sources visible", async () => {
    wrap(<BenchmarkLab defaultCallsPerLanguage={calls} />);
    await run();
    await waitFor(() => expect(screen.getByRole("button", { name: "Run the benchmark" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Run the benchmark" }));
    expect(screen.getByRole("button", { name: "Running…" })).toBeDisabled();
    await waitFor(() => expect(screen.getByRole("button", { name: "Run the benchmark" })).toBeEnabled(), { timeout: 5000 });
    expect(screen.getByRole("list", { name: "How to read the numbers" })).toBeInTheDocument();
  });
});
