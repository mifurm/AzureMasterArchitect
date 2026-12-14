import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider, languageStorageKey, localise, translate, type UiLanguage } from "../../i18n";
import { runStudy, defaultStudySettings } from "../../../shared/ministry/flood/study";
import { createFormat } from "../capacity/format";
import { RogueFloodLab, rogueFloodMeta } from "./index";
import { describeOutcome, type Words } from "./outcome";
import { pilotQuestions, weaknesses } from "./LimitsCard";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

const mount = () => render(<I18nProvider><RogueFloodLab replications={2} /></I18nProvider>);

const card = (title: string) => {
  const article = screen.getByRole("heading", { name: title }).closest("article");
  if (!article) throw new Error(`The ${title} card is missing`);
  return within(article);
};

describe("rogue flood lab", () => {
  it("opens on the attack it leads with, with a headline that says who got through and what a quiet day gives", () => {
    const { container } = mount();
    expect(container.querySelector('[data-lab="rogue-flood"]')).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "The rogue flood" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /AI-voice hoax wave/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/of genuine callers got a person within 30 seconds as things are today, against/)).toBeInTheDocument();
    const ladder = screen.getByRole("list", { name: "The defence ladder" });
    expect(within(ladder).getAllByRole("listitem")).toHaveLength(6);
    expect(within(ladder).getByRole("button", { name: /As today/ })).toHaveAttribute("aria-pressed", "false");
    expect(within(ladder).getByRole("button", { name: /Campaign lane/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("says whom each rung can hurt before what it does, and tags every figure with where it comes from", async () => {
    mount();
    const ladder = screen.getByRole("list", { name: "The defence ladder" });
    for (const item of within(ladder).getAllByRole("listitem")) {
      expect(within(item).getByText("Who decides:")).toBeInTheDocument();
      expect(within(item).getByText("Whom it can hurt:")).toBeInTheDocument();
    }
    expect(within(ladder).getAllByText(/Held in a slow lane/).length).toBeGreaterThan(0);
    for (const label of ["MODELLED", "PILOT WILL MEASURE", "PUBLISHED"]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    // The recording is fetched on its own, so the measured badge arrives with it.
    await waitFor(() => expect(screen.getAllByText("MEASURED").length).toBeGreaterThan(0));
  });

  it("always shows the share who never got through beside the time to reach, and says why", () => {
    mount();
    expect(screen.getAllByText("Never reached").length).toBeGreaterThanOrEqual(6);
    expect(screen.getByText("Read time-to-reach with the share who never got through")).toBeInTheDocument();
  });

  it("runs a new attack when one is chosen, and names it in the headline", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: /Silent-call flood/ }));
    await waitFor(() => expect(screen.getByText(/^Silent-call flood: \d+% of genuine callers/)).toBeInTheDocument(), { timeout: 10_000 });
    expect(screen.getByRole("button", { name: /Silent-call flood/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("describes the chosen rung and what it costs, and changes when another rung is chosen", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: /As today/ }));
    expect(screen.getByText(/never reached a person\./)).toBeInTheDocument();
    expect(screen.getByText(/Nothing is sorted, so nobody pays more than anybody else/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Located-first lane/ }));
    expect(screen.getByText(/With "Located-first lane"/)).toBeInTheDocument();
    expect(card("What it cost, and who it hurt").getByText("Genuine callers who cannot be located and never got through")).toBeInTheDocument();
  });

  it("marks the settings as stale until the flood is fired again, and applies an AI plane that is down", async () => {
    mount();
    expect(screen.queryByText(/The settings changed: fire the flood again/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /The AI plane is up/ }));
    expect(screen.getByText(/The settings changed: fire the flood again/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fire the flood" }));
    await waitFor(() => expect(screen.getByText(/The AI plane is down\./)).toBeInTheDocument(), { timeout: 10_000 });
    expect(screen.queryByText(/The settings changed: fire the flood again/)).not.toBeInTheDocument();
  });

  it("lets the share of fake calls with no usable position be set", () => {
    mount();
    const slider = screen.getByLabelText(/Fake calls with no usable position/);
    fireEvent.change(slider, { target: { value: "0.5" } });
    expect(screen.getByRole("checkbox", { name: /Set the share of fake calls that cannot be placed on a map/ })).toBeChecked();
    expect(screen.getByText(/The settings changed: fire the flood again/)).toBeInTheDocument();
  });

  it("draws the day around the flood as charts a screen reader can read, and lists what happened in order", () => {
    mount();
    const charts = screen.getAllByRole("img", { name: /peak/ });
    expect(charts.length).toBeGreaterThanOrEqual(2);
    const events = screen.getByRole("list", { name: "What happened, in order" });
    expect(within(events).getAllByRole("listitem").length).toBeGreaterThan(0);
    expect(events.textContent).toMatch(/\d\d:\d\d/);
  });

  it("runs every attack against every rung on request, one row at a time, and says which ones nothing stops", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Run every attack against every rung" }));
    const table = await screen.findByRole("table", { name: /by attack and rung/ }, { timeout: 30_000 });
    await waitFor(() => expect(screen.getByRole("button", { name: "Run the matrix again" })).toBeEnabled(), { timeout: 30_000 });
    expect(within(table).getAllByRole("row")).toHaveLength(7);
    expect(within(table).getByRole("rowheader", { name: "Autodial storm" })).toBeInTheDocument();
    expect(screen.getAllByText(/no rung gets nine in ten genuine callers through/).length).toBeGreaterThanOrEqual(1);
  }, 40_000);

  it("ranks the unknowns on request", async () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: "Rank the unknowns" }));
    const table = await screen.findByRole("table", { name: /when one assumption is moved/ }, { timeout: 30_000 });
    await waitFor(() => expect(screen.getByRole("button", { name: "Rank the unknowns again" })).toBeEnabled(), { timeout: 30_000 });
    expect(within(table).getAllByRole("row").length).toBeGreaterThanOrEqual(11);
  }, 40_000);

  it("shows the recorded safety replay and the live flood, and what the software cannot tell", async () => {
    mount();
    // The recording is a separate chunk: wait for what only the loaded cards show, not for a heading the loading card also has.
    await screen.findByText("Units approved from the flood", {}, { timeout: 10_000 });
    const replay = card("What the real software does with a fake call");
    expect(replay.getAllByText("0").length).toBeGreaterThanOrEqual(6);
    expect(replay.getByRole("table", { name: "What the real software did with each kind of call" })).toBeInTheDocument();
    expect(replay.getByText("What the software cannot tell")).toBeInTheDocument();
    expect(replay.getByText(/Not a live call\./)).toBeInTheDocument();
    const live = card("The flood against the real application");
    expect(live.getByText("Units approved from the flood")).toBeInTheDocument();
    expect(live.getByText("The limit of the software")).toBeInTheDocument();
    expect(live.getAllByRole("row").length).toBeGreaterThanOrEqual(6);
    expect(live.getByText(/Both the fake and the genuine caller were approved in this recording/)).toBeInTheDocument();
  });

  it("states where the model is weak, what a pilot must measure, and every assumption with its reason", () => {
    mount();
    expect(screen.getByText("Where this model is weak")).toBeInTheDocument();
    for (const weakness of weaknesses) expect(screen.getByText(weakness)).toBeInTheDocument();
    for (const question of pilotQuestions) expect(screen.getByText(question)).toBeInTheDocument();
    expect(screen.getByText(/Show the \d+ assumptions/)).toBeInTheDocument();
    expect(card("What a pilot must measure first").getByText("PILOT WILL MEASURE")).toBeInTheDocument();
  });

  it("is listed with the other showcase labs as a deep dive, with presenter notes", () => {
    expect(rogueFloodMeta.chapter).toBeNull();
    expect(rogueFloodMeta.notes.message).toMatch(/never dismisses a call/);
  });

  it("translates the headings, the sentences built from numbers and the events of the day, and leaves the long prose in English", () => {
    localStorage.setItem(languageStorageKey, "fi");
    mount();
    expect(screen.getByRole("heading", { name: "Valepuheluiden tulva" })).toBeInTheDocument();
    expect(screen.getByText(/oikeista soittajista sai ihmisen linjalle 30 sekunnissa nykytilanteessa/)).toBeInTheDocument();
    const events = screen.getByRole("list", { name: "Mitä tapahtui, järjestyksessä" });
    expect(events.textContent).toMatch(/Kampanja havaitaan|Ylikuormitus huomataan|Vuoromestari hyväksyy/);
    expect(screen.getAllByText("Kuka päättää:", { selector: "dt" })).toHaveLength(6);
  });
});

