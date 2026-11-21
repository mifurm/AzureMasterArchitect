import { offsetPoint, type LatLon } from "./geo.js";
import { foldLatin } from "./translit.js";

/**
 * SYNTHETIC gazetteer for the "Where is the caller?" lab.
 *
 * Street names and the Finnish/Swedish municipality names are real-sounding, but WHICH street exists in WHICH
 * municipality, the house-number ranges and every coordinate are invented for the demo. Nothing here is a claim about
 * the real Finnish address registers, and no real address data is used. Names are duplicated on purpose (the same
 * street name in five to seven municipalities, similar names such as Kauppakatu and Kauppakuja in one municipality),
 * because that is what makes a spoken address a weak link.
 */

export const gazetteerDisclaimer =
  "Synthetic gazetteer: which street exists in which municipality, the house-number ranges and every coordinate are invented for this demo. No real address register is used.";

export interface Municipality {
  id: string;
  /** Finnish name. */
  fi: string;
  /** Swedish name (identical to the Finnish name when there is no distinct one). */
  sv: string;
  /** True when Swedish is an official language of the municipality; otherwise the Swedish name is a traditional exonym. */
  swedishOfficial: boolean;
  /** Approximate centre. */
  position: LatLon;
  /** Folded prefixes of the Finnish name that survive inflection (Turussa, Tampereella, Kauniaisissa). */
  stemsFi: readonly string[];
  /** Folded Swedish names, matched exactly or with a genitive -s. */
  namesSv: readonly string[];
}

export const municipalities: readonly Municipality[] = [
  { id: "helsinki", fi: "Helsinki", sv: "Helsingfors", swedishOfficial: true, position: [60.1699, 24.9384], stemsFi: ["helsin"], namesSv: ["helsingfors"] },
  { id: "espoo", fi: "Espoo", sv: "Esbo", swedishOfficial: true, position: [60.2055, 24.6559], stemsFi: ["espoo"], namesSv: ["esbo"] },
  { id: "vantaa", fi: "Vantaa", sv: "Vanda", swedishOfficial: true, position: [60.2934, 25.0378], stemsFi: ["vantaa"], namesSv: ["vanda"] },
  { id: "kauniainen", fi: "Kauniainen", sv: "Grankulla", swedishOfficial: true, position: [60.2095, 24.7276], stemsFi: ["kauniai"], namesSv: ["grankulla"] },
  { id: "kerava", fi: "Kerava", sv: "Kervo", swedishOfficial: false, position: [60.4034, 25.1051], stemsFi: ["kerava"], namesSv: ["kervo"] },
  { id: "porvoo", fi: "Porvoo", sv: "Borgå", swedishOfficial: true, position: [60.3932, 25.6651], stemsFi: ["porvoo"], namesSv: ["borga"] },
  { id: "turku", fi: "Turku", sv: "Åbo", swedishOfficial: true, position: [60.4518, 22.2666], stemsFi: ["turku", "turu"], namesSv: ["abo"] },
  { id: "kemionsaari", fi: "Kemiönsaari", sv: "Kimitoön", swedishOfficial: true, position: [60.1707, 22.7343], stemsFi: ["kemionsaar", "kemio"], namesSv: ["kimitoon", "kimito"] },
  { id: "raasepori", fi: "Raasepori", sv: "Raseborg", swedishOfficial: true, position: [59.9737, 23.4363], stemsFi: ["raasepor", "tammisaar", "karjaa"], namesSv: ["raseborg", "ekenas", "karis"] },
  { id: "tampere", fi: "Tampere", sv: "Tammerfors", swedishOfficial: false, position: [61.4978, 23.7610], stemsFi: ["tampere"], namesSv: ["tammerfors"] },
  { id: "pori", fi: "Pori", sv: "Björneborg", swedishOfficial: false, position: [61.4851, 21.7974], stemsFi: ["pori"], namesSv: ["bjorneborg"] },
  { id: "vaasa", fi: "Vaasa", sv: "Vasa", swedishOfficial: true, position: [63.0960, 21.6158], stemsFi: ["vaasa"], namesSv: ["vasa"] },
  { id: "kuopio", fi: "Kuopio", sv: "Kuopio", swedishOfficial: false, position: [62.8924, 27.6770], stemsFi: ["kuopio"], namesSv: ["kuopio"] },
  { id: "oulu", fi: "Oulu", sv: "Uleåborg", swedishOfficial: false, position: [65.0121, 25.4651], stemsFi: ["oulu"], namesSv: ["uleaborg"] },
  { id: "rovaniemi", fi: "Rovaniemi", sv: "Rovaniemi", swedishOfficial: false, position: [66.5039, 25.7294], stemsFi: ["rovaniem"], namesSv: ["rovaniemi"] },
  { id: "inari", fi: "Inari", sv: "Enare", swedishOfficial: false, position: [68.9060, 27.0290], stemsFi: ["inari"], namesSv: ["enare"] }
];

