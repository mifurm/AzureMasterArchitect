import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { I18nProvider, languageStorageKey, localise, translate } from "../../i18n";
import { messages } from "../../messages";
import { presets, rungs } from "../../../shared/ministry/flood/ladder";
import { archetypeProfiles } from "../../../shared/ministry/flood/profiles";
import { defaultStudySettings, runStudy, sensitivitySteps } from "../../../shared/ministry/flood/study";
import type { FloodEvidence } from "../../../shared/ministry/flood/evidence";
import evidenceJson from "./evidence.json";
import { createFormat } from "../capacity/format";
import { describeBasis } from "./basis";
import { RogueFloodLab, rogueFloodMeta } from "./index";
import { describeOutcome, type Words } from "./outcome";

// `localise` hands a text to `translateDynamic` only when it is not an exact catalogue entry, so what reaches it is what would
// be shown in English on a Finnish, Swedish or Polish screen without anyone noticing.
const missed = vi.hoisted(() => new Set<string>());
vi.mock("../../messages.dynamic", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../messages.dynamic")>();
  return {
    ...original,
    translateDynamic: (...args: Parameters<typeof original.translateDynamic>) => {
      const translated = original.translateDynamic(...args);
      if (translated === undefined) missed.add(args[1]);
      return translated;
    }
  };
});

afterEach(() => {
  cleanup();
  localStorage.clear();
  missed.clear();
});

const evidence = evidenceJson as unknown as FloodEvidence;

/** What the application itself answered: it is quoted as it said it, and the page says so. What was tried is translated. */
const recordedWords = new Set<string>(
  [...evidence.live.gates, ...evidence.live.gatesUnderLoad.probes, ...evidence.live.authentication].map((probe) => probe.message)
);

// A text that is only a figure and a unit ("45 s", "×1.2") has nothing to translate, and a sentence that is already Finnish, built
// from catalogue templates and passed through `tr()` a second time, comes back as it is. Neither is a text left in English.
const figure = /^[\d\s.,%×+−±<>–-]*(?:min|s|ms|h)?$/;
const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const finnish = Object.values(messages).map(([fi]) => new RegExp(`^${escaped(fi).replace(/\\\{\w+\\\}/g, ".+?")}$`));
const alreadyFinnish = (text: string): boolean => text.split(" · ").every((piece) => figure.test(piece) || finnish.some((pattern) => pattern.test(piece)));

const unexpected = (): string[] => [...missed].filter((text) => !recordedWords.has(text) && !alreadyFinnish(text)).sort();

describe("the lab in Finnish, Swedish and Polish (RF-39)", () => {
  it("has every text it shows on a screen of another language in the catalogue, not only the ones that are typed", async () => {
    localStorage.setItem(languageStorageKey, "fi");
    render(<I18nProvider><RogueFloodLab replications={2} /></I18nProvider>);
    await screen.findByRole("list", { name: "Puolustusportaat" }, { timeout: 20_000 });
    await screen.findByText("Tulvasta hyväksytyt yksiköt", {}, { timeout: 10_000 });
    fireEvent.click(screen.getByRole("button", { name: "Aja jokainen hyökkäys jokaista porrasta vastaan" }));
    fireEvent.click(screen.getByRole("button", { name: "Järjestä tuntemattomat" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Aja matriisi uudelleen" })).toBeEnabled(), { timeout: 60_000 });
    await waitFor(() => expect(screen.getByRole("button", { name: "Järjestä tuntemattomat uudelleen" })).toBeEnabled(), { timeout: 60_000 });
    expect(unexpected()).toEqual([]);
  }, 120_000);

  it("has the text of every attack, every rung, every size and every sentence of the answer, and of the presenter's notes", () => {
    const fmt = createFormat("fi-FI");
    for (const language of ["fi", "sv", "pl"] as const) {
      const words: Words = { t: (key, values) => translate(language, key, values), tr: (value) => localise(language, value) };
      for (const preset of presets) {
        words.tr(preset.label);
        words.tr(preset.summary);
        describeBasis(preset.basis, words, fmt);
      }
      for (const rung of rungs) for (const text of [rung.label, rung.adds, rung.decidedBy, rung.canHurt]) words.tr(text);
      for (const profile of Object.values(archetypeProfiles)) words.tr(profile.label);
      for (const aiPlaneUp of [true, false]) {
        for (const { id: presetId } of presets) {
          const study = runStudy({ ...defaultStudySettings, reps: 1, aiPlaneUp, presetId });
          for (let rung = 0; rung < rungs.length; rung += 1) describeOutcome(study, rung, fmt, words);
        }
      }
      // Every unknown the ranking can show, whether or not it is in the top of this run: a label is a catalogue key unless it is a figure.
      const figure = /^[\d\s.,%×+−±<>–-]*(?:min|s|ms|h)?$/;
      for (const step of sensitivitySteps({ ...defaultStudySettings, reps: 1 }, "r3")) {
        if (!("row" in step)) continue;
        for (const text of [step.row.label, step.row.low.label, step.row.high.label]) {
          if (!figure.test(text)) expect(Object.hasOwn(messages, text), `${language}: ${text}`).toBe(true);
        }
      }
      for (const text of [rogueFloodMeta.title, rogueFloodMeta.tagline, rogueFloodMeta.kpi, rogueFloodMeta.notes.message, rogueFloodMeta.notes.transition]) {
        expect(Object.hasOwn(messages, text), `${language}: ${text.slice(0, 80)}`).toBe(true);
      }
      for (const text of [evidence.live.setup, evidence.live.residual.description, evidence.live.conditions.store, evidence.live.conditions.assistant]) {
        expect(Object.hasOwn(messages, text), `${language}: ${text.slice(0, 80)}`).toBe(true);
      }
      // What each probe tried, in every probe of the recording, is in the catalogue; only the application's answers are not.
      for (const probe of [...evidence.live.gates, ...evidence.live.gatesUnderLoad.probes, ...evidence.live.authentication]) {
        for (const text of [probe.claim, probe.setup]) expect(Object.hasOwn(messages, text), `${language}: ${text.slice(0, 80)}`).toBe(true);
      }
    }
    expect(unexpected()).toEqual([]);
  }, 120_000);
});