describe("outcome sentence", () => {
  const fmt = createFormat("en-GB");
  const study = runStudy({ ...defaultStudySettings, reps: 2 });
  const wordsIn = (language: UiLanguage): Words => ({ t: (key, values) => translate(language, key, values), tr: (value) => localise(language, value) });
  const english = wordsIn("en");

  it("leads with the flood as it is today and a quiet day to compare, and names the price of a lane", () => {
    const outcome = describeOutcome(study, 4, fmt, english);
    expect(outcome.headline).toMatch(/AI-voice hoax wave: \d+% of genuine callers got a person within 30 seconds as things are today, against \d+(\.\d)?% on a quiet day/);
    expect(outcome.verdict).toMatch(/With "Located-first lane"/);
    expect(outcome.price).toMatch(/The price: \d+ genuine callers were held in a slow lane/);
    expect(outcome.tone).toBe(study.rungs[4].within30.mean >= 0.95 ? "good" : study.rungs[4].within30.mean >= 0.7 ? "warn" : "bad");
  });

  it("says that nothing is sorted when no defence is chosen, and says so when the AI plane is down", () => {
    expect(describeOutcome(study, 0, fmt, english).price).toMatch(/nobody pays more than anybody else/);
    const down = runStudy({ ...defaultStudySettings, reps: 2, aiPlaneUp: false });
    expect(describeOutcome(down, 2, fmt, english).verdict).toMatch(/The AI plane is down\./);
  });

  it("is built in the language of the screen from the same numbers, so the sentence a Finnish, Swedish or Polish reader sees is not the English one", () => {
    const base = describeOutcome(study, 3, fmt, english);
    for (const language of ["fi", "sv", "pl"] as const) {
      const local = describeOutcome(study, 3, fmt, wordsIn(language));
      for (const [field, text] of Object.entries(local)) {
        if (field === "tone") continue;
        expect(text, `${language} ${field}`).not.toBe(base[field as "headline" | "verdict" | "price"]);
        expect(text, `${language} ${field}`).not.toMatch(/[{}]/);
      }
      expect(local.headline).toContain(fmt.share(study.rungs[0].within30.mean, 0));
      expect(local.verdict).toContain(fmt.share(study.rungs[3].within30.mean, 0));
    }
  });
});
