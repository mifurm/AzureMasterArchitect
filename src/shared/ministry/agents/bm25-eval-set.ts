/**
 * Labelled synthetic caller statements for the guideline retrieval agent (fi, sv, en, uk, ru).
 *
 * PROTOCOL (same as the address set). Written by the engineer who wrote the retriever, so it is an in-house test and
 * not an independent one. The "held-out" half was written FIRST and never used to change the retriever or its
 * lexicon; it was run once, as a whole, to report the numbers. The "tuned" half was used while building the lexicon.
 * All texts are synthetic, typed, short, and have not been validated by native speakers.
 */

export interface RetrievalQuery {
  id: string;
  split: "tuned" | "held-out";
  lang: "fi" | "sv" | "en" | "uk" | "ru";
  text: string;
  /** Passage topics that count as a correct answer (a statement can fit more than one passage). */
  gold: readonly string[];
}

const held = (id: string, lang: RetrievalQuery["lang"], text: string, ...gold: string[]): RetrievalQuery =>
  ({ id, split: "held-out", lang, text, gold });
const tuned = (id: string, lang: RetrievalQuery["lang"], text: string, ...gold: string[]): RetrievalQuery =>
  ({ id, split: "tuned", lang, text, gold });

/** Written first. Never used to change the retriever. */
export const heldOutQueries: readonly RetrievalQuery[] = [
  held("HQ01", "fi", "Isälläni on kova puristava kipu rinnassa ja se säteilee käteen", "chest-pain"),
  held("HQ02", "fi", "Mummo ei pysty puhumaan kunnolla ja suu on vääntynyt", "stroke"),
  held("HQ03", "fi", "Talossa palaa ja rappukäytävä on täynnä savua", "fire"),
  held("HQ04", "fi", "Poika on tukehtumassa, hän ei saa henkeä ruoasta", "choking"),
  held("HQ05", "fi", "Mies putosi jäihin ja huutaa apua järvellä", "ice-rescue"),
  held("HQ06", "fi", "Lapsi on kadonnut kaupasta, emme löydä häntä", "missing-child"),
  held("HQ07", "sv", "Min pappa har fått hjärtstopp och andas inte", "cardiac-arrest"),
  held("HQ08", "sv", "Hon har tagit för många tabletter", "poisoning"),
  held("HQ09", "sv", "Det har blivit en bilolycka på riksvägen, två bilar har kolliderat", "road-accident"),
  held("HQ10", "sv", "Min man slår mig och jag är rädd", "domestic-violence"),
  held("HQ11", "sv", "Barnet har ramlat från trappan och blöder från huvudet", "head-injury", "fall", "bleeding"),
  held("HQ12", "sv", "Det luktar gas i lägenheten", "gas-leak"),
  held("HQ13", "en", "He swallowed something and cannot breathe, his face is turning blue", "choking"),
  held("HQ14", "en", "She is having a seizure on the floor and shaking", "seizure"),
  held("HQ15", "en", "A man pulled a knife and is threatening people in the shop", "armed-threat"),
  held("HQ16", "en", "My son has been stung by a wasp and his throat is swelling", "allergic"),
  held("HQ17", "en", "There is a moose on the road and our car hit it", "moose-collision", "road-accident"),
  held("HQ18", "en", "I think my diabetic mother is confused and sweating, she missed lunch", "diabetic"),
  held("HQ19", "uk", "Моєму чоловікові дуже болить у грудях і він спітнів", "chest-pain"),
  held("HQ20", "uk", "Дитина втопилася в басейні, ми дістали її з води", "drowning", "cardiac-arrest"),
  held("HQ21", "uk", "Горить квартира, повно диму", "fire"),
  held("HQ22", "uk", "Бабуся впала і не може встати", "fall"),
  held("HQ23", "uk", "У нього сильна кровотеча з ноги", "bleeding"),
  held("HQ24", "uk", "Вона втратила свідомість і не реагує", "unconscious"),
  held("HQ25", "ru", "У отца сильная боль в груди и он весь в поту", "chest-pain"),
  held("HQ26", "ru", "Ребёнок подавился и не может дышать", "choking"),
  held("HQ27", "ru", "Машина врезалась в дерево, водитель ранен", "road-accident"),
  held("HQ28", "ru", "Мальчик упал в воду и тонет", "drowning"),
  held("HQ29", "ru", "Женщина рожает, начались схватки", "childbirth"),
  held("HQ30", "ru", "Он обжёгся кипятком", "burns")
];

/** Used while building the lexicon. */
export const tunedQueries: readonly RetrievalQuery[] = [
  tuned("TQ01", "fi", "Rintakipu ja vaikea hengittää", "chest-pain", "breathing"),
  tuned("TQ02", "fi", "Isä kaatui portaissa eikä pääse ylös", "fall"),
  tuned("TQ03", "fi", "Mies on tajuton eikä reagoi", "unconscious"),
  tuned("TQ04", "fi", "Auto törmäsi puuhun ja kuljettaja on loukkaantunut", "road-accident"),
  tuned("TQ05", "fi", "Nainen vuotaa runsaasti verta jalasta", "bleeding"),
  tuned("TQ06", "fi", "Lapsi joi puhdistusainetta", "poisoning"),
  tuned("TQ07", "fi", "Hän ei hengitä enää", "cardiac-arrest", "unconscious"),
  tuned("TQ08", "fi", "Naapurissa huudetaan ja pelkään että joku joutuu pahoinpidellyksi", "domestic-violence"),
  tuned("TQ09", "sv", "Jag har ont i bröstet och det strålar ut i armen", "chest-pain"),
  tuned("TQ10", "sv", "Mormor har ramlat och slagit höften", "fall"),
  tuned("TQ11", "sv", "Det brinner i köket och det kommer mycket rök", "fire"),
  tuned("TQ12", "sv", "Pojken kan inte andas, han har fastnat med mat i halsen", "choking"),
  tuned("TQ13", "sv", "Min man är medvetslös", "unconscious"),
  tuned("TQ14", "sv", "Han har blivit bränd av hett vatten", "burns"),
  tuned("TQ15", "en", "My father has chest pain and is sweating", "chest-pain"),
  tuned("TQ16", "en", "She fell down the stairs and cannot get up", "fall"),
  tuned("TQ17", "en", "There is smoke coming from the neighbour's flat", "fire"),
  tuned("TQ18", "en", "I think he is having a stroke, his face is drooping", "stroke"),
  tuned("TQ19", "en", "A child fell into the lake and is not breathing", "drowning", "cardiac-arrest"),
  tuned("TQ20", "en", "My daughter is missing since this morning", "missing-child"),
  tuned("TQ21", "uk", "У мене болить у грудях і важко дихати", "chest-pain", "breathing"),
  tuned("TQ22", "uk", "Тато впав і не відповідає", "fall", "unconscious"),
  tuned("TQ23", "uk", "Пожежа в будинку, діти всередині", "fire"),
  tuned("TQ24", "uk", "Вона подавилася їжею", "choking"),
  tuned("TQ25", "uk", "Сталася аварія, є поранені", "road-accident"),
  tuned("TQ26", "ru", "У меня боль в груди и тяжело дышать", "chest-pain", "breathing"),
  tuned("TQ27", "ru", "Бабушка упала и не может встать", "fall"),
  tuned("TQ28", "ru", "Сосед без сознания", "unconscious"),
  tuned("TQ29", "ru", "В квартире пожар и много дыма", "fire"),
  tuned("TQ30", "ru", "Он потерял много крови", "bleeding")
];

export const retrievalEvalSet: readonly RetrievalQuery[] = [...tunedQueries, ...heldOutQueries];
