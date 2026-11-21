import { coreScripts, type CallScript } from "../core/scripts.js";

/**
 * Additional synthetic 112 call scripts for the interpreter-bridge showcase: Russian, Arabic, Swedish and
 * Northern Sámi callers. All names, addresses and numbers are invented (the 555 telephone block is fictitious),
 * and none of the texts or translations has been validated by native speakers. Timings are illustrative.
 */

export const russianScript: CallScript = {
  id: "ru-neighbour-collapse-turku",
  title: "Russian caller, elderly neighbour collapsed, Turku",
  description: "A Russian-speaking caller reports that her elderly neighbour has collapsed in a stairwell in Turku. No operator on shift speaks Russian, so the bridge translates for the operator while the interpreter connects. Synthetic text, not validated by native speakers.",
  callerLang: "ru",
  needsInterpreter: true,
  amlAtMs: 7_400,
  aml: { label: "Handset position near Hämeenkatu 15, Turku", lat: 60.4503, lon: 22.2768, accuracyMeters: 45 },
  lines: [
    {
      id: "ru-1", speaker: "operator", lang: "fi", startMs: 0, durationMs: 2800,
      text: "Hätäkeskus, nödcentralen. Mikä on hätänä?",
      translations: { ru: "Центр экстренных вызовов. Что случилось?", en: "Emergency centre. What is the emergency?" }
    },
    {
      id: "ru-2", speaker: "caller", lang: "ru", startMs: 3400, durationMs: 6200,
      text: "Помогите, пожалуйста! Моя соседка упала в подъезде и лежит без сознания.",
      translations: {
        fi: "Auttakaa, olkaa hyvä! Naapurini kaatui rappukäytävässä ja makaa tajuttomana.",
        en: "Please help! My neighbour fell in the stairwell and is lying unconscious."
      },
      reveals: [
        { kind: "incident", value: "Fall in stairwell", span: "упала в подъезде", spanFi: "kaatui rappukäytävässä" },
        { kind: "consciousness", value: "Unconscious", span: "лежит без сознания", spanFi: "makaa tajuttomana" }
      ]
    },
    {
      id: "ru-3", speaker: "operator", lang: "fi", startMs: 10_300, durationMs: 2400,
      text: "Missä osoitteessa te olette?",
      translations: { ru: "По какому адресу вы находитесь?", en: "What address are you at?" }
    },
    {
      id: "ru-4", speaker: "caller", lang: "ru", startMs: 13_300, durationMs: 5000,
      text: "Я на Хямеенкату, дом пятнадцать, в Турку.",
      translations: {
        fi: "Olen Hämeenkadulla, talo viisitoista, Turussa.",
        en: "I am on Hämeenkatu, building fifteen, in Turku."
      },
      reveals: [{
        kind: "location", value: "Hämeenkatu 15, Turku",
        span: "Хямеенкату, дом пятнадцать, в Турку", spanFi: "Hämeenkadulla, talo viisitoista, Turussa"
      }]
    },
    {
      id: "ru-5", speaker: "operator", lang: "fi", startMs: 19_000, durationMs: 2600,
      text: "Hengittääkö hän? Kuinka vanha hän on?",
      translations: { ru: "Она дышит? Сколько ей лет?", en: "Is she breathing? How old is she?" }
    },
    {
      id: "ru-6", speaker: "caller", lang: "ru", startMs: 22_300, durationMs: 6200,
      text: "Да, дышит, но очень слабо. Ей восемьдесят пять лет.",
      translations: {
        fi: "Kyllä, hengittää, mutta hyvin heikosti. Hän on kahdeksankymmentäviisi vuotta vanha.",
        en: "Yes, she is breathing, but very weakly. She is eighty-five years old."
      },
      reveals: [
        { kind: "breathing", value: "Breathing, weak", span: "дышит, но очень слабо", spanFi: "hengittää, mutta hyvin heikosti" },
        { kind: "patient-age", value: "85", span: "восемьдесят пять лет", spanFi: "kahdeksankymmentäviisi vuotta" }
      ]
    },
    {
      id: "ru-7", speaker: "operator", lang: "fi", startMs: 29_100, durationMs: 2300,
      text: "Mikä on puhelinnumeronne?",
      translations: { ru: "Какой у вас номер телефона?", en: "What is your phone number?" }
    },
    {
      id: "ru-8", speaker: "caller", lang: "ru", startMs: 32_000, durationMs: 4800,
      text: "Мой номер плюс 358 40 555 2112.",
      translations: { fi: "Numeroni on plus 358 40 555 2112.", en: "My number is plus 358 40 555 2112." },
      reveals: [{ kind: "callback", value: "+358 40 555 2112", span: "плюс 358 40 555 2112", spanFi: "plus 358 40 555 2112" }]
    },
    {
      id: "ru-9", speaker: "operator", lang: "fi", startMs: 37_500, durationMs: 5800,
      text: "Pysykää linjalla. Apu on tulossa. Tulkki liittyy pian mukaan.",
      translations: {
        ru: "Оставайтесь на линии. Помощь уже в пути. Скоро подключится переводчик.",
        en: "Stay on the line. Help is coming. An interpreter will join shortly."
      }
    }
  ],
  truth: {
    incident: "Fall in stairwell, patient unconscious, breathing weakly",
    location: "Hämeenkatu 15, Turku",
    patientAge: 85,
    callback: "+358 40 555 2112"
  }
};

