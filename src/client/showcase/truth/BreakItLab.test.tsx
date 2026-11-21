import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildConditions, type ChannelId } from "../../../shared/ministry/truth/channel";
import { generateCorpus } from "../../../shared/ministry/truth/corpus";
import { tokenize } from "../../../shared/ministry/truth/wer";
import type { CorpusLang } from "../../../shared/ministry/truth/types";
import { I18nProvider } from "../../i18n";
import { BreakItLab } from "./BreakItLab";
import { entityItems, evaluateCall, findSilentError, type CallEvaluation } from "./model";

const wrap = (ui: React.ReactElement) => render(<I18nProvider>{ui}</I18nProvider>);
const tile = (label: string): HTMLElement => screen.getByText(label, { selector: ".k-stat-label" }).closest(".k-stat") as HTMLElement;
const tileValue = (label: string): string => tile(label).querySelector(".k-stat-value")!.textContent ?? "";

const evaluate = (seed: number, lang: CorpusLang = "fi", conditionId: ChannelId = "noisy-street", callIndex = 0, roll = 0): CallEvaluation => {
  const condition = buildConditions().find((entry) => entry.id === conditionId)!;
  return evaluateCall(generateCorpus({ seed, callsPerLanguage: 12, languages: [lang] })[callIndex], condition, seed, roll);
};

