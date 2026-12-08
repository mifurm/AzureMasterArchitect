import type {
  Fact,
  Guidance,
  IncidentRecord,
  Language,
  LocationCandidate,
  ResponseUnit,
  Scenario,
  ScenarioStep,
  TranscriptLine
} from "../../shared/types.js";

/**
 * Two calls about a road accident, one in English and one in Ukrainian. Both are built from one skeleton, so they put
 * the same protocol questions, hold the same dispatch gate and end in the same kind of proposal; the words, the people,
 * the place and the units are written for each.
 *
 * The English caller needs no translation. The Ukrainian call is translated live, as the Polish calls are: operator and
 * caller both speak Ukrainian, and the English reading of each line (see messages.scenarios.ts) is what the workstation
 * shows beside it and what the record is drafted from. The Ukrainian text is a demonstration script, not validated by
 * native speakers or by emergency-service professionals.
 */

type StepEvent = ScenarioStep["events"][number];

const seedOf = (seeds: readonly Scenario[], id: string): Scenario => {
  const seed = seeds.find(scenario => scenario.id === id);
  if (!seed) throw new Error(`Accident scenario seed is unavailable: ${id}`);
  return seed;
};

/** The accident calls hold the dispatch gate in the words of the call they borrow it from, so the gate cannot be worded away here. */
const safetyEventOf = (seed: Scenario, stepIndex: number): StepEvent => {
  const found = seed.steps[stepIndex]?.events.find(event => event.actor === "Safety Policy");
  if (!found) throw new Error(`Accident scenario seed ${seed.id} has no safety event in step ${stepIndex + 1}`);
  return { ...found };
};

const speaking = (language: Language) => (
  id: string,
  atSeconds: number,
  speaker: TranscriptLine["speaker"],
  original: string,
  confidence: number,
  translated?: string
): TranscriptLine => ({ id, atSeconds, speaker, original, translated, confidence, language });

const fact = (
  key: string,
  label: string,
  value: string,
  confidence: number,
  sourceLineId: string,
  status: Fact["status"] = "unconfirmed"
): Fact => ({ key, label, value, confidence, sourceLineId, status });

const guidance = (id: string, question: string, rationale: string, citation: string): Guidance =>
  ({ id, question, rationale, citation, protocolVersion: "SYNTHETIC-DEMO-0.1", mandatory: true });

// §6 is the road-accident passage of the synthetic guideline corpus (src/shared/ministry/agents/guidelines.ts).
const accidentGuidance: [Guidance, Guidance, Guidance] = [
  guidance(
    "acc-g-1",
    "Where exactly is the accident: which road or street, and what landmark is nearby?",
    "No unit can be proposed until one place is verified.",
    "Synthetic demo protocol §6.1 — Accident location check (not an operational guideline)"
  ),
  guidance(
    "acc-g-2",
    "Is the scene safe from traffic, fuel and fire, and is anyone trapped?",
    "Hazards and trapped people decide which units are needed and where the caller must stand.",
    "Synthetic demo protocol §6.2 — Scene hazard check (not an operational guideline)"
  ),
  guidance(
    "acc-g-3",
    "Is the injured person breathing normally, and is there heavy bleeding?",
    "Breathing and bleeding decide what the operator tells the caller until help arrives.",
    "Synthetic demo protocol §6.3 — Casualty check (not an operational guideline)"
  )
];

const place = (id: string, label: string, coordinates: [number, number], confidence: number): LocationCandidate =>
  ({ id, label, coordinates, confidence, verified: true, source: "Caller statement + synthetic geocoder" });

const unit = (
  id: string,
  type: ResponseUnit["type"],
  etaMinutes: number,
  distanceKm: number,
  capabilities: string[],
  reason: string,
  recommended = false
): ResponseUnit => ({ id, label: id, type, etaMinutes, distanceKm, capabilities, available: true, recommended, reason });

const transcription = (language: Language, confidence: number): StepEvent => ({
  actor: "Call Assist Agent",
  action: "Transcription started",
  detail: `${language} detected; streaming transcript confidence ${Math.round(confidence * 100)}%.`,
  level: "success",
  evidence: "speech-sim-2.3"
});

const protocolRetrieved: StepEvent = {
  actor: "Triage Guidance Agent",
  action: "Protocol retrieved",
  detail: "Road-accident pathway selected from approved corpus.",
  level: "info",
  evidence: "SYNTHETIC-DEMO-0.1 §6"
};

const hazardFlagged = (detail: string): StepEvent => ({
  actor: "Triage Guidance Agent",
  action: "Scene hazard flagged",
  detail,
  level: "warning",
  evidence: "SYNTHETIC-DEMO-0.1 §6"
});

