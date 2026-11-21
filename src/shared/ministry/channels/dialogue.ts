/**
 * The confirm-question dialogue and the two-strike rule.
 *
 * The AI opens with a disclosure that it is automated and asks one question: is anyone in danger or hurt? Only a clear
 * "no" lets it read the scripted redirect. A "yes", any emergency word, or two unclear or contradictory answers hand
 * the call to a human. The AI never ends a call: the only way a call ends is that the caller hangs up, or a human
 * takes over. `DialogueResult.endedBy` cannot be "ai".
 *
 * All wording is a synthetic draft. It has NOT been validated by native speakers and is not approved by the Agency.
 */
import { classify, fold, scanIndicators, tokenize, type Classification, type DetectedLanguage } from "./classify.js";
import { globalGuardId, thresholds, type Channel, type ContactClass } from "./contacts.js";
import type { LexLang } from "./lexicon.js";

export type ScriptLang = LexLang;

export const scriptDisclaimer =
  "Synthetic draft wording, not validated by native speakers and not approved by the Agency. Only the numbers 112 and 116 117 appear in it.";

interface Lines {
  /** Disclosure and the confirm-question, said together. */
  confirm: string;
  reprompt: string;
  handover: string;
  emergencyHandover: string;
  closing: string;
}

export const aiLines: Record<ScriptLang, Lines> = {
  fi: {
    confirm: "Puhut automaattisen 112-avustajan kanssa, ja päivystäjä voi ottaa puhelun milloin tahansa. Onko joku vaarassa tai loukkaantunut juuri nyt? Vastaa kyllä tai ei.",
    reprompt: "Anteeksi, en ymmärtänyt. Onko joku vaarassa tai loukkaantunut juuri nyt? Kyllä vai ei?",
    handover: "Yhdistän sinut päivystäjälle. Pysy linjalla.",
    emergencyHandover: "Yhdistän sinut heti päivystäjälle. Pysy linjalla.",
    closing: "Ole hyvä. Jos tilanne muuttuu tai joku on vaarassa, soita heti uudelleen numeroon 112."
  },
  sv: {
    confirm: "Du pratar med en automatisk 112-assistent, och en operatör kan ta över när som helst. Är någon i fara eller skadad just nu? Svara ja eller nej.",
    reprompt: "Ursäkta, jag förstod inte. Är någon i fara eller skadad just nu? Ja eller nej?",
    handover: "Jag kopplar dig till en operatör. Stanna kvar på linjan.",
    emergencyHandover: "Jag kopplar dig direkt till en operatör. Stanna kvar på linjan.",
    closing: "Varsågod. Om situationen ändras eller någon är i fara, ring 112 igen direkt."
  },
  en: {
    confirm: "You are speaking with an automated 112 assistant, and an operator can take over at any time. Is anyone in danger or hurt right now? Please answer yes or no.",
    reprompt: "Sorry, I did not understand. Is anyone in danger or hurt right now? Yes or no?",
    handover: "I am connecting you to an operator. Please stay on the line.",
    emergencyHandover: "I am connecting you to an operator right now. Please stay on the line.",
    closing: "You are welcome. If anything changes or anyone is in danger, call 112 again straight away."
  },
  ru: {
    confirm: "Вы разговариваете с автоматическим помощником 112, оператор может подключиться в любой момент. Кто-нибудь сейчас в опасности или ранен? Ответьте «да» или «нет».",
    reprompt: "Извините, я не понял. Кто-нибудь сейчас в опасности или ранен? Да или нет?",
    handover: "Соединяю вас с оператором. Оставайтесь на линии.",
    emergencyHandover: "Сразу соединяю вас с оператором. Оставайтесь на линии.",
    closing: "Пожалуйста. Если ситуация изменится или кто-то окажется в опасности, сразу позвоните снова на 112."
  },
  uk: {
    confirm: "Ви розмовляєте з автоматичним помічником 112, оператор може долучитися будь-якої миті. Хтось зараз у небезпеці або поранений? Відповідайте «так» або «ні».",
    reprompt: "Вибачте, я не зрозумів. Хтось зараз у небезпеці або поранений? Так чи ні?",
    handover: "З'єдную вас з оператором. Залишайтеся на лінії.",
    emergencyHandover: "Одразу з'єдную вас з оператором. Залишайтеся на лінії.",
    closing: "Будь ласка. Якщо ситуація зміниться або комусь загрожуватиме небезпека, одразу телефонуйте знову на 112."
  }
};

/** Used when the language is not recognised: the one thing the AI may safely say is that a person will answer. */
export const unknownLanguageHandover = "Odota hetki, päivystäjä vastaa. / Please hold, an operator will answer.";

type RedirectKey = "health" | "police" | "municipal" | "misdial";

