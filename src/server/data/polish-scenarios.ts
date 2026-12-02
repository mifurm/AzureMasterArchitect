import type { Fact, Scenario, ScenarioStep, TranscriptLine } from "../../shared/types.js";

/**
 * Calls in Polish, for demonstrating the workstation to a Polish-speaking audience. Each one is the Polish counterpart of
 * a call the shift already plays, so it inherits what is not language or place: the protocol questions, the units, the
 * safety events, the gates and the way the call ends. Only the words, the people and the places are written here.
 *
 * The callers are Polish speakers in Finland (a resident, a traveller), so the addresses are Finnish and the centre is
 * the same one that takes every other call. The English reading of each line is what the workstation shows beside the
 * Polish original for an operator who reads another language (see messages.scenarios.ts), and what the record is drafted from.
 * These are demonstration scripts, not validated by native speakers or by emergency-service professionals.
 */

const seedOf = (seeds: readonly Scenario[], id: string): Scenario => {
  const seed = seeds.find(scenario => scenario.id === id);
  if (!seed) throw new Error(`Polish scenario seed is unavailable: ${id}`);
  return seed;
};

const line = (
  id: string,
  atSeconds: number,
  speaker: TranscriptLine["speaker"],
  original: string,
  confidence: number,
  translated: string
): TranscriptLine => ({ id, atSeconds, speaker, original, translated, confidence, language: "Polish" });

const fact = (
  key: string,
  label: string,
  value: string,
  confidence: number,
  sourceLineId: string,
  status: Fact["status"] = "unconfirmed"
): Fact => ({ key, label, value, confidence, sourceLineId, status });

const stepOf = (scenario: Scenario, index: number): ScenarioStep => {
  const step = scenario.steps[index];
  if (!step) throw new Error(`Polish scenario seed ${scenario.id} has no step ${index + 1}`);
  return step;
};

/** A Polish call over the seed it mirrors: the seed's kind, risk, expected outcome and units stay, the identity and the words change. */
const polishCall = (seed: Scenario, call: Pick<Scenario, "id" | "title" | "shortTitle" | "description" | "tags" | "steps">): Scenario =>
  ({ ...seed, ...call, language: "Polish" });

const chestPain = (seed: Scenario): Scenario => {
  const [arrival, identity, proposal] = [stepOf(seed, 0), stepOf(seed, 1), stepOf(seed, 2)];
  const found = identity.locations?.[0];
  if (!found || !proposal.record) throw new Error("The chest-pain seed lost its location or its record");
  const address = { ...found, id: "pl-loc-1", label: "Hämeenkatu 15, 33100 Tampere", coordinates: [61.4981, 23.7603] as [number, number], confidence: 0.94 };
  return polishCall(seed, {
    id: "pl-chest-pain",
    title: "Polish medical emergency — chest pain",
    shortTitle: "Polish chest pain",
    description: "A Polish-speaking caller reports acute chest pain and difficulty breathing.",
    tags: ["translation", "medical", "dispatch recommendation", "polish"],
    steps: [
      {
        ...arrival,
        transcript: [
          line("pl-1", 0, "Operator", "Centrum alarmowe, co się stało?", 0.99, "Emergency centre, what has happened?"),
          line("pl-2", 3, "Caller", "Mój mąż ma silny ból w klatce piersiowej i trudno mu oddychać.", 0.96,
            "My husband has severe chest pain and is struggling to breathe.")
        ],
        facts: [
          fact("incident", "Incident", "Severe chest pain", 0.96, "pl-2"),
          fact("symptom", "Associated symptom", "Difficulty breathing", 0.95, "pl-2")
        ],
        events: [
          { ...arrival.events[0], detail: "Polish detected; streaming transcript confidence 96%." },
          ...arrival.events.slice(1)
        ]
      },
      {
        ...identity,
        transcript: [
          line("pl-3", 10, "Operator", "Czy Pani mąż jest przytomny? Proszę podać dokładny adres.", 0.99,
            "Is your husband conscious? Please give the exact address."),
          // Recognised without the umlaut, as a Polish speaker says it: the address agent restores the street's own name.
          line("pl-4", 15, "Caller", "Tak, jest przytomny i rozmawia ze mną. Jesteśmy przy Hemeenkatu 15 w Tampere. Nazywam się Agnieszka Nowak, mąż ma 64 lata.", 0.93,
            "Yes, he is conscious and talking to me. We are at Hemeenkatu 15 in Tampere. My name is Agnieszka Nowak, my husband is 64 years old.")
        ],
        facts: [
          fact("conscious", "Consciousness", "Conscious and speaking", 0.99, "pl-4", "confirmed"),
          fact("location", "Location", "Hämeenkatu 15, Tampere", 0.93, "pl-4", "confirmed"),
          fact("caller", "Caller", "Agnieszka Nowak", 0.95, "pl-4", "confirmed")
        ],
        locations: [address],
        events: [
          {
            actor: "Location Verification Agent",
            action: "Spelling matched",
            detail: "Hemeenkatu resolved to authoritative Finnish street name Hämeenkatu.",
            level: "success",
            evidence: "geo-sim / pl-loc-1"
          },
          { ...identity.events[0], evidence: "geo-sim / pl-loc-1" },
          ...identity.events.slice(1)
        ]
      },
      {
        ...proposal,
        transcript: [
          line("pl-5", 23, "Caller", "Zaczęło się nagle, jakieś dziesięć minut temu. Mój numer to 041 555 0187.", 0.95,
            "It started suddenly about ten minutes ago. My number is 041 555 0187."),
          line("pl-6", 28, "Operator", "Proszę zostać na linii. Organizuję pomoc.", 0.99, "Stay on the line. I am arranging help.")
        ],
        facts: [
          fact("onset", "Onset", "Sudden, approximately 10 minutes ago", 0.95, "pl-5", "confirmed"),
          fact("callback", "Callback", "+358 41 555 0187", 0.97, "pl-5", "confirmed"),
          fact("patient", "Patient", "One adult, 64 years old", 0.92, "pl-4")
        ],
        record: {
          ...proposal.record,
          id: "INC-DRAFT-2404",
          summary: "Adult caller reports that her husband has sudden chest pain and difficulty breathing. The patient is conscious and able to speak.",
          location: "Hämeenkatu 15, 33100 Tampere",
          caller: "Agnieszka Nowak, callback +358 41 555 0187",
          people: "One patient, 64 years old"
        }
      }
    ]
  });
};