export const arabicScript: CallScript = {
  id: "ar-balcony-fall-vaasa",
  title: "Arabic caller, child fell from a balcony, Vaasa",
  description: "An Arabic-speaking mother reports that her five-year-old son has fallen from a balcony in Vaasa. The caller lines are right-to-left text in neutral Modern Standard Arabic; Arabic dialects vary widely. The Finnish street name is transliterated the way a recogniser might write it. Synthetic text, not validated by native speakers.",
  callerLang: "ar",
  needsInterpreter: true,
  amlAtMs: 8_200,
  aml: { label: "Handset position near Kauppapuistikko 14, Vaasa", lat: 63.0899, lon: 21.6212, accuracyMeters: 35 },
  lines: [
    {
      id: "ar-1", speaker: "operator", lang: "fi", startMs: 0, durationMs: 2800,
      text: "Hätäkeskus, nödcentralen. Mikä on hätänä?",
      translations: { ar: "مركز الطوارئ. ما الذي حدث؟", en: "Emergency centre. What is the emergency?" }
    },
    {
      id: "ar-2", speaker: "caller", lang: "ar", startMs: 3500, durationMs: 5200,
      text: "ساعدوني! ابني سقط من الشرفة ولا يتحرك.",
      translations: {
        fi: "Auttakaa minua! Poikani putosi parvekkeelta eikä liiku.",
        en: "Help me! My son fell from the balcony and is not moving."
      },
      reveals: [{ kind: "incident", value: "Child fell from balcony", span: "سقط من الشرفة", spanFi: "putosi parvekkeelta" }]
    },
    {
      id: "ar-3", speaker: "operator", lang: "fi", startMs: 9400, durationMs: 2200,
      text: "Missä osoitteessa te olette?",
      translations: { ar: "ما هو عنوانكم؟", en: "What address are you at?" }
    },
    {
      id: "ar-4", speaker: "caller", lang: "ar", startMs: 12_300, durationMs: 6000,
      text: "نحن في شارع كاوبابويستيكو، رقم أربعة عشر، في فاسا.",
      translations: {
        fi: "Olemme Kauppapuistikolla, numero neljätoista, Vaasassa.",
        en: "We are on Kauppapuistikko, number fourteen, in Vaasa."
      },
      reveals: [{
        kind: "location", value: "Kauppapuistikko 14, Vaasa",
        span: "كاوبابويستيكو، رقم أربعة عشر، في فاسا", spanFi: "Kauppapuistikolla, numero neljätoista, Vaasassa"
      }]
    },
    {
      id: "ar-5", speaker: "operator", lang: "fi", startMs: 19_000, durationMs: 2800,
      text: "Hengittääkö hän? Kuinka vanha hän on?",
      translations: { ar: "هل هو يتنفس؟ كم عمره؟", en: "Is he breathing? How old is he?" }
    },
    {
      id: "ar-6", speaker: "caller", lang: "ar", startMs: 22_500, durationMs: 7000,
      text: "نعم، هو يتنفس لكنه لا يفتح عينيه. عمره خمس سنوات.",
      translations: {
        fi: "Kyllä, hän hengittää, mutta ei avaa silmiään. Hän on viisivuotias.",
        en: "Yes, he is breathing, but he does not open his eyes. He is five years old."
      },
      reveals: [
        { kind: "breathing", value: "Breathing", span: "هو يتنفس", spanFi: "hän hengittää" },
        { kind: "consciousness", value: "Eyes closed, not responding", span: "لا يفتح عينيه", spanFi: "ei avaa silmiään" },
        { kind: "patient-age", value: "5", span: "خمس سنوات", spanFi: "viisivuotias" }
      ]
    },
    {
      id: "ar-7", speaker: "operator", lang: "fi", startMs: 30_100, durationMs: 2200,
      text: "Mikä on puhelinnumeronne?",
      translations: { ar: "ما هو رقم هاتفكم؟", en: "What is your phone number?" }
    },
    {
      id: "ar-8", speaker: "caller", lang: "ar", startMs: 33_000, durationMs: 5200,
      text: "رقم هاتفي زائد 358 40 555 3112.",
      translations: { fi: "Puhelinnumeroni on plus 358 40 555 3112.", en: "My phone number is plus 358 40 555 3112." },
      reveals: [{ kind: "callback", value: "+358 40 555 3112", span: "زائد 358 40 555 3112", spanFi: "plus 358 40 555 3112" }]
    },
    {
      id: "ar-9", speaker: "operator", lang: "fi", startMs: 38_900, durationMs: 5600,
      text: "Pysykää linjalla. Apu on tulossa. Tulkki liittyy pian mukaan.",
      translations: {
        ar: "ابقوا على الخط. المساعدة في الطريق. سينضم إليكم مترجم قريباً.",
        en: "Stay on the line. Help is coming. An interpreter will join shortly."
      }
    }
  ],
  truth: {
    incident: "Child fell from balcony, eyes closed, breathing",
    location: "Kauppapuistikko 14, Vaasa",
    patientAge: 5,
    callback: "+358 40 555 3112"
  }
};

