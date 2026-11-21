/**
 * Cyrillic -> Latin transliteration and phonetic matching.
 *
 * Ukrainian and Russian callers name Finnish streets the way they hear them and spell them in Cyrillic
 * ("Маннергеймінтіе 20, Гельсінкі"). To compare such text with the Finnish and Swedish names of the gazetteer the
 * resolver first transliterates, then compares PHONETIC KEYS with an edit distance.
 *
 * The scheme below is built for MATCHING FINNISH AND SWEDISH NAMES. It is not an official standard (not the Ukrainian
 * national 2010 scheme, not BGN/PCGN, not GOST) and it is deliberately not reversible:
 *   - Letters that stand for a Finnish sound follow the usual Finnish-in-Cyrillic spelling habit: after a consonant
 *     я -> ä, ю -> y, ё -> ö (Хямеенкату = Hämeenkatu, Мянтыполку = Mäntypolku). Elsewhere я -> ja, ю -> ju, ё -> jo.
 *   - х -> h (Хельсинки). г -> h in the Ukrainian scheme (Гельсінкі, Маннергеймінтіе) and g in the Russian one.
 *   - Ukrainian и -> y, і -> i, ї -> i; Russian и -> i, ы -> y. й -> j before a vowel, otherwise i (Койвукуя = Koivukuja).
 *   - ь and ъ and apostrophes are dropped; ц -> ts, ч -> ch, ш -> sh, щ -> shch, ж -> zh.
 * Anything that is not a Cyrillic letter passes through unchanged.
 *
 * `phoneticKey` then collapses the differences that spelling habits and recognisers introduce, so that two spellings
 * of one name usually share a key: diacritics (ä/a, ö/o, å/a), w/v, c/k, z/s, j/y/i, g/h, double letters and
 * spaces, hyphens and apostrophes are removed. The key is used only for similarity, never shown as a name.
 */

export type CyrillicScheme = "uk" | "ru";

const CYRILLIC_LETTER = /\p{Script=Cyrillic}/u;

export const hasCyrillic = (text: string): boolean => CYRILLIC_LETTER.test(text);

/** "uk" when the text contains a letter only Ukrainian uses, "ru" for letters only Russian uses, otherwise undefined. */
export const detectCyrillicScheme = (text: string): CyrillicScheme | undefined => {
  const lower = text.toLowerCase();
  if (/[іїєґ]/u.test(lower)) return "uk";
  if (/[ыэъё]/u.test(lower)) return "ru";
  return undefined;
};

const VOWELS = new Set([..."аеёєиіїоуыэюя"]);

const COMMON: Readonly<Record<string, string>> = {
  а: "a", б: "b", в: "v", д: "d", е: "e", ж: "zh", з: "z", і: "i", ї: "i", к: "k", л: "l", м: "m", н: "n", о: "o",
  п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "h", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ы: "y", э: "e",
  ґ: "g", ь: "", ъ: "", "'": "", "’": "", "ʼ": ""
};

/** Transliterate Cyrillic letters to Latin; the scheme is detected from the letters when not given (default Russian). */
export const transliterate = (text: string, scheme?: CyrillicScheme): string => {
  const chosen = scheme ?? detectCyrillicScheme(text) ?? "ru";
  const chars = [...text.toLowerCase()];
  let out = "";
  for (let index = 0; index < chars.length; index += 1) {
    const letter = chars[index];
    const previous = chars[index - 1];
    const next = chars[index + 1];
    const beforeVowelContext = previous === undefined || !CYRILLIC_LETTER.test(previous) || VOWELS.has(previous);
    switch (letter) {
      case "г": out += chosen === "uk" ? "h" : "g"; break;
      case "и": out += chosen === "uk" ? "y" : "i"; break;
      case "й": out += next !== undefined && VOWELS.has(next) ? "j" : "i"; break;
      case "є": out += beforeVowelContext ? "ye" : "ie"; break;
      case "я": out += beforeVowelContext ? "ja" : "ä"; break;
      case "ю": out += beforeVowelContext ? "ju" : "y"; break;
      case "ё": out += beforeVowelContext ? "jo" : "ö"; break;
      default: out += COMMON[letter] ?? letter;
    }
  }
  return out;
};

/** Lower-case, diacritics removed (ä -> a, å -> a, ö -> o, š -> s), a few Nordic letters expanded. */
export const foldLatin = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/æ/g, "ae")
    .replace(/ø/g, "o")
    .replace(/ß/g, "ss")
    .replace(/đ/g, "d")
    .replace(/ł/g, "l");

const SOUND_CLASS: Readonly<Record<string, string>> = { w: "v", c: "k", q: "k", z: "s", x: "ks", y: "i", j: "i", g: "h" };

/** The phonetic key described in the header. Cyrillic text is transliterated first. */
export const phoneticKey = (text: string): string => {
  const latin = hasCyrillic(text) ? transliterate(text) : text;
  const letters = foldLatin(latin).replace(/[^a-z]/g, "");
  return [...letters].map((letter) => SOUND_CLASS[letter] ?? letter).join("").replace(/(.)\1+/g, "$1");
};

/** Optimal-string-alignment edit distance (insert, delete, substitute and adjacent swap each cost 1). */
export const editDistance = (a: string, b: string): number => {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const table: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  for (let i = 0; i < rows; i += 1) table[i][0] = i;
  for (let j = 0; j < cols; j += 1) table[0][j] = j;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      table[i][j] = Math.min(table[i - 1][j] + 1, table[i][j - 1] + 1, table[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        table[i][j] = Math.min(table[i][j], table[i - 2][j - 2] + 1);
      }
    }
  }
  return table[a.length][b.length];
};

/** 1 - normalised edit distance between two ALREADY-COMPUTED keys; 0 when either is empty. */
export const keySimilarity = (a: string, b: string): number => {
  const longest = Math.max(a.length, b.length);
  return longest === 0 || !a.length || !b.length ? 0 : 1 - editDistance(a, b) / longest;
};

/** Phonetic similarity in [0, 1] of two names in any mix of Latin and Cyrillic spelling. */
export const phoneticSimilarity = (a: string, b: string): number => keySimilarity(phoneticKey(a), phoneticKey(b));
