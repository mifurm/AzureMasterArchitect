import { foldText } from "./normalise.js";
import { perLanguage, type CorpusLang, type IncidentClass } from "./types.js";

/** Language data shared by the corpus generator, the error channel and the entity extractor. */

export interface MunicipalityEntry {
  id: string;
  /** Name as a speaker of each language says it: Helsinki/Helsingfors, Turku/Åbo. */
  names: Record<CorpusLang, string>;
  /** Finnish local-case form ("Turussa", "Tampereella") used in "Olen … numero 12 Turussa". */
  finnishLocative: string;
  /** Prefixes of the folded name, long enough to survive inflection and short enough to avoid other words. */
  stems: Record<CorpusLang, readonly string[]>;
}

export const municipalities: readonly MunicipalityEntry[] = [
  {
    id: "helsinki", finnishLocative: "Helsingissä",
    names: { fi: "Helsinki", sv: "Helsingfors", en: "Helsinki", ru: "Хельсинки", uk: "Гельсінкі", ar: "هلسنكي" },
    stems: { fi: ["helsin"], sv: ["helsingf"], en: ["helsinki"], ru: ["хельсин"], uk: ["гельсін"], ar: ["هلسنك"] }
  },
  {
    id: "espoo", finnishLocative: "Espoossa",
    names: { fi: "Espoo", sv: "Esbo", en: "Espoo", ru: "Эспоо", uk: "Еспоо", ar: "إسبو" },
    stems: { fi: ["espoo"], sv: ["esbo"], en: ["espoo"], ru: ["эспо"], uk: ["еспо"], ar: ["إسبو"] }
  },
  {
    id: "vantaa", finnishLocative: "Vantaalla",
    names: { fi: "Vantaa", sv: "Vanda", en: "Vantaa", ru: "Вантаа", uk: "Вантаа", ar: "فانتا" },
    stems: { fi: ["vantaa"], sv: ["vanda"], en: ["vantaa"], ru: ["вантаа"], uk: ["вантаа"], ar: ["فانتا"] }
  },
  {
    id: "turku", finnishLocative: "Turussa",
    names: { fi: "Turku", sv: "Åbo", en: "Turku", ru: "Турку", uk: "Турку", ar: "توركو" },
    stems: { fi: ["turku", "turu"], sv: ["åbo"], en: ["turku"], ru: ["турку"], uk: ["турку"], ar: ["توركو"] }
  },
  {
    id: "tampere", finnishLocative: "Tampereella",
    names: { fi: "Tampere", sv: "Tammerfors", en: "Tampere", ru: "Тампере", uk: "Тампере", ar: "تامبيري" },
    stems: { fi: ["tampere"], sv: ["tammerf"], en: ["tampere"], ru: ["тампер"], uk: ["тампер"], ar: ["تامبير"] }
  },
  {
    id: "oulu", finnishLocative: "Oulussa",
    names: { fi: "Oulu", sv: "Uleåborg", en: "Oulu", ru: "Оулу", uk: "Оулу", ar: "أولو" },
    stems: { fi: ["oulu"], sv: ["uleåbo"], en: ["oulu"], ru: ["оулу"], uk: ["оулу"], ar: ["أولو"] }
  },
  {
    id: "kuopio", finnishLocative: "Kuopiossa",
    names: { fi: "Kuopio", sv: "Kuopio", en: "Kuopio", ru: "Куопио", uk: "Куопіо", ar: "كوبيو" },
    stems: { fi: ["kuopio"], sv: ["kuopio"], en: ["kuopio"], ru: ["куопио"], uk: ["куопіо"], ar: ["كوبيو"] }
  },
  {
    id: "lahti", finnishLocative: "Lahdessa",
    names: { fi: "Lahti", sv: "Lahtis", en: "Lahti", ru: "Лахти", uk: "Лахті", ar: "لاهتي" },
    stems: { fi: ["lahti", "lahde"], sv: ["lahtis"], en: ["lahti"], ru: ["лахти"], uk: ["лахті"], ar: ["لاهتي"] }
  },
  {
    id: "pori", finnishLocative: "Porissa",
    names: { fi: "Pori", sv: "Björneborg", en: "Pori", ru: "Пори", uk: "Порі", ar: "بوري" },
    stems: { fi: ["pori"], sv: ["björnebo"], en: ["pori"], ru: ["пори"], uk: ["порі"], ar: ["بوري"] }
  },
  {
    id: "joensuu", finnishLocative: "Joensuussa",
    names: { fi: "Joensuu", sv: "Joensuu", en: "Joensuu", ru: "Йоэнсуу", uk: "Йоенсуу", ar: "يوينسو" },
    stems: { fi: ["joensuu"], sv: ["joensuu"], en: ["joensuu"], ru: ["йоэнсуу"], uk: ["йоенсуу"], ar: ["يوينسو"] }
  },
  {
    id: "porvoo", finnishLocative: "Porvoossa",
    names: { fi: "Porvoo", sv: "Borgå", en: "Porvoo", ru: "Порвоо", uk: "Порвоо", ar: "بورفو" },
    stems: { fi: ["porvoo"], sv: ["borgå"], en: ["porvoo"], ru: ["порвоо"], uk: ["порвоо"], ar: ["بورفو"] }
  },
  {
    id: "rovaniemi", finnishLocative: "Rovaniemellä",
    names: { fi: "Rovaniemi", sv: "Rovaniemi", en: "Rovaniemi", ru: "Рованиеми", uk: "Рованіемі", ar: "روفانيمي" },
    stems: { fi: ["rovaniem"], sv: ["rovaniem"], en: ["rovaniem"], ru: ["рованием"], uk: ["рованіем"], ar: ["روفانيم"] }
  }
];