export const swedishScript: CallScript = {
  id: "sv-father-fall-turku",
  title: "Swedish-speaking caller, father fell, Turku (Åbo)",
  description: "A Finland-Swedish caller reports that his father has fallen at home in Turku (Åbo). The call reaches a Finnish-speaking operator, for example when no Swedish-speaking operator is free. Swedish is a native service language, so no interpreter is needed; the bridge only renders the call for the operator. The script shows bilingual address handling: the caller says Auragatan 12 in Åbo and the record needs Aurakatu 12, Turku. Synthetic text, not validated by native speakers.",
  callerLang: "sv",
  needsInterpreter: false,
  amlAtMs: 6_800,
  aml: { label: "Handset position near Aurakatu 12, Turku", lat: 60.4511, lon: 22.2647, accuracyMeters: 30 },
  lines: [
    {
      id: "sv-1", speaker: "operator", lang: "fi", startMs: 0, durationMs: 2800,
      text: "Hätäkeskus, nödcentralen. Mikä on hätänä?",
      translations: { sv: "Nödcentralen. Vad har hänt?", en: "Emergency centre. What is the emergency?" }
    },
    {
      id: "sv-2", speaker: "caller", lang: "sv", startMs: 3400, durationMs: 4200,
      text: "Hej, min pappa har ramlat och han svarar inte.",
      translations: {
        fi: "Hei, isäni on kaatunut eikä hän vastaa.",
        en: "Hello, my father has fallen and he is not answering."
      },
      reveals: [
        { kind: "incident", value: "Fall at home", span: "har ramlat", spanFi: "on kaatunut" },
        { kind: "consciousness", value: "Not answering", span: "han svarar inte", spanFi: "eikä hän vastaa" }
      ]
    },
    {
      id: "sv-3", speaker: "operator", lang: "fi", startMs: 8200, durationMs: 2400,
      text: "Missä osoitteessa te olette?",
      translations: { sv: "På vilken adress befinner ni er?", en: "What address are you at?" }
    },
    {
      id: "sv-4", speaker: "caller", lang: "sv", startMs: 11_200, durationMs: 4000,
      text: "Auragatan 12 i Åbo, tredje våningen.",
      translations: { fi: "Aurakatu 12 Turussa, kolmas kerros.", en: "Aurakatu 12 in Turku, third floor." },
      reveals: [{ kind: "location", value: "Aurakatu 12, Turku", span: "Auragatan 12 i Åbo", spanFi: "Aurakatu 12 Turussa" }]
    },
    {
      id: "sv-5", speaker: "operator", lang: "fi", startMs: 15_900, durationMs: 6200,
      text: "Aurakatu 12 Turussa, eli Auragatan 12 i Åbo, oikein? Hengittääkö hän?",
      translations: {
        sv: "Auragatan 12 i Åbo, alltså Aurakatu 12 i Turku, stämmer det? Andas han?",
        en: "Aurakatu 12 in Turku, also known as Auragatan 12 in Åbo, is that correct? Is he breathing?"
      }
    },
    {
      id: "sv-6", speaker: "caller", lang: "sv", startMs: 22_800, durationMs: 6200,
      text: "Ja, han andas, men han är väldigt blek. Han är sjuttioåtta år gammal.",
      translations: {
        fi: "Kyllä, hän hengittää, mutta hän on hyvin kalpea. Hän on seitsemänkymmentäkahdeksan vuotta vanha.",
        en: "Yes, he is breathing, but he is very pale. He is seventy-eight years old."
      },
      reveals: [
        { kind: "breathing", value: "Breathing, pale", span: "han andas", spanFi: "hän hengittää" },
        { kind: "patient-age", value: "78", span: "sjuttioåtta år", spanFi: "seitsemänkymmentäkahdeksan vuotta" }
      ]
    },
    {
      id: "sv-7", speaker: "operator", lang: "fi", startMs: 29_600, durationMs: 2400,
      text: "Mikä on puhelinnumeronne?",
      translations: { sv: "Vad är ert telefonnummer?", en: "What is your phone number?" }
    },
    {
      id: "sv-8", speaker: "caller", lang: "sv", startMs: 32_600, durationMs: 4200,
      text: "Mitt nummer är 040 555 4112.",
      translations: { fi: "Numeroni on 040 555 4112.", en: "My number is 040 555 4112." },
      reveals: [{ kind: "callback", value: "+358 40 555 4112", span: "040 555 4112", spanFi: "040 555 4112" }]
    },
    {
      id: "sv-9", speaker: "operator", lang: "fi", startMs: 37_400, durationMs: 3400,
      text: "Pysykää linjalla. Apu on tulossa.",
      translations: { sv: "Stanna kvar på linjen. Hjälpen är på väg.", en: "Stay on the line. Help is coming." }
    }
  ],
  truth: {
    incident: "Fall at home, patient not answering, breathing, pale",
    location: "Aurakatu 12, Turku",
    patientAge: 78,
    callback: "+358 40 555 4112"
  }
};