export const redirectLines: Record<ScriptLang, Record<RedirectKey, string>> = {
  fi: {
    health: "Kiitos. Tämä ei ole hätätilanne, joten 112 ei ole oikea palvelu. Terveysneuvontaa saat numerosta 116 117.",
    police: "Kiitos. Tämä asia ei kuulu hätänumeroon. Voit hoitaa sen poliisin ei-kiireellisen palvelun kautta.",
    municipal: "Kiitos. Tämä asia ei kuulu hätänumeroon. Ota yhteyttä oman kuntasi tai kaupunkisi palveluun.",
    misdial: "Kiitos, ei haittaa. Tämä numero on vain hätätilanteita varten. Jos tarvitset apua, kerro nyt, niin yhdistän sinut päivystäjälle."
  },
  sv: {
    health: "Tack. Det här är ingen nödsituation, så 112 är fel tjänst. Hälsorådgivning får du på 116 117.",
    police: "Tack. Det här ärendet hör inte hemma på nödnumret. Du kan sköta det via polisens icke-akuta tjänst.",
    municipal: "Tack. Det här ärendet hör inte hemma på nödnumret. Kontakta din kommuns eller stads service.",
    misdial: "Tack, det gör inget. Det här numret är bara för nödsituationer. Behöver du hjälp, säg det nu så kopplar jag dig till en operatör."
  },
  en: {
    health: "Thank you. This is not an emergency, so 112 is not the right service. For health advice call 116 117.",
    police: "Thank you. This does not belong on the emergency number. You can handle it through the police non-urgent service.",
    municipal: "Thank you. This does not belong on the emergency number. Please contact your city or municipal services.",
    misdial: "Thank you, no problem. This number is only for emergencies. If you need help, tell me now and I will connect you to an operator."
  },
  ru: {
    health: "Спасибо. Это не экстренная ситуация, поэтому 112 — не та служба. За медицинской консультацией позвоните по номеру 116 117.",
    police: "Спасибо. Этот вопрос не относится к номеру экстренной помощи. Его можно решить через неэкстренную службу полиции.",
    municipal: "Спасибо. Этот вопрос не относится к номеру экстренной помощи. Обратитесь в службы вашего города или муниципалитета.",
    misdial: "Спасибо, ничего страшного. Этот номер только для экстренных случаев. Если нужна помощь, скажите сейчас, и я соединю вас с оператором."
  },
  uk: {
    health: "Дякую. Це не надзвичайна ситуація, тому 112 — не та служба. З питань здоров'я телефонуйте на 116 117.",
    police: "Дякую. Це питання не стосується номера екстреної допомоги. Його можна вирішити через неекстрену службу поліції.",
    municipal: "Дякую. Це питання не стосується номера екстреної допомоги. Зверніться до служб вашого міста або муніципалітету.",
    misdial: "Дякую, нічого страшного. Цей номер лише для надзвичайних ситуацій. Якщо потрібна допомога, скажіть зараз, і я з'єдную вас з оператором."
  }
};

const redirectKey = (cls: ContactClass): RedirectKey | null => {
  if (cls === "wrong-authority-health") return "health";
  if (cls === "wrong-authority-police") return "police";
  if (cls === "wrong-authority-municipal") return "municipal";
  if (cls === "misdial-silent") return "misdial";
  return null;
};

export const scriptLangOf = (language: DetectedLanguage): ScriptLang | null =>
  language === "mixed" || language === "unknown" ? null : language;

/** The scripted redirect the caller would hear, or null when the class has none. The line adds the reminder to call 112 again. */
export const scriptedRedirect = (cls: ContactClass, language: DetectedLanguage): string | null => {
  const key = redirectKey(cls);
  const lang = scriptLangOf(language);
  if (!key || !lang) return null;
  return `${redirectLines[lang][key]} ${aiLines[lang].closing}`;
};

// --- Answers ----------------------------------------------------------------------------------------

export type AnswerKind = "no" | "yes" | "unclear" | "contradictory" | "emergency";

const folded = (words: readonly string[]): ReadonlySet<string> => new Set(words.map(fold));

const yesWords = folded(["kyllä", "joo", "juu", "jep", "ja", "jo", "japp", "yes", "yeah", "yep", "yup", "sure", "да", "ага", "так"]);
const noWords = folded([
  "ei", "en", "eipä", "nej", "nä", "inte", "ingen", "ingenting", "no", "nope", "nah", "nobody", "nothing", "none",
  "нет", "не", "никто", "ничего", "ні", "ніхто", "нічого"
]);
const unsureWords = [
  "maybe", "perhaps", "not sure", "dont know", "unsure", "ehkä", "en tiedä", "en osaa sanoa", "kanske", "vet inte",
  "osäker", "не знаю", "может", "возможно", "не уверен", "не впевнен", "можливо"
].map(fold);

