/** Helpers that make extracted values and ground-truth values comparable: digits-only phones, folded lower-case streets. */

const scriptVariants: Record<string, string> = {
  "\u0649": "\u064A",
  "\u0629": "\u0647",
  "\u06CC": "\u064A",
  "\u06A9": "\u0643"
};

/** Case, diacritic and script-variant folding: ä→a, å→a, ё→е, й→и, Arabic hamza forms and ة→ه collapse. Apostrophes are dropped. */
export const foldText = (text: string): string =>
  text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\p{M}\u0640'’ʼ`]/gu, "")
    .replace(/[\u0649\u0629\u06CC\u06A9]/g, (letter) => scriptVariants[letter]);

/** Arabic-Indic and Persian digits to ASCII digits. */
export const toAsciiDigits = (text: string): string =>
  text.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (digit) => {
    const code = digit.codePointAt(0) ?? 0;
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });

export const digitsOf = (text: string): string => toAsciiDigits(text).replace(/\D/g, "");

/** Digits only, international form without the plus sign: "040 555 0112" and "+358 40 555 0112" both give "358405550112". */
export const normalisePhone = (raw: string): string => {
  const digits = digitsOf(raw);
  if (digits.startsWith("00")) return digits.slice(2);
  if (digits.startsWith("0")) return `358${digits.slice(1)}`;
  return digits;
};

/**
 * The callback numbers in the synthetic corpus are Finnish mobile numbers. A real deployment would
 * validate against a full numbering plan, including landline and foreign numbers.
 */
export const isPlausibleMobileNumber = (normalised: string): boolean => /^358(?:4\d|50)\d{7}$/.test(normalised);

export const normaliseAge = (raw: string): string => String(Number(digitsOf(raw)));

/** Finnish street names inflect: Mannerheimintiellä, Aurakadulla, Mäntypolulla. Map a folded form back to the nominative. */
const finnishStreetCases: readonly (readonly [RegExp, string])[] = [
  [/(tie)(?:n|lla|lle|lta)$/, "$1"],
  [/ka(?:dun|dulla|dulle|dulta)$/, "katu"],
  [/(kuja)(?:n|lla|lle|lta)$/, "$1"],
  [/pol(?:un|ulla|ulle|ulta)$/, "polku"],
  [/(tori)(?:n|lla|lle|lta)$/, "$1"],
  [/(kaari|kaare)(?:n|lla|lle|lta)$/, "kaari"],
  [/ran(?:nan|nalla|nalle|nalta)$/, "ranta"]
];

export const finnishStreetBase = (folded: string): string => {
  for (const [pattern, replacement] of finnishStreetCases) {
    if (pattern.test(folded)) return folded.replace(pattern, replacement);
  }
  return folded;
};

/** Diacritic-folded lower-case street name; Finnish case endings are removed. */
export const normaliseStreet = (street: string, lang: string): string => {
  const folded = foldText(street);
  return lang === "fi" ? finnishStreetBase(folded) : folded;
};

/** Canonical address value: "aurakatu 12, turku". The municipality is the language-independent id. */
export const normaliseAddress = (street: string, houseNumber: number | string, municipalityId?: string): string => {
  const base = `${street} ${Number(houseNumber)}`;
  return municipalityId ? `${base}, ${municipalityId}` : base;
};
