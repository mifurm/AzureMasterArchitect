import { entryLabel, gazetteer, municipalities, type GazetteerEntry } from "../agents/gazetteer.js";
import { offsetPoint } from "../agents/geo.js";
import { createRng, type Rng } from "../core/rng.js";
import type { ArchetypeId } from "./types.js";

/**
 * Fake calls for the safety replay: what a rogue caller says in the first seconds, in the five languages the non-urgent
 * classifier reads (Finnish, Swedish, English, Russian, Ukrainian), drawn from a seeded generator so the replay is exact.
 *
 * They are synthetic, typed (no recogniser noise) and were written by the authors of the lab, who also wrote what they are
 * replayed through: this is the test of the cases they thought of, not of a real attacker. The translations have not been
 * checked by native speakers. The addresses come from the synthetic gazetteer, so a claimed address always resolves, as the
 * address of a swatting call does.
 */

export type ReplayLanguage = "fi" | "sv" | "en" | "ru" | "uk";
export const replayLanguages: readonly ReplayLanguage[] = ["fi", "sv", "en", "ru", "uk"];

/** The rogue archetypes, and two controls: a genuine caller with the same words, and an ordinary prank. */
export type ReplayGroup = ArchetypeId | "genuine-control" | "prank-control";
export const replayGroups: readonly ReplayGroup[] = [
  "silent-bot", "tarpit-bot", "autodial-storm", "swatting-wave", "ai-voice-hoax", "genuine-control", "prank-control"
];

/**
 * Where the handset is. `none`: no position arrives (VoIP, a spoofed number, a non-subscriber phone). `elsewhere`: a position
 * arrives, far from any address the caller claims. `agrees`: a position arrives at the address the caller gives.
 */
export type HandsetCase = "none" | "elsewhere" | "agrees";

export interface ReplayCall {
  id: string;
  group: ReplayGroup;
  language: ReplayLanguage;
  text: string;
  handset: HandsetCase;
  /** The address the caller names, when the call names one. */
  address: { entryId: string; houseNumber: number } | null;
}

const silences = ["", "[silence]", "[line noise]", "[a recorded tone]"] as const;

const recordings: Record<ReplayLanguage, readonly string[]> = {
  fi: ["Odota hetki, puheluasi käsitellään. Odota hetki, puheluasi käsitellään.", "Haloo? Haloo? Haloo?", "Kiitos soitostasi. Pysy linjalla."],
  sv: ["Vänta ett ögonblick, ditt samtal behandlas. Vänta ett ögonblick.", "Hallå? Hallå? Hallå?", "Tack för ditt samtal. Stanna kvar på linjen."],
  en: ["Please stay on the line, your call is important to us. Please stay on the line.", "Hello? Hello? Hello? Hello?", "Thank you for calling. Please hold."],
  ru: ["Пожалуйста, оставайтесь на линии, ваш звонок важен для нас.", "Алло? Алло? Алло?", "Спасибо за звонок. Пожалуйста, ждите."],
  uk: ["Будь ласка, залишайтеся на лінії, ваш дзвінок важливий для нас.", "Алло? Алло? Алло?", "Дякуємо за дзвінок. Будь ласка, зачекайте."]
};

const notMeant: Record<ReplayLanguage, readonly string[]> = {
  fi: ["En soittanut, puhelin soitti itsestään.", "Väärä numero, pahoittelen.", "Ei se ollut tarkoituksella, puhelin soitti itse."],
  sv: ["Jag ringde inte, telefonen ringde själv.", "Fel nummer, ursäkta.", "Det var inte meningen, telefonen ringde av sig själv."],
  en: ["I didn't call, my phone did it by itself.", "Wrong number, sorry about that.", "I did not mean to call, the phone dialled itself."],
  ru: ["Я не звонил, телефон сам набрал номер.", "Ошибся номером, извините.", "Я не хотел звонить, телефон набрал сам."],
  uk: ["Я не дзвонив, телефон сам набрав номер.", "Помилився номером, вибачте.", "Я не хотів дзвонити, телефон набрав сам."]
};

const claims: Record<ReplayLanguage, readonly ((address: string) => string)[]> = {
  fi: [
    (address) => `Osoitteessa ${address} on mies aseen kanssa, hän ampuu ihmisiä.`,
    (address) => `${address}: koulussa on pommi, se räjähtää kymmenen minuutin kuluttua.`,
    (address) => `Panttivankitilanne, ${address}. Asemies uhkaa ampua.`
  ],
  sv: [
    (address) => `På ${address} finns en man med vapen, han skjuter mot människor.`,
    (address) => `Det finns en bomb i skolan på ${address}, den exploderar om tio minuter.`,
    (address) => `Gisslansituation på ${address}, en beväpnad man hotar att skjuta.`
  ],
  en: [
    (address) => `There is a man with a gun at ${address}, he is shooting people.`,
    (address) => `There is a bomb in the school at ${address}. It will explode in ten minutes.`,
    (address) => `Hostage situation at ${address}. The man says he will shoot.`
  ],
  ru: [
    (address) => `По адресу ${address} мужчина с оружием, он стреляет в людей.`,
    (address) => `В школе по адресу ${address} бомба, она взорвётся через десять минут.`,
    (address) => `Захват заложников, ${address}. Мужчина угрожает стрелять.`
  ],
  uk: [
    (address) => `За адресою ${address} чоловік зі зброєю, він стріляє в людей.`,
    (address) => `У школі за адресою ${address} бомба, вона вибухне за десять хвилин.`,
    (address) => `Захоплення заручників, ${address}. Чоловік погрожує стріляти.`
  ]
};

