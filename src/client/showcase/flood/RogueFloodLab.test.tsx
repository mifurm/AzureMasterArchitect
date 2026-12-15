import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider, languageStorageKey, localise, translate, type UiLanguage } from "../../i18n";
import { runStudy, defaultStudySettings } from "../../../shared/ministry/flood/study";
import { describeAssumptions } from "../../../shared/ministry/flood/profiles";
import { defaultProfiles } from "../../../shared/ministry/flood/traffic";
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

/** The first study is run a day at a time, so the lab is mounted, then waited for. */
const mounted = async () => {
  const view = mount();
  await screen.findByRole("list", { name: "The defence ladder" }, { timeout: 20_000 });
  return view;
};

const card = (title: string) => {
  const article = screen.getByRole("heading", { name: title }).closest("article");
  if (!article) throw new Error(`The ${title} card is missing`);
  return within(article);
};

describe("rogue flood lab", () => {
  it("says it is running while the first study is, a day at a time, and never freezes on it", async () => {
    mount();
    expect(screen.getByText(/Running the flood: simulated day 1 of 2/)).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "The defence ladder" })).not.toBeInTheDocument();
    await screen.findByRole("list", { name: "The defence ladder" }, { timeout: 20_000 });
    expect(screen.queryByText(/Running the flood: simulated day/)).not.toBeInTheDocument();
  });

  it("opens on the attack it leads with, with the answer first: who got through with no extra defence, and a quiet day to compare", async () => {
    const { container } = await mounted();
    expect(container.querySelector('[data-lab="rogue-flood"]')).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "The rogue flood" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /AI-voice hoax wave/ })).toHaveAttribute("aria-pressed", "true");
    const headline = screen.getByText(/with no extra defence \d+% of genuine callers got a person within 30 seconds, against/);
    // The answer comes before the controls that change it, and says it is a model.
    const controls = screen.getByRole("heading", { name: "Choose the flood" });
    expect(headline.compareDocumentPosition(controls) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(headline.closest(".k-callout") as HTMLElement).getByText("MODELLED")).toBeInTheDocument();
    const ladder = screen.getByRole("list", { name: "The defence ladder" });
    expect(within(ladder).getAllByRole("listitem")).toHaveLength(6);
    expect(within(ladder).getByRole("button", { name: /No extra defence/ })).toHaveAttribute("aria-pressed", "false");
    expect(within(ladder).getByRole("button", { name: /Campaign lane/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("says whom each rung can hurt before what it does, and tags every figure with where it comes from", async () => {
    await mounted();
    const ladder = screen.getByRole("list", { name: "The defence ladder" });
    for (const item of within(ladder).getAllByRole("listitem")) {
      expect(within(item).getByText("Who decides:")).toBeInTheDocument();
      expect(within(item).getByText("Whom it can hurt:")).toBeInTheDocument();
    }
    expect(within(ladder).getAllByText(/Held in a slow lane/).length).toBeGreaterThan(0);
    // Every rung after the first says how far it moves the share over the rung before it and over no defence at all.
    expect(within(ladder).getAllByText("Over the rung before")).toHaveLength(5);
    expect(within(ladder).getAllByText("Over no extra defence")).toHaveLength(5);
    for (const label of ["MODELLED", "PILOT WILL MEASURE", "PUBLISHED"]) expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    // The recording is fetched on its own, so the measured badge arrives with it.
    await waitFor(() => expect(screen.getAllByText("MEASURED").length).toBeGreaterThan(0));
  });

  it("says what MEASURED means for a recording: stored with the code, not measured while you watch", async () => {
    await mounted();
    await screen.findByText("Units approved from the flood", {}, { timeout: 10_000 });
    const measured = screen.getAllByText("MEASURED");
    expect(measured.length).toBeGreaterThanOrEqual(6);
    for (const badge of measured) expect(badge.getAttribute("title")).toMatch(/Recorded once by npm run flood:record.*not measured while you watch/);
    const legend = screen.getByRole("list", { name: "How to read the numbers" });
    expect(within(legend).getByText(/Recorded once by npm run flood:record/)).toBeInTheDocument();
  });

  it("shows, for every rung, the share who never got through and the count of callers who needed a unit and never did, and says what that count is", async () => {
    await mounted();
    expect(screen.getAllByText("Never reached")).toHaveLength(6);
    expect(screen.getAllByText("Needed a unit, never reached")).toHaveLength(6);
    expect(screen.getByText(/The count of callers who needed a unit is of the callers whose call would have become a task for an authority/)).toBeInTheDocument();
    // What the lab calls an emergency is not what it counts: the count is of callers who needed a unit.
    expect(document.body.textContent).not.toMatch(/emergenc(y|ies) never reached/i);
    expect(screen.queryByText("Read time-to-reach with the share who never got through")).not.toBeInTheDocument();
  });

  it("runs a new attack when one is chosen, a day at a time, and names it in the headline", async () => {
    await mounted();
    fireEvent.click(screen.getByRole("button", { name: /Silent-call flood/ }));
    expect(screen.getByRole("button", { name: "Running…" })).toBeDisabled();
    await waitFor(() => expect(screen.getByText(/^Silent-call flood: with no extra defence \d+% of genuine callers/)).toBeInTheDocument(), { timeout: 20_000 });
    expect(screen.getByRole("button", { name: /Silent-call flood/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("describes the chosen rung and what it costs, against the rung before it, and changes when another rung is chosen", async () => {
    await mounted();
    fireEvent.click(screen.getByRole("button", { name: /No extra defence/ }));
    expect(screen.getByText(/who never reached a person: \d+\./)).toBeInTheDocument();
    expect(screen.getByText(/Nothing is sorted, so nobody pays more than anybody else/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Located-first lane/ }));
    expect(screen.getByText(/With "Located-first lane" \d+% got through within 30 seconds \([+−±]\d+ points? against the rung before it\)\. Genuine callers who needed a unit and never reached a person: \d+, against \d+ with no extra defence\./)).toBeInTheDocument();
    expect(screen.getByText(/The price: genuine callers held in a slow lane: \d+/)).toBeInTheDocument();
    const cost = card("What it cost, and who it hurt");
    expect(cost.getByText("Genuine callers who cannot be located and never got through")).toBeInTheDocument();
    expect(cost.getByText("Genuine callers cut off by a carrier's block")).toBeInTheDocument();
    expect(cost.getAllByText(/the rung before: /, { selector: ".k-stat-sub", exact: false }).length).toBeGreaterThanOrEqual(2);
  });

  it("marks the settings as stale until the flood is fired again, and applies an AI plane that is down", async () => {
    await mounted();
    expect(screen.queryByText(/The settings changed: fire the flood again/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /The AI plane is up/ }));
    expect(screen.getByText(/The settings changed: fire the flood again/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Fire the flood" }));
    await waitFor(() => expect(screen.getByText(/The AI plane is down\./)).toBeInTheDocument(), { timeout: 20_000 });
    expect(screen.queryByText(/The settings changed: fire the flood again/)).not.toBeInTheDocument();
  });

  it("lets the share of fake calls with no usable position, and the genuine callers who share a campaign's origin, be set", async () => {
    await mounted();
    // The slider does nothing until its switch is on: it says so, and cannot be moved.
    const noPosition = screen.getByLabelText(/Fake calls with no usable position/);
    expect(noPosition).toBeDisabled();
    expect(within(noPosition.closest("label") as HTMLElement).getByText("each attack's own")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /Set the share of fake calls that cannot be placed on a map/ }));
    expect(screen.getByLabelText(/Fake calls with no usable position/)).toBeEnabled();
    fireEvent.change(screen.getByLabelText(/Fake calls with no usable position/), { target: { value: "0.5" } });
    // The label keeps its percent sign on the line of its figure (a no-break space); the matcher reads whitespace as one.
    expect(within(screen.getByLabelText(/Fake calls with no usable position/).closest("label") as HTMLElement).getByText("50 %")).toBeInTheDocument();
    expect(screen.getByText(/The settings changed: fire the flood again/)).toBeInTheDocument();
    const shared = screen.getByLabelText(/Genuine callers who share the campaign's origin/);
    fireEvent.change(shared, { target: { value: "0.05" } });
    expect(within(shared.closest("label") as HTMLElement).getByText("5 %")).toBeInTheDocument();
  });

  it("does the same for the share of the flood that hides from the detector", async () => {
    await mounted();
    const evasion = screen.getByLabelText(/Calls that evade the signature/);
    expect(evasion).toBeDisabled();
    expect(within(evasion.closest("label") as HTMLElement).getByText("each attack's own")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: /Set the share of the flood that hides from the detector/ }));
    expect(screen.getByLabelText(/Calls that evade the signature/)).toBeEnabled();
    expect(within(screen.getByLabelText(/Calls that evade the signature/).closest("label") as HTMLElement).getByText("30 %")).toBeInTheDocument();
  });

  it("draws the day around the flood as charts a screen reader can read, and lists what happened in order", async () => {
    await mounted();
    const charts = screen.getAllByRole("img", { name: /peak/ });
    expect(charts.length).toBeGreaterThanOrEqual(2);
    expect(charts[0].getAttribute("aria-label")).toMatch(/with no extra defence/);
    const events = screen.getByRole("list", { name: "What happened, in order" });
    expect(within(events).getAllByRole("listitem").length).toBeGreaterThan(0);
    expect(events.textContent).toMatch(/\d\d:\d\d/);
    expect(screen.getByText(/a caller who hung up is in the queue but not in the wait/)).toBeInTheDocument();
  });

  it("runs every attack against every rung on request on the same days as the ladder, and says which ones nothing stops", async () => {
    await mounted();
    fireEvent.click(screen.getByRole("button", { name: "Run every attack against every rung" }));
    const table = await screen.findByRole("table", { name: /by attack and rung/ }, { timeout: 60_000 });
    await waitFor(() => expect(screen.getByRole("button", { name: "Run the matrix again" })).toBeEnabled(), { timeout: 60_000 });
    expect(within(table).getAllByRole("row")).toHaveLength(7);
    expect(within(table).getByRole("rowheader", { name: "Autodial storm" })).toBeInTheDocument();
    expect(screen.getAllByText(/no rung gets nine in ten genuine callers through/).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/2 simulated days each: the same days as the ladder above/)).toBeInTheDocument();
    // The attack the ladder is run on has, in the matrix, the very share the ladder shows for each rung.
    const aiVoice = within(table).getByRole("rowheader", { name: "AI-voice hoax wave" }).closest("tr") as HTMLElement;
    const ladderItems = within(screen.getByRole("list", { name: "The defence ladder" })).getAllByRole("listitem");
    const cells = within(aiVoice).getAllByRole("cell").slice(0, 6);
    expect(cells).toHaveLength(6);
    cells.forEach((cell, index) => {
      const ladderShare = parseFloat(ladderItems[index].querySelector(".k-bar-trailing b")?.textContent ?? "NaN");
      // The ladder shows one decimal and the matrix none, so they agree to within the rounding of the second.
      expect(Math.abs(parseInt(cell.querySelector("b")?.textContent ?? "NaN", 10) - ladderShare), `rung ${index}`).toBeLessThanOrEqual(0.55);
    });
  }, 90_000);

  it("ranks the unknowns on request, for what a rung gains and for what it costs", async () => {
    await mounted();
    fireEvent.click(screen.getByRole("button", { name: "Rank the unknowns" }));
    const tables = await screen.findAllByRole("table", { name: /when one assumption is moved/ }, { timeout: 60_000 });
    await waitFor(() => expect(screen.getByRole("button", { name: "Rank the unknowns again" })).toBeEnabled(), { timeout: 60_000 });
    const [benefit, price] = screen.getAllByRole("table", { name: /when one assumption is moved/ });
    expect(tables.length).toBeGreaterThanOrEqual(1);
    expect(within(benefit).getAllByRole("row")).toHaveLength(7);
    expect(within(price).getByRole("columnheader", { name: "Moves the price by" })).toBeInTheDocument();
    expect(within(price).getAllByRole("row")).toHaveLength(7);
  }, 90_000);

  it("shows the recorded safety replay and the live flood, what the software cannot tell, and the conditions it was recorded under", async () => {
    await mounted();
    // The recording is a separate chunk: wait for what only the loaded cards show, not for a heading the loading card also has.
    await screen.findByText("Units approved from the flood", {}, { timeout: 10_000 });
    const replay = card("What the real software does with a fake call");
    expect(replay.getAllByText("0").length).toBeGreaterThanOrEqual(6);
    expect(replay.getByRole("table", { name: "What the real software did with each kind of call" })).toBeInTheDocument();
    expect(replay.getByText("What the software cannot tell")).toBeInTheDocument();
    expect(replay.getByText(/Not a live call\./)).toBeInTheDocument();
    expect(replay.getByText(/assumptions of the corpus, written by the authors/)).toBeInTheDocument();
    const live = card("The flood against the real application");
    expect(live.getByText("Units approved from the flood")).toBeInTheDocument();
    expect(live.getByText("The limit of the software")).toBeInTheDocument();
    expect(live.getByText(/attempts to get one approved without a person verifying the place/)).toBeInTheDocument();
    expect(live.getByRole("list", { name: "Conditions of the recording" })).toHaveTextContent(/Authentication was off/);
    expect(live.getByRole("table", { name: "What the real application answered when authentication was required" })).toBeInTheDocument();
    expect(live.getByText(/genuine caller tried in the burst were refused too/)).toBeInTheDocument();
    expect(live.getByText(/In this recording the fake and the genuine caller used the same words and were both approved/)).toBeInTheDocument();
  });

  it("explains why location is the hard part, with what is published kept apart from the shares that are assumed", async () => {
    await mounted();
    const location = card("Why location is the hard part");
    expect(location.getByText("PUBLISHED")).toBeInTheDocument();
    expect(location.getByRole("link", { name: /112\.fi/ })).toBeInTheDocument();
    const table = location.getByRole("table", { name: /placed on a map/ });
    expect(within(table).getAllByRole("row")).toHaveLength(7);
    expect(location.getByText(/These shares are assumptions, not findings/)).toBeInTheDocument();
  });

  it("states where the model is weak, what a pilot must measure, and every assumption with its reason, status and who sets it", async () => {
    await mounted();
    expect(screen.getByText("Where this model is weak")).toBeInTheDocument();
    for (const weakness of weaknesses) expect(screen.getByText(weakness)).toBeInTheDocument();
    for (const question of pilotQuestions) expect(screen.getByText(question)).toBeInTheDocument();
    expect(card("What a pilot must measure first").getByText("PILOT WILL MEASURE")).toBeInTheDocument();
    // The table has a row for every assumption the code makes, and says which of them are controls on this page.
    const expected = describeAssumptions(defaultProfiles.genuine, defaultProfiles.archetypes, defaultProfiles.operations);
    const summary = screen.getByText(/Show the \d+ assumptions/);
    expect(summary).toHaveTextContent(`Show the ${expected.length} assumptions`);
    const details = summary.closest("details") as HTMLElement;
    const rows = [...details.querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(expected.length);
    const controls = rows.filter((row) => row.children[3]?.textContent === "A control");
    expect(controls).toHaveLength(expected.filter((row) => row.slider).length);
    expect(controls.length).toBeGreaterThanOrEqual(8);
    expect(details.textContent).toMatch(/A control marks the values you can change here/);
  });

  it("RF-42: gives the words of the page in plain language, folded away under the answer and with no figure of its own", async () => {
    const { container } = await mounted();
    const summary = screen.getByText("Words used on this page");
    const glossary = summary.closest("details") as HTMLElement;
    expect(glossary).not.toBeNull();
    expect(glossary).not.toHaveAttribute("open");
    for (const term of ["Fake call", "Signature", "Rung", "Overload", "AI plane", "Flag", "Campaign lane", "Located-first lane", "Carrier block", "Needed a unit"]) {
      expect(within(glossary).getByText(term, { selector: "dt" })).toBeInTheDocument();
    }
    expect(within(glossary).getByText(/while many more calls than usual are coming in/)).toBeInTheDocument();
    expect(within(glossary).getByText(/listens to a copy of the calls a person has answered/)).toBeInTheDocument();
    // The thresholds are in the table of assumptions, with their reasons and tags, and not repeated here without them: the only
    // number is the emergency number itself.
    expect(glossary.textContent?.replace(/112/g, "")).not.toMatch(/\d/);
    expect(document.body.textContent).not.toMatch(/bulkhead/i);
    // It sits with the answer, before the controls that change it.
    const controls = screen.getByRole("heading", { name: "Choose the flood" });
    expect(summary.compareDocumentPosition(controls) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelectorAll("details.fl-glossary-box")).toHaveLength(1);
  });

  it("tags every card with where its numbers come from: no card shows figures without a provenance badge", async () => {
    const { container } = await mounted();
    await screen.findByText("Units approved from the flood", {}, { timeout: 10_000 });
    // The card that carries no figure of its own: the list of sources.
    const withoutFigures = new Set(["Sources"]);
    const cards = [...container.querySelectorAll("article.k-card")];
    expect(cards.length).toBeGreaterThanOrEqual(12);
    for (const article of cards) {
      const title = article.querySelector("h3")?.textContent ?? "";
      if (withoutFigures.has(title)) continue;
      expect(article.querySelector(".k-badge"), `The "${title}" card has no provenance badge`).not.toBeNull();
    }
    // The answer at the top carries one too.
    expect(container.querySelector(".k-callout .k-badge")).not.toBeNull();
  });

  it("is listed with the other showcase labs as a deep dive, with presenter notes that call the carrier's block a third party's act", () => {
    expect(rogueFloodMeta.chapter).toBeNull();
    expect(rogueFloodMeta.notes.message).toMatch(/never dismisses a call on its own judgement/);
    expect(rogueFloodMeta.notes.message).toMatch(/a carrier's block, which is a third party's act/);
    expect(rogueFloodMeta.notes.message).not.toMatch(/nobody is attacking/);
    expect(localise("fi", rogueFloodMeta.notes.message)).toMatch(/Avustaja ei koskaan hylkää puhelua oman harkintansa mukaan/);
  });

  it("RF-39: translates the headings, the sentences built from numbers, the events of the day and the caveats, and the words of what the recording tried; only the application's own answers stay in English", async () => {
    localStorage.setItem(languageStorageKey, "fi");
    mount();
    await screen.findByRole("list", { name: "Puolustusportaat" }, { timeout: 20_000 });
    expect(screen.getByRole("heading", { name: "Valepuheluiden tulva" })).toBeInTheDocument();
    expect(screen.getByText(/ilman lisäpuolustusta \d+% oikeista soittajista sai ihmisen linjalle 30 sekunnissa/)).toBeInTheDocument();
    const events = screen.getByRole("list", { name: "Mitä tapahtui, järjestyksessä" });
    expect(events.textContent).toMatch(/Kampanja havaitaan|Ylikuormitus huomataan|Vuoromestari hyväksyy/);
    expect(screen.getAllByText("Kuka päättää:", { selector: "dt" })).toHaveLength(6);
    // The caveats are read in the language of the screen: they are the part that must not be missed.
    expect(screen.getByText(/Jokaisen tulvan koko on havainnollinen/)).toBeInTheDocument();
    expect(screen.getByText("Sivulla käytetyt sanat")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Miksi paikannus on vaikein osa" })).toBeInTheDocument();
    expect(screen.getByText(/Havainnollinen: \d+(,\d)? kertaa iltapäivän tavallinen määrä\./)).toBeInTheDocument();
    // The recording's own caveats are translated too, and so is what was tried: only what the application answered stays as it said it.
    await screen.findByText("Tulvasta hyväksytyt yksiköt", {}, { timeout: 10_000 });
    const legend = screen.getByRole("list", { name: "Näin luet lukuja" });
    expect(within(legend).getByText(/Tallennettu kerran komennolla npm run flood:record/)).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Tallenteen olosuhteet" })).toHaveTextContent(/Tunnistautuminen oli pois päältä/);
    expect(screen.getByText(/Ihminen varmistaa puhelun paikan ja tosiasiat/)).toBeInTheDocument();
    expect(screen.getByText(/Oikea Express-sovellus ja oikea istuntotalletus/)).toBeInTheDocument();
    expect(screen.getByText("Sovelluksen vastaukset on lainattu sen omilla englanninkielisillä sanoilla; se, mitä yritettiin, on käännetty.")).toBeInTheDocument();
    expect(screen.getAllByText("Vakuuttava puhelu, jota kukaan ei ole tarkistanut lainkaan, ei pääse yksikölle asti: sellainen on jokainen tulvan valepuhelu.").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Tulvan aikana").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("No dispatch proposal is awaiting approval.", { exact: false }).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/koodin versio [0-9a-f]{7}/).length).toBeGreaterThanOrEqual(1);
  });
});

describe("outcome sentence", () => {
  const fmt = createFormat("en-GB");
  const study = runStudy({ ...defaultStudySettings, reps: 2 });
  const wordsIn = (language: UiLanguage): Words => ({ t: (key, values) => translate(language, key, values), tr: (value) => localise(language, value) });
  const english = wordsIn("en");

  it("leads with the flood with no extra defence and a quiet day to compare, and names the price of a lane against the rung before it", () => {
    const outcome = describeOutcome(study, 4, fmt, english);
    expect(outcome.headline).toMatch(/AI-voice hoax wave: with no extra defence \d+% of genuine callers got a person within 30 seconds, against (>)?\d+(\.\d)?% on a quiet day/);
    expect(outcome.headline).not.toMatch(/today/);
    expect(outcome.verdict).toMatch(/With "Located-first lane" \d+% got through within 30 seconds \([+−±]\d+ points? against the rung before it\)\. Genuine callers who needed a unit and never reached a person: \d+, against \d+ with no extra defence\./);
    expect(outcome.price).toMatch(/The price: genuine callers held in a slow lane: \d+ \(\d+ on the rung before\), of whom \d+% never reached a person\./);
    expect(outcome.tone).toBe(study.rungs[4].within30.mean >= 0.95 ? "good" : study.rungs[4].within30.mean >= 0.7 ? "warn" : "bad");
  });

  it("says that nothing is sorted when no defence is chosen, that a rung with no lane holds nobody back, and says so when the AI plane is down", () => {
    expect(describeOutcome(study, 0, fmt, english).price).toMatch(/nobody pays more than anybody else/);
    expect(describeOutcome(study, 1, fmt, english).price).toMatch(/holds no genuine caller back: it has no lane and no block/);
    const down = runStudy({ ...defaultStudySettings, reps: 2, aiPlaneUp: false });
    expect(describeOutcome(down, 2, fmt, english).verdict).toMatch(/The AI plane is down\./);
    // A lane that needs the detector is not set up when the detector is down, and the sentence says so instead of calling the price small.
    const price = describeOutcome(down, 3, fmt, english).price;
    expect(price).toMatch(/No lane was set up: with the AI plane down nothing was detected, so nothing was held back and the rung did nothing\./);
    expect(price).not.toMatch(/The price here is small/);
  });

  it("RF-37: prices a carrier's block in the callers it cut off, and says more callers went unanswered only when the paired difference is above zero", () => {
    const changed = structuredClone(study);
    changed.rungs[5].throttled.persons.mean = 18;
    changed.rungs[5].throttled.notReached.mean = 0.8;
    changed.rungs[5].emergenciesNotReached.mean = changed.rungs[4].emergenciesNotReached.mean + 7;
    changed.rungs[5].gain.needingUnitOverPrevious = { mean: 7, low: 3, high: 11, sd: 4, n: 2 };
    const price = describeOutcome(changed, 5, fmt, english).price;
    expect(price).toMatch(/Genuine callers cut off by a carrier's block, because they shared the blocked origin: 18, of whom 80% never reached a person\./);
    expect(price).toMatch(/More genuine callers who needed a unit went unanswered than on the rung before it \(\d+ against \d+\): a higher share is not always fewer people hurt\./);
    // Two means that differ by chance are not enough: the day-by-day difference on the same calls has to be above zero.
    changed.rungs[5].gain.needingUnitOverPrevious = { mean: 7, low: -1, high: 15, sd: 8, n: 2 };
    expect(describeOutcome(changed, 5, fmt, english).price).not.toMatch(/More genuine callers/);
    changed.rungs[5].gain.needingUnitOverPrevious = { mean: -2, low: -5, high: 1, sd: 2, n: 2 };
    expect(describeOutcome(changed, 5, fmt, english).price).not.toMatch(/More genuine callers/);
  });

  it("never claims a share of 100 %: a day of the model does not prove that nobody is ever left out", () => {
    const perfect = structuredClone(study);
    perfect.rungs[0].within30.mean = 0.99996;
    perfect.quiet.within30.mean = 0.99996;
    const { headline } = describeOutcome(perfect, 0, fmt, english);
    expect(headline).not.toMatch(/100(\.0)?%/);
    expect(headline).toMatch(/>99%.*>99\.9%/);
  });

  it("is built in the language of the screen from the same numbers, so the sentence a Finnish, Swedish or Polish reader sees is not the English one", () => {
    const base = describeOutcome(study, 4, fmt, english);
    for (const language of ["fi", "sv", "pl"] as const) {
      const local = describeOutcome(study, 4, fmt, wordsIn(language));
      for (const [field, text] of Object.entries(local)) {
        if (field === "tone") continue;
        expect(text, `${language} ${field}`).not.toBe(base[field as "headline" | "verdict" | "price"]);
        expect(text, `${language} ${field}`).not.toMatch(/[{}]/);
      }
      expect(local.headline).toContain(fmt.share(study.rungs[0].within30.mean, 0));
      expect(local.verdict).toContain(fmt.share(study.rungs[4].within30.mean, 0));
    }
  });
});
