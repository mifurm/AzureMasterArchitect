// @vitest-environment node
import { describe, expect, it } from "vitest";
import { scenarios } from "../server/data/scenarios";
import { addManualTranscript, addOperatorNote, advanceSession, approveDispatch, approveRecord, confirmFact, createSession, recordFallbackAction, rejectDispatch, setManualMode, verifyLocation } from "../server/domain/simulation";
import type { Scenario, SimulationSession } from "../shared/types";
import { localise } from "./i18n";
import { translateDynamic } from "./messages.dynamic";
import { recordValueText, systemNoteOf } from "./operator/workstation/callPresentation";

const scenario = (id: string): Scenario => scenarios.find(item => item.id === id)!;

/** Plays a scenario as far as it goes, as the shift does. */
const play = (id: string): SimulationSession => {
  const found = scenario(id);
  let session = createSession(found);
  for (let guard = 0; guard < 12; guard++) {
    try {
      session = advanceSession(session, found);
    } catch {
      break;
    }
  }
  return session;
};

/** Events the workstation does not list: simulator bookkeeping. */
const bookkeeping = (action: string) => /^Step \d+:/.test(action) || action === "Simulation session created";

describe("translating the sentences the server writes around run-time values", () => {
  const same = (text: string) => text;

  it("reads an approval, a record edit and a record review in Finnish and Swedish", () => {
    expect(translateDynamic("fi", "MED-214 approved by human operator", same)).toBe("MED-214 hyväksytty ihmisen päätöksellä (päivystäjä)");
    expect(translateDynamic("sv", "MED-214 approved by human operator", same)).toBe("MED-214 godkänd genom mänskligt beslut (operatör)");
    expect(translateDynamic("fi", "MED-214 was explicitly approved by role operator for Aurakatu 12, 20100 Turku. No live dispatch endpoint exists.", same))
      .toBe("MED-214 hyväksyttiin nimenomaisesti (rooli: päivystäjä) kohteeseen Aurakatu 12, 20100 Turku. Todellista hälytysrajapintaa ei ole.");
    expect(translateDynamic("sv", "Role operator reviewed revision 2; acknowledged uncertainties: none. Checked with the crew.", same))
      .toBe("Rollen operatör granskade version 2; kvitterade osäkerheter: inga. Checked with the crew.");
    expect(translateDynamic("fi", "Proposal rejected by human operator. Response by hand: not recorded.", same))
      .toBe("Ehdotus hylätty ihmisen päätöksellä (päivystäjä). Vaste käsin: ei vielä kirjattu.");
    expect(translateDynamic("sv", "Proposal rejected by human supervisor. Response by hand: not recorded.", same))
      .toBe("Förslaget avslogs genom mänskligt beslut (arbetsledare). Insats manuellt: ännu inte dokumenterad.");
    expect(translateDynamic("fi", "Mannerheimintie 20, 00100 Helsinki, apartment 18", same)).toBe("Mannerheimintie 20, 00100 Helsinki, asunto 18");
    expect(translateDynamic("sv", "Mannerheimintie 20, 00100 Helsinki, apartment 8", same)).toBe("Mannerheimintie 20, 00100 Helsinki, lägenhet 8");
    // A candidate told apart from the others by its flat alone, as the map names it.
    expect(translateDynamic("fi", "apartment 8", same)).toBe("asunto 8");
    expect(translateDynamic("sv", "apartment 18", same)).toBe("lägenhet 18");
  });

  it("reads the same sentences in Polish, naming the unit and the role in the nominative", () => {
    expect(translateDynamic("pl", "MED-214 approved by human operator", same)).toBe("Decyzją człowieka (rola: operator) zatwierdzono MED-214");
    expect(translateDynamic("pl", "MED-214 was explicitly approved by role dispatcher for Hämeenkatu 15, 33100 Tampere. No live dispatch endpoint exists.", same))
      .toBe("Wyraźnie zatwierdzono MED-214 (rola: dyspozytor) dla adresu Hämeenkatu 15, 33100 Tampere. Rzeczywisty interfejs dysponowania nie istnieje.");
    expect(translateDynamic("pl", "Role operator reviewed revision 2; acknowledged uncertainties: none. Checked with the crew.", same))
      .toBe("Rola operator sprawdziła wersję 2; niepewności przyjęte do wiadomości: brak. Checked with the crew.");
    expect(translateDynamic("pl", "Proposal rejected by human supervisor. Response by hand: not recorded.", same))
      .toBe("Propozycja odrzucona decyzją człowieka (rola: kierownik zmiany). Reakcja podjęta ręcznie: jeszcze niezapisana.");
    expect(translateDynamic("pl", "Mannerheimintie 20, 00100 Helsinki, apartment 18", same)).toBe("Mannerheimintie 20, 00100 Helsinki, mieszkanie 18");
    expect(translateDynamic("pl", "apartment 8", same)).toBe("mieszkanie 8");
    expect(translateDynamic("pl", "MED-214 ranked first by eligibility, capability, distance, and availability.", same))
      .toBe("MED-214 – pierwsze miejsce w rankingu według kwalifikowalności, możliwości, odległości i dostępności.");
    expect(translateDynamic("pl", "A5: Old Church, Turku selected by operator; other candidates are unverified.", same))
      .toBe("A5: Old Church, Turku – wybrane (rola: operator); pozostali kandydaci są niezweryfikowani.");
    expect(translateDynamic("pl", "location: \"A\" → \"B\" confirmed by operator.", same)).toBe("location: „A” → „B”; potwierdzone (rola: operator).");
  });

  it("keeps what a person typed exactly as typed, and translates the values inside the sentence", () => {
    const text = 'response: "ALS ambulance proposed; dispatch requires operator approval" → "MED-214 approved by human operator". Previous source references retained; human review required.';
    const finnish = localise("fi", text);
    expect(finnish).toContain("ALS-ambulanssi ehdotettu; hälytys vaatii päivystäjän hyväksynnän");
    expect(finnish).toContain("MED-214 hyväksytty ihmisen päätöksellä (päivystäjä)");
    expect(finnish.startsWith("vaste:")).toBe(true);
    expect(localise("fi", "Caller reached the duty doctor and cancelled the request.")).toBe("Caller reached the duty doctor and cancelled the request.");
    expect(localise("en", text)).toBe(text);
  });

  it("covers every event and record value a played-through call writes, apart from bookkeeping and what a person typed", () => {
    const unit = (session: SimulationSession) => session.resources.find(item => item.recommended)!.id;
    const approved = (() => {
      let session = play("fi-chest-pain");
      session = approveDispatch(session, "operator", unit(session));
      return approveRecord(session, { role: "operator", acknowledgedFields: session.record!.unconfirmedFields, note: "Onset time to be asked again by the crew." } as never);
    })();
    // An incident closed over a proposal nobody decided says so in its response.
    const undecided = (() => {
      const session = play("fi-chest-pain");
      return approveRecord(session, { role: "operator", acknowledgedFields: session.record!.unconfirmedFields, note: "Onset time to be asked again by the crew." } as never);
    })();
    const rejected = (() => {
      const session = play("fi-chest-pain");
      return rejectDispatch(session, "Caller reached the duty doctor and cancelled the request.", "operator");
    })();
    // What an operator does with the mouse: confirm every fact, verify an address, go to manual, write a note, use each fallback.
    const worked = (() => {
      let session = play("fi-chest-pain");
      for (const fact of session.facts.filter(item => item.status !== "confirmed")) session = confirmFact(session, fact.key, fact.value, "operator");
      session = verifyLocation(session, session.locations[0].id, "operator");
      session = addOperatorNote(session, "Called the caller's neighbour.");
      session = setManualMode(session, true);
      session = addManualTranscript(session, "Phoned the duty doctor.");
      for (const action of ["request-repeat", "interpreter", "text-channel"] as const) session = recordFallbackAction(session, action);
      return setManualMode(session, false);
    })();
    const chosen = (() => {
      const session = play("ru-ambiguous-location");
      return verifyLocation(session, session.locations[0].id, "operator");
    })();
    // The unit that verifying the address released, alerted, and the call carried through to a closed record.
    const alertedAfterVerify = (() => {
      const session = approveDispatch(chosen, "operator", unit(chosen));
      return approveRecord(session, { role: "operator", acknowledgedFields: session.record!.unconfirmedFields, note: "Onset time to be asked again by the crew." } as never);
    })();
    // The two road-accident calls, played to their proposal and closed over it undecided.
    const accidents = ["en-road-accident", "uk-road-accident"].flatMap(id => {
      const session = play(id);
      return [session, approveRecord(session, { role: "operator", acknowledgedFields: session.record!.unconfirmedFields, note: "Breathing to be asked again by the crew." } as never)];
    });
    const sessions = [
      approved, undecided, rejected, worked, chosen, alertedAfterVerify, play("sv-fall"), play("ru-ambiguous-location"), play("en-non-urgent"), play("en-hidden-emergency"), play("fi-correction"),
      play("pl-chest-pain"), play("pl-ambiguous-location"), play("pl-correction"), play("pl-hidden-emergency"), ...accidents
    ];
    // What a person typed is theirs, in whatever language they typed it.
    const typed = new Set(["Dispatch proposal rejected", "Manual transcript note added", "Operator note added"]);

    const missing: string[] = [];
    for (const session of sessions) {
      for (const event of session.audit) {
        if (bookkeeping(event.action)) continue;
        for (const text of [event.actor, event.action, ...(typed.has(event.action) ? [] : [event.detail.replace(/ Onset time to be asked again by the crew\.$/, "")])]) {
          for (const language of ["fi", "sv", "pl"] as const) {
            // "System" and a few names read the same in Swedish and in Polish.
            if (localise(language, text) === text && !(language !== "fi" && /^(System|Operator)$/.test(text))) missing.push(`${language}: ${text}`);
          }
        }
      }
      if (session.record?.response) {
        for (const language of ["fi", "sv", "pl"] as const) if (localise(language, session.record.response) === session.record.response) missing.push(`${language}: ${session.record.response}`);
      }
    }
    expect([...new Set(missing)]).toEqual([]);
  });

  it("reads the record the server drafts for a call whose script carries none, field by field", () => {
    const hidden = play("en-hidden-emergency");
    const record = hidden.record!;
    expect(record).toBeDefined();
    const fixed = ["Not confirmed", "Not asked", "No caller statements yet", "No dispatch decision has been made", ...record.unconfirmedFields];
    const missing = fixed.flatMap(text => (["fi", "sv", "pl"] as const).filter(language => localise(language, text) === text).map(language => `${language}: ${text}`));
    expect(missing).toEqual([]);
    // A summary of several statements is read a line at a time, so a line the catalogue knows is translated even beside one it does not.
    expect(recordValueText("summary", "No caller statements yet\nSomething only the caller said", text => localise("fi", text)))
      .toBe("Soittajalta ei vielä lausumia\nSomething only the caller said");
  });

  it("reads the lines the server writes into the transcript on the operator's behalf, and nothing else", () => {
    const line = (original: string) => ({ id: "operator-1", atSeconds: 1, speaker: "Operator" as const, original, confidence: 1, language: "Finnish" as const });
    expect(systemNoteOf(line("[Human confirmation by operator] Associated symptom: Difficulty breathing"))).toEqual({ kind: "confirmed", label: "Associated symptom", value: "Difficulty breathing" });
    expect(systemNoteOf(line("[Human confirmation by operator] Location: Mannerheimintie 20: 2nd floor"))).toEqual({ kind: "confirmed", label: "Location", value: "Mannerheimintie 20: 2nd floor" });
    expect(systemNoteOf(line("[Human location verification by operator] loc-1: Old Church, Helsinki"))).toEqual({ kind: "address", label: "Old Church, Helsinki" });
    expect(systemNoteOf(line("[Manual fallback note] Phoned the duty doctor."))).toEqual({ kind: "note", text: "Phoned the duty doctor." });
    expect(systemNoteOf(line("Pysykää linjalla."))).toBeUndefined();
  });
});
