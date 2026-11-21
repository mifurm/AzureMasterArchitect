import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { I18nProvider } from "../../i18n";
import { InterpreterBridgeLab, interpreterBridgeMeta } from "./index";
import { qualitySummary } from "./quality";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const mount = (props: Partial<React.ComponentProps<typeof InterpreterBridgeLab>> = {}) =>
  render(<I18nProvider><InterpreterBridgeLab draws={120} {...props} /></I18nProvider>);

const pick = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
const play = () => fireEvent.click(screen.getByRole("button", { name: /Play the call/ }));
const settle = async (ms: number) => { await act(async () => { vi.advanceTimersByTime(ms); }); };
const approve = /Approve alarm \(operator\)/;
const say = /Say it to the caller/;

/** Advances the call until the button of the next human decision is on screen. */
const untilDecision = async (name: RegExp) => {
  for (let step = 0; step < 200; step += 1) {
    const button = screen.queryByRole("button", { name });
    if (button) return button;
    await settle(250);
  }
  throw new Error(`The decision ${name} never appeared`);
};

/** Takes the next human decision, whichever kind comes first, and says which it was; undefined once the call has ended. */
const decideNext = async (): Promise<"question" | "alarm" | undefined> => {
  for (let step = 0; step < 400; step += 1) {
    const question = screen.queryByRole("button", { name: say });
    if (question) { fireEvent.click(question); return "question"; }
    const alarm = screen.queryByRole("button", { name: approve });
    if (alarm) { fireEvent.click(alarm); return "alarm"; }
    if (screen.queryByRole("button", { name: /Replay/ })) return undefined;
    await settle(250);
  }
  throw new Error("The call neither asked for a decision nor ended");
};

const routeCard = () => screen.getByRole("region", { name: "Routing recommendation" });
const scrubber = () => screen.getByLabelText("Scrub the call timeline") as HTMLInputElement;
const audit = () => screen.queryByRole("list", { name: "Operator decisions (audit log)" });

