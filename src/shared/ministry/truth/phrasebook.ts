import type { CorpusLang, IncidentClass } from "./types.js";

/**
 * Simple, natural phrasings per language. Templates carry the facts as placeholders and mark the
 * ground-truth span with tags: <s> incident or address, <p> phone number, <a> patient age.
 * These texts are synthetic and have NOT been validated by native speakers.
 */
export interface ContactTemplate {
  text: string;
  /** The speaker talks about themselves, so the age is an adult age. */
  adult?: boolean;
}

export interface Phrasebook {
  openers: readonly string[];
  incidents: Record<IncidentClass, readonly string[]>;
  /** Placeholders: {street} {streetAde} {n} {mun} {munLoc}. */
  addresses: readonly string[];
  /** Placeholders: {phone} {age} {unit}. */
  contacts: readonly ContactTemplate[];
  /** Age unit for languages whose noun depends on the number. */
  ageUnit?: (age: number) => string;
}

const slavicUnit = (age: number, one: string, few: string, many: string): string => {
  const lastTwo = age % 100;
  const last = age % 10;
  if (lastTwo >= 11 && lastTwo <= 14) return many;
  if (last === 1) return one;
  if (last >= 2 && last <= 4) return few;
  return many;
};

export const phrasebooks: Record<CorpusLang, Phrasebook> = {
  fi: {
    openers: ["Hei, tarvitsen apua.", "Auttakaa, olkaa hyvä.", "Apua!", "Päivää, soitan hätätilanteesta."],
    incidents: {
      "chest-pain": [
        "Minulla on kova <s>rintakipu</s> ja käsi puutuu.",
        "Isälläni on voimakas <s>rintakipu</s> ja hän hikoilee.",
        "<s>Rintaani sattuu</s> kovasti ja on vaikea hengittää."
      ],
      unconscious: [
        "Mies on <s>tajuton</s> eikä reagoi mihinkään.",
        "Äitini on <s>tajuton</s> eikä herää.",
        "Nainen makaa lattialla <s>tajuttomana</s>."
      ],
      "not-breathing": [
        "Hän <s>ei hengitä</s>.",
        "Vauva <s>ei hengitä</s> enää.",
        "Mies makaa kalpeana, hän <s>ei hengitä</s>."
      ],
      fire: [
        "Asunnossa on <s>tulipalo</s> ja savu täyttää rappukäytävän.",
        "Talo <s>palaa</s> ja ikkunoista tulee savua.",
        "Keittiössä syttyi <s>tulipalo</s>."
      ],
      "severe-bleeding": [
        "Hän <s>vuotaa pahasti verta</s>.",
        "Haavasta tulee paljon <s>verta</s> eikä se lakkaa.",
        "Hänellä on runsas <s>verenvuoto</s> jalasta."
      ],
      fall: [
        "Mummo <s>kaatui</s> portaissa eikä pääse ylös.",
        "Isä <s>putosi</s> tikkailta ja valittaa selkäkipua.",
        "Poika on <s>pudonnut</s> katolta."
      ],
      "traffic-accident": [
        "Tapahtui <s>liikenneonnettomuus</s>, kaksi autoa törmäsi.",
        "Auto <s>törmäsi</s> puuhun ja kuljettaja on loukkaantunut.",
        "Tässä on tapahtunut <s>kolari</s>."
      ]
    },
    addresses: [
      "Osoite on <s>{street} {n}, {mun}</s>.",
      "Olen osoitteessa <s>{street} {n}, {mun}</s>.",
      "Olen <s>{streetAde} numero {n} {munLoc}</s>."
    ],
    contacts: [
      { text: "Numeroni on <p>{phone}</p>. Potilas on <a>{age}-vuotias</a>." },
      { text: "Puhelinnumeroni on <p>{phone}</p>, ja hän on <a>{age} vuotta vanha</a>." },
      { text: "Soittakaa numeroon <p>{phone}</p>. Hän on <a>{age}-vuotias</a>." },
      { text: "Olen <a>{age}-vuotias</a> ja numeroni on <p>{phone}</p>.", adult: true }
    ]
  },
  sv: {
    openers: ["Hej, jag behöver hjälp.", "Hjälp, snälla!", "Hallå, det är en nödsituation."],
    incidents: {
      "chest-pain": [
        "Jag har svåra <s>bröstsmärtor</s> och det är svårt att andas.",
        "Det gör <s>ont i bröstet</s> och armen domnar.",
        "Min man har kraftiga <s>bröstsmärtor</s> och är kallsvettig."
      ],
      unconscious: [
        "Mannen är <s>medvetslös</s> och svarar inte.",
        "Min mamma är <s>medvetslös</s>.",
        "Kvinnan <s>svarar inte</s> när jag ropar."
      ],
      "not-breathing": [
        "Han <s>andas inte</s>.",
        "Barnet har <s>slutat andas</s>.",
        "Hon ligger på golvet och <s>andas inte</s>."
      ],
      fire: [
        "Det <s>brinner</s> i lägenheten och det kommer mycket rök.",
        "Det är <s>brand</s> i huset.",
        "Det är <s>eldsvåda</s> i källaren."
      ],
      "severe-bleeding": [
        "Han <s>blöder</s> kraftigt från benet.",
        "Hon har en kraftig <s>blödning</s>.",
        "Han kan inte sluta <s>blöda</s> från handen."
      ],
      fall: [
        "Min mormor <s>föll</s> i trappan och kommer inte upp.",
        "Han <s>ramlade</s> från stegen.",
        "Pappa har <s>fallit</s> och slagit i huvudet."
      ],
      "traffic-accident": [
        "Det har hänt en <s>trafikolycka</s>.",
        "Två bilar <s>kolliderade</s> vid korsningen.",
        "Det har blivit en <s>krock</s> på vägen."
      ]
    },
    addresses: [
      "Adressen är <s>{street} {n} i {mun}</s>.",
      "Jag är på <s>{street} {n}, {mun}</s>.",
      "Vi är vid <s>{street} nummer {n} i {mun}</s>."
    ],
    contacts: [
      { text: "Mitt nummer är <p>{phone}</p>. Patienten är <a>{age} år gammal</a>." },
      { text: "Telefonnumret är <p>{phone}</p> och patienten är <a>{age} år</a>." },
      { text: "Jag är <a>{age} år gammal</a> och mitt nummer är <p>{phone}</p>.", adult: true }
    ]
  },
  en: {
    openers: ["Hello, I need help.", "Please help me.", "Hi, it's an emergency."],
    incidents: {
      "chest-pain": [
        "I have severe <s>chest pain</s> and my left arm is numb.",
        "My father has crushing <s>chest pain</s>.",
        "She is sweating and has <s>chest pain</s>."
      ],
      unconscious: [
        "My husband is <s>unconscious</s> and will not wake up.",
        "She is <s>unresponsive</s> on the floor.",
        "He <s>passed out</s> and is not moving."
      ],
      "not-breathing": [
        "He is <s>not breathing</s>.",
        "The baby has <s>stopped breathing</s>.",
        "She <s>isn't breathing</s> and her lips are blue."
      ],
      fire: [
        "There is a <s>fire</s> in the apartment and smoke is everywhere.",
        "The kitchen is on <s>fire</s>.",
        "There is <s>smoke</s> and flames coming from the roof."
      ],
      "severe-bleeding": [
        "He is <s>bleeding</s> badly from his leg.",
        "She has a lot of <s>blood</s> coming from her head.",
        "My son cut his arm and it will not stop <s>bleeding</s>."
      ],
      fall: [
        "My grandmother <s>fell</s> down the stairs.",
        "He has <s>fallen</s> from a ladder.",
        "An old man <s>tripped</s> on the pavement and cannot get up."
      ],
      "traffic-accident": [
        "There has been a car <s>crash</s>, two cars collided.",
        "There is a traffic <s>accident</s> on the main road.",
        "A truck and a bicycle <s>collided</s> at the crossing."
      ]
    },
    addresses: [
      "The address is <s>{street} {n}, {mun}</s>.",
      "I'm at <s>{street} {n} in {mun}</s>.",
      "We are at <s>{street} number {n}, {mun}</s>."
    ],
    contacts: [
      { text: "My number is <p>{phone}</p>. The patient is <a>{age} years old</a>." },
      { text: "You can call me on <p>{phone}</p>. He is <a>{age} years old</a>." },
      { text: "You can call me on <p>{phone}</p>. She is <a>{age} years old</a>." },
      { text: "I am <a>{age} years old</a> and my number is <p>{phone}</p>.", adult: true }
    ]
  },
  ru: {
    openers: ["Здравствуйте, мне нужна помощь.", "Помогите, пожалуйста!", "Алло, это срочно."],
    incidents: {
      "chest-pain": [
        "У меня сильная <s>боль в груди</s>.",
        "У отца сильно <s>болит в груди</s>, ему трудно дышать.",
        "Мне плохо, <s>давит в груди</s> и кружится голова."
      ],
      unconscious: [
        "Мужчина <s>без сознания</s> и не отвечает.",
        "Моя мама <s>потеряла сознание</s>.",
        "Пожилой мужчина <s>без сознания</s> лежит на полу."
      ],
      "not-breathing": [
        "Он <s>не дышит</s>.",
        "Ребёнок <s>не дышит</s>, помогите!",
        "Она <s>перестала дышать</s>."
      ],
      fire: [
        "В квартире <s>пожар</s>, много дыма.",
        "<s>Горит</s> дом на нашей улице.",
        "В подвале <s>пожар</s>."
      ],
      "severe-bleeding": [
        "У него сильное <s>кровотечение</s> из ноги.",
        "Она сильно истекает <s>кровью</s>.",
        "У мальчика идёт <s>кровь</s> и не останавливается."
      ],
      fall: [
        "Пожилая женщина <s>упала</s> с лестницы.",
        "Мой муж <s>упал</s> и не может встать.",
        "Мужчина <s>упал</s> с крыши."
      ],
      "traffic-accident": [
        "Произошла <s>авария</s>, столкнулись две машины.",
        "На дороге <s>ДТП</s>.",
        "Автомобиль <s>столкнулся</s> с автобусом."
      ]
    },
    addresses: [
      "Мы находимся на улице <s>{street}, дом {n}, в {mun}</s>.",
      "Адрес: улица <s>{street}, дом {n}, {mun}</s>.",
      "Я на улице <s>{street}, {n}, в {mun}</s>."
    ],
    contacts: [
      { text: "Мой номер <p>{phone}</p>. Пациенту <a>{age} {unit}</a>." },
      { text: "Номер телефона <p>{phone}</p>. Ему <a>{age} {unit}</a>." },
      { text: "Номер телефона <p>{phone}</p>. Ей <a>{age} {unit}</a>." },
      { text: "Мне <a>{age} {unit}</a>, мой номер <p>{phone}</p>.", adult: true }
    ],
    ageUnit: (age) => slavicUnit(age, "год", "года", "лет")
  },
  uk: {
    openers: ["Добрий день, мені потрібна допомога.", "Допоможіть, будь ласка!", "Алло, це терміново."],
    incidents: {
      "chest-pain": [
        "У мене сильний <s>біль у грудях</s>.",
        "Батькові дуже <s>болить у грудях</s>.",
        "Мені погано, <s>болить в грудях</s> і паморочиться в голові."
      ],
      unconscious: [
        "Чоловік <s>без свідомості</s> і не реагує.",
        "Моя мама <s>втратила свідомість</s>.",
        "Літній чоловік лежить <s>без свідомості</s> на підлозі."
      ],
      "not-breathing": [
        "Він <s>не дихає</s>.",
        "Дитина <s>не дихає</s>, допоможіть!",
        "Вона <s>перестала дихати</s>."
      ],
      fire: [
        "У квартирі <s>пожежа</s>, багато диму.",
        "<s>Горить</s> будинок поруч.",
        "У підвалі <s>пожежа</s>."
      ],
      "severe-bleeding": [
        "У нього сильна <s>кровотеча</s> з ноги.",
        "Вона втрачає багато <s>крові</s>.",
        "У хлопчика тече <s>кров</s> і не зупиняється."
      ],
      fall: [
        "Літня жінка <s>впала</s> зі сходів.",
        "Мій чоловік <s>упав</s> і не може встати.",
        "Чоловік <s>впав</s> з даху."
      ],
      "traffic-accident": [
        "Сталася <s>аварія</s>, зіткнулися дві машини.",
        "На дорозі <s>ДТП</s>.",
        "Автомобіль <s>зіткнувся</s> з автобусом."
      ]
    },
    addresses: [
      "Ми знаходимося на вулиці <s>{street}, будинок {n}, у {mun}</s>.",
      "Адреса: вулиця <s>{street}, будинок {n}, {mun}</s>.",
      "Ми на вулиці <s>{street}, {n}, у {mun}</s>."
    ],
    contacts: [
      { text: "Мій номер <p>{phone}</p>. Пацієнту <a>{age} {unit}</a>." },
      { text: "Номер телефону <p>{phone}</p>. Йому <a>{age} {unit}</a>." },
      { text: "Номер телефону <p>{phone}</p>. Їй <a>{age} {unit}</a>." },
      { text: "Мені <a>{age} {unit}</a>, мій номер <p>{phone}</p>.", adult: true }
    ],
    ageUnit: (age) => slavicUnit(age, "рік", "роки", "років")
  },
  ar: {
    openers: ["مرحبا، أحتاج إلى مساعدة.", "ساعدوني من فضلكم.", "ألو، هذه حالة طارئة."],
    incidents: {
      "chest-pain": [
        "أعاني من ألم شديد في <s>الصدر</s>.",
        "أبي يشعر بألم في <s>الصدر</s> ويتعرق كثيرا.",
        "<s>صدري</s> يؤلمني بشدة."
      ],
      unconscious: [
        "الرجل <s>فاقد الوعي</s> ولا يستجيب.",
        "أمي <s>فاقدة الوعي</s>.",
        "الرجل المسن <s>فاقد الوعي</s> على الأرض."
      ],
      "not-breathing": [
        "الطفل <s>لا يتنفس</s>.",
        "هي <s>لا تتنفس</s>.",
        "الرجل <s>لا يتنفس</s> ووجهه شاحب."
      ],
      fire: [
        "هناك <s>حريق</s> في المبنى.",
        "يوجد <s>حريق</s> في المطبخ ودخان كثيف.",
        "<s>دخان</s> كثيف يخرج من الشقة."
      ],
      "severe-bleeding": [
        "هناك <s>نزيف</s> شديد من الساق.",
        "زوجي <s>ينزف</s> بشدة.",
        "الطفل جرح يده وهي <s>تنزف</s>."
      ],
      fall: [
        "<s>سقطت</s> جدتي على الدرج ولا تستطيع الوقوف.",
        "<s>سقط</s> الرجل من السلم.",
        "<s>سقطت</s> المرأة في الشارع."
      ],
      "traffic-accident": [
        "وقع <s>حادث</s> سير أمام المبنى.",
        "<s>اصطدمت</s> سيارتان قرب الجسر.",
        "هناك <s>حادث</s> مروري على الطريق."
      ]
    },
    addresses: [
      "العنوان شارع <s>{street} رقم {n} في {mun}</s>.",
      "أنا في شارع <s>{street} رقم {n}، {mun}</s>.",
      "نحن في شارع <s>{street} رقم {n} في {mun}</s>."
    ],
    contacts: [
      { text: "رقمي <p>{phone}</p>. عمر المريض <a>{age} {unit}</a>." },
      { text: "رقم الهاتف <p>{phone}</p>. عمره <a>{age} {unit}</a>." },
      { text: "رقم الهاتف <p>{phone}</p>. عمرها <a>{age} {unit}</a>." },
      { text: "عمري <a>{age} {unit}</a> ورقم هاتفي <p>{phone}</p>.", adult: true }
    ],
    ageUnit: (age) => (age <= 10 ? "سنوات" : "سنة")
  }
};

export interface FilledTemplate {
  text: string;
  /** Text of each tagged span, keyed by tag. */
  spans: Partial<Record<"s" | "p" | "a", string>>;
}

/** Substitute {placeholders} and lift the <s>/<p>/<a> tags out of the text. */
export const fillTemplate = (template: string, values: Record<string, string>): FilledTemplate => {
  const substituted = template.replace(/\{(\w+)\}/g, (_match, key: string) => {
    const value = values[key];
    if (value === undefined) throw new RangeError(`Template placeholder {${key}} has no value`);
    return value;
  });
  const spans: FilledTemplate["spans"] = {};
  const text = substituted.replace(/<([spa])>(.*?)<\/\1>/g, (_match, tag: "s" | "p" | "a", inner: string) => {
    spans[tag] = inner;
    return inner;
  });
  return { text, spans };
};
