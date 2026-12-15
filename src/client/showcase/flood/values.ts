import type { UiLanguage } from "../../i18n";

/**
 * The values and names of the table of assumptions, said in the language of the screen. The profiles write a value as English text
 * built from numbers ("85 % when a unit is needed, 50 % otherwise, after about 20 s, up to 3 times"), so each shape has a rule here,
 * and a name that is an attack and an aspect of it ("Silent-call bots: operator seconds per call") is put together from the two.
 * A test holds every value and name of the table to a rule and to the catalogue in all three languages, so that a new row cannot
 * be added in English only.
 */

type Foreign = Exclude<UiLanguage, "en">;

const pick = (language: Foreign, finnish: string, swedish: string, polish: string): string =>
  language === "fi" ? finnish : language === "sv" ? swedish : polish;

interface Rule {
  pattern: RegExp;
  say(match: readonly (string | undefined)[], language: Foreign): string;
}

const rules: readonly Rule[] = [
  {
    pattern: /^(\d+) s \(cv ([\d.]+)\)$/,
    say: ([, seconds, cv], l) => pick(l, `${seconds} s (vaihtelukerroin ${cv})`, `${seconds} s (variationskoefficient ${cv})`, `${seconds} s (współczynnik zmienności ${cv})`)
  },
  {
    pattern: /^(\d+) % when a unit is needed, (\d+) % otherwise, after about (\d+) s, up to (\d+) times$/,
    say: ([, needed, other, seconds, times], l) => pick(l,
      `${needed} %, kun yksikköä tarvitaan, muuten ${other} %, noin ${seconds} s kuluttua, enintään ${times} kertaa`,
      `${needed} % när en enhet behövs, annars ${other} %, efter cirka ${seconds} s, högst ${times} gånger`,
      `${needed} %, gdy potrzebna jest jednostka, w pozostałych przypadkach ${other} %, po około ${seconds} s, najwyżej ${times} razy`)
  },
  {
    pattern: /^(\d+) s, (\d+) s once flagged$/,
    say: ([, plain, flagged], l) => pick(l, `${plain} s, ${flagged} s kun merkitty`, `${plain} s, ${flagged} s när flaggat`, `${plain} s, ${flagged} s po oznaczeniu`)
  },
  {
    pattern: /^(\d+) % carry the campaign signature$/,
    say: ([, share], l) => pick(l, `${share} % kantaa kampanjan tunnisteen`, `${share} % bär kampanjens signatur`, `${share} % niesie sygnaturę kampanii`)
  },
  {
    pattern: /^(?:hangs up after (\d+ \w+)|never hangs up), tries again (\d+) % of the time after (\d+) s, up to (\d+) times$/,
    say: ([, patience, share, seconds, times], l) => pick(l,
      `${patience ? `katkaisee ${patience} kuluttua` : "ei katkaise koskaan"}, soittaa uudelleen ${share} % kerroista ${seconds} s kuluttua, enintään ${times} kertaa`,
      `${patience ? `lägger på efter ${patience}` : "lägger aldrig på"}, ringer igen i ${share} % av fallen efter ${seconds} s, högst ${times} gånger`,
      `${patience ? `rozłącza się po ${patience}` : "nigdy się nie rozłącza"}, dzwoni ponownie w ${share} % przypadków po ${seconds} s, najwyżej ${times} razy`)
  },
  {
    pattern: /^service level under (\d+) % for (\d+ \w+), with at least (\d+) calls late or lost in the last (\d+) minutes and calls at ([\d.]+) times the usual volume or more; over when fewer than (\d+) are late or lost, or the service level is back above (\d+) %$/,
    say: ([, level, held, failures, window, volume, calm, recovered], l) => pick(l,
      `palvelutaso alle ${level} % ajan ${held}, kun viimeisen ${window} minuutin aikana vähintään ${failures} puhelua on myöhästynyt tai menetetty ja puheluja tulee vähintään ${volume}-kertaisesti tavalliseen määrään verrattuna; päättyy, kun alle ${calm} on myöhästynyt tai menetetty tai palvelutaso on palannut yli ${recovered} %:n`,
      `servicenivå under ${level} % i ${held}, med minst ${failures} samtal sena eller förlorade under de senaste ${window} minuterna och samtal i ${volume} gånger den vanliga volymen eller mer; över när färre än ${calm} är sena eller förlorade, eller servicenivån är tillbaka över ${recovered} %`,
      `poziom obsługi poniżej ${level} % przez ${held}, przy co najmniej ${failures} spóźnionych lub utraconych połączeniach w ciągu ostatnich ${window} minut i natężeniu połączeń co najmniej ${volume} razy większym od zwykłego; koniec, gdy spóźnionych lub utraconych jest mniej niż ${calm} albo poziom obsługi wróci powyżej ${recovered} %`)
  },
  {
    pattern: /^(\d+) within (\d+ \w+)$/,
    say: ([, calls, window], l) => pick(l, `${calls} ${window} aikana`, `${calls} inom ${window}`, `${calls} w ciągu ${window}`)
  },
  {
    pattern: /^(\d+) buckets$/,
    say: ([, count], l) => pick(l, `${count} lokeroa`, `${count} grupper`, `${count} grup`)
  },
  {
    pattern: /^(\d+ \w+) after its calls stop$/,
    say: ([, delay], l) => pick(l, `${delay} sen puhelujen loputtua`, `${delay} efter att dess samtal upphört`, `${delay} po ustaniu jego połączeń`)
  },
  {
    pattern: /^\+(\d+) % of the seats for (\d+ \w+), after (\d+ \w+)$/,
    say: ([, share, lasting, delay], l) => pick(l, `+${share} % paikoista ${lasting} ajan, ${delay} kuluttua`, `+${share} % av platserna i ${lasting}, efter ${delay}`, `+${share} % stanowisk przez ${lasting}, po ${delay}`)
  },
  {
    pattern: /^(\d+) % of the campaign removed after (\d+ \w+) with evidence, (\d+ \w+) without \(and only when one origin has at least (\d+) calls\); lifted (\d+ \w+) after the calls stop$/,
    say: ([, share, withEvidence, without, calls, lifted], l) => pick(l,
      `${share} % kampanjasta poistettu ${withEvidence} kuluttua, kun näyttö on, ja ${without} kuluttua ilman sitä (ja vain kun yhdeltä alkuperältä on vähintään ${calls} puhelua); purettu ${lifted} sen jälkeen, kun puhelut ovat loppuneet`,
      `${share} % av kampanjen borttagen efter ${withEvidence} med belägg och ${without} utan (och bara när ett ursprung har minst ${calls} samtal); hävd ${lifted} efter att samtalen upphört`,
      `${share} % kampanii usunięte po ${withEvidence} z dowodami i po ${without} bez nich (i tylko gdy jedno źródło ma co najmniej ${calls} połączeń); zdjęte ${lifted} po ustaniu połączeń`)
  },
  {
    pattern: /^(\d+) %, taking (\d+) s$/,
    say: ([, share, seconds], l) => pick(l, `${share} %, kestää ${seconds} s`, `${share} %, tar ${seconds} s`, `${share} %, zajmuje ${seconds} s`)
  }
];

/** A decimal point is a decimal comma in Finnish, Swedish and Polish. A figure, and a unit (min, h, s), is the same in all four. */
const decimals = (text: string): string => text.replace(/(\d)\.(\d)/g, "$1,$2");

/** A value of the table as the language of the screen says it; a value that is only a figure and a unit has no words to translate. */
export const translateAssumptionValue = (value: string, language: UiLanguage): string => {
  if (language === "en") return value;
  for (const rule of rules) {
    const match = rule.pattern.exec(value);
    if (match) return decimals(rule.say(match, language));
  }
  return decimals(value);
};

const aspect = /^(.+): (operator seconds per call|where the call comes from|calls that cannot be placed on a map|patience and tries|calls that name a real address)$/;

/** A name of the table: an attack and an aspect of it are translated apart, anything else as a whole. */
export const assumptionLabel = (label: string, tr: (text: string) => string): string => {
  const parts = aspect.exec(label);
  return parts ? `${tr(parts[1])}: ${tr(parts[2])}` : tr(label);
};