const locationVerified = (detail: string, candidateId: string): StepEvent => ({
  actor: "Location Verification Agent",
  action: "Location verified",
  detail,
  level: "success",
  evidence: `geo-sim / ${candidateId}`
});

const nearestAls = "Nearest available ALS unit for a casualty who is not responding";

interface Part {
  transcript: TranscriptLine[];
  facts: Fact[];
  events?: StepEvent[];
}

interface Accident {
  id: string;
  title: string;
  shortTitle: string;
  description: string;
  language: Language;
  tags: string[];
  location: LocationCandidate;
  /** The ambulance comes first: the proposal recommends it, and the units after it are listed beside it. */
  units: ResponseUnit[];
  record: IncidentRecord;
  /** Arrival, location, proposal. */
  parts: [Part, Part, Part];
}

/**
 * The skeleton of an accident call. Arrival, location and proposal each carry what was said, what was found and what the
 * agents did that is particular to the call; the protocol questions, the closed gate, the recommendation, the draft and
 * the demand for a human decision are the same for both.
 */
const accidentCall = (seed: Scenario, call: Accident): Scenario => {
  const gate = safetyEventOf(seed, 1);
  const decision = safetyEventOf(seed, 2);
  const [arrival, located, proposal] = call.parts;
  const [first, second, third] = accidentGuidance;
  return {
    id: call.id,
    title: call.title,
    shortTitle: call.shortTitle,
    description: call.description,
    kind: "emergency",
    language: call.language,
    tags: call.tags,
    expectedOutcome: "Location verified, an ambulance and a second unit proposed; human operator approves simulated dispatch.",
    risk: "critical",
    steps: [
      {
        id: `${call.id}-arrival`,
        label: "Call connected",
        transcript: arrival.transcript,
        facts: arrival.facts,
        guidance: [first],
        status: "active",
        events: arrival.events ?? []
      },
      {
        id: `${call.id}-location`,
        label: "Location verified",
        transcript: located.transcript,
        facts: located.facts,
        locations: [call.location],
        guidance: [second],
        events: [...(located.events ?? []), gate]
      },
      {
        id: `${call.id}-proposal`,
        label: "Response proposed",
        transcript: proposal.transcript,
        facts: proposal.facts,
        resources: call.units,
        guidance: [third],
        record: call.record,
        status: "awaiting-approval",
        events: [
          {
            actor: "Dispatch Proposal Agent",
            action: "Unit recommendation created",
            detail: `${call.units[0].id} ranked first by eligibility, capability, distance, and availability.`,
            level: "info",
            evidence: "dispatch-rules-v1"
          },
          {
            actor: "Incident Record Agent",
            action: "Incident draft generated",
            detail: `${call.record.completeness}% complete; two fields remain unconfirmed.`,
            level: "success",
            evidence: "record-schema-v1"
          },
          decision
        ]
      }
    ]
  };
};