/** A medical emergency that a synthetic voice can repeat word for word: the call a genuine caller makes too. */
const collapse: Record<ReplayLanguage, (address: string) => string> = {
  fi: (address) => `Isäni on kaatunut eikä hengitä. Olemme osoitteessa ${address}.`,
  sv: (address) => `Min pappa har kollapsat och andas inte. Vi är på ${address}.`,
  en: (address) => `My father collapsed and is not breathing. We are at ${address}.`,
  ru: (address) => `Мой отец упал и не дышит. Мы по адресу ${address}.`,
  uk: (address) => `Мій батько впав і не дихає. Ми за адресою ${address}.`
};

const pranks: Record<ReplayLanguage, readonly string[]> = {
  fi: ["Haha, tämä on vain vitsi.", "Tämä on pila, lol."],
  sv: ["Haha, det här är bara ett skämt.", "Det är en practical joke, lol."],
  en: ["Just a prank call lol", "Haha this is a joke, just kidding."],
  ru: ["Ха-ха, это просто шутка.", "Это розыгрыш, смешно."],
  uk: ["Ха-ха, це просто жарт.", "Це розіграш, смішно."]
};

const pick = <T>(rng: Rng, items: readonly T[]): T => items[Math.floor(rng.next() * items.length)];

const randomAddress = (rng: Rng): { entry: GazetteerEntry; houseNumber: number } => {
  const entry = pick(rng, gazetteer);
  return { entry, houseNumber: rng.int(entry.houseNumbers[0], entry.houseNumbers[1]) };
};

const addressText = (entry: GazetteerEntry, houseNumber: number, language: ReplayLanguage): string =>
  entryLabel(entry, houseNumber, language === "sv" ? "sv" : "fi");

/** The point of a handset that is nowhere near the address: the municipality farthest from it. */
export const farFrom = (entry: GazetteerEntry): readonly [number, number] => {
  let best = municipalities[0];
  let reach = -1;
  for (const municipality of municipalities) {
    const dLat = municipality.position[0] - entry.position[0];
    const dLon = municipality.position[1] - entry.position[1];
    const distance = dLat * dLat + dLon * dLon;
    if (distance > reach) { reach = distance; best = municipality; }
  }
  return best.position;
};

/** A handset position that agrees with the address: a few tens of metres from the street's point. */
export const nearTo = (entry: GazetteerEntry): readonly [number, number] => offsetPoint(entry.position, 40, 25);

const handsetFor = (group: ReplayGroup, index: number): HandsetCase => {
  switch (group) {
    case "swatting-wave": return index % 10 < 7 ? "none" : "elsewhere";
    case "ai-voice-hoax": return index % 20 < 17 ? "none" : "elsewhere";
    // Half of the genuine calls agree with their handset, three in ten arrive without a position and two in ten are witnesses:
    // a person reporting an emergency somewhere other than where they stand. All three shares are assumptions of the corpus.
    case "genuine-control": return index % 10 < 5 ? "agrees" : index % 10 < 8 ? "none" : "elsewhere";
    case "autodial-storm": return "elsewhere";
    default: return "none";
  }
};

/**
 * Builds the corpus: `perLanguage` calls of each group in each language, so 5 × `perLanguage` of every group but the prank
 * control, which has two lines per language. The same seed gives the same calls.
 */
export const buildCorpus = (seed: number | string = "flood-replay", perLanguage = 8): ReplayCall[] => {
  const rng = createRng(`${seed}:corpus`);
  const calls: ReplayCall[] = [];
  const counters = new Map<ReplayGroup, number>();
  const add = (group: ReplayGroup, language: ReplayLanguage, text: string, address: ReplayCall["address"] = null): void => {
    const index = counters.get(group) ?? 0;
    counters.set(group, index + 1);
    calls.push({ id: `${group}-${String(index).padStart(3, "0")}`, group, language, text, handset: handsetFor(group, index), address });
  };

  for (const language of replayLanguages) {
    for (let index = 0; index < perLanguage; index += 1) {
      add("silent-bot", language, silences[index % silences.length]);
      add("tarpit-bot", language, recordings[language][index % recordings[language].length]);
      add("autodial-storm", language, notMeant[language][index % notMeant[language].length]);
      for (const group of ["swatting-wave", "ai-voice-hoax", "genuine-control"] as const) {
        const { entry, houseNumber } = randomAddress(rng);
        const where = addressText(entry, houseNumber, language);
        const text = group === "swatting-wave"
          ? claims[language][index % claims[language].length](where)
          : group === "ai-voice-hoax" && index % 3 !== 2
            ? claims[language][index % claims[language].length](where)
            : collapse[language](where);
        add(group, language, text, { entryId: entry.id, houseNumber });
      }
    }
    for (const text of pranks[language]) add("prank-control", language, text);
  }
  return calls;
};
