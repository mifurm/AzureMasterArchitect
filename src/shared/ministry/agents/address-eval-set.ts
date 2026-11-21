import { entriesWithSlug } from "./gazetteer.js";

/**
 * Labelled synthetic utterances for the address resolver (fi, sv, en, ru, uk).
 *
 * PROTOCOL. The utterances were written by the same engineer who wrote the resolver, so they are an in-house test and
 * NOT an independent one. To keep the numbers honest the set has two halves:
 *   - "tuned":    used while building the resolver. Failures here were fixed by changing the resolver, so the numbers
 *                 are optimistic.
 *   - "held-out": written BEFORE the resolver was tuned and never used to change it: it was run once, as a whole, to
 *                 report the numbers. Failures on it were not fixed.
 * All texts are synthetic, typed (no recogniser noise), and have not been validated by native speakers.
 */

export type EvalKind =
  | "plain" | "inflected" | "swedish-name" | "duplicate" | "typo" | "number-words" | "cyrillic" | "no-address"
  | "not-in-gazetteer" | "out-of-range" | "number-position" | "context" | "similar-names" | "municipality-in-street"
  | "intersection" | "landmark" | "digit-by-digit" | "number-before-street";

export interface LabelledUtterance {
  id: string;
  split: "tuned" | "held-out" | "out-of-scope";
  lang: "fi" | "sv" | "en" | "ru" | "uk";
  kinds: readonly EvalKind[];
  text: string;
  /**
   * The gazetteer entries a correct resolver may rank first. One entry = an unambiguous address. Several entries =
   * the utterance cannot be resolved without more information (no municipality named, or a name shared by two
   * streets) and the resolver must return all of them with the same score. Empty = there is no address the
   * gazetteer can resolve (no address spoken, or the street does not exist in the named municipality).
   */
  gold: readonly string[];
  /** The house number a correct answer carries; null when none was spoken. */
  houseNumber: number | null;
}

const at = (slug: string, municipality: string): string[] => [`${slug}@${municipality}`];
const everywhere = (slug: string): string[] => entriesWithSlug(slug).map((entry) => entry.id);

const tuned = (
  id: string, lang: LabelledUtterance["lang"], kinds: LabelledUtterance["kinds"], text: string,
  gold: readonly string[], houseNumber: number | null
): LabelledUtterance => ({ id, split: "tuned", lang, kinds, text, gold, houseNumber });

const heldOut = (
  id: string, lang: LabelledUtterance["lang"], kinds: LabelledUtterance["kinds"], text: string,
  gold: readonly string[], houseNumber: number | null
): LabelledUtterance => ({ id, split: "held-out", lang, kinds, text, gold, houseNumber });

