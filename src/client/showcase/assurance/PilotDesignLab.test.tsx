import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_LAB_ASSUMPTIONS, generateCrossover, labEconomics, pilotPhases, requiredSampleSize } from "../../../shared/ministry/assurance/pilot";
import { I18nProvider } from "../../i18n";
import { PilotDesignLab } from "./PilotDesignLab";

afterEach(() => { cleanup(); localStorage.clear(); });

const mount = () => render(<I18nProvider><PilotDesignLab /></I18nProvider>);
const tile = (container: HTMLElement, label: string): HTMLElement => {
  const found = Array.from(container.querySelectorAll<HTMLElement>(".k-stat")).find((element) => element.querySelector(".k-stat-label")?.textContent === label);
  if (!found) throw new Error(`No tile labelled ${label}`);
  return found;
};
const slider = (label: RegExp) => screen.getByLabelText(label);
const answer = (container: HTMLElement): string => container.querySelector(".asu-answer-line")?.textContent ?? "";

const defaults = { effect: 0.15, cv: 0.4, icc: 0.25, callsPerOperator: 8, power: 0.8, design: "paired" } as const;

describe("pilot design lab", () => {
  it("renders the plan, the ladder, the calculator and the lab economics before any interaction", () => {
    const { container } = mount();
    expect(container.firstElementChild).toHaveAttribute("data-lab", "pilot-design");
    expect(screen.getByText(/The training-room environment is the first place real humans can be measured without real calls/)).toBeInTheDocument();
    expect(container.querySelectorAll(".asu-event")).toHaveLength(6);
    expect(screen.getByText("Mittari 5: mapped in 2026, piloted in 2027")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Pilot phases" })).getAllByRole("button")).toHaveLength(6);
    expect(screen.getByRole("region", { name: "Phase 1: Discover" })).toBeInTheDocument();
    expect(screen.getByText(/How many trainee-operator calls do we need to detect a/)).toBeInTheDocument();
    expect(container.querySelectorAll(".asu-crossover tbody tr")).toHaveLength(10);
    expect(container.querySelectorAll(".asu-stack")).toHaveLength(4);
    for (const element of container.querySelectorAll(".k-stat")) expect(element.querySelector(".k-badge"), element.textContent ?? "").not.toBeNull();
    for (const element of container.querySelectorAll(".k-slider")) expect(element.querySelector(".k-badge"), element.textContent ?? "").not.toBeNull();
  });

  it("walks the phase ladder with entry criteria, exit criteria, stop conditions and KPIs", () => {
    const { container } = mount();
    fireEvent.click(screen.getByRole("button", { name: /Shadow/ }));
    const region = screen.getByRole("region", { name: "Phase 2: Shadow" });
    expect(within(region).getByText("Gate B: live-data pilot approval")).toBeInTheDocument();
    expect(within(region).getByText("Any measurable effect on call answering, routing, alerting or ERICA")).toBeInTheDocument();
    expect(within(region).getByText("Entry criteria")).toBeInTheDocument();
    const shadow = pilotPhases.find((phase) => phase.id === "shadow");
    expect(region.querySelectorAll(".asu-kpis tbody tr")).toHaveLength(shadow?.kpis.length ?? -1);
    expect(screen.getByRole("button", { name: /Shadow/ })).toHaveAttribute("aria-current", "step");

    fireEvent.click(screen.getByRole("button", { name: /Assist/ }));
    const assist = screen.getByRole("region", { name: "Phase 3: Assist" });
    expect(within(assist).getByText(/SUS at or above 68/)).toBeInTheDocument();
    expect(within(assist).getByText(/rubber-stamping/)).toBeInTheDocument();
    expect(within(assist).getAllByText("MUST NOT WORSEN").length).toBeGreaterThan(0);
    for (const row of assist.querySelectorAll(".asu-kpis tbody tr")) expect(row.querySelector(".k-badge")).not.toBeNull();
    expect(container.querySelectorAll(".asu-step[aria-current='step']")).toHaveLength(1);
  });

  it("answers the headline question live from the power calculation", () => {
    const { container } = mount();
    const base = requiredSampleSize(defaults);
    expect(answer(container)).toContain(`${base.n} trainee operators`);
    expect(answer(container)).toContain(`${base.totalCalls} calls`);
    expect(tile(container, "Trainee operators needed")).toHaveTextContent(String(base.n));
    expect(screen.getByText("The cohort is too small for this reduction")).toBeInTheDocument();
    let needed = defaults.callsPerOperator;
    while (requiredSampleSize({ ...defaults, callsPerOperator: needed }).n > 10) needed += 1;
    expect(container.querySelector(".asu-answer .k-callout")?.textContent ?? "").toContain(`${needed} calls per condition`);

    fireEvent.change(slider(/Reduction to detect/), { target: { value: "10" } });
    const smaller = requiredSampleSize({ ...defaults, effect: 0.1 });
    expect(smaller.n).toBeGreaterThan(base.n);
    expect(answer(container)).toContain(`${smaller.n} trainee operators`);
    expect(screen.getByText(/10%/, { selector: ".asu-lead b" })).toBeInTheDocument();

    fireEvent.change(slider(/Calls per trainee and condition/), { target: { value: "12" } });
    const more = requiredSampleSize({ ...defaults, effect: 0.1, callsPerOperator: 12 });
    expect(answer(container)).toContain(`${more.n} trainee operators`);
    expect(answer(container)).toContain(`${more.totalCalls} calls`);
  });

  it("switches to parallel groups and reports the larger requirement", () => {
    const { container } = mount();
    fireEvent.click(screen.getByRole("radio", { name: "Parallel groups" }));
    const parallel = requiredSampleSize({ ...defaults, design: "independent" });
    expect(parallel.totalCalls).toBeGreaterThan(requiredSampleSize(defaults).totalCalls);
    expect(answer(container)).toContain(`${parallel.n} trainees in each of two groups`);
    expect(answer(container)).toContain(`${parallel.totalCalls} calls`);
    expect(tile(container, "Trainees per group")).toHaveTextContent(String(parallel.n));
  });

  it("reports a cohort that is big enough as feasible", () => {
    mount();
    fireEvent.change(slider(/Calls per trainee and condition/), { target: { value: "12" } });
    fireEvent.change(slider(/Trainee cohort/), { target: { value: "12" } });
    const needed = requiredSampleSize({ ...defaults, callsPerOperator: 12 }).n;
    expect(needed).toBeLessThanOrEqual(12);
    expect(screen.getByText("The cohort is large enough")).toBeInTheDocument();
  });

  it("schedules the counterbalanced crossover for the chosen cohort and shows its balance", () => {
    const { container } = mount();
    const schedule = generateCrossover({ operators: 10, callsPerCondition: 8, seed: 112 });
    const firstRow = container.querySelector(".asu-crossover tbody tr") as HTMLElement;
    expect(firstRow.textContent).toContain(schedule.rows[0].sequence);
    expect(within(firstRow).getByText("ASSISTED")).toBeInTheDocument();
    expect(within(firstRow).getByText("UNASSISTED")).toBeInTheDocument();
    expect(container.querySelector(".asu-balance")?.textContent).toContain(`${schedule.balance.assistedFirst} / ${schedule.balance.unassistedFirst}`);

    fireEvent.change(slider(/Trainee cohort/), { target: { value: "12" } });
    expect(container.querySelectorAll(".asu-crossover tbody tr")).toHaveLength(12);
    fireEvent.change(slider(/Calls per trainee and condition/), { target: { value: "4" } });
    const small = generateCrossover({ operators: 12, callsPerCondition: 4, seed: 112 });
    expect(container.querySelector(".asu-crossover tbody tr td:nth-child(3) .asu-order")?.textContent?.split(" ")).toHaveLength(4);
    expect(container.querySelector(".asu-crossover tbody tr td:nth-child(2)")?.textContent).toBe(small.rows[0].sequence);
    expect(screen.getByText(/Role-play scripts/)).toBeInTheDocument();
  });

  it("computes the 112 Lab reuse economics from editable modelled assumptions", () => {
    const { container } = mount();
    const economics = labEconomics(DEFAULT_LAB_ASSUMPTIONS);
    expect(economics.duplicated.total).toBe(14_200);
    expect(tile(container, "Duplicated, 5-year total")).toHaveTextContent("14,200 k€");
    expect(tile(container, "Shared 112 Lab, 5-year total")).toHaveTextContent("5,956 k€");
    expect(tile(container, "Modelled saving")).toHaveTextContent("8,244 k€");
    expect(tile(container, "Break-even")).toHaveTextContent("2 authorities");
    expect(tile(container, "Agency gross expenditure, 2025")).toHaveTextContent("PUBLISHED");

    fireEvent.change(slider(/Authorities served/), { target: { value: "1" } });
    const single = labEconomics({ ...DEFAULT_LAB_ASSUMPTIONS, agencies: 1 });
    expect(single.saving).toBeCloseTo(-225, 9);
    expect(tile(container, "Modelled saving")).toHaveTextContent("-225 k€");
    expect(screen.getByText("Sharing costs more at this size")).toBeInTheDocument();
    expect(container.querySelectorAll(".asu-stack")).toHaveLength(1);

    expect(screen.queryByLabelText(/Integration per authority/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show the other assumptions" }));
    fireEvent.change(slider(/Integration per authority/), { target: { value: "500" } });
    expect(container.querySelector(".asu-costs")?.textContent).toContain("500 k€");
    expect(screen.getByText(/MODELLED placeholder/)).toBeInTheDocument();
  });
});