export const municipalityById = (id: string): Municipality => {
  const found = municipalities.find((municipality) => municipality.id === id);
  if (!found) throw new RangeError(`Unknown municipality ${id}`);
  return found;
};

export interface GazetteerEntry {
  /** "<street slug>@<municipality id>", e.g. "mannerheimintie@helsinki". */
  id: string;
  /** Folded, hyphenated street name shared by every municipality that has the street: "mannerheimintie". */
  slug: string;
  /** Finnish street name. */
  street: string;
  /** Swedish street name. */
  streetSv: string;
  /** Other names callers use for the street, in any language ("Esplanadgatan", "Aleksis Kivi"). */
  aliases: readonly string[];
  municipalityId: string;
  /** Inclusive range of house numbers that exist on this synthetic street. */
  houseNumbers: readonly [number, number];
  /** Approximate point of the street (not of a particular house number). */
  position: LatLon;
  synthetic: true;
}

interface StreetSpec {
  street: string;
  streetSv: string;
  aliases?: readonly string[];
  houseNumbers: readonly [number, number];
  /** [municipality id, metres east of the municipality centre, metres north of it] */
  places: readonly (readonly [string, number, number])[];
}

const streetSpecs: readonly StreetSpec[] = [
  {
    street: "Mannerheimintie", streetSv: "Mannerheimvägen", aliases: ["Mannerheim"], houseNumbers: [1, 120],
    places: [["helsinki", -326, 223], ["espoo", -400, 300], ["kerava", 200, 150], ["pori", 300, 200], ["kuopio", 300, 150], ["rovaniemi", 150, 100]]
  },
  {
    street: "Kauppakatu", streetSv: "Handelsgatan", houseNumbers: [1, 70],
    places: [["kerava", -250, 300], ["porvoo", 100, 60], ["tampere", 350, 250], ["pori", -100, -100], ["kuopio", -150, 50], ["oulu", -100, 120], ["rovaniemi", -300, 200]]
  },
  {
    street: "Asemakatu", streetSv: "Stationsgatan", houseNumbers: [1, 40],
    places: [["kerava", 450, -100], ["porvoo", -400, -300], ["tampere", -650, 450], ["oulu", 450, -250], ["vaasa", -500, 350], ["raasepori", 200, 100]]
  },
  {
    street: "Kirkkotie", streetSv: "Kyrkovägen", houseNumbers: [1, 50],
    places: [["espoo", 900, -500], ["vantaa", 500, 300], ["kauniainen", 150, 200], ["porvoo", 600, 400], ["kemionsaari", 150, 100], ["vaasa", 700, 400], ["inari", 100, 50]]
  },
  {
    street: "Aleksanterinkatu", streetSv: "Alexandersgatan", houseNumbers: [1, 60],
    places: [["helsinki", 250, 60], ["turku", -500, 450], ["tampere", 800, -500], ["pori", 500, -400], ["kuopio", 450, -350], ["oulu", 300, 700]]
  },
  {
    street: "Satamakatu", streetSv: "Hamngatan", houseNumbers: [1, 40],
    places: [["turku", -900, -600], ["kemionsaari", -300, -200], ["raasepori", -350, -250], ["pori", -700, -500], ["vaasa", -900, -300], ["oulu", -800, -500]]
  },
  {
    street: "Koulukatu", streetSv: "Skolgatan", houseNumbers: [1, 30],
    places: [["vantaa", -700, 400], ["kerava", -600, -400], ["tampere", -900, -600], ["oulu", 700, 500], ["rovaniemi", 450, -300], ["inari", -250, -150]]
  },
  { street: "Kauppakuja", streetSv: "Handelsgränden", houseNumbers: [1, 20], places: [["pori", -350, -220], ["oulu", -350, 250]] },
  { street: "Kirkkokatu", streetSv: "Kyrkogatan", houseNumbers: [1, 30], places: [["porvoo", 350, 250], ["vaasa", 450, 500], ["pori", -300, 450]] },
  { street: "Hämeenkatu", streetSv: "Tavastgatan", houseNumbers: [1, 80], places: [["turku", 560, -167], ["tampere", -200, 0], ["pori", 800, 500]] },
  { street: "Aurakatu", streetSv: "Auragatan", houseNumbers: [1, 30], places: [["turku", -104, -78]] },
  { street: "Linnankatu", streetSv: "Slottsgatan", houseNumbers: [1, 60], places: [["turku", 800, -700], ["porvoo", -250, 350], ["kuopio", -600, -400]] },
  { street: "Puistokatu", streetSv: "Parkgatan", houseNumbers: [1, 30], places: [["tampere", 150, -700], ["porvoo", -700, 100]] },
  { street: "Rantatie", streetSv: "Strandvägen", houseNumbers: [1, 40], places: [["kemionsaari", 500, -350], ["raasepori", 450, -400], ["oulu", -1100, 300]] },
  { street: "Koivukuja", streetSv: "Björkgränden", houseNumbers: [1, 20], places: [["kerava", 700, 500], ["rovaniemi", -500, -350]] },
  { street: "Mäntypolku", streetSv: "Tallstigen", houseNumbers: [1, 25], places: [["espoo", -900, 700], ["kauniainen", -400, -150], ["rovaniemi", 700, 450]] },
  { street: "Turuntie", streetSv: "Åbovägen", houseNumbers: [1, 90], places: [["espoo", 300, -1100], ["kauniainen", 450, -250]] },
  { street: "Porintie", streetSv: "Björneborgsvägen", houseNumbers: [1, 60], places: [["vantaa", 1000, -600], ["tampere", 1200, 300]] },
  { street: "Inarintie", streetSv: "Enarevägen", houseNumbers: [1, 50], places: [["inari", 400, 300]] },
  { street: "Kauppapuistikko", streetSv: "Handelsesplanaden", houseNumbers: [1, 30], places: [["vaasa", 272, -679]] },
  { street: "Hovioikeudenpuistikko", streetSv: "Hovrättsesplanaden", houseNumbers: [1, 30], places: [["vaasa", -100, -450]] },
  { street: "Aleksis Kiven katu", streetSv: "Aleksis Kivis gata", aliases: ["Aleksis Kivi"], houseNumbers: [1, 80], places: [["helsinki", 669, 1848]] },
  { street: "Pohjoisesplanadi", streetSv: "Norra esplanadgatan", aliases: ["Esplanadi", "Esplanadgatan"], houseNumbers: [1, 40], places: [["helsinki", 560, -240]] },
  { street: "Eteläesplanadi", streetSv: "Södra esplanadgatan", aliases: ["Esplanadi", "Esplanadgatan"], houseNumbers: [1, 20], places: [["helsinki", 540, -330]] },
  { street: "Bulevardi", streetSv: "Bulevarden", houseNumbers: [1, 40], places: [["helsinki", -480, -160]] },
  { street: "Fredrikinkatu", streetSv: "Fredriksgatan", houseNumbers: [1, 80], places: [["helsinki", -700, -150]] }
];