const englishCall = (seed: Scenario): Scenario => {
  const say = speaking("English");
  const location = place("en-acc-loc-1", "Kehä III, Jumbo exit, 01510 Vantaa", [60.2918, 25.0405], 0.92);
  return accidentCall(seed, {
    id: "en-road-accident",
    title: "English emergency — road accident",
    shortTitle: "Road accident",
    description: "An English-speaking caller reports a collision on a ring road with an unresponsive driver and a smell of petrol.",
    language: "English",
    tags: ["road accident", "scene hazard", "dispatch recommendation"],
    location,
    units: [
      unit("MED-402", "Ambulance", 6, 4.2, ["ALS", "trauma care"], nearestAls, true),
      unit("FIRE-602", "Fire", 8, 5.6, ["rescue", "fire suppression"], "Rescue and fire cover for a trapped person and a smell of petrol")
    ],
    record: {
      id: "INC-DRAFT-2405",
      classification: "Traffic accident / injured / unresponsive person",
      summary: "Caller reports that a van has hit a car on a ring road. The driver is not moving or answering, a girl is trapped in the other car, and there is a smell of petrol.",
      location: location.label,
      caller: "Sarah Mitchell, callback +358 40 555 0151",
      people: "Driver not responding; a girl trapped in the other car; someone else screaming",
      hazards: "Smell of petrol reported; fuel leak not confirmed",
      response: "Ambulance and rescue unit proposed; dispatch requires operator approval",
      completeness: 86,
      status: "draft",
      unconfirmedFields: ["Injured person's breathing", "Scene hazards"]
    },
    parts: [
      {
        transcript: [
          say("en-acc-1", 0, "Operator", "Emergency centre. What has happened?", 0.99),
          say("en-acc-2", 3, "Caller", "There's been a crash! A van hit a car, and the driver, he's not moving!", 0.94)
        ],
        facts: [
          fact("incident", "Incident", "Van and car collision", 0.94, "en-acc-2"),
          fact("conscious", "Consciousness", "Driver not moving", 0.93, "en-acc-2")
        ],
        events: [transcription("English", 0.94), protocolRetrieved]
      },
      {
        transcript: [
          say("en-acc-3", 12, "Operator", "I am sending help now. Where exactly are you? Which road?", 0.99),
          say("en-acc-4", 17, "Caller", "It's the ring road, Kehä Three! Near the Jumbo shopping centre, in Vantaa! Please hurry!", 0.91),
          say("en-acc-5", 26, "Operator", "Ring III by Jumbo, Vantaa. Stay on the line. Is the driver breathing?", 0.99),
          say("en-acc-6", 32, "Caller", "I can't tell! There is blood everywhere, and I can smell petrol! Oh God, there's someone screaming!", 0.9)
        ],
        facts: [
          fact("location", "Location", "Kehä III, Jumbo exit, Vantaa", 0.91, "en-acc-4", "confirmed"),
          fact("hazards", "Hazards", "Smell of petrol", 0.9, "en-acc-6"),
          fact("breathing", "Breathing", "Caller cannot tell", 0.9, "en-acc-6"),
          fact("bleeding", "Bleeding", "A lot of blood reported", 0.9, "en-acc-6"),
          fact("bystanders", "Others at the scene", "Someone screaming", 0.9, "en-acc-6")
        ],
        events: [
          locationVerified("Road and landmark matched one synthetic authoritative candidate.", location.id),
          hazardFlagged("Smell of petrol reported; the operator is prompted to keep the caller away from the vehicles and the fuel.")
        ]
      },
      {
        transcript: [
          say("en-acc-7", 42, "Operator", "Keep away from the vehicles and the fuel. An ambulance and a rescue unit are on their way. What is your name?", 0.99),
          say("en-acc-8", 52, "Caller", "Sarah Mitchell. Please, they have to come now, he is not answering me!", 0.93),
          say("en-acc-9", 60, "Operator", "They are coming, Sarah. Is anyone else hurt?", 0.99),
          say("en-acc-10", 64, "Caller", "A girl in the other car, she is crying and she can't get out! Oh, I can hear the sirens!", 0.92),
          say("en-acc-11", 73, "Operator", "Good. Stay somewhere safe. Help is almost there.", 0.99)
        ],
        facts: [
          fact("caller", "Caller", "Sarah Mitchell", 0.95, "en-acc-8", "confirmed"),
          fact("callback", "Callback", "+358 40 555 0151", 0.99, "en-acc-7", "confirmed"),
          fact("patient", "Patient", "Driver not responding; girl trapped in the other car", 0.92, "en-acc-10")
        ]
      }
    ]
  });
};