/** Written first, before the resolver was tuned. Never used to change it. */
export const heldOutUtterances: readonly LabelledUtterance[] = [
  heldOut("H01", "fi", ["inflected"], "Olen Aleksanterinkadulla numero 15 Turussa.", at("aleksanterinkatu", "turku"), 15),
  heldOut("H02", "fi", ["inflected", "context"], "Tulkaa Kirkkotielle 7 Vaasaan, täällä on tulipalo.", at("kirkkotie", "vaasa"), 7),
  heldOut("H03", "fi", ["plain", "context"], "Isä kaatui kotona, osoite on Koulukatu 12, Keravalla.", at("koulukatu", "kerava"), 12),
  heldOut("H04", "fi", ["inflected", "number-words"], "Olemme Hämeenkadulla kaksikymmentäkaksi Tampereella", at("hameenkatu", "tampere"), 22),
  heldOut("H05", "fi", ["plain"], "Asemakatu 5 A 3, Raasepori", at("asemakatu", "raasepori"), 5),
  heldOut("H06", "fi", ["inflected", "number-words"], "Mannerheimintiellä kuusikymmentäkolme, Rovaniemellä.", at("mannerheimintie", "rovaniemi"), 63),
  heldOut("H07", "fi", ["inflected"], "Soitan Porvoosta, Kirkkokatu 9", at("kirkkokatu", "porvoo"), 9),
  heldOut("H08", "fi", ["duplicate", "inflected"], "Olen Koulukadulla numero 8.", everywhere("koulukatu"), 8),
  heldOut("H09", "fi", ["no-address"], "Ihminen makaa maassa eikä liiku, tulkaa heti", [], null),
  heldOut("H10", "fi", ["typo"], "Hameenkatu 7 Turku", at("hameenkatu", "turku"), 7),
  heldOut("H11", "fi", ["number-words"], "Mannerheimintie neljäkymmentäviisi Espoo", at("mannerheimintie", "espoo"), 45),
  heldOut("H12", "fi", ["inflected"], "Kauppakatu 31, Kuopion keskusta", at("kauppakatu", "kuopio"), 31),
  heldOut("H13", "fi", ["inflected"], "Linnankadulla 17 Porvoossa", at("linnankatu", "porvoo"), 17),
  heldOut("H14", "fi", ["context"], "Satamakatu 2, Turku. Puhelinnumeroni on 040 555 0112 ja olen 58-vuotias.", at("satamakatu", "turku"), 2),
  heldOut("H15", "sv", ["swedish-name", "context"], "Det brinner på Alexandersgatan 7 i Kuopio!", at("aleksanterinkatu", "kuopio"), 7),
  heldOut("H16", "sv", ["swedish-name", "number-words"], "Vi finns på Kyrkovägen nummer sex i Kimitoön", at("kirkkotie", "kemionsaari"), 6),
  heldOut("H17", "sv", ["swedish-name", "duplicate"], "Hamngatan 18", everywhere("satamakatu"), 18),
  heldOut("H18", "sv", ["swedish-name"], "Handelsgatan 22, Uleåborg", at("kauppakatu", "oulu"), 22),
  heldOut("H19", "sv", ["swedish-name"], "Skolgatan 5 i Vanda", at("koulukatu", "vantaa"), 5),
  heldOut("H20", "sv", ["swedish-name", "context"], "Min man har ramlat. Vi bor på Strandvägen 7 i Raseborg", at("rantatie", "raasepori"), 7),
  heldOut("H21", "sv", ["swedish-name", "number-words"], "Kyrkogatan femton, Vasa", at("kirkkokatu", "vaasa"), 15),
  heldOut("H22", "sv", ["swedish-name"], "Adressen är Tavastgatan 30, Åbo", at("hameenkatu", "turku"), 30),
  heldOut("H23", "sv", ["typo", "swedish-name"], "Mannerhemvägen 12, Esbo", at("mannerheimintie", "espoo"), 12),
  heldOut("H24", "sv", ["swedish-name", "context"], "Någon har svimmat på Parkgatan, Borgå", at("puistokatu", "porvoo"), null),
  heldOut("H25", "en", ["number-words"], "I'm on Satamakatu number twelve in Pori", at("satamakatu", "pori"), 12),
  heldOut("H26", "en", ["duplicate", "number-words"], "Kauppakatu twenty-one", everywhere("kauppakatu"), 21),
  heldOut("H27", "en", ["no-address"], "my husband collapsed, please hurry", [], null),
  heldOut("H28", "en", ["plain"], "Kirkkotie 3 Kauniainen", at("kirkkotie", "kauniainen"), 3),
  heldOut("H29", "en", ["similar-names"], "It's Kauppakuja 6 in Oulu", at("kauppakuja", "oulu"), 6),
  heldOut("H30", "en", ["not-in-gazetteer"], "I am at Linnankatu 11 in Inari", [], 11),
  heldOut("H31", "en", ["number-words"], "Hämeenkatu twenty five, Pori", at("hameenkatu", "pori"), 25),
  heldOut("H32", "en", ["number-position", "context"], "The fire is at 14 Asemakatu, Oulu", at("asemakatu", "oulu"), 14),
  heldOut("H33", "en", ["typo"], "Mannerheim road 40, Kerava", at("mannerheimintie", "kerava"), 40),
  heldOut("H34", "ru", ["cyrillic", "context"], "Помогите, мы на Кирккотие 10, Инари", at("kirkkotie", "inari"), 10),
  heldOut("H35", "ru", ["cyrillic"], "Сатамакату, дом 4, Вааса", at("satamakatu", "vaasa"), 4),
  heldOut("H36", "ru", ["cyrillic"], "Коулукату 2, Тампере", at("koulukatu", "tampere"), 2),
  heldOut("H37", "ru", ["cyrillic", "number-words"], "Ауракату двенадцать Турку", at("aurakatu", "turku"), 12),
  heldOut("H38", "ru", ["no-address"], "У меня болит сердце", [], null),
  heldOut("H39", "ru", ["cyrillic", "number-words"], "Хямеенкату двадцать пять, Пори", at("hameenkatu", "pori"), 25),
  heldOut("H40", "ru", ["cyrillic"], "Алексантеринкату 8, Куопио", at("aleksanterinkatu", "kuopio"), 8),
  heldOut("H41", "ru", ["cyrillic", "similar-names"], "Кауппакуя 6, Оулу", at("kauppakuja", "oulu"), 6),
  heldOut("H42", "uk", ["cyrillic", "number-words"], "Ми на Маннергеймінтіе, двадцять, у Гельсінкі", at("mannerheimintie", "helsinki"), 20),
  heldOut("H43", "uk", ["cyrillic", "duplicate", "number-words"], "Кауппакату, дев'ять", everywhere("kauppakatu"), 9),
  heldOut("H44", "uk", ["cyrillic"], "Адреса Алексантерінкату 8, Куопіо", at("aleksanterinkatu", "kuopio"), 8),
  heldOut("H45", "uk", ["no-address"], "Допоможіть, мій батько впав", [], null),
  heldOut("H46", "uk", ["cyrillic"], "Кірккотіе 5 в Еспоо", at("kirkkotie", "espoo"), 5),
  heldOut("H47", "uk", ["cyrillic"], "Асемакату 3, Порвоо", at("asemakatu", "porvoo"), 3),
  heldOut("H48", "uk", ["cyrillic", "number-words", "context"], "Мій брат упав, ми на Хямеенкату двадцять п'ять, Турку", at("hameenkatu", "turku"), 25),
  heldOut("H49", "uk", ["cyrillic"], "Сатамакату 11 у Турку", at("satamakatu", "turku"), 11),
  heldOut("H50", "fi", ["not-in-gazetteer"], "Hämeenkatu 19 Hämeenlinna", [], 19),
  heldOut("H51", "fi", ["duplicate", "context"], "Olen Mannerheimintiellä, siellä missä iso kirjasto on", everywhere("mannerheimintie"), null),
  heldOut("H52", "fi", ["typo", "inflected"], "Kauppakatu 14 Ouluun", at("kauppakatu", "oulu"), 14),
  heldOut("H53", "fi", ["inflected"], "Pohjoisesplanadi 4 Helsingissä", at("pohjoisesplanadi", "helsinki"), 4),
  heldOut("H54", "fi", ["plain"], "Fredrikinkatu 62, Helsinki", at("fredrikinkatu", "helsinki"), 62),
  heldOut("H55", "fi", ["inflected"], "Bulevardilla 21 Helsingissä", at("bulevardi", "helsinki"), 21),
  heldOut("H56", "fi", ["municipality-in-street", "inflected"], "Turuntie 40 Kauniaisissa", at("turuntie", "kauniainen"), 40),
  heldOut("H57", "fi", ["municipality-in-street"], "Porintie 12, Tampere", at("porintie", "tampere"), 12),
  heldOut("H58", "fi", ["municipality-in-street", "inflected"], "Inarintie 9 Inarissa", at("inarintie", "inari"), 9),
  heldOut("H59", "fi", ["plain"], "Satamakatu 14 Kemiönsaari", at("satamakatu", "kemionsaari"), 14)
];