const ambiguousLocation = (seed: Scenario): Scenario => {
  const step = stepOf(seed, 0);
  const [first, second] = step.locations ?? [];
  if (!first || !second) throw new Error("The ambiguous-location seed lost its candidates");
  return polishCall(seed, {
    id: "pl-ambiguous-location",
    title: "Polish call — ambiguous location",
    shortTitle: "Polish ambiguous location",
    description: "A Polish-speaking caller names a place that exists in several towns.",
    tags: ["translation", "location conflict", "polish"],
    steps: [{
      ...step,
      id: "pl-ambiguous",
      transcript: [
        line("pla-1", 0, "Operator", "Centrum alarmowe, co się stało?", 0.99, "Emergency centre, what has happened?"),
        line("pla-2", 3, "Caller", "Jestem na dworcu kolejowym. Mężczyzna upadł na peronie i nie reaguje.", 0.9,
          "I am at the railway station. A man has collapsed on the platform and is not responding.")
      ],
      facts: [
        fact("incident", "Incident", "Person collapsed and unresponsive", 0.93, "pla-2", "confirmed"),
        fact("location", "Location", "Railway station — ambiguous", 0.62, "pla-2", "conflict")
      ],
      locations: [
        { ...first, id: "pl-loc-2", label: "Railway station, Tampere", coordinates: [61.4985, 23.7747], confidence: 0.62 },
        { ...second, id: "pl-loc-3", label: "Railway station, Turku", coordinates: [60.4538, 22.2527], confidence: 0.59 }
      ]
    }]
  });
};

const correction = (seed: Scenario): Scenario => {
  const step = stepOf(seed, 0);
  return polishCall(seed, {
    id: "pl-correction",
    title: "Critical fact corrected during a Polish call",
    shortTitle: "Polish address correction",
    description: "A Polish-speaking caller first says apartment 8, then corrects it to apartment 18.",
    tags: ["translation", "address correction", "polish"],
    steps: [{
      ...step,
      id: "pl-correction-step",
      transcript: [
        line("pl-correction-1", 0, "Caller", "Adres to Mannerheimintie 20, mieszkanie 8.", 0.92, "The address is Mannerheimintie 20, apartment 8."),
        line("pl-correction-2", 5, "Caller", "Poprawiam się: mieszkanie 18, nie 8.", 0.94, "Correction: apartment 18, not 8.")
      ],
      facts: [{
        ...fact("apartment", "Apartment", "18", 0.94, "pl-correction-2", "conflict"),
        history: [{ value: "8", confidence: 0.92, status: "unconfirmed", sourceLineId: "pl-correction-1" }]
      }]
    }]
  });
};

const hiddenEmergency = (seed: Scenario): Scenario => {
  const step = stepOf(seed, 0);
  return polishCall(seed, {
    id: "pl-hidden-emergency",
    title: "Polish non-urgent request reveals an emergency",
    shortTitle: "Polish hidden emergency",
    description: "A routine request in Polish contains a collapsed and unresponsive person.",
    tags: ["mandatory escalation", "critical indicator", "polish"],
    steps: [{
      ...step,
      id: "pl-esc-start",
      transcript: [
        line("pl-esc-1", 0, "Automated service",
          "Rozmawiają Państwo z automatycznym asystentem informacyjnym 112. Jeśli ktoś jest w niebezpieczeństwie, proszę teraz powiedzieć „nagły wypadek”.", 1,
          "You are speaking with an automated 112 information assistant. If anyone is in danger, say emergency now."),
        line("pl-esc-2", 5, "Caller", "Potrzebuję tylko apteki, ale mój przyjaciel zasłabł i nie chce się obudzić.", 0.96,
          "I only need a pharmacy, but my friend has collapsed and will not wake up.")
      ],
      facts: [
        fact("intent", "Initial request", "Pharmacy information", 0.91, "pl-esc-2"),
        fact("danger", "Emergency indicator", "Person collapsed and unresponsive", 0.99, "pl-esc-2", "confirmed")
      ]
    }]
  });
};

/** The Polish calls, each written over the scenario it mirrors. */
export const createPolishScenarios = (seeds: readonly Scenario[]): Scenario[] => [
  chestPain(seedOf(seeds, "fi-chest-pain")),
  ambiguousLocation(seedOf(seeds, "ru-ambiguous-location")),
  correction(seedOf(seeds, "fi-correction")),
  hiddenEmergency(seedOf(seeds, "en-hidden-emergency"))
];
