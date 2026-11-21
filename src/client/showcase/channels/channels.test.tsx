import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultEvaluation, defaultValueAssumptions, valueRow } from "../../../shared/ministry/channels/evaluate";
import { actual2025, eCall, targets } from "../../../shared/ministry/core/baseline";
import { I18nProvider } from "../../i18n";
import { ChannelsLab, NonUrgentLab, channelsMeta, nonUrgentMeta } from "./index";

afterEach(() => { cleanup(); vi.useRealTimers(); vi.unstubAllGlobals(); localStorage.clear(); });
const wrap = (ui: React.ReactElement) => render(<I18nProvider>{ui}</I18nProvider>);
const pick = (id: string) => fireEvent.change(screen.getByLabelText("Example contact"), { target: { value: id } });
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const transcript = () => within(screen.getByRole("list", { name: "Conversation" }));

describe("the emergency hidden in a pharmacy question", () => {
  it("escalates with a safety banner, shows what the scorer alone would have done, and never contains", () => {
    wrap(<NonUrgentLab />);
    const banner = screen.getByRole("alert");
    expect(banner).toHaveTextContent("SAFETY OVERRIDE");
    expect(banner).toHaveTextContent("“collapsed”");
    expect(banner).toHaveTextContent("NU-SCRIPT-GLOBAL-GUARD");
    expect(screen.getByText("Escalate to a human", { selector: ".chn-decision" })).toHaveClass("chn-decision-emergency");
    expect(document.querySelector(".chn-decision-contain")).toBeNull();
    expect(screen.getByText(/the class scorer alone would have said/)).toHaveTextContent("Contain and redirect");
    expect(screen.getByText("collapsed", { selector: "mark.chn-mark-indicator" })).toBeInTheDocument();
    expect(screen.getByText("TAKE OVER NOW")).toBeInTheDocument();
  });

  it("says nothing to the caller but the hand-over, and offers no caller answers to the confirm-question", () => {
    wrap(<NonUrgentLab />);
    expect(transcript().getByText(/connecting you to an operator right now/)).toBeInTheDocument();
    expect(transcript().queryByText(/116 117/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Caller says no" })).toBeNull();
    expect(screen.getByText("The contact is settled. Restart to try another path.")).toBeInTheDocument();
  });

  it("does the same in Finnish and Swedish, and when the emergency word is misspelled", () => {
    wrap(<NonUrgentLab />);
    for (const id of ["apteekki-isa", "hundvakt-brinner", "typos"]) {
      pick(id);
      expect(screen.getByRole("alert")).toHaveTextContent("SAFETY OVERRIDE");
      expect(document.querySelector(".chn-decision-contain")).toBeNull();
    }
    expect(screen.getAllByText(/typo tolerated/).length).toBeGreaterThan(0);
  });

  it("explains a refusal to understand an unsupported language as a hand-over, not a guess", () => {
    wrap(<NonUrgentLab />);
    pick("estonian");
    expect(screen.getByText("NOT UNDERSTOOD")).toBeInTheDocument();
    expect(screen.getByText("Escalate to a human", { selector: ".chn-decision" })).toBeInTheDocument();
  });
});

describe("the two-strike flow", () => {
  const start = () => {
    wrap(<NonUrgentLab initialExampleId="apteekki-auki" />);
    expect(screen.getByText("Contain and redirect", { selector: ".chn-decision" })).toBeInTheDocument();
  };

  it("hands the call to a human after two unclear answers and never reads the redirect", () => {
    start();
    expect(screen.getByRole("img", { name: "Strikes: 0 / 2" })).toBeInTheDocument();
    press("Unclear answer");
    expect(screen.getByRole("img", { name: "Strikes: 1 / 2" })).toBeInTheDocument();
    expect(screen.getByText("Waiting for the caller's answer")).toBeInTheDocument();
    expect(transcript().getByText(/Anteeksi, en ymmärtänyt/)).toBeInTheDocument();
    press("Silence");
    expect(screen.getByRole("img", { name: "Strikes: 2 / 2" })).toBeInTheDocument();
    expect(screen.getByText("Handed to a human", { selector: ".chn-state strong" })).toBeInTheDocument();
    expect(screen.getByText("Handed over after two strikes")).toBeInTheDocument();
    expect(transcript().getByText("Yhdistän sinut päivystäjälle. Pysy linjalla.")).toBeInTheDocument();
    expect(transcript().queryByText(/116 117/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Caller says no" })).toBeNull();
    expect(screen.getByText(/The call is open\./)).toBeInTheDocument();
  });

  it("counts a contradictory answer as a strike too", () => {
    start();
    press("Contradictory answer");
    expect(screen.getByRole("img", { name: "Strikes: 1 / 2" })).toBeInTheDocument();
  });

  it("reads the redirect only after a clear no, keeps the call open, and lets only the caller end it", () => {
    start();
    press("Caller says no");
    expect(transcript().getByText(/116 117/)).toBeInTheDocument();
    expect(screen.getByText("Redirect given, call still open")).toBeInTheDocument();
    expect(screen.getByText(/The AI never ends a call/)).toBeInTheDocument();
    expect(screen.getByText(/The call is open\./)).toBeInTheDocument();
    press("Caller says thanks");
    expect(screen.getByText("Contained: the caller hung up", { selector: ".chn-state strong" })).toBeInTheDocument();
    expect(screen.getByText(/The caller has hung up\./)).toBeInTheDocument();
    expect(screen.getByText("Contained: no operator time used")).toBeInTheDocument();
  });

  it("escalates at once when the caller says yes, and starts over on restart", () => {
    start();
    press("Caller says yes");
    expect(screen.getByText("Escalated to a human", { selector: ".chn-state strong" })).toBeInTheDocument();
    expect(screen.getByText("TAKE OVER NOW")).toBeInTheDocument();
    press("Restart the conversation");
    expect(screen.getByRole("img", { name: "Strikes: 0 / 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Caller says no" })).toBeInTheDocument();
  });

  it("lets an operator approve a prepared redirect when the AI only recommends", () => {
    wrap(<NonUrgentLab initialExampleId="apteekki-auki" />);
    fireEvent.change(screen.getByLabelText("What the caller says or types"), { target: { value: "Kenelle soitan hammaslääkärille?" } });
    expect(screen.getByText("Recommend to a human", { selector: ".chn-decision" })).toBeInTheDocument();
    expect(screen.getByText("The AI recommends, you decide")).toBeInTheDocument();
    press("Approve the prepared redirect");
    expect(screen.getByText(/Terveysneuvontaa saat numerosta 116 117/)).toBeInTheDocument();
  });

  it("marks a recommend-only channel and never lets it be contained, even with a clear pharmacy question", () => {
    wrap(<NonUrgentLab />);
    pick("sms-pharmacy");
    expect(screen.getByText("Recommend to a human", { selector: ".chn-decision" })).toBeInTheDocument();
    expect(screen.getByText("This channel is recommend-only")).toBeInTheDocument();
    expect(document.querySelector(".chn-decision-contain")).toBeNull();
  });
});

describe("the measured evaluation", () => {
  const evaluation = defaultEvaluation();

  it("states false containment in plain words, with the upper bound and the warning that zero is not proof", () => {
    wrap(<NonUrgentLab />);
    const { falseContainment } = evaluation.all;
    const callout = screen.getByText("False containment: the number that must be zero").closest(".k-callout") as HTMLElement;
    expect(callout).toHaveTextContent(`${falseContainment.count} of ${falseContainment.of} emergencies were contained`);
    expect(callout).toHaveTextContent(`${(falseContainment.high * 100).toFixed(1)}%`);
    expect(callout).toHaveTextContent(/not proof of zero/);
    expect(screen.getAllByText(/0 is not proof of zero/).length).toBeGreaterThan(0);
  });

  it("shows tuned, held-out and both side by side with the numbers the code produced", () => {
    wrap(<NonUrgentLab />);
    const table = screen.getByRole("table", { name: "Measured results on the tuned half, the held-out half and both" });
    const row = within(table).getByText("FALSE CONTAINMENT: emergencies the AI contained").closest("tr") as HTMLElement;
    const cells = within(row).getAllByRole("cell");
    expect(cells[0]).toHaveTextContent(`${evaluation.tuned.falseContainment.count} / ${evaluation.tuned.emergencies}`);
    expect(cells[1]).toHaveTextContent(`${evaluation.heldOut.falseContainment.count} / ${evaluation.heldOut.emergencies}`);
    expect(cells[2]).toHaveTextContent(`${evaluation.all.falseContainment.count} / ${evaluation.all.emergencies}`);
    const contained = within(table).getByText("Contained safely, of the contacts the policy lets the AI finish").closest("tr") as HTMLElement;
    const values = within(contained).getAllByRole("cell").map((cell) => cell.textContent ?? "");
    expect(values[0]).toContain(`${evaluation.tuned.containment.count} / ${evaluation.tuned.containable}`);
    expect(values[1]).toContain(`${evaluation.heldOut.containment.count} / ${evaluation.heldOut.containable}`);
    expect(screen.getByText(/Tuning flatters/)).toBeInTheDocument();
  });

  it("tags every kind of number with where it comes from and explains the tags", () => {
    wrap(<NonUrgentLab />);
    expect(screen.getAllByText("MEASURED").length).toBeGreaterThanOrEqual(4);
    expect(screen.getAllByText("MODELLED").length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByText("PUBLISHED").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("PILOT WILL MEASURE").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("list", { name: "How to read the numbers" })).toBeInTheDocument();
    expect(screen.getByText(/What none of this proves/)).toBeInTheDocument();
  });

  it("switches the confusion matrix between halves and lets a failure be tried in the tester", () => {
    wrap(<NonUrgentLab />);
    const matrix = () => screen.getByRole("table", { name: "Confusion matrix: true class by the class the AI gave" });
    expect(within(matrix()).getByLabelText(`Emergency → Emergency: ${evaluation.heldOut.confusion.emergency.emergency}`)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Tuned half" }));
    expect(within(matrix()).getByLabelText(`Emergency → Emergency: ${evaluation.tuned.confusion.emergency.emergency}`)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("radio", { name: "Held-out half" }));
    const first = evaluation.heldOut.failures[0];
    fireEvent.click(screen.getAllByRole("button", { name: /Try this contact/ })[0]);
    expect(screen.getByLabelText("What the caller says or types")).toHaveValue(first.item.text);
  });

  it("shows no safety outcome when there is none, instead of hiding the filter", () => {
    wrap(<NonUrgentLab />);
    fireEvent.click(screen.getByRole("radio", { name: "Safety" }));
    expect(screen.getByText(/No safety outcome in this half/)).toBeInTheDocument();
  });

  it("is honest about how the held-out half was kept", () => {
    wrap(<NonUrgentLab />);
    expect(screen.getByText(/scored once before any rule change/)).toBeInTheDocument();
    expect(screen.getByText(/Recorded at the time, not recomputed/)).toBeInTheDocument();
    expect(screen.getByText(/rån\*/)).toBeInTheDocument();
  });
});

describe("the modelled value table", () => {
  const cellsOf = (label: string) => {
    const row = screen.getByText(label).closest("tr") as HTMLElement;
    return within(row).getAllByRole("cell").map((cell) => cell.textContent ?? "");
  };

  it("prices 10, 25 and 50 percent of the published 505,000 and moves with the editable assumptions", () => {
    wrap(<NonUrgentLab />);
    const base = valueRow(0.1, defaultValueAssumptions).fte;
    expect(cellsOf("FTE equivalent (2,000 productive hours)")[0]).toBe(base.toFixed(1));
    fireEvent.change(screen.getByLabelText(/Operator time per such notification today/), { target: { value: "120" } });
    const doubled = valueRow(0.1, { ...defaultValueAssumptions, handlingSeconds: 120 }).fte;
    expect(cellsOf("FTE equivalent (2,000 productive hours)")[0]).toBe(doubled.toFixed(1));
    expect(doubled).toBeCloseTo(base * 2, 6);
    expect(screen.getAllByText(new RegExp(actual2025.notBelongingToEmergencyNumber.toLocaleString("en-GB"))).length).toBeGreaterThan(0);
  });

  it("says that the scenarios depend on a share nobody has measured, and prices that share at the held-out containment rate", () => {
    wrap(<NonUrgentLab />);
    const rate = defaultEvaluation().heldOut.containment.value;
    const required = cellsOf(`Share of those notifications that would have to be containable, at the held-out containment rate (${Math.round(rate * 100)}%)`);
    expect(required).toEqual([0.1, 0.25, 0.5].map((share) => `${Math.round((share / rate) * 100)}%`));
    expect(screen.getByText(/Nobody knows that share/)).toBeInTheDocument();
  });
});

describe("eCall, text, devices and real-time text", () => {
  const card = (title: string) => screen.getByRole("heading", { name: title, level: 3 }).closest("article") as HTMLElement;

  it("shows four channel cards, each recommend-only, with its published fact or an honest absence", () => {
    wrap(<ChannelsLab />);
    for (const title of ["eCall", "112 text message", "Smart-device alarm", "Real-time text"]) {
      expect(within(card(title)).getByText(/Recommend-only/)).toBeInTheDocument();
      expect(within(card(title)).getByText("The AI must never")).toBeInTheDocument();
    }
    const ecall = card("eCall");
    expect(ecall).toHaveTextContent(`≈ ${Math.round(eCall.unnecessaryNotificationShare * 100)}%`);
    expect(within(ecall).getByText("PUBLISHED")).toBeInTheDocument();
    expect(within(ecall).getByText("Auto-close an eCall")).toBeInTheDocument();
    expect(card("112 text message")).toHaveTextContent(actual2025.emergencyTextMessages.toLocaleString("en-GB"));
    const device = card("Smart-device alarm");
    expect(device).toHaveTextContent("no figure");
    expect(within(device).getByText("PILOT WILL MEASURE")).toBeInTheDocument();
    const rtt = card("Real-time text");
    expect(rtt).toHaveTextContent("28 June 2027");
    expect(within(rtt).getByText("TARGET")).toBeInTheDocument();
  });

  it("summarises the policy table: only four classes may be contained", () => {
    wrap(<ChannelsLab />);
    const table = screen.getByRole("table", { name: "Policy table: what the agent may do per class" });
    expect(within(table).getAllByText("Yes, after the confirm-question and every gate")).toHaveLength(4);
    expect(within(table).getAllByText("No: recommend or hand over")).toHaveLength(6);
    expect(within(table).getByText(/Never auto-close an eCall/)).toBeInTheDocument();
  });

  it("plays the typing simulation, lights up the emergency indicator with a timestamp, and shows the time advantage", async () => {
    vi.useFakeTimers();
    wrap(<ChannelsLab />);
    expect(screen.getByText("SIMULATED typing")).toBeInTheDocument();
    expect(screen.getByText("Nothing detected yet.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "10×" }));
    fireEvent.click(screen.getByRole("button", { name: /Type the message/ }));
    for (let step = 0; step < 6; step += 1) await act(async () => { vi.advanceTimersByTime(500); });
    const timeline = screen.getByRole("list", { name: "What the AI detected, and when" });
    expect(within(timeline).getAllByText("Emergency indicator").length).toBeGreaterThan(0);
    expect(within(timeline).getAllByText(/hengitä/).length).toBeGreaterThan(0);
    expect(timeline.querySelector("time")?.textContent).toMatch(/^\d:\d\d\.\d$/);
    for (let step = 0; step < 12; step += 1) await act(async () => { vi.advanceTimersByTime(500); });
    expect(screen.getByRole("button", { name: /Replay/ })).toBeInTheDocument();
    expect(within(timeline).getByText(/Patient age/)).toBeInTheDocument();
    expect(screen.getByText("Earlier than the whole message").closest(".k-stat")).toHaveTextContent(/−\d+\.\d s/);
    expect(screen.getByText("Emergency detectable").closest(".k-stat")).toHaveTextContent("MODELLED");
  });

  it("honours reduced motion: it shows the finished timeline at once and does not animate", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduce"), media: query, addEventListener: () => undefined, removeEventListener: () => undefined
    }));
    wrap(<ChannelsLab />);
    expect(screen.getByText(/Reduced motion is on/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Type the message|Replay/ })).toBeDisabled();
    const timeline = screen.getByRole("list", { name: "What the AI detected, and when" });
    expect(within(timeline).getAllByText("Emergency indicator").length).toBeGreaterThan(0);
    expect(document.querySelector(".chn-caret")).toBeNull();
  });

  it("finds nothing in a harmless message and says so instead of inventing a finding", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduce"), media: query, addEventListener: () => undefined, removeEventListener: () => undefined
    }));
    wrap(<ChannelsLab />);
    fireEvent.change(screen.getByLabelText("Message"), { target: { value: "fi-pharmacy" } });
    expect(screen.getByText(/Nothing to detect in this message/)).toBeInTheDocument();
    expect(screen.getByText("Emergency detectable").closest(".k-stat")).toHaveTextContent("–");
  });
});

describe("lab metadata for the showcase shell", () => {
  it("lists both labs under more labs with a tagline, a KPI and presenter notes", () => {
    for (const meta of [nonUrgentMeta, channelsMeta]) {
      expect(meta.chapter).toBeNull();
      expect(meta.tagline.length).toBeGreaterThan(40);
      expect(meta.kpi.length).toBeGreaterThan(10);
      expect(meta.notes.message.length).toBeGreaterThan(50);
      expect(meta.notes.transition.length).toBeGreaterThan(20);
    }
    expect(nonUrgentMeta.id).toBe("non-urgent");
    expect(channelsMeta.id).toBe("channels");
    expect(nonUrgentMeta.kpi).toContain("505,000");
    expect(nonUrgentMeta.notes.message).toContain("505,000");
    expect(channelsMeta.kpi).toContain(targets.realTimeTextDeadline);
  });
});