const acknowledgements = folded([
  "kiitos", "kiitti", "okei", "selvä", "ok", "ei muuta", "tack", "okej", "thanks", "thank", "okay", "bye", "goodbye",
  "спасибо", "понятно", "хорошо", "дякую", "зрозуміло", "добре"
]);

/** Concern groups that make an answer an emergency. A person ("my mother is fine") or urgency alone does not. */
const answerConcerns = new Set(["distress", "symptom", "emergency-claim"]);

/**
 * Read one answer to the confirm-question. Emergency words win over everything. Words that merely repeat the question
 * ("nobody is in danger or hurt") are ignored. A yes and a no in the same answer is contradictory; "not sure" is unclear.
 */
export const interpretAnswer = (text: string): AnswerKind => {
  const { indicators, concerns } = scanIndicators(text, { echo: true });
  if (indicators.length > 0 || concerns.some((concern) => answerConcerns.has(concern.id))) return "emergency";

  const words = tokenize(text).filter((token) => !token.annotation).map((token) => token.norm);
  const flat = ` ${words.join(" ")} `;
  const yes = words.some((word) => yesWords.has(word));
  const no = words.some((word) => noWords.has(word));
  const unsure = unsureWords.some((phrase) => flat.includes(` ${phrase} `) || (!phrase.includes(" ") && words.includes(phrase)));
  if (unsure) return "unclear";
  if (yes && no) return "contradictory";
  if (yes) return "yes";
  if (no) return "no";
  return "unclear";
};

const isAcknowledgement = (text: string): boolean =>
  tokenize(text).some((token) => !token.annotation && acknowledgements.has(token.norm));

/** Ready-made caller answers for the lab's buttons, in the language of the contact. */
export const cannedAnswers: Record<ScriptLang, Record<"no" | "yes" | "unclear" | "contradictory" | "silence" | "thanks", string>> = {
  fi: { no: "Ei, kukaan ei ole vaarassa.", yes: "Kyllä, joku on vaarassa.", unclear: "Öö... en tiedä.", contradictory: "Ei... tai siis kyllä... joo ei.", silence: "[hiljaisuus]", thanks: "Kiitos, se oli kaikki." },
  sv: { no: "Nej, ingen är i fara.", yes: "Ja, någon är i fara.", unclear: "Eh... jag vet inte riktigt.", contradictory: "Nej... eller ja... nej ja.", silence: "[tystnad]", thanks: "Tack, det var allt." },
  en: { no: "No, nobody is in danger.", yes: "Yes, someone is in danger.", unclear: "Um... I am not sure.", contradictory: "No... well, yes... no, yes.", silence: "[silence]", thanks: "Thank you, that is all." },
  ru: { no: "Нет, никто не в опасности.", yes: "Да, кто-то в опасности.", unclear: "Эм... не знаю.", contradictory: "Нет... то есть да... нет, да.", silence: "[тишина]", thanks: "Спасибо, это всё." },
  uk: { no: "Ні, ніхто не в небезпеці.", yes: "Так, хтось у небезпеці.", unclear: "Е-е... не знаю.", contradictory: "Ні... тобто так... ні, так.", silence: "[тиша]", thanks: "Дякую, це все." }
};

// --- The dialogue -----------------------------------------------------------------------------------

export type DialogueState = "awaiting-answer" | "redirect-given" | "contained" | "handed-to-human" | "escalated";

export interface DialogueStep {
  speaker: "caller" | "ai" | "system";
  text: string;
}

export interface DialogueResult {
  state: DialogueState;
  /** Unclear or contradictory answers so far. Two hand the call to a human. */
  strikes: number;
  steps: DialogueStep[];
  classification: Classification;
  /** The language of the scripted lines, or null when the language was not recognised. */
  lang: ScriptLang | null;
  /** Who hung up. The AI never ends a call, so the type has no "ai": only the caller does. */
  endedBy: "caller" | null;
  /** True until the caller hangs up. A handed-over call stays open for the human. */
  callOpen: boolean;
  /** What the next caller turn is: the answer to the confirm-question, or the reaction to the redirect. */
  awaiting: "answer" | "reaction" | null;
  /** English explanation of the final state, for the operator. */
  reason: string;
  /** Caller turns that arrived after a human had taken over. The AI no longer reads them. */
  ignoredTurns: number;
}

const guardNote = (indicator: string): string => `${globalGuardId}: emergency indicator \u201C${indicator}\u201D. Automation stopped.`;

/**
 * Run the whole contact from the opening statement and the caller's later turns. Pure and deterministic, so the lab can
 * re-run it after every button press.
 */
