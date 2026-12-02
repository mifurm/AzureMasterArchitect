// Text the server writes around values it only knows at run time: a unit, an address, a role, a reviewer's note.
// The fixed words are translated here by pattern; the values inside are translated where the catalogue has them
// and kept as recorded otherwise. What a person typed (a rejection reason, a review note) is never translated.
// These are demonstration terms, not clinically reviewed terminology (see docs/ui-realism-assessment.md).
// The Polish sentences name the unit or the role in the nominative and use impersonal verbs, because a unit id, a role or a
// town cannot be declined at run time.

type Language = "fi" | "sv" | "pl";
type Say = (text: string) => string;

const roles: Record<string, readonly [string, string, string]> = {
  operator: ["päivystäjä", "operatör", "operator"],
  dispatcher: ["lähettäjä", "dispatcher", "dyspozytor"],
  supervisor: ["esimies", "arbetsledare", "kierownik zmiany"],
  quality: ["laadunvarmistus", "kvalitetsgranskare", "kontrola jakości"],
  caller: ["soittaja", "den som ringer", "dzwoniący"]
};

const languageIndex = { fi: 0, sv: 1, pl: 2 } as const;
const roleName = (name: string, language: Language) => roles[name]?.[languageIndex[language]] ?? name;
const pick = (language: Language, finnish: string, swedish: string, polish: string) =>
  language === "fi" ? finnish : language === "sv" ? swedish : polish;
const lowerCaseLocale = { fi: "fi-FI", sv: "sv-FI", pl: "pl-PL" } as const;

/** A record field or fact key as a lower-case name in the language of the screen ("response" -> "vaste"). */
const fieldName = (field: string, language: Language, tr: Say) =>
  tr(field.charAt(0).toUpperCase() + field.slice(1)).toLocaleLowerCase(lowerCaseLocale[language]);

interface Rule {
  pattern: RegExp;
  say(match: RegExpExecArray, language: Language, tr: Say): string;
}