/** A seed whose first call shows the wanted behaviour, found with the same logic the lab uses. */
const seedWhere = (predicate: (evaluation: CallEvaluation) => boolean): number => {
  for (let seed = 1; seed < 800; seed += 1) if (predicate(evaluate(seed))) return seed;
  throw new Error("No seed shows the wanted behaviour");
};
const flaggedItems = (evaluation: CallEvaluation) => evaluation.utterances.flatMap(entityItems).filter((item) => item.flagged);

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe("BreakItLab initial state", () => {
  it("renders a real failing call without any interaction, with the scoreboard from the shared logic", () => {
    wrap(<BreakItLab />);
    const expected = evaluate(112).totals;
    expect(document.querySelector('[data-lab="break-it"]')).not.toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Break it on purpose" })).toBeInTheDocument();
    expect(screen.getAllByRole("region", { name: /^\d · / })).toHaveLength(3);
    expect(tileValue("Entities said")).toBe(String(expected.entities));
    expect(tileValue("Wrong")).toBe(String(expected.wrong));
    expect(tileValue("Flagged for read-back")).toBe(String(expected.flagged));
    expect(tileValue("SILENT ERRORS")).toBe(String(expected.silent));
    expect(tileValue("Caught by operator")).toBe("0");
    expect(expected.entities).toBe(4);
    expect(screen.getByText(/NOT validated by native speakers/)).toBeInTheDocument();
  });

  it("names every control and lists the assumed WER of the chosen condition as modelled", () => {
    wrap(<BreakItLab />);
    expect(screen.getByRole("radiogroup", { name: "Language" })).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Channel condition" })).toBeInTheDocument();
    expect(screen.getByLabelText("Call")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Re-roll errors" })).toBeEnabled();
    expect(screen.getByRole("radio", { name: "Noisy street" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText(/Assumed WER for Finnish: 18\.0%/)).toBeInTheDocument();
  });

  it("shows the reference and transcript word for word, with errors marked", () => {
    wrap(<BreakItLab />);
    const evaluation = evaluate(112);
    const [section] = screen.getAllByRole("region", { name: /^1 · / });
    const [said, received] = Array.from(section.querySelectorAll(".truth-words"));
    expect(said.querySelectorAll(".truth-word")).toHaveLength(tokenize(evaluation.utterances[0].utterance.reference).length);
    expect(received.querySelectorAll(".truth-word")).toHaveLength(evaluation.utterances[0].recognised.tokens.length);
    const wrongWords = evaluation.utterances.reduce((sum, result) => sum + result.wer.substitutions + result.wer.insertions, 0);
    const shown = screen.getAllByRole("region", { name: /^\d · / })
      .reduce((sum, region) => sum + region.querySelectorAll(".truth-words")[1].querySelectorAll(".truth-word.is-wrong").length, 0);
    expect(shown).toBe(wrongWords);
    expect(wrongWords).toBeGreaterThan(0);
  });
});

describe("silent errors", () => {
  it("are counted, shown in red and explained when a wrong entity is not flagged", () => {
    const seed = seedWhere((evaluation) => evaluation.totals.silent > 0);
    wrap(<BreakItLab defaultSeed={seed} />);
    const expected = evaluate(seed).totals;
    expect(tileValue("SILENT ERRORS")).toBe(String(expected.silent));
    expect(tile("SILENT ERRORS")).toHaveClass("k-tone-bad");
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Wrong and not flagged: the number the design must drive to zero");
    const silentCards = document.querySelectorAll(".truth-entity.is-silent");
    expect(silentCards).toHaveLength(expected.silent);
    expect(within(silentCards[0] as HTMLElement).getByText("silent error")).toBeInTheDocument();
    expect(within(silentCards[0] as HTMLElement).queryByRole("button", { name: "Read back with caller" })).toBeNull();
    expect(within(silentCards[0] as HTMLElement).getByRole("img", { name: "wrong" })).toBeInTheDocument();
  });

  it("show a calm zero when every wrong entity was flagged", () => {
    const seed = seedWhere((evaluation) => evaluation.totals.silent === 0 && evaluation.totals.catchable > 0);
    wrap(<BreakItLab defaultSeed={seed} />);
    expect(tileValue("SILENT ERRORS")).toBe("0");
    expect(tile("SILENT ERRORS")).toHaveClass("k-tone-good");
    expect(screen.getByText("No silent error in this call")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("read back with the caller", () => {
  it("finds the next call with a silent error on request and shows it in red", () => {
    wrap(<BreakItLab />);
    fireEvent.click(screen.getByRole("button", { name: "Find a silent error" }));
    const condition = buildConditions().find((entry) => entry.id === "noisy-street")!;
    const calls = generateCorpus({ seed: 112, callsPerLanguage: 12, languages: ["fi"] });
    const found = findSilentError(calls, condition, 112, { callIndex: 0, roll: 0 })!;
    expect(tileValue("SILENT ERRORS")).toBe(String(evaluate(112, "fi", "noisy-street", found.callIndex, found.roll).totals.silent));
    expect(tile("SILENT ERRORS")).toHaveClass("k-tone-bad");
    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByLabelText("Call")).toHaveValue(String(found.callIndex));

    fireEvent.click(screen.getByRole("button", { name: "Find a silent error" }));
    const next = findSilentError(calls, condition, 112, found)!;
    expect(screen.getByLabelText("Call")).toHaveValue(String(next.callIndex));
    expect(tile("SILENT ERRORS")).toHaveClass("k-tone-bad");
  });

  it("reveals the caller's value for a wrong flagged entity and increments the catch counter", () => {
    const seed = seedWhere((evaluation) => evaluation.totals.catchable > 0);
    wrap(<BreakItLab defaultSeed={seed} />);
    const wrongCard = document.querySelector(".truth-entity.is-wrong:not(.is-silent)") as HTMLElement;
    const truthSpan = evaluate(seed).utterances.flatMap(entityItems).find((item) => item.status === "wrong" && item.flagged)!.truth!.span;
    expect(tileValue("Caught by operator")).toBe("0");
    expect(within(wrongCard).getByText("read back")).toBeInTheDocument();

    fireEvent.click(within(wrongCard).getByRole("button", { name: "Read back with caller" }));
    expect(tileValue("Caught by operator")).toBe("1");
    expect(within(wrongCard).getByRole("status")).toHaveTextContent(`Caller corrects: ${truthSpan}`);
    expect(within(wrongCard).queryByRole("button", { name: "Read back with caller" })).toBeNull();
    expect(screen.getByText("1 read back so far")).toBeInTheDocument();
  });

  it("confirms a correct entity without counting a catch", () => {
    const seed = seedWhere((evaluation) => flaggedItems(evaluation).some((item) => item.status === "correct"));
    wrap(<BreakItLab defaultSeed={seed} />);
    const correctCard = Array.from(document.querySelectorAll(".truth-entity.is-correct"))
      .find((card) => within(card as HTMLElement).queryByRole("button", { name: "Read back with caller" })) as HTMLElement;
    fireEvent.click(within(correctCard).getByRole("button", { name: "Read back with caller" }));
    expect(within(correctCard).getByRole("status")).toHaveTextContent("Caller confirms");
    expect(within(correctCard).getByRole("status")).toHaveTextContent("the cost of caution");
    expect(tileValue("Caught by operator")).toBe("0");
    expect(screen.getByText("1 read back so far")).toBeInTheDocument();
  });

  it("catches every catchable entity when the operator reads them all back", () => {
    const seed = seedWhere((evaluation) => evaluation.totals.catchable >= 2);
    wrap(<BreakItLab defaultSeed={seed} />);
    for (const button of screen.getAllByRole("button", { name: "Read back with caller" })) fireEvent.click(button);
    expect(tileValue("Caught by operator")).toBe(String(evaluate(seed).totals.catchable));
    expect(screen.queryByRole("button", { name: "Read back with caller" })).toBeNull();
  });

  it("starts a fresh tally when the errors are re-rolled", () => {
    const seed = seedWhere((evaluation) => evaluation.totals.catchable > 0);
    wrap(<BreakItLab defaultSeed={seed} />);
    fireEvent.click(screen.getAllByRole("button", { name: "Read back with caller" })[0]);
    expect(screen.getByText("1 read back so far")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Re-roll errors" }));
    const rolled = evaluate(seed, "fi", "noisy-street", 0, 1).totals;
    expect(tileValue("Wrong")).toBe(String(rolled.wrong));
    expect(tileValue("Flagged for read-back")).toBe(String(rolled.flagged));
    expect(tileValue("SILENT ERRORS")).toBe(String(rolled.silent));
    expect(screen.getByText("0 read back so far")).toBeInTheDocument();
  });
});

describe("digit-level doubt", () => {
  it("shows the doubtful digit of a phone number as a highlighted question mark", () => {
    const seed = seedWhere((evaluation) => evaluation.utterances.flatMap(entityItems)
      .some((item) => item.kind === "phone" && (item.extracted?.doubtfulDigitIndexes?.length ?? 0) === 1));
    wrap(<BreakItLab defaultSeed={seed} />);
    const item = evaluate(seed).utterances.flatMap(entityItems)
      .find((entry) => entry.kind === "phone" && (entry.extracted?.doubtfulDigitIndexes?.length ?? 0) === 1)!;
    const doubtful = item.extracted!.doubtfulDigitIndexes![0];
    let digit = -1;
    const expected = Array.from(item.extracted!.span).map((character) => /\d/.test(character) && ++digit === doubtful ? "?" : character).join("");
    const phoneCard = screen.getByText("Phone number", { selector: ".truth-kind" }).closest(".truth-entity") as HTMLElement;
    const marks = phoneCard.querySelectorAll(".truth-entity-value mark.truth-doubt");
    expect(marks).toHaveLength(1);
    expect(marks[0]).toHaveTextContent("?");
    expect(phoneCard.querySelector(".truth-entity-value")).toHaveTextContent(expected);
  });
});

describe("language and condition", () => {
  it("switches language and channel, keeps right-to-left text for Arabic and lists the assumed WER", () => {
    wrap(<BreakItLab />);
    fireEvent.click(screen.getByRole("radio", { name: "Arabic" }));
    const [section] = screen.getAllByRole("region", { name: /^1 · / });
    expect(section.querySelector(".truth-words")).toHaveAttribute("dir", "rtl");
    expect(section.querySelector(".truth-words")).toHaveAttribute("lang", "ar");
    expect(screen.getByText(/Assumed WER for Arabic: 27\.0%/)).toBeInTheDocument();
    expect(tileValue("Entities said")).toBe("4");

    fireEvent.click(screen.getByRole("radio", { name: "Studio audio" }));
    expect(screen.getByText(/Assumed WER for Arabic: 9\.0%/)).toBeInTheDocument();
    const studio = evaluate(112, "ar", "studio");
    expect(tileValue("Wrong")).toBe(String(studio.totals.wrong));
  });

  it("offers the twelve calls of the language with their incident class", () => {
    wrap(<BreakItLab />);
    const select = screen.getByLabelText("Call");
    expect(within(select).getAllByRole("option")).toHaveLength(12);
    fireEvent.change(select, { target: { value: "4" } });
    expect(tileValue("Wrong")).toBe(String(evaluate(112, "fi", "noisy-street", 4).totals.wrong));
  });
});

describe("speaking the reference", () => {
  it("hides the button with a note when the device has no voice for the language", () => {
    wrap(<BreakItLab />);
    expect(screen.queryByRole("button", { name: "Speak the reference" })).toBeNull();
    expect(screen.getByText(/No system voice for Finnish on this device/)).toBeInTheDocument();
  });

  it("speaks the three reference utterances when a voice exists", async () => {
    const speak = vi.fn((utterance: { onend?: () => void }) => queueMicrotask(() => utterance.onend?.()));
    class FakeUtterance {
      text: string; voice?: unknown; lang = ""; rate = 1; pitch = 1; onend?: () => void; onerror?: () => void;
      constructor(text: string) { this.text = text; }
    }
    vi.stubGlobal("speechSynthesis", {
      getVoices: () => [{ lang: "fi-FI", name: "Satu" }], speak, cancel: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn()
    });
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    wrap(<BreakItLab />);
    expect(screen.queryByText(/No system voice/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Speak the reference" }));
    await waitFor(() => expect(speak).toHaveBeenCalledTimes(3));
    const spoken = speak.mock.calls.map(([utterance]) => (utterance as unknown as FakeUtterance).text);
    expect(spoken).toEqual(evaluate(112).utterances.map((result) => result.utterance.reference));
    await waitFor(() => expect(screen.getByRole("button", { name: "Speak the reference" })).toBeInTheDocument());
  });
});