type StemEntry = readonly [stem: string, municipalityId: string];

const stemIndex = perLanguage((lang): readonly StemEntry[] =>
  municipalities.flatMap((municipality): StemEntry[] =>
    municipality.stems[lang].map((stem) => [foldText(stem), municipality.id])));

/** Canonical municipality id for a folded word, or undefined when the word is not a municipality. */
export const municipalityIdOf = (foldedWord: string, lang: CorpusLang): string | undefined =>
  stemIndex[lang].find(([stem]) => foldedWord.startsWith(stem))?.[1];

export const municipalityById = (id: string): MunicipalityEntry => {
  const entry = municipalities.find((municipality) => municipality.id === id);
  if (!entry) throw new RangeError(`Unknown municipality ${id}`);
  return entry;
};

export interface StreetEntry {
  id: string;
  names: Record<CorpusLang, string>;
  /** Finnish adessive ("on Aurakatu"): Aurakadulla. */
  finnishAdessive: string;
}

/** Generic Finnish street names with the Swedish name used in bilingual municipalities and a phonetic rendering in other scripts. */
export const streets: readonly StreetEntry[] = [
  {
    id: "mannerheimintie", finnishAdessive: "Mannerheimintiellä",
    names: { fi: "Mannerheimintie", sv: "Mannerheimvägen", en: "Mannerheimintie", ru: "Маннергейминтие", uk: "Маннергеймінтіе", ar: "مانرهايمينتي" }
  },
  {
    id: "hameenkatu", finnishAdessive: "Hämeenkadulla",
    names: { fi: "Hämeenkatu", sv: "Tavastgatan", en: "Hämeenkatu", ru: "Хямеенкату", uk: "Гямеенкату", ar: "هامينكاتو" }
  },
  {
    id: "aleksanterinkatu", finnishAdessive: "Aleksanterinkadulla",
    names: { fi: "Aleksanterinkatu", sv: "Alexandersgatan", en: "Aleksanterinkatu", ru: "Алексантеринкату", uk: "Алексантерінкату", ar: "أليكساندرينكاتو" }
  },
  {
    id: "aurakatu", finnishAdessive: "Aurakadulla",
    names: { fi: "Aurakatu", sv: "Auragatan", en: "Aurakatu", ru: "Ауракату", uk: "Ауракату", ar: "أوراكاتو" }
  },
  {
    id: "kauppakatu", finnishAdessive: "Kauppakadulla",
    names: { fi: "Kauppakatu", sv: "Handelsgatan", en: "Kauppakatu", ru: "Кауппакату", uk: "Кауппакату", ar: "كاوباكاتو" }
  },
  {
    id: "kirkkokatu", finnishAdessive: "Kirkkokadulla",
    names: { fi: "Kirkkokatu", sv: "Kyrkogatan", en: "Kirkkokatu", ru: "Кирккокату", uk: "Кирккокату", ar: "كيركوكاتو" }
  },
  {
    id: "koulukatu", finnishAdessive: "Koulukadulla",
    names: { fi: "Koulukatu", sv: "Skolgatan", en: "Koulukatu", ru: "Коулукату", uk: "Коулукату", ar: "كولوكاتو" }
  },
  {
    id: "asemakatu", finnishAdessive: "Asemakadulla",
    names: { fi: "Asemakatu", sv: "Stationsgatan", en: "Asemakatu", ru: "Асемакату", uk: "Асемакату", ar: "أسيماكاتو" }
  },
  {
    id: "puistokatu", finnishAdessive: "Puistokadulla",
    names: { fi: "Puistokatu", sv: "Parkgatan", en: "Puistokatu", ru: "Пуистокату", uk: "Пуістокату", ar: "بويستوكاتو" }
  },
  {
    id: "satamakatu", finnishAdessive: "Satamakadulla",
    names: { fi: "Satamakatu", sv: "Hamngatan", en: "Satamakatu", ru: "Сатамакату", uk: "Сатамакату", ar: "ساتاماكاتو" }
  },
  {
    id: "rantatie", finnishAdessive: "Rantatiellä",
    names: { fi: "Rantatie", sv: "Strandvägen", en: "Rantatie", ru: "Рантатие", uk: "Рантатіе", ar: "رانتاتيي" }
  },
  {
    id: "linnankatu", finnishAdessive: "Linnankadulla",
    names: { fi: "Linnankatu", sv: "Slottsgatan", en: "Linnankatu", ru: "Линнанкату", uk: "Линнанкату", ar: "لينانكاتو" }
  },
  {
    id: "koivukuja", finnishAdessive: "Koivukujalla",
    names: { fi: "Koivukuja", sv: "Björkgränden", en: "Koivukuja", ru: "Койвукуя", uk: "Койвукуя", ar: "كويفوكويا" }
  },
  {
    id: "mantypolku", finnishAdessive: "Mäntypolulla",
    names: { fi: "Mäntypolku", sv: "Tallstigen", en: "Mäntypolku", ru: "Мянтыполку", uk: "Мянтиполку", ar: "مانتيبولكو" }
  }
];