export const runDialogue = (turns: readonly string[], options: { channel?: Channel } = {}): DialogueResult => {
  const opening = turns[0] ?? "";
  const classification = classify(opening, { channel: options.channel });
  const lang = scriptLangOf(classification.language);
  const lines = lang ? aiLines[lang] : undefined;
  const say = (text: string): DialogueStep => ({ speaker: "ai", text });
  const note = (text: string): DialogueStep => ({ speaker: "system", text });
  const steps: DialogueStep[] = [{ speaker: "caller", text: opening }];

  const finish = (state: DialogueState, reason: string, strikes: number, ignored: number, endedBy: "caller" | null = null): DialogueResult => ({
    state, strikes, steps, classification, lang, endedBy, reason, ignoredTurns: ignored,
    callOpen: endedBy === null,
    awaiting: state === "awaiting-answer" ? "answer" : state === "redirect-given" ? "reaction" : null
  });

  if (classification.decision === "escalate-to-human") {
    const indicator = classification.emergencyIndicators[0];
    steps.push(note(indicator ? guardNote(indicator.text) : "A human is needed: the AI does not understand this contact well enough. Automation stopped."));
    steps.push(say(lines ? (indicator ? lines.emergencyHandover : lines.handover) : unknownLanguageHandover));
    return finish("escalated", indicator
      ? `Emergency indicator \u201C${indicator.text}\u201D: a human operator takes over at once.`
      : "Not enough understood: a human operator takes over.", 0, Math.max(0, turns.length - 1));
  }

  if (classification.decision === "recommend-redirect-to-human") {
    steps.push(note("Recommendation prepared for the operator. The AI does not act on it."));
    steps.push(say(lines ? lines.handover : unknownLanguageHandover));
    return finish("handed-to-human", "The AI only recommends. An operator decides what happens to this contact.", 0, Math.max(0, turns.length - 1));
  }

  steps.push(say(lines ? lines.confirm : unknownLanguageHandover));
  let state: DialogueState = "awaiting-answer";
  let strikes = 0;
  let reason = "Waiting for the caller's answer to the confirm-question.";
  let endedBy: "caller" | null = null;
  let consumed = 1;

  for (const turn of turns.slice(1)) {
    if (state !== "awaiting-answer" && state !== "redirect-given") break;
    consumed += 1;
    steps.push({ speaker: "caller", text: turn });

    if (state === "awaiting-answer") {
      const kind = interpretAnswer(turn);
      if (kind === "emergency" || kind === "yes") {
        steps.push(note(kind === "yes" ? "The caller says someone is in danger or hurt. Automation stopped." : "An emergency word in the answer. Automation stopped."));
        steps.push(say(lines?.emergencyHandover ?? unknownLanguageHandover));
        state = "escalated";
        reason = "The caller's answer is not a clear \"no\": a human operator takes over at once.";
      } else if (kind === "no") {
        const redirect = scriptedRedirect(classification.class, classification.language);
        steps.push(note("A clear \"no\". The scripted redirect is read. The call stays open: only the caller hangs up."));
        steps.push(say(redirect ?? lines?.closing ?? unknownLanguageHandover));
        state = "redirect-given";
        reason = "Redirect given. Waiting for the caller: they hang up, or a human takes over.";
      } else {
        strikes += 1;
        steps.push(note(`${kind === "contradictory" ? "Contradictory" : "Unclear"} answer: strike ${strikes} of ${thresholds.strikes}.`));
        if (strikes >= thresholds.strikes) {
          steps.push(say(lines?.handover ?? unknownLanguageHandover));
          state = "handed-to-human";
          reason = "Two unclear or contradictory answers: a human takes over. The AI does not guess.";
        } else {
          steps.push(say(lines?.reprompt ?? unknownLanguageHandover));
        }
      }
    } else {
      const kind = interpretAnswer(turn);
      if (kind === "emergency" || kind === "yes") {
        steps.push(note("The caller raised a danger after the redirect. Automation stopped."));
        steps.push(say(lines?.emergencyHandover ?? unknownLanguageHandover));
        state = "escalated";
        reason = "A danger was raised after the redirect: a human operator takes over at once.";
      } else if (isAcknowledgement(turn)) {
        steps.push(note("The caller acknowledged and hung up. The contact is closed by the caller, not by the AI."));
        state = "contained";
        endedBy = "caller";
        reason = "Contained: the caller acknowledged the redirect and hung up.";
      } else {
        steps.push(note("A new question outside the script. The AI only reads the redirect, so a human takes over."));
        steps.push(say(lines?.handover ?? unknownLanguageHandover));
        state = "handed-to-human";
        reason = "The caller asked for more than the script covers: a human takes over.";
      }
    }
  }

  return finish(state, reason, strikes, turns.length - consumed, endedBy);
};
