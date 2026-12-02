import type { Fact, Language, TranscriptLine } from "../../shared/types.js";

type SupportedLanguage = "English" | "Finnish" | "Swedish" | "Polish";
export const isExtractionLanguage = (language?: Language): language is SupportedLanguage =>
  language === "English" || language === "Finnish" || language === "Swedish" || language === "Polish";

// \b only sees ASCII letters, so a Polish pattern starts at an ASCII letter and ends with (?![\p{L}]) where the last letter may be ł, ć, ę ...
const criticalPatterns: Record<SupportedLanguage, [string, string, string, RegExp][]> = {
  English: [
    ["symptoms", "Symptoms", "Chest pain", /\bchest pain\b/giu],
    ["breathing", "Breathing", "Breathing difficulty", /\b(?:cannot breathe|can't breathe|difficulty breathing)\b/giu],
    ["condition", "Condition", "Reduced responsiveness or abnormal breathing", /\b(?:unconscious|unresponsive|not breathing)\b/giu],
    ["collapse", "Collapse", "Collapse", /\bcollapsed\b/giu],
    ["bleeding", "Bleeding", "Severe bleeding", /\bsevere bleeding\b/giu],
    ["hazards", "Hazards", "Smoke or fire", /\b(?:smoke|fire)\b/giu]
  ],
  Finnish: [
    ["symptoms", "Symptoms", "Chest pain", /\brintakipu\p{L}*/giu],
    ["breathing", "Breathing", "Breathing difficulty", /\bhengitysvaike\p{L}*/giu],
    ["condition", "Condition", "Reduced responsiveness or abnormal breathing", /\b(?:ei hengitä|tajuton|ei herää)\p{L}*/giu],
    ["collapse", "Collapse", "Collapse", /\b(?:luhistui|romahti)\b/giu],
    ["bleeding", "Bleeding", "Severe bleeding", /\brunsas verenvuoto\b/giu],
    ["hazards", "Hazards", "Smoke or fire", /\b(?:savu|savua|tulipalo)\p{L}*/giu]
  ],
  Swedish: [
    ["symptoms", "Symptoms", "Chest pain", /\bbröstsmärt\p{L}*/giu],
    ["breathing", "Breathing", "Breathing difficulty", /\bsvårt att andas\b/giu],
    ["condition", "Condition", "Reduced responsiveness or abnormal breathing", /\b(?:medvetslös|andas inte|vaknar inte)\p{L}*/giu],
    ["collapse", "Collapse", "Collapse", /\b(?:kollapsade|kollapsat)\b/giu],
    ["bleeding", "Bleeding", "Severe bleeding", /\bkraftig blödning\b/giu],
    ["hazards", "Hazards", "Smoke or fire", /\b(?:brand|rök)\p{L}*/giu]
  ],
  Polish: [
    ["symptoms", "Symptoms", "Chest pain", /\b(?:b[óo]l(?:u|e|em|ach)?|boli|bol[ąa]|ucisk(?:u|iem)?)(?![\p{L}])\s+(?:\p{L}+\s+){0,2}w\s+(?:klatce|piersi|sercu)(?![\p{L}])(?:\s+piersiowej)?/giu],
    ["breathing", "Breathing", "Breathing difficulty", /\b(?:(?:trudno(?:ści|ść)?|problem(?:y|ów|ami)?|z\s+trudem)\s+(?:\p{L}+\s+){0,2}(?:[zw]\s+)?oddy\p{L}*|dusznoś\p{L}*|dusi\s+si[ęe]|nie\s+(?:mo[żz]e|mog[ęe]|mo[żz]esz)\s+oddycha\p{L}*)/giu],
    ["condition", "Condition", "Reduced responsiveness or abnormal breathing", /\b(?:nie\s+oddycha|nieprzytomn\p{L}*|nie\s+reaguje|nie\s+odpowiada|nie\s+budzi\s+si[ęe]|nie\s+chce\s+si[ęe]\s+obudzi[ćc]|(?:straci\p{L}*|traci\p{L}*)\s+przytomno\p{L}*)(?![\p{L}])/giu],
    ["collapse", "Collapse", "Collapse", /\b(?:zasłab\p{L}*|zemdla\p{L}*|osun\p{L}*\s+si[ęe])(?![\p{L}])/giu],
    ["bleeding", "Bleeding", "Severe bleeding", /\b(?:(?:silne|obfite|ciężkie|duże)\s+krwawieni\p{L}*|(?:silnie|mocno|obficie)\s+krwawi|krwotok\p{L}*|(?:du[żz]o|mnóstwo)\s+krwi)(?![\p{L}])/giu],
    ["hazards", "Hazards", "Smoke or fire", /\b(?:dym\p{L}*|po[żz]ar\p{L}*|pali\s+si[ęe]|og(?:ie[ńn]|ni[aeou]\p{L}*)|płon\p{L}*|płomie\p{L}*)(?![\p{L}])/giu]
  ]
};
const negation: Record<SupportedLanguage, RegExp> = {
  English: /\b(?:no|not|not having|without|deny|denies|denied|(?:do not|does not|don't|doesn't|did not|didn't) have)\s+(?:any\s+)?$/iu,
  Finnish: /\b(?:ei|en|ilman)(?:\s+(?:ole|tunne|koe))?\s+$/iu,
  Swedish: /\b(?:ingen|inga|utan|inte)(?:\s+någon)?\s+$/iu,
  Polish: /(?:^|\s)(?:nie|bez|brak|żadn\p{L}*)(?:\s+(?:ma|mam|mamy|jest|był|była|było|odczuwa|czuje|czuję|występuje|widać))?(?:\s+żadn\p{L}*)?\s+$/iu
};
// "I do not know", "I am not sure" (pewien for a man, pewna for a woman) and "I have no certainty": the doubt a caller states
// about themselves. live-call.ts pauses the assistant on it, and the markers below qualify a finding with it.
export const polishNotSure = String.raw`nie\s+wiem|nie\s+jeste(?:m|śmy)(?:\s+\p{L}+){0,2}?\s+pew(?:ien|n\p{L}*)|nie\s+mam\s+pewności|niepewn\p{L}*`;
const qualified: Record<SupportedLanguage, RegExp> = {
  English: /\?|(?:^|\s)(?:maybe|perhaps|might|not sure|uncertain|if)(?:\s|$)/iu,
  Finnish: /\?|(?:^|\s)(?:ehkä|mahdollisesti|en tiedä|jos)(?:\s|$)/iu,
  Swedish: /\?|(?:^|\s)(?:kanske|osäker|vet inte|om)(?:\s|$)/iu,
  // A bare "może" is also "can" ("nie może oddychać"), so it only counts at the start of a clause. A doubt is followed by a
  // comma in Polish ("Nie wiem, czy ..."), so the markers end at any non-letter, and "czy" is the Polish "if" without a question mark.
  Polish: new RegExp(String.raw`\?|(?<![\p{L}])(?:${polishNotSure}|być\s+może|chyba|prawdopodobnie|czy|jeśli|jeżeli)(?![\p{L}])|^\s*może\s`, "iu")
};

export const extractLiveFacts = (line: TranscriptLine): Fact[] => {
  const sources: { text: string; language: SupportedLanguage }[] = [];
  if (isExtractionLanguage(line.language)) sources.push({ text: line.original, language: line.language });
  if (line.translated && isExtractionLanguage(line.translationLanguage)) {
    sources.push({ text: line.translated, language: line.translationLanguage });
  }
  const facts = new Map<string, Fact>();
  const add = (key: string, label: string, value: string, evidenceText: string, assertion?: Fact["assertion"]) => {
    const incoming: Fact = {
      key, label, value: value.trim(), confidence: line.confidence, evidenceText,
      status: "unconfirmed", sourceLineId: line.id, ...(assertion ? { assertion } : {})
    };
    const previous = facts.get(key);
    if (previous && (previous.value !== incoming.value || previous.assertion !== incoming.assertion)) {
      incoming.status = "conflict";
      incoming.history = [...(previous.history ?? []), {
        value: previous.value, confidence: previous.confidence, status: previous.status,
        sourceLineId: previous.sourceLineId, assertion: previous.assertion
      }];
    }
    if (!previous || previous.value !== incoming.value || previous.assertion !== incoming.assertion) facts.set(key, incoming);
  };
  for (const { text, language } of sources) {
    const caller = text.match(/(?:my name is|nimeni on|jag heter|nazywam si[ęe]|mam na imi[ęe])\s+([^,.!?\n]{2,80})/iu);
    if (caller) add("caller", "Caller", caller[1], text);
    const callback = text.match(/(?:callback|phone(?: number)?|puhelin(?:numero)?|numeroni|telefon(?:nummer)?|numer(?: telefonu)?)\s*(?:is|on|är|to|:)?\s*(\+?\d[\d ()-]{5,24}\d)/iu);
    if (callback) add("callback", "Callback", callback[1], text);
    const location = text.match(/(?:address is|at|osoite on|osoitteessa|adressen är|på|adres to|pod adresem|przy|na ulicy)\s+([\p{L}][\p{L}\d ,.-]{2,120}\d[\p{L}\d ,.-]{0,60})/iu);
    if (location) add("location", "Location", location[1].replace(/[.!?]+$/, ""), text);
    const apartment = text.match(/(?:apartment|flat|huoneisto|asunto|lägenhet|mieszkanie(?: numer)?|lokal)\s*(?:is|on|är|:)?\s*(\d{1,4}[A-Za-z]?)/iu);
    if (apartment) add("apartment", "Apartment", apartment[1], text);
    const people = text.match(/(\d{1,2})\s+(?:people|patients|persons|henkilöä|potilasta|personer|patienter|osoby|osób|pacjentów|poszkodowanych)/iu);
    if (people) add("people", "People", people[1], text);
    for (const clause of text.match(/[^.!?\n]+[.!?]?/gu) ?? []) {
      for (const [key, label, meaning, pattern] of criticalPatterns[language]) {
        const mentions = [...clause.matchAll(pattern)];
        if (!mentions.length) continue;
        const assertions = mentions.map(mention =>
          negation[language].test(clause.slice(0, mention.index)) ? "absent" : "present");
        const assertion = qualified[language].test(clause) || new Set(assertions).size > 1
          ? "uncertain" : assertions[0];
        add(key, label, assertion === "present" ? `${meaning} reported` :
          assertion === "absent" ? `${meaning} denied` : `${meaning} mentioned; presence not established`,
        clause.trim(), assertion);
      }
    }
  }
  return [...facts.values()];
};