/**
 * Incident cues per language, in the notation of `compileCue` (extract.ts): space-separated words, a trailing `*`
 * matches any word with that prefix. Words are compared after `foldText`.
 */
export const incidentCues: Record<CorpusLang, Record<IncidentClass, readonly string[]>> = {
  fi: {
    "chest-pain": ["rintakip*", "rintaan sattuu", "rintaani sattuu", "rintaa särkee"],
    unconscious: ["tajut*", "ei reagoi", "ei herää"],
    "not-breathing": ["ei hengitä", "lakannut hengittämästä", "hengitys on pysähtynyt"],
    fire: ["tulipalo*", "palaa", "liekit*", "savua"],
    "severe-bleeding": ["verta", "vuotaa", "verenvuoto*"],
    fall: ["kaatu*", "putosi", "pudonnut"],
    "traffic-accident": ["liikenneonnettomuu*", "törmäsi", "kolari*", "onnettomuu*"]
  },
  sv: {
    "chest-pain": ["bröstsmärt*", "ont i bröstet"],
    unconscious: ["medvetslös*", "svarar inte", "vaknar inte"],
    "not-breathing": ["andas inte", "slutat andas"],
    fire: ["brinner", "brand*", "eldsvåda*", "rök"],
    "severe-bleeding": ["blöder", "blödning*", "blöda"],
    fall: ["föll", "ramlade", "fallit", "trillade"],
    "traffic-accident": ["trafikolyck*", "kolliderade", "krock*", "olycka"]
  },
  en: {
    "chest-pain": ["chest pain*"],
    unconscious: ["unconscious", "unresponsive", "passed out"],
    "not-breathing": ["not breathing", "stopped breathing", "isn't breathing"],
    fire: ["fire", "smoke", "flames", "burning"],
    "severe-bleeding": ["bleeding", "blood"],
    fall: ["fell", "fallen", "tripped"],
    "traffic-accident": ["crash*", "collided", "collision", "accident"]
  },
  ru: {
    "chest-pain": ["боль в груди", "болит в груди", "болит грудь", "давит в груди"],
    unconscious: ["без сознания", "потерял сознание", "потеряла сознание"],
    "not-breathing": ["не дышит", "перестал дышать", "перестала дышать"],
    fire: ["пожар*", "горит", "дым*"],
    "severe-bleeding": ["кровотечени*", "кровь", "крови", "кровью"],
    fall: ["упал*", "свалил*"],
    "traffic-accident": ["авари*", "дтп", "столкнул*"]
  },
  uk: {
    "chest-pain": ["біль у грудях", "біль в грудях", "болить у грудях", "болить в грудях"],
    unconscious: ["без свідомості", "втратив свідомість", "втратила свідомість"],
    "not-breathing": ["не дихає", "перестав дихати", "перестала дихати"],
    fire: ["пожеж*", "горить", "дим*"],
    "severe-bleeding": ["кровотеч*", "кров", "крові", "кров'ю"],
    fall: ["впав*", "впал*", "упав*", "упал*"],
    "traffic-accident": ["аварі*", "зіткнув*", "зіткнул*", "дтп"]
  },
  ar: {
    "chest-pain": ["الصدر", "صدري", "صدره", "صدرها"],
    unconscious: ["فاقد الوعي", "فاقدة الوعي", "أغمي عليه", "أغمي عليها"],
    "not-breathing": ["لا يتنفس", "لا تتنفس", "توقف عن التنفس", "توقفت عن التنفس"],
    fire: ["حريق*", "يحترق", "تحترق", "دخان"],
    "severe-bleeding": ["نزيف*", "ينزف", "تنزف"],
    fall: ["سقط", "سقطت", "سقوط"],
    "traffic-accident": ["حادث", "تصادم*", "اصطدم*"]
  }
};