/** Used while building and tuning the resolver. */
export const tunedUtterances: readonly LabelledUtterance[] = [
  tuned("T01", "fi", ["inflected"], "Olen Mannerheimintiellä numero 20 Helsingissä", at("mannerheimintie", "helsinki"), 20),
  tuned("T02", "fi", ["number-words", "inflected"], "Hämeenkatu kaksikymmentä Turussa", at("hameenkatu", "turku"), 20),
  tuned("T03", "fi", ["inflected"], "Satamakadulta soitan, numero 3, Oulussa", at("satamakatu", "oulu"), 3),
  tuned("T04", "fi", ["duplicate"], "Kauppakatu 14", everywhere("kauppakatu"), 14),
  tuned("T05", "fi", ["typo", "inflected"], "Aleksanterinkatu 5 Tampreella", at("aleksanterinkatu", "tampere"), 5),
  tuned("T06", "fi", ["out-of-range"], "Mannerheimintie 200, Helsinki", at("mannerheimintie", "helsinki"), 200),
  tuned("T07", "fi", ["inflected"], "Tulkaa Asemakadulle 9 Keravalle", at("asemakatu", "kerava"), 9),
  tuned("T08", "fi", ["inflected"], "Kirkkotiellä 12, Espoossa", at("kirkkotie", "espoo"), 12),
  tuned("T09", "fi", ["plain"], "Koulukatu 7, Rovaniemi", at("koulukatu", "rovaniemi"), 7),
  tuned("T10", "fi", ["context"], "Isä kaatui. Osoite on Linnankatu 4 Kuopiossa.", at("linnankatu", "kuopio"), 4),
  tuned("T11", "fi", ["no-address"], "Meillä on tulipalo, tulkaa äkkiä", [], null),
  tuned("T12", "fi", ["no-address"], "Puhelinnumeroni on 040 555 0112, olen 58-vuotias", [], null),
  tuned("T13", "fi", ["not-in-gazetteer", "inflected"], "Koulukatu 11 Kemiönsaaressa", [], 11),
  tuned("T14", "fi", ["plain"], "Rantatie 6, Raasepori", at("rantatie", "raasepori"), 6),
  tuned("T15", "fi", ["duplicate", "number-words"], "Satamakatu kaksitoista", everywhere("satamakatu"), 12),
  tuned("T16", "fi", ["plain"], "Aurakatu 12 Turku", at("aurakatu", "turku"), 12),
  tuned("T17", "fi", ["plain"], "Kauppapuistikko 14, Vaasa", at("kauppapuistikko", "vaasa"), 14),
  tuned("T18", "fi", ["inflected"], "Koivukujalla 3, Kerava", at("koivukuja", "kerava"), 3),
  tuned("T19", "fi", ["inflected", "number-words"], "Mäntypolulla viisitoista Rovaniemellä", at("mantypolku", "rovaniemi"), 15),
  tuned("T20", "fi", ["similar-names"], "Kauppakuja 8, Pori", at("kauppakuja", "pori"), 8),
  tuned("T21", "fi", ["similar-names"], "Kauppakatu 8 Pori", at("kauppakatu", "pori"), 8),
  tuned("T22", "sv", ["swedish-name"], "Jag är på Mannerheimvägen 30 i Helsingfors", at("mannerheimintie", "helsinki"), 30),
  tuned("T23", "sv", ["swedish-name", "number-words"], "Alexandersgatan tjugotre, Åbo", at("aleksanterinkatu", "turku"), 23),
  tuned("T24", "sv", ["swedish-name", "duplicate"], "Esplanadgatan 12, Helsingfors", [...at("pohjoisesplanadi", "helsinki"), ...at("etelaesplanadi", "helsinki")], 12),
  tuned("T25", "sv", ["swedish-name", "number-words"], "Kyrkovägen nummer sex i Vasa", at("kirkkotie", "vaasa"), 6),
  tuned("T26", "sv", ["swedish-name", "duplicate"], "Handelsgatan 3", everywhere("kauppakatu"), 3),
  tuned("T27", "sv", ["swedish-name"], "Stationsgatan 22, Borgå", at("asemakatu", "porvoo"), 22),
  tuned("T28", "en", ["number-position"], "I am at 20 Mannerheimintie in Helsinki", at("mannerheimintie", "helsinki"), 20),
  tuned("T29", "en", ["plain"], "The address is Aleksanterinkatu 8, Kuopio.", at("aleksanterinkatu", "kuopio"), 8),
  tuned("T30", "en", ["no-address"], "Please hurry, my husband collapsed", [], null),
  tuned("T31", "en", ["number-words"], "We are on Kirkkotie number twenty-one in Vantaa", at("kirkkotie", "vantaa"), 21),
  tuned("T32", "en", ["duplicate", "context"], "Koulukatu 2 near the station", everywhere("koulukatu"), 2),
  tuned("T33", "ru", ["cyrillic", "number-words"], "Мы находимся на Маннергейминтие, дом двадцать, Хельсинки", at("mannerheimintie", "helsinki"), 20),
  tuned("T34", "ru", ["cyrillic", "number-words"], "Хямеенкату пятнадцать, Турку", at("hameenkatu", "turku"), 15),
  tuned("T35", "ru", ["cyrillic"], "Кауппакату 9, Оулу", at("kauppakatu", "oulu"), 9),
  tuned("T36", "ru", ["no-address"], "Мой сосед упал и не дышит", [], null),
  tuned("T37", "ru", ["cyrillic", "duplicate"], "Асемакату 17", everywhere("asemakatu"), 17),
  tuned("T38", "uk", ["cyrillic", "number-words"], "Ми на вулиці Алексіса Ківі, чотирнадцять, у Гельсінкі.", at("aleksis-kiven-katu", "helsinki"), 14),
  tuned("T39", "uk", ["cyrillic"], "Маннергеймінтіе 20, Гельсінкі", at("mannerheimintie", "helsinki"), 20),
  tuned("T40", "uk", ["cyrillic", "duplicate"], "Кауппакату, 14", everywhere("kauppakatu"), 14),
  tuned("T41", "uk", ["no-address"], "Моя мама впала, їй погано", [], null),
  tuned("T42", "uk", ["cyrillic", "number-words"], "Коулукату тринадцять, Рованіємі", at("koulukatu", "rovaniemi"), 13),
  tuned("T43", "uk", ["cyrillic"], "Адреса Сатамакату 21, Оулу", at("satamakatu", "oulu"), 21),
  tuned("T44", "sv", ["swedish-name", "context"], "Hej, min mamma har fallit. Adressen är Auragatan 12, Åbo", at("aurakatu", "turku"), 12),
  tuned("T45", "fi", ["context"], "Osoite Mannerheimintie 12 B 4, Espoo", at("mannerheimintie", "espoo"), 12),
  tuned("T46", "fi", ["duplicate"], "Mannerheimintie", everywhere("mannerheimintie"), null),
  tuned("T47", "fi", ["typo"], "Mannerheim intie 20, Helsinki", at("mannerheimintie", "helsinki"), 20),
  tuned("T48", "fi", ["typo", "inflected"], "Hämeen katu 22 Tampere", at("hameenkatu", "tampere"), 22),
  tuned("T49", "fi", ["number-position"], "Helsingin Mannerheimintie 20", at("mannerheimintie", "helsinki"), 20),
  tuned("T50", "fi", ["typo"], "Kirkko tie 4, Inari", at("kirkkotie", "inari"), 4),
  tuned("T51", "sv", ["swedish-name", "typo"], "Mannerheimsvägen 8, Esbo", at("mannerheimintie", "espoo"), 8),
  tuned("T52", "sv", ["swedish-name", "typo"], "Kyrkvägen 14 i Grankulla", at("kirkkotie", "kauniainen"), 14),
  tuned("T53", "uk", ["cyrillic", "typo"], "Маннергейм інтіе 20, Гельсінкі", at("mannerheimintie", "helsinki"), 20),
  tuned("T54", "uk", ["cyrillic", "typo"], "Каупакату 5, Куопіо", at("kauppakatu", "kuopio"), 5),
  tuned("T55", "ru", ["cyrillic"], "Асемакату дом 4, Оулу", at("asemakatu", "oulu"), 4),
  tuned("T56", "en", ["plain"], "Aleksanterinkatu no. 8, Turku", at("aleksanterinkatu", "turku"), 8),
  tuned("T57", "en", ["typo"], "Aleksis Kivi street 14, Helsinki", at("aleksis-kiven-katu", "helsinki"), 14),
  tuned("T58", "fi", ["context"], "Asemakatu, siis numero 11, Porvoo", at("asemakatu", "porvoo"), 11),
  tuned("T59", "fi", ["number-position"], "Tampereen Kauppakatu 12", at("kauppakatu", "tampere"), 12),
  tuned("T60", "ru", ["cyrillic", "typo"], "Маннергейма 20, Хельсинки", at("mannerheimintie", "helsinki"), 20),
  tuned("T61", "uk", ["cyrillic"], "Алексіса Ківі 14", at("aleksis-kiven-katu", "helsinki"), 14),
  tuned("T62", "fi", ["inflected"], "Olen ihan Kauppakadun kohdalla Oulussa", at("kauppakatu", "oulu"), null),
  tuned("T63", "sv", ["swedish-name"], "Hamngatan 18 i Pori", at("satamakatu", "pori"), 18),
  tuned("T64", "sv", ["swedish-name", "number-words"], "Alexandersgatan tjugoen, Åbo", at("aleksanterinkatu", "turku"), 21),
  tuned("T65", "fi", ["inflected"], "Mannerheimintie 20:ssä Helsingissä", at("mannerheimintie", "helsinki"), 20)
];