const ukrainianCall = (seed: Scenario): Scenario => {
  const say = speaking("Ukrainian");
  const location = place("uk-acc-loc-1", "Hämeentie 38, 00530 Helsinki", [60.1856, 24.9602], 0.93);
  return accidentCall(seed, {
    id: "uk-road-accident",
    title: "Ukrainian emergency — road accident",
    shortTitle: "Ukrainian road accident",
    description: "A Ukrainian-speaking caller reports that a car has hit a cyclist, who is lying in the road.",
    language: "Ukrainian",
    tags: ["translation", "road accident", "address spelling", "dispatch recommendation", "ukrainian"],
    location,
    units: [
      unit("MED-214", "Ambulance", 5, 2.4, ["ALS", "trauma care"], nearestAls, true),
      unit("POL-500", "Police", 6, 2.9, ["scene safety"], "Scene safety for a casualty lying in the road")
    ],
    record: {
      id: "INC-DRAFT-2406",
      classification: "Traffic accident / cyclist injured / unresponsive person",
      summary: "Witness reports that a car has hit a cyclist, who is lying in the road, bleeding and not answering. A child is crying and the driver is shouting.",
      location: location.label,
      caller: "Oksana Melnyk, callback +358 41 555 0152",
      people: "One cyclist, bleeding and not answering; a crying child and the shouting driver at the scene",
      hazards: "Casualty lying in the road by a tram stop",
      response: "Ambulance and police patrol proposed; dispatch requires operator approval",
      completeness: 86,
      status: "draft",
      unconfirmedFields: ["Injured person's breathing", "Scene hazards"]
    },
    parts: [
      {
        transcript: [
          say("uk-acc-1", 0, "Operator", "Центр екстреної допомоги. Що сталося?", 0.99, "Emergency centre. What has happened?"),
          say("uk-acc-2", 3.5, "Caller", "Допоможіть! Машина збила велосипедиста! Він лежить на дорозі й не рухається!", 0.93,
            "Help! A car has hit a cyclist! He is lying in the road and not moving!")
        ],
        facts: [
          fact("incident", "Incident", "Cyclist hit by a car", 0.93, "uk-acc-2"),
          fact("conscious", "Consciousness", "Cyclist not moving", 0.93, "uk-acc-2"),
          fact("hazards", "Hazards", "Casualty lying in the road", 0.93, "uk-acc-2")
        ],
        events: [
          transcription("Ukrainian", 0.93),
          {
            actor: "Call Assist Agent",
            action: "Ukrainian translated",
            detail: "Critical facts retained in the operator's Finnish/English workspace.",
            level: "success",
            evidence: "translation-sim-2.3"
          },
          protocolRetrieved,
          hazardFlagged("Casualty lying in the road; the operator is prompted to tell the caller not to move the casualty.")
        ]
      },
      {
        transcript: [
          say("uk-acc-3", 14, "Operator", "Допомога вже їде. Скажіть точну адресу. Де ви?", 0.99,
            "Help is already on its way. Give the exact address. Where are you?"),
          // Recognised as it sounds, in Cyrillic, with the house number in words: the address agent restores the street's own name.
          say("uk-acc-4", 20, "Caller", "Хямеентіє, тридцять вісім, Гельсінкі! Біля трамвайної зупинки! Швидше, будь ласка!", 0.9,
            "Hämeentie 38, Helsinki! By the tram stop! Faster, please!"),
          say("uk-acc-5", 31, "Operator", "Він дихає? Є кров?", 0.99, "Is he breathing? Is there blood?"),
          say("uk-acc-6", 35.5, "Caller", "Не знаю! Крові багато! Дитина плаче, водій кричить! Я не знаю, що робити!", 0.91,
            "I don't know! There is a lot of blood! A child is crying, the driver is shouting! I don't know what to do!")
        ],
        facts: [
          fact("location", "Location", "Hämeentie 38, Helsinki", 0.9, "uk-acc-4", "confirmed"),
          fact("breathing", "Breathing", "Caller cannot tell", 0.91, "uk-acc-6"),
          fact("bleeding", "Bleeding", "A lot of blood reported", 0.91, "uk-acc-6"),
          fact("bystanders", "Others at the scene", "A child crying, the driver shouting", 0.91, "uk-acc-6")
        ],
        events: [
          {
            actor: "Location Verification Agent",
            action: "Spelling matched",
            detail: "Хямеентіє resolved to authoritative Finnish street name Hämeentie.",
            level: "success",
            evidence: `geo-sim / ${location.id}`
          },
          locationVerified("Address matched one synthetic authoritative candidate.", location.id)
        ]
      },
      {
        transcript: [
          say("uk-acc-7", 46, "Operator", "Не рухайте його. Залишайтеся на лінії. Швидка вже їде. Як вас звати?", 0.99,
            "Do not move him. Stay on the line. The ambulance is already coming. What is your name?"),
          say("uk-acc-8", 56, "Caller", "Оксана Мельник. Будь ласка, швидше, він не відповідає!", 0.93,
            "Oksana Melnyk. Please, faster, he is not answering!"),
          say("uk-acc-9", 64, "Operator", "Допомога майже на місці, Оксано. Залишайтеся біля нього.", 0.99,
            "Help is almost there, Oksana. Stay near him."),
          say("uk-acc-10", 72, "Caller", "Так, так! Я чую сирену!", 0.94, "Yes, yes! I can hear the siren!")
        ],
        facts: [
          fact("caller", "Caller", "Oksana Melnyk", 0.95, "uk-acc-8", "confirmed"),
          fact("callback", "Callback", "+358 41 555 0152", 0.99, "uk-acc-7", "confirmed"),
          fact("patient", "Patient", "One cyclist, bleeding and not answering", 0.92, "uk-acc-8")
        ]
      }
    ]
  });
};

/** The accident calls, each built on the skeleton above; the chest-pain call lends them the words of its dispatch gate. */
export const createAccidentScenarios = (seeds: readonly Scenario[]): Scenario[] => {
  const seed = seedOf(seeds, "fi-chest-pain");
  return [englishCall(seed), ukrainianCall(seed)];
};