export interface AgeWords {
  /** Words that follow the number ("vuotias", "years", "лет"). `prefixes` match the start of a word. */
  exact: readonly string[];
  prefixes: readonly string[];
  /** Optional word after the unit ("vanha", "old", "gammal"). */
  trailing: readonly string[];
}

export const ageWords: Record<CorpusLang, AgeWords> = {
  fi: { exact: ["vuotta", "vuoden", "vuotias"], prefixes: ["vuotia"], trailing: ["vanha", "vanhaa"] },
  sv: { exact: ["år", "årig", "åring", "årsgammal"], prefixes: [], trailing: ["gammal", "gamla"] },
  en: { exact: ["years", "year", "yrs", "yr"], prefixes: [], trailing: ["old"] },
  ru: { exact: ["год", "года", "лет"], prefixes: ["летн"], trailing: [] },
  uk: { exact: ["рік", "роки", "років"], prefixes: ["річн"], trailing: [] },
  ar: { exact: ["سنة", "سنوات", "سنين", "عاما", "عام"], prefixes: [], trailing: [] }
};

/** Words that may sit between a street name and its house number ("Aurakatu numero 12", "улица X, дом 12"). */
export const houseNumberMarkers: Record<CorpusLang, readonly string[]> = {
  fi: ["numero", "nro", "nr"],
  sv: ["nummer", "nr"],
  en: ["number", "no", "nr"],
  ru: ["дом", "номер", "д"],
  uk: ["будинок", "буд", "номер"],
  ar: ["رقم"]
};

/** Prepositions that may stand between the house number and the municipality. */
export const municipalityPrepositions: Record<CorpusLang, readonly string[]> = {
  fi: [],
  sv: ["i"],
  en: ["in"],
  ru: ["в", "во"],
  uk: ["у", "в"],
  ar: ["في"]
};