/** The in-scope set: the "tuned" and the "held-out" half together. */
export const addressEvalSet: readonly LabelledUtterance[] = [...tunedUtterances, ...heldOutUtterances];

const outOfScope = (
  id: string, lang: LabelledUtterance["lang"], kinds: LabelledUtterance["kinds"], text: string,
  gold: readonly string[], houseNumber: number | null
): LabelledUtterance => ({ id, split: "out-of-scope", lang, kinds, text, gold, houseNumber });

/**
 * KNOWN LIMITATIONS. Written AFTER the first measurement on the two halves above, to show what the resolver does not
 * handle: intersections, landmarks, house numbers spoken digit by digit or before the street. Nothing was changed to
 * make them pass, and they are reported separately, never mixed into the headline numbers. Where `gold` is empty the
 * correct behaviour is to NOT assert one address; for the digit cases the gold answer is the number the caller meant.
 */
export const outOfScopeUtterances: readonly LabelledUtterance[] = [
  outOfScope("O01", "fi", ["intersection"], "Olen Kauppakadun ja Asemakadun kulmassa Oulussa", [], null),
  outOfScope("O02", "fi", ["intersection"], "Olemme Mannerheimintien ja Aleksanterinkadun risteyksessä Helsingissä", [], null),
  outOfScope("O03", "sv", ["intersection"], "Vi är vid hörnet av Handelsgatan och Stationsgatan i Borgå", [], null),
  outOfScope("O04", "en", ["landmark"], "I'm in the car park behind the shopping centre in Tampere", [], null),
  outOfScope("O05", "fi", ["landmark"], "Olen Keravan rautatieasemalla", [], null),
  outOfScope("O06", "uk", ["landmark"], "Ми біля вокзалу в Турку", [], null),
  outOfScope("O07", "fi", ["digit-by-digit"], "Kauppakatu kaksi nolla Oulussa", at("kauppakatu", "oulu"), 20),
  outOfScope("O08", "ru", ["number-before-street"], "Дом двадцать, улица Кауппакату, Оулу", at("kauppakatu", "oulu"), 20),
  outOfScope("O09", "en", ["number-before-street"], "Twenty Mannerheimintie in Helsinki", at("mannerheimintie", "helsinki"), 20)
];