export const dynamicRules: readonly Rule[] = [
  {
    pattern: /^(\S+) ranked first by eligibility, capability, distance, and availability\.$/,
    say: ([, unit], language) => pick(language,
      `${unit} sijoittui ensimmäiseksi soveltuvuuden, valmiuden, etäisyyden ja saatavuuden perusteella.`,
      `${unit} rankades först efter lämplighet, förmåga, avstånd och tillgänglighet.`,
      `${unit} – pierwsze miejsce w rankingu według kwalifikowalności, możliwości, odległości i dostępności.`)
  },
  {
    // An address the call corrected to a flat: "Mannerheimintie 20, 00100 Helsinki, apartment 18", or the flat alone where
    // the rest of the address is common to every candidate ("apartment 18").
    pattern: /^(?:(.+), )?apartment (\d+)$/,
    say: ([, address, flat], language, tr) => {
      const flatText = pick(language, `asunto ${flat}`, `lägenhet ${flat}`, `mieszkanie ${flat}`);
      return address ? `${tr(address)}, ${flatText}` : flatText;
    }
  },
  {
    pattern: /^Proposal rejected by human ([\w-]+)\. Response by hand: not recorded\.$/,
    say: ([, who], language) => pick(language,
      `Ehdotus hylätty ihmisen päätöksellä (${roleName(who, language)}). Vaste käsin: ei vielä kirjattu.`,
      `Förslaget avslogs genom mänskligt beslut (${roleName(who, language)}). Insats manuellt: ännu inte dokumenterad.`,
      `Propozycja odrzucona decyzją człowieka (rola: ${roleName(who, language)}). Reakcja podjęta ręcznie: jeszcze niezapisana.`)
  },
  {
    pattern: /^(\S+) approved by human ([\w-]+)$/,
    say: ([, unit, who], language) => pick(language,
      `${unit} hyväksytty ihmisen päätöksellä (${roleName(who, language)})`,
      `${unit} godkänd genom mänskligt beslut (${roleName(who, language)})`,
      `Decyzją człowieka (rola: ${roleName(who, language)}) zatwierdzono ${unit}`)
  },
  {
    pattern: /^(\S+) was explicitly approved by role ([\w-]+) for (.+)\. No live dispatch endpoint exists\.$/,
    say: ([, unit, who, address], language, tr) => pick(language,
      `${unit} hyväksyttiin nimenomaisesti (rooli: ${roleName(who, language)}) kohteeseen ${tr(address)}. Todellista hälytysrajapintaa ei ole.`,
      `${unit} godkändes uttryckligen (roll: ${roleName(who, language)}) för ${tr(address)}. Det finns ingen verklig larmkoppling.`,
      `Wyraźnie zatwierdzono ${unit} (rola: ${roleName(who, language)}) dla adresu ${tr(address)}. Rzeczywisty interfejs dysponowania nie istnieje.`)
  },
  {
    pattern: /^Role ([\w-]+) reviewed revision (\d+); acknowledged uncertainties: (.*?)\.(?: (.*))?$/s,
    say: ([, who, revision, items, note], language, tr) => {
      const list = items === "none" ? pick(language, "ei yhtään", "inga", "brak") : items.split(", ").map(tr).join(", ");
      return pick(language,
        `Rooli ${roleName(who, language)} tarkisti version ${revision}; kuitatut epävarmuudet: ${list}.${note ? ` ${note}` : ""}`,
        `Rollen ${roleName(who, language)} granskade version ${revision}; kvitterade osäkerheter: ${list}.${note ? ` ${note}` : ""}`,
        `Rola ${roleName(who, language)} sprawdziła wersję ${revision}; niepewności przyjęte do wiadomości: ${list}.${note ? ` ${note}` : ""}`);
    }
  },
  {
    pattern: /^(\w+): "(.*)" → "(.*)"\. Previous source references retained; human review required\.$/s,
    say: ([, field, before, after], language, tr) => {
      const name = fieldName(field, language, tr);
      return pick(language,
        `${name}: "${tr(before)}" → "${tr(after)}". Aiemmat lähdeviittaukset säilytetty; ihmisen tarkistus vaaditaan.`,
        `${name}: "${tr(before)}" → "${tr(after)}". Tidigare källhänvisningar bevarade; mänsklig granskning krävs.`,
        `${name}: „${tr(before)}” → „${tr(after)}”. Dotychczasowe odwołania do źródeł zachowano; wymagana jest weryfikacja przez człowieka.`);
    }
  },
  {
    pattern: /^([\w ]+): "(.*)" → "(.*)" confirmed by ([\w-]+)\.$/s,
    say: ([, field, before, after, who], language, tr) => {
      const name = fieldName(field, language, tr);
      return pick(language,
        `${name}: "${tr(before)}" → "${tr(after)}"; vahvistanut ${roleName(who, language)}.`,
        `${name}: "${tr(before)}" → "${tr(after)}"; bekräftad av ${roleName(who, language)}.`,
        `${name}: „${tr(before)}” → „${tr(after)}”; potwierdzone (rola: ${roleName(who, language)}).`);
    }
  },
  {
    pattern: /^(\S+): (.+) selected by ([\w-]+); other candidates are unverified\.$/s,
    say: ([, id, label, who], language, tr) => pick(language,
      `${id}: ${tr(label)} – valinnut ${roleName(who, language)}; muut ehdokkaat ovat varmistamatta.`,
      `${id}: ${tr(label)} – vald av ${roleName(who, language)}; övriga kandidater är overifierade.`,
      `${id}: ${tr(label)} – wybrane (rola: ${roleName(who, language)}); pozostali kandydaci są niezweryfikowani.`)
  }
];

/** The text in the language of the screen, when a rule knows its shape. */
export const translateDynamic = (language: Language, value: string, tr: Say): string | undefined => {
  for (const rule of dynamicRules) {
    const match = rule.pattern.exec(value);
    if (match) return rule.say(match, language, tr);
  }
  return undefined;
};
