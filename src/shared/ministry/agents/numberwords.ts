import { foldLatin } from "./translit.js";

/**
 * Spoken numbers 1-99 in Finnish, Swedish, English, Russian and Ukrainian, for house numbers that a recogniser wrote
 * as words ("Hämeenkatu kaksikymmentä", "Kyrkovägen nummer sex", "twenty-one", "двадцять п'ять").
 *
 * Tokens are compared after case folding, diacritic folding and apostrophe removal, so "neljä" and "nelja" are the
 * same word. Tens and units that a language writes as two words are combined ("twenty one", "двадцать пять");
 * compounds written as one word are generated from the tables ("kaksikymmentäyksi", "tjugotvå").
 */

interface NumberWords {
  /** 1..9 */
  units: readonly string[];
  /** 10..19 */
  teens: readonly string[];
  /** 20, 30 .. 90 */
  tens: readonly string[];
  /** Extra spellings of single units, e.g. feminine forms. */
  extraUnits?: Readonly<Record<string, number>>;
  /** Whether tens + unit are also written as ONE word. */
  joinedCompounds: boolean;
  /** Spellings of a unit that only occur inside a compound ("tjugoen"). */
  compoundOnlyUnits?: Readonly<Record<string, number>>;
}

const tables: Readonly<Record<"fi" | "sv" | "en" | "ru" | "uk", NumberWords>> = {
  fi: {
    units: ["yksi", "kaksi", "kolme", "neljä", "viisi", "kuusi", "seitsemän", "kahdeksan", "yhdeksän"],
    teens: ["kymmenen", "yksitoista", "kaksitoista", "kolmetoista", "neljätoista", "viisitoista", "kuusitoista", "seitsemäntoista", "kahdeksantoista", "yhdeksäntoista"],
    tens: ["kaksikymmentä", "kolmekymmentä", "neljäkymmentä", "viisikymmentä", "kuusikymmentä", "seitsemänkymmentä", "kahdeksankymmentä", "yhdeksänkymmentä"],
    joinedCompounds: true
  },
  sv: {
    units: ["ett", "två", "tre", "fyra", "fem", "sex", "sju", "åtta", "nio"],
    teens: ["tio", "elva", "tolv", "tretton", "fjorton", "femton", "sexton", "sjutton", "arton", "nitton"],
    tens: ["tjugo", "trettio", "fyrtio", "femtio", "sextio", "sjuttio", "åttio", "nittio"],
    compoundOnlyUnits: { en: 1 },
    joinedCompounds: true
  },
  en: {
    units: ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"],
    teens: ["ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"],
    tens: ["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"],
    joinedCompounds: true
  },
  ru: {
    units: ["один", "два", "три", "четыре", "пять", "шесть", "семь", "восемь", "девять"],
    teens: ["десять", "одиннадцать", "двенадцать", "тринадцать", "четырнадцать", "пятнадцать", "шестнадцать", "семнадцать", "восемнадцать", "девятнадцать"],
    tens: ["двадцать", "тридцать", "сорок", "пятьдесят", "шестьдесят", "семьдесят", "восемьдесят", "девяносто"],
    extraUnits: { одна: 1, одно: 1, две: 2 },
    joinedCompounds: false
  },
  uk: {
    units: ["один", "два", "три", "чотири", "п'ять", "шість", "сім", "вісім", "дев'ять"],
    teens: ["десять", "одинадцять", "дванадцять", "тринадцять", "чотирнадцять", "п'ятнадцять", "шістнадцять", "сімнадцять", "вісімнадцять", "дев'ятнадцять"],
    tens: ["двадцять", "тридцять", "сорок", "п'ятдесят", "шістдесят", "сімдесят", "вісімдесят", "дев'яносто"],
    extraUnits: { одна: 1, одне: 1, дві: 2 },
    joinedCompounds: false
  }
};

/** Case, diacritic and apostrophe folding shared by the tables and the tokens. */
const fold = (word: string): string => foldLatin(word).replace(/['’ʼ`]/g, "");

const singleWords = new Map<string, number>();
const unitWords = new Map<string, number>();
const tensWords = new Map<string, number>();

for (const table of Object.values(tables)) {
  table.units.forEach((word, index) => { singleWords.set(fold(word), index + 1); unitWords.set(fold(word), index + 1); });
  Object.entries(table.extraUnits ?? {}).forEach(([word, value]) => { singleWords.set(fold(word), value); unitWords.set(fold(word), value); });
  table.teens.forEach((word, index) => singleWords.set(fold(word), 10 + index));
  table.tens.forEach((word, index) => { singleWords.set(fold(word), 20 + 10 * index); tensWords.set(fold(word), 20 + 10 * index); });
  if (table.joinedCompounds) {
    const unitForms: [string, number][] = [
      ...table.units.map((word, index): [string, number] => [word, index + 1]),
      ...Object.entries(table.compoundOnlyUnits ?? {})
    ];
    table.tens.forEach((ten, tensIndex) => {
      for (const [unit, value] of unitForms) singleWords.set(fold(ten + unit), 20 + 10 * tensIndex + value);
    });
  }
}

export interface SpokenNumber {
  value: number;
  /** Number of tokens used (1 or 2). */
  consumed: number;
  /** The words as spoken, joined by a space. */
  spoken: string;
}

/** The number written as one or two words at `tokens[start]`, or null. Digits are NOT handled here. */
export const parseSpokenNumber = (tokens: readonly string[], start: number): SpokenNumber | null => {
  const first = tokens[start];
  if (first === undefined) return null;
  const foldedFirst = fold(first);
  const single = singleWords.get(foldedFirst);
  if (single === undefined) return null;
  const tens = tensWords.get(foldedFirst);
  const next = tokens[start + 1];
  if (tens !== undefined && next !== undefined) {
    const unit = unitWords.get(fold(next));
    if (unit !== undefined) return { value: tens + unit, consumed: 2, spoken: `${first} ${next}` };
  }
  return { value: single, consumed: 1, spoken: first };
};