export const samiScript: CallScript = {
  id: "sme-mother-fall-utsjoki",
  title: "Northern Sámi caller, mother fell, Utsjoki",
  description: "A Northern Sámi speaker reports that her mother has fallen at home in Utsjoki. Azure Speech and Translator do not offer Northern Sámi, so no machine transcript or translation exists and the call goes straight to a human interpreter. The Finnish and English renderings of the caller lines are the reference a HUMAN interpreter would supply, not machine output; the operator lines have no Sámi rendering because the interpreter relays them. Timings are illustrative and ignore the delay of relaying through an interpreter. Synthetic text, not validated by native speakers.",
  callerLang: "sme",
  needsInterpreter: true,
  amlAtMs: 9_100,
  aml: { label: "Handset position near Utsjoentie 14, Utsjoki", lat: 69.9049, lon: 27.0213, accuracyMeters: 120 },
  lines: [
    {
      id: "sme-1", speaker: "operator", lang: "fi", startMs: 0, durationMs: 2800,
      text: "Hätäkeskus, nödcentralen. Mikä on hätänä?",
      translations: { en: "Emergency centre. What is the emergency?" }
    },
    {
      id: "sme-2", speaker: "caller", lang: "sme", startMs: 3500, durationMs: 4800,
      text: "Veahkki! Mu eadni gahčai ja ii vástit.",
      translations: {
        fi: "Apua! Äitini kaatui eikä vastaa.",
        en: "Help! My mother fell and does not answer."
      },
      reveals: [
        { kind: "incident", value: "Fall", span: "gahčai", spanFi: "kaatui" },
        { kind: "consciousness", value: "Not responding", span: "ii vástit", spanFi: "eikä vastaa" }
      ]
    },
    {
      id: "sme-3", speaker: "operator", lang: "fi", startMs: 9000, durationMs: 2400,
      text: "Missä osoitteessa te olette?",
      translations: { en: "What address are you at?" }
    },
    {
      id: "sme-4", speaker: "caller", lang: "sme", startMs: 12_100, durationMs: 5200,
      text: "Mu čujuhus lea Utsjoentie 14, Ohcejogas.",
      translations: { fi: "Osoitteeni on Utsjoentie 14, Utsjoella.", en: "My address is Utsjoentie 14, in Utsjoki." },
      reveals: [{ kind: "location", value: "Utsjoentie 14, Utsjoki", span: "Utsjoentie 14, Ohcejogas", spanFi: "Utsjoentie 14, Utsjoella" }]
    },
    {
      id: "sme-5", speaker: "operator", lang: "fi", startMs: 18_000, durationMs: 3000,
      text: "Hengittääkö hän? Kuinka vanha hän on?",
      translations: { en: "Is she breathing? How old is she?" }
    },
    {
      id: "sme-6", speaker: "caller", lang: "sme", startMs: 21_700, durationMs: 6200,
      text: "Son vuoigŋá, muhto ii bures. Son lea 82 jagi boaris.",
      translations: {
        fi: "Hän hengittää, mutta ei hyvin. Hän on 82 vuotta vanha.",
        en: "She is breathing, but not well. She is 82 years old."
      },
      reveals: [
        { kind: "breathing", value: "Breathing, poorly", span: "vuoigŋá, muhto ii bures", spanFi: "hengittää, mutta ei hyvin" },
        { kind: "patient-age", value: "82", span: "82 jagi boaris", spanFi: "82 vuotta vanha" }
      ]
    },
    {
      id: "sme-7", speaker: "operator", lang: "fi", startMs: 28_600, durationMs: 2400,
      text: "Mikä on puhelinnumeronne?",
      translations: { en: "What is your phone number?" }
    },
    {
      id: "sme-8", speaker: "caller", lang: "sme", startMs: 31_700, durationMs: 4800,
      text: "Mu telefonnummir lea 040 555 5112.",
      translations: { fi: "Puhelinnumeroni on 040 555 5112.", en: "My phone number is 040 555 5112." },
      reveals: [{ kind: "callback", value: "+358 40 555 5112", span: "040 555 5112", spanFi: "040 555 5112" }]
    },
    {
      id: "sme-9", speaker: "operator", lang: "fi", startMs: 37_200, durationMs: 5000,
      text: "Pysykää linjalla. Apu on tulossa. Saamen kielen tulkki liittyy pian mukaan.",
      translations: { en: "Stay on the line. Help is coming. A Sámi interpreter will join shortly." }
    }
  ],
  truth: {
    incident: "Fall at home, patient not responding, breathing poorly",
    location: "Utsjoentie 14, Utsjoki",
    patientAge: 82,
    callback: "+358 40 555 5112"
  }
};

export const languageScripts: Record<string, CallScript> = {
  [russianScript.id]: russianScript,
  [arabicScript.id]: arabicScript,
  [swedishScript.id]: swedishScript,
  [samiScript.id]: samiScript
};

/** The core scripts plus the language scripts above. */
export const allScripts: Record<string, CallScript> = { ...coreScripts, ...languageScripts };