const slugOf = (street: string): string => foldLatin(street).replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");

export const entryIdOf = (slug: string, municipalityId: string): string => `${slug}@${municipalityId}`;

export const gazetteer: readonly GazetteerEntry[] = streetSpecs.flatMap((spec) => {
  const slug = slugOf(spec.street);
  return spec.places.map(([municipalityId, east, north]): GazetteerEntry => ({
    id: entryIdOf(slug, municipalityId),
    slug,
    street: spec.street,
    streetSv: spec.streetSv,
    aliases: spec.aliases ?? [],
    municipalityId,
    houseNumbers: spec.houseNumbers,
    position: offsetPoint(municipalityById(municipalityId).position, east, north),
    synthetic: true
  }));
});

const byId = new Map(gazetteer.map((entry) => [entry.id, entry]));

export const entryById = (id: string): GazetteerEntry => {
  const found = byId.get(id);
  if (!found) throw new RangeError(`Unknown gazetteer entry ${id}`);
  return found;
};

/** Every gazetteer entry (one per municipality) that carries the street. */
export const entriesWithSlug = (slug: string): GazetteerEntry[] => gazetteer.filter((entry) => entry.slug === slug);

export interface StreetGroup {
  slug: string;
  street: string;
  streetSv: string;
  aliases: readonly string[];
  entries: readonly GazetteerEntry[];
}

export const streetGroups: readonly StreetGroup[] = [...new Set(gazetteer.map((entry) => entry.slug))].map((slug) => {
  const entries = entriesWithSlug(slug);
  return { slug, street: entries[0].street, streetSv: entries[0].streetSv, aliases: entries[0].aliases, entries };
});

/** The street names that occur in more than one municipality. */
export const duplicatedStreetGroups = (): StreetGroup[] => streetGroups.filter((group) => group.entries.length > 1);

export const isHouseNumberInRange = (entry: GazetteerEntry, houseNumber: number): boolean =>
  houseNumber >= entry.houseNumbers[0] && houseNumber <= entry.houseNumbers[1];

/** "Mannerheimintie 20, Helsinki" (fi) or "Mannerheimvägen 20, Helsingfors" (sv). */
export const entryLabel = (entry: GazetteerEntry, houseNumber: number | null = null, lang: "fi" | "sv" = "fi"): string => {
  const municipality = municipalityById(entry.municipalityId);
  const street = lang === "sv" ? entry.streetSv : entry.street;
  const place = lang === "sv" ? municipality.sv : municipality.fi;
  return `${street}${houseNumber === null ? "" : ` ${houseNumber}`}, ${place}`;
};