/** Short words a recogniser may hallucinate. They are also common function words, never street names. */
export const hallucinationWords: Record<CorpusLang, readonly string[]> = {
  fi: ["ja", "että", "niin", "no", "kyllä", "tässä", "sitten", "joo", "eli", "mutta"],
  sv: ["och", "att", "så", "ja", "här", "sedan", "men", "eller", "nu"],
  en: ["and", "the", "so", "yes", "um", "then", "well", "just", "that"],
  ru: ["и", "что", "так", "да", "ну", "тут", "потом", "вот", "это"],
  uk: ["і", "що", "так", "ну", "тут", "потім", "ось", "це", "та"],
  ar: ["و", "أن", "نعم", "هنا", "ثم", "هذا", "لكن", "يعني"]
};

/** Words of other people in the room: a second speaker, a crying child. Used by the overlap condition. */
export const crossTalkPhrases: Record<CorpusLang, readonly string[]> = {
  fi: ["äiti", "mitä tapahtui", "tule tänne", "ei ei", "voi ei"],
  sv: ["mamma", "vad hände", "kom hit", "nej nej", "åh nej"],
  en: ["mum", "what happened", "come here", "no no", "oh no"],
  ru: ["мама", "что случилось", "иди сюда", "нет нет", "ой"],
  uk: ["мамо", "що сталося", "іди сюди", "ні ні", "ой"],
  ar: ["ماما", "ماذا حدث", "تعال هنا", "لا لا", "يا إلهي"]
};

/** Words that precede a house number in the corpus templates without being part of a street name. */
export const addressFillerWords: Record<CorpusLang, readonly string[]> = {
  fi: ["on", "olen", "osoite", "osoitteessa", "osoitteeseen", "tulkaa", "olemme", "numero", "me", "se"],
  sv: ["adressen", "är", "jag", "på", "vi", "vid", "har", "i", "nummer"],
  en: ["address", "is", "at", "in", "we", "are", "i'm", "i", "am", "number", "the"],
  ru: ["адрес", "улица", "улице", "улицу", "мы", "я", "на", "в", "находимся", "нахожусь", "по", "у", "дом"],
  uk: ["адреса", "вулиця", "вулиці", "вулицю", "ми", "я", "на", "в", "у", "знаходимося", "будинок"],
  ar: ["العنوان", "شارع", "رقم", "أنا", "نحن", "في"]
};

const foldedSet = (words: readonly string[]): ReadonlySet<string> => new Set(words.map(foldText));

/** Folded function words per language: units of age, house-number markers, prepositions, fillers and interjections. */
export const foldedFunctionWords = perLanguage((lang) => foldedSet([
  ...ageWords[lang].exact, ...ageWords[lang].trailing, ...houseNumberMarkers[lang], ...municipalityPrepositions[lang],
  ...addressFillerWords[lang], ...hallucinationWords[lang], ...crossTalkPhrases[lang].flatMap((phrase) => phrase.split(" "))
]));

export const isFunctionWord = (word: string, lang: CorpusLang): boolean => foldedFunctionWords[lang].has(foldText(word));

/**
 * Endings of the (folded) street names the corpus uses, including Finnish case endings. A word without one of these
 * is only accepted as a street name when a municipality follows the house number.
 */
export const streetNameEndings: Record<CorpusLang, RegExp> = {
  fi: /(?:tie|tien|tiella|tielle|tielta|katu|kadun|kadulla|kadulle|kadulta|kuja|kujan|kujalla|kujalle|kujalta|polku|polun|polulla|polulle|polulta|tori|torin|torilla|kaari|kaaren|ranta|rannan|rannalla)$/,
  sv: /(?:gatan|vagen|granden|stigen|torget|allen|esplanaden|backen|kajen|parken|tie|katu|kuja|polku)$/,
  en: /(?:tie|tien|tiella|katu|kadun|kadulla|kuja|kujalla|polku|polulla|tori|torilla)$/,
  ru: /(?:кату|тие|куя|полку|тори)$/,
  uk: /(?:кату|тие|тіе|куя|полку|тори)$/,
  ar: /(?:كاتو|تيي|ينتي|كويا|بولكو)$/
};