describe("interpreter bridge lab", () => {
  beforeEach(() => vi.useFakeTimers());

  it("routes the Ukrainian call to the bridge and shows the translation with the extracted facts and their evidence", async () => {
    mount();
    pick("8×");
    play();
    await untilDecision(say);

    expect(within(routeCard()).getByRole("heading", { name: "AI bridge while the interpreter connects" })).toBeInTheDocument();
    expect(within(routeCard()).getByText(/Request an interpreter immediately/)).toBeInTheDocument();
    expect(within(routeCard()).getByText(/the bridge shortens the wait, it never replaces the interpreter/)).toBeInTheDocument();
    expect(screen.getByText(/Auttakaa, olkaa hyvä! Isäni voi hyvin huonosti/)).toBeInTheDocument();

    const facts = screen.getByRole("list", { name: "Facts the AI proposes" });
    expect(within(facts).getByText("Fall, patient not responding")).toBeInTheDocument();
    expect(within(facts).getByText("він упав і не відповідає")).toBeInTheDocument();
    expect(within(facts).getByText("hän kaatui eikä vastaa")).toBeInTheDocument();
    expect(screen.getAllByText("MEASURED").length).toBeGreaterThan(0);
    expect(screen.getAllByText("MODELLED").length).toBeGreaterThan(0);
    expect(screen.getAllByText("PUBLISHED").length).toBeGreaterThan(0);
  });

  it("shows the human-interpreter route for Northern Sámi and never a machine transcript or translation", async () => {
    mount();
    pick("Northern Sámi");
    pick("8×");
    play();
    await settle(6000);

    expect(within(routeCard()).getByRole("heading", { name: "Human interpreter now" })).toBeInTheDocument();
    expect(within(routeCard()).getByText(/Azure Speech and Translator offer no Northern Sámi/)).toBeInTheDocument();
    expect(within(routeCard()).getByText(/No machine transcript or translation/)).toBeInTheDocument();
    expect(screen.getAllByText(/Audio only/).length).toBeGreaterThanOrEqual(3);
    for (const hidden of [/Veahkki/, /gahčai/, /Apua! Äitini kaatui/, /Help! My mother fell/, /Translating/]) {
      expect(screen.queryByText(hidden), String(hidden)).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("list", { name: "Facts the AI proposes" })).not.toBeInTheDocument();
    expect(screen.getByText(/The AI extracts nothing on this route/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: say })).not.toBeInTheDocument();

    // To the end of the call: still nothing machine-made, no AI proposal to approve, and no yearly figure to claim.
    await settle(240_000);
    for (const hidden of [/Veahkki/, /Apua! Äitini kaatui/, /Help! My mother fell/, /Translating/, /Utsjoentie/]) {
      expect(screen.queryByText(hidden), String(hidden)).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("button", { name: approve })).not.toBeInTheDocument();
    expect(screen.getAllByText(/ALARM SENT/)).toHaveLength(1);
    expect(screen.getByText(/On this route the AI prepares nothing/)).toBeInTheDocument();
    expect(screen.getByText(/No yearly figure: interpreted-call volumes for Northern Sámi are not published/)).toBeInTheDocument();
  });

  it("never gives Northern Sámi a voice, and speaks the operator's own Finnish lines only when the voice is on", async () => {
    const spoken: { text: string; lang: string }[] = [];
    class FakeUtterance {
      voice?: SpeechSynthesisVoice; lang = ""; rate = 1; pitch = 1; onend?: () => void; onerror?: () => void;
      constructor(public text: string) {}
    }
    vi.stubGlobal("speechSynthesis", {
      getVoices: () => [{ lang: "fi-FI", name: "Test Finnish" }, { lang: "nb-NO", name: "Test Norwegian" }],
      speak: vi.fn((utterance: FakeUtterance) => {
        spoken.push({ text: utterance.text, lang: utterance.voice?.lang ?? "" });
        queueMicrotask(() => utterance.onend?.());
      }),
      cancel: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn()
    });
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    mount({ defaultScenario: "sme" });
    pick("1×");
    play();
    await settle(15_000);
    expect(spoken).toEqual([]);

    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Speak the call/ }));
    play();
    await settle(15_000);
    expect(spoken.map((entry) => entry.text)).toEqual(["Hätäkeskus, nödcentralen. Mikä on hätänä?", "Missä osoitteessa te olette?"]);
    expect(spoken.every((entry) => entry.lang === "fi-FI")).toBe(true);
  });

  it("shows the caller's words as they are heard once the router has decided, in the caller's language", async () => {
    const { container } = mount();
    fireEvent.change(scrubber(), { target: { value: "6200" } });
    const interim = container.querySelector(".lng-line-caller .lng-interim");
    expect(interim).toHaveAttribute("lang", "uk");
    expect(interim?.textContent).toMatch(/^Допоможіть, будь ласка!/);
    expect(interim?.textContent).not.toMatch(/відповідає/);
    expect(screen.queryByText("Translating…")).not.toBeInTheDocument();
    fireEvent.change(scrubber(), { target: { value: "10500" } });
    expect(container.querySelector(".lng-line-caller .lng-interim")).toBeNull();
    expect(screen.getByText("Translating…")).toBeInTheDocument();
  });

  it("voices and logs nothing for the caller until the operator approves the question", async () => {
    const spoken: string[] = [];
    class FakeUtterance {
      voice?: SpeechSynthesisVoice; lang = ""; rate = 1; pitch = 1; onend?: () => void; onerror?: () => void;
      constructor(public text: string) {}
    }
    const synth = {
      getVoices: () => [{ lang: "uk-UA", name: "Test Ukrainian" }, { lang: "fi-FI", name: "Test Finnish" }],
      speak: vi.fn((utterance: FakeUtterance) => { spoken.push(utterance.text); queueMicrotask(() => utterance.onend?.()); }),
      cancel: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn()
    };
    vi.stubGlobal("speechSynthesis", synth);
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);

    mount();
    fireEvent.click(screen.getByRole("checkbox", { name: /Speak the call/ }));
    pick("8×");
    play();
    const button = await untilDecision(say);
    const question = "За якою адресою ви перебуваєте?";

    expect(screen.getByRole("group", { name: "Human decision required" })).toHaveTextContent(question);
    expect(spoken).not.toContain(question);
    expect(audit()).not.toBeInTheDocument();
    expect(screen.getByText(/No operator decisions yet/)).toBeInTheDocument();
    expect(scrubber().value).toBe(String(Math.round(Number(scrubber().value))));
    const waitingAt = scrubber().value;
    await settle(5000);
    expect(spoken).not.toContain(question);
    expect(scrubber().value).toBe(waitingAt);

    fireEvent.click(button);
    expect(spoken).toContain(question);
    const log = within(audit() as HTMLElement);
    expect(log.getAllByRole("listitem")).toHaveLength(1);
    expect(log.getByText(question)).toBeInTheDocument();
    expect(log.getByText("Operator approved")).toBeInTheDocument();
  });

  it("does not say a skipped question to the caller and logs the skip", async () => {
    const speak = vi.fn();
    class FakeUtterance { constructor(public text: string) { speak(text); } }
    vi.stubGlobal("speechSynthesis", {
      getVoices: () => [{ lang: "uk-UA", name: "Test" }], speak: vi.fn(), cancel: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn()
    });
    vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
    mount();
    fireEvent.click(screen.getByRole("checkbox", { name: /Speak the call/ }));
    pick("8×");
    play();
    await untilDecision(say);
    fireEvent.click(screen.getByRole("button", { name: "Don't say it" }));
    expect(speak).not.toHaveBeenCalled();
    expect(within(audit() as HTMLElement).getByText("Operator skipped")).toBeInTheDocument();
    expect(screen.getByText(/Not said to the caller: the operator skipped it/)).toBeInTheDocument();
  });

  it("stops the clock at the alarm decision and sends the alarm only after the operator's click", async () => {
    mount({ defaultScenario: "sv" });
    pick("8×");
    play();
    const button = await untilDecision(approve);
    const waitingAt = scrubber().value;
    expect(screen.getAllByText("alarm pending").length).toBe(2);
    expect(screen.queryByText(/ALARM SENT/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Waiting for the operator's decision/ })).toBeDisabled();

    await settle(8000);
    expect(screen.getByRole("button", { name: approve })).toBeInTheDocument();
    expect(scrubber().value).toBe(waitingAt);
    expect(screen.queryByText(/ALARM SENT/)).not.toBeInTheDocument();

    fireEvent.click(button);
    await settle(4000);
    expect(screen.queryByRole("button", { name: approve })).not.toBeInTheDocument();
    expect(screen.getAllByText(/ALARM SENT/).length).toBeGreaterThanOrEqual(1);
    expect(within(audit() as HTMLElement).getByText("Operator approved the alarm")).toBeInTheDocument();
  });

  it("will not let the timeline be scrubbed past a decision that has not been taken", async () => {
    mount();
    pick("8×");
    play();
    await untilDecision(say);
    const waitingAt = Number(scrubber().value);
    fireEvent.change(scrubber(), { target: { value: scrubber().max } });
    expect(Number(scrubber().value)).toBe(waitingAt);
    expect(screen.getByRole("button", { name: say })).toBeInTheDocument();
  });

  it("asks the caller first, and records the operator's confirmation of the language", async () => {
    mount();
    fireEvent.change(scrubber(), { target: { value: "4500" } });
    expect(within(routeCard()).getByRole("heading", { name: "Confirm the language" })).toBeInTheDocument();
    expect(screen.getByText(/The first words are held back until the language is confirmed/)).toBeInTheDocument();
    expect(screen.queryByText(/Допоможіть/)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Another language" }));
    expect(screen.getByText(/In this scripted call the caller speaks one of the listed languages/)).toBeInTheDocument();
    expect(audit()).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Caller confirms: Ukrainian" }));
    expect(within(routeCard()).getByRole("heading", { name: "AI bridge while the interpreter connects" })).toBeInTheDocument();
    expect(within(routeCard()).getByText(/Confirmed with the caller by the operator/)).toBeInTheDocument();
    expect(within(audit() as HTMLElement).getByText("Operator confirmed the language with the caller")).toBeInTheDocument();
  });

  it("writes Arabic caller text right to left and the proposed Arabic question too", async () => {
    const { container } = mount({ defaultScenario: "ar" });
    pick("8×");
    play();
    await untilDecision(say);
    const caller = container.querySelector('.lng-line-caller [lang="ar"]');
    expect(caller).toHaveAttribute("dir", "rtl");
    expect(caller).toHaveTextContent("ساعدوني! ابني سقط من الشرفة");
    const proposal = within(screen.getByRole("group", { name: "Human decision required" })).getByText("ما هو عنوانكم؟");
    expect(proposal).toHaveAttribute("lang", "ar");
    expect(proposal).toHaveAttribute("dir", "rtl");
    expect(container.querySelector('.lng-line-caller [lang="ru"]')).toBeNull();
  });

  it("walks the whole Ukrainian call through every human decision and the interpreter still joins", async () => {
    mount();
    pick("8×");
    play();
    const taken: string[] = [];
    for (let decision = await decideNext(); decision; decision = await decideNext()) taken.push(decision);
    // The alarm decision falls between the second and third translated question: the call model alarms at 0:34, mid-call.
    expect(taken).toEqual(["question", "question", "alarm", "question", "question"]);
    expect(within(audit() as HTMLElement).getAllByRole("listitem")).toHaveLength(5);
    expect(screen.getAllByText(/ALARM SENT/).length).toBe(2);
    expect(screen.getByText(/The interpreter has joined/)).toBeInTheDocument();
    const transcript = within(screen.getByRole("list", { name: "Call transcript" }));
    expect(transcript.getByText(/The operator requests an interpreter, as the router recommended/)).toBeInTheDocument();
    expect(transcript.getByText(/The interpreter joins the call, verifies the machine translation/)).toBeInTheDocument();
  });

  it("recomputes the modelled lanes when the interpreter connection time assumption changes", () => {
    mount();
    const tile = () => screen.getByText("Answer → alarm (hälytysviive)").closest(".k-stat")?.querySelector(".k-stat-value")?.textContent ?? "";
    const [todayBefore, bridgeBefore] = tile().split(" → ");
    fireEvent.change(screen.getByLabelText(/Interpreter connection time/), { target: { value: "300" } });
    const [todayAfter, bridgeAfter] = tile().split(" → ");
    const seconds = (clock: string) => Number(clock.split(":")[0]) * 60 + Number(clock.split(":")[1]);
    expect(seconds(todayAfter)).toBeGreaterThan(seconds(todayBefore));
    expect(bridgeAfter).toBe(bridgeBefore);
    expect(screen.getByText(/The number itself is an assumption, not a measurement/)).toBeInTheDocument();
  });

  it("keeps the Swedish native call free of the interpreter machinery", () => {
    mount({ defaultScenario: "sv" });
    expect(screen.getByText(/Swedish is a national language of Finland/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/Interpreter connection time/)).not.toBeInTheDocument();
    expect(screen.getByText(/No interpreter is involved on this route/)).toBeInTheDocument();
    expect(screen.getByText(/No yearly figure: Swedish calls are handled natively/)).toBeInTheDocument();
    fireEvent.change(scrubber(), { target: { value: "20000" } });
    expect(within(routeCard()).getByRole("heading", { name: "Native handling" })).toBeInTheDocument();
    expect(within(routeCard()).getByText(/No AI needed/)).toBeInTheDocument();
  });

  it("resets the call, its decisions and its audit log", async () => {
    mount();
    pick("8×");
    play();
    fireEvent.click(await untilDecision(say));
    expect(audit()).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(audit()).not.toBeInTheDocument();
    expect(scrubber().value).toBe("0");
    expect(screen.getByRole("button", { name: /Play the call/ })).toBeEnabled();
  });
});

describe("try your own sentence", () => {
  const open = () => { mount(); pick("Try your own sentence"); };
  const choose = (name: string) => fireEvent.click(screen.getByRole("button", { name, pressed: false }));
  const heading = () => within(routeCard()).getByRole("heading", { level: 4 });

  it("does not route a German sentence to a machine path: the operator confirms the language", () => {
    open();
    choose("German");
    expect(heading()).toHaveTextContent("Confirm the language");
    expect(within(routeCard()).getByText("No machine transcript or translation")).toBeInTheDocument();
    expect(screen.queryByText("Native handling")).not.toBeInTheDocument();
    expect(screen.queryByText("AI bridge while the interpreter connects")).not.toBeInTheDocument();
    expect(screen.getByText(/German is not one of the seven languages/)).toBeInTheDocument();
    expect(screen.getByText(/Few common English function words/)).toBeInTheDocument();
  });

  it("routes the five call languages as the router decides", () => {
    open();
    for (const [name, route] of [
      ["Ukrainian", "AI bridge while the interpreter connects"], ["Russian", "AI bridge while the interpreter connects"],
      ["Arabic", "AI bridge while the interpreter connects"], ["Swedish", "Native handling"], ["Northern Sámi", "Human interpreter now"]
    ] as const) {
      choose(name);
      expect(heading(), name).toHaveTextContent(route);
    }
    expect(screen.getByRole("textbox", { name: /What the caller said/ })).toHaveAttribute("dir", "auto");
  });

  it("asks about short and mixed fragments instead of guessing, and offers the likely languages as buttons", () => {
    open();
    choose("Short fragment");
    expect(heading()).toHaveTextContent("Confirm the language");
    expect(screen.getByText(/Too little speech to be reliable/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Caller confirms: Russian" })).toBeInTheDocument();
    choose("Mixed fragment");
    expect(heading()).toHaveTextContent("Confirm the language");
    expect(screen.getByText(/Mixed scripts/)).toBeInTheDocument();
  });

  it("lets the operator's confirmation with the caller decide, and undo it", () => {
    open();
    choose("Short fragment");
    fireEvent.click(screen.getByRole("button", { name: "Caller confirms: Russian" }));
    expect(heading()).toHaveTextContent("AI bridge while the interpreter connects");
    expect(within(routeCard()).getByText(/Confirmed with the caller by the operator/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Undo the confirmation" }));
    expect(heading()).toHaveTextContent("Confirm the language");
  });

  it("shows the documented limitation openly: a close relative is mislabelled with high confidence", () => {
    open();
    choose("Norwegian");
    expect(heading()).toHaveTextContent("Native handling");
    expect(screen.getByText("Known limitation")).toBeInTheDocument();
    expect(screen.getByText(/A human who hears the caller notices/)).toBeInTheDocument();
    choose("Bulgarian");
    expect(heading()).toHaveTextContent("AI bridge while the interpreter connects");
    expect(screen.getByText(/Close relatives and short fragments/)).toBeInTheDocument();
  });

  it("identifies what the user types and clears it", () => {
    open();
    expect(screen.getByText(/Pick an example or type a sentence/)).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox", { name: /What the caller said/ }), { target: { value: "Min pappa har ramlat och han svarar inte" } });
    expect(heading()).toHaveTextContent("Native handling");
    expect(screen.getByText(/Best:/)).toHaveTextContent("Swedish");
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText(/Pick an example or type a sentence/)).toBeInTheDocument();
  });
});

describe("measured quality and honesty", () => {
  it("recomputes the held-out accuracy in the browser and keeps a pilot-will-measure row", () => {
    mount();
    const quality = qualitySummary();
    expect(screen.getByText(`${quality.correct} / ${quality.total}`)).toBeInTheDocument();
    expect(screen.getByText(`${quality.fragments.correct} / ${quality.fragments.total}`)).toBeInTheDocument();
    const table = screen.getByRole("table", { name: /Per language, on the held-out sentences/ });
    expect(within(table).getAllByRole("row")).toHaveLength(8);
    expect(within(table).getByRole("row", { name: /Northern Sámi/ })).toBeInTheDocument();
    expect(screen.getByText("PILOT WILL MEASURE", { selector: ".lng-pilot .k-badge" })).toBeInTheDocument();
    expect(screen.getByText(/Language identification on real telephony audio/)).toBeInTheDocument();
    expect(screen.getByText(/Northern Sámi is recognised from text only/)).toBeInTheDocument();
  });

  it("says once, visibly, that everything is synthetic and the translations are not validated by native speakers", () => {
    mount();
    expect(screen.getAllByText(/NOT been validated by native speakers/)).toHaveLength(1);
    expect(screen.getByText(/the operator decides everything, and the interpreter still joins/)).toBeInTheDocument();
  });

  it("frames the yearly figure as modelled minutes before the alarm, from published call counts, never lives saved", () => {
    mount();
    const card = screen.getByRole("heading", { name: "Per year: caller-side minutes removed" }).closest("article") as HTMLElement;
    expect(within(card).getByText("1,844")).toBeInTheDocument();
    expect(within(card).getByText("1,518")).toBeInTheDocument();
    expect(within(card).getByText(/not a number of lives saved/)).toBeInTheDocument();
    expect(within(card).getAllByText("MODELLED").length).toBeGreaterThan(0);
    expect(within(card).getAllByText("PUBLISHED").length).toBeGreaterThan(0);
    expect(screen.getByText(/does not use the handset position/)).toBeInTheDocument();
  });
});

describe("lab metadata", () => {
  it("is chapter 3 and names the published KPI it moves", () => {
    expect(interpreterBridgeMeta).toMatchObject({ id: "interpreter-bridge", title: "A language nobody on shift speaks", chapter: 3 });
    expect(interpreterBridgeMeta.kpi).toContain("1,844");
    expect(interpreterBridgeMeta.tagline.length).toBeGreaterThan(40);
    expect(interpreterBridgeMeta.notes.message).toContain("Sámi");
    expect(interpreterBridgeMeta.notes.transition.length).toBeGreaterThan(20);
  });
});
