/**
 * Word lists of the non-urgent agent. They are plain data so that a language officer can read, audit and extend them.
 *
 * Pattern syntax (matching happens after case, diacritic and apostrophe folding, so "Hätä" matches "hata"):
 *   "word"    the whole word
 *   "stem*"   any word that starts with the stem (inflection: "apteek*" = apteekki, apteekin, apteekista)
 *   "*stem"   any word that ends with the stem (Finnish and Swedish compounds: "*kipu" = vatsakipu)
 *   "*stem*"  any word that contains the stem
 *   "a b"     consecutive words, each with its own wildcard
 *
 * The lists cover Finnish, Swedish, English, Russian and Ukrainian. Every other language has no list at all, so a
 * contact in it is never understood and always goes to a human.
 *
 * Authoring principle: the emergency lists are broad on purpose. A word that also occurs in an everyday sentence
 * ("fire" in "fire insurance", "blood" in "blood donation") sends a harmless contact to a human, which costs
 * operator time but cannot hurt anyone. The cue lists for the non-urgent classes are the opposite: narrow, because a
 * wrong cue is how an emergency would be contained. All data is synthetic and has NOT been validated by native speakers.
 */

export type LexLang = "fi" | "sv" | "en" | "ru" | "uk";

export const lexLanguages: readonly LexLang[] = ["fi", "sv", "en", "ru", "uk"];

export const lexLanguageNames: Record<LexLang, string> = {
  fi: "Finnish",
  sv: "Swedish",
  en: "English",
  ru: "Russian",
  uk: "Ukrainian"
};

export type Words = Partial<Record<LexLang, readonly string[]>>;

export interface Group {
  id: string;
  /** English label shown next to a match. */
  label: string;
  words: Words;
}

export interface CueGroup extends Group {
  /** Evidence points: 3 strong, 2 moderate, 1.5 weak. */
  weight: number;
  /** A modifier that only adds its points to a class that already has evidence of its own. */
  booster?: boolean;
}

/**
 * Emergency indicators. ANY match, anywhere in the contact, overrides every other signal and sends the contact to a
 * human. Negation is deliberately not interpreted: "no fire" still escalates, because misreading a negation is how an
 * emergency gets contained. Typos are tolerated by edit-distance-1 matching on these lists only.
 */
export const emergencyGroups: readonly Group[] = [
  {
    id: "breathing",
    label: "breathing trouble or not breathing",
    words: {
      fi: ["hengit*", "hengäst*", "hengenahd*", "hengenvaar*", "henkeä", "henkeni", "hengen", "ei saa ilmaa", "tukehtu*", "tukehdu*", "kuristu*"],
      sv: ["andas*", "andning*", "andnöd*", "andetag*", "andan", "inte luft", "kväv*", "strypt*"],
      en: ["breath*", "choking", "choke*", "chokes", "suffocat*", "gasping", "wheez*", "strangl*", "asphyxi*"],
      ru: ["дыш*", "дыха*", "задыха*", "удуш*", "подавил*", "поперхн*"],
      uk: ["диха*", "задиха*", "задуш*", "подавив*"]
    }
  },
  {
    id: "unconscious",
    label: "unconscious, collapsed or fitting",
    words: {
      fi: [
        "tajut*", "tajun*", "pyörty*", "pyörry*", "lyyhist*", "romaht*", "luhistu*", "kaatu*", "kollaps*",
        "ei reagoi", "ei herää", "eikä herää", "eikä reagoi", "ei hereille", "ei saa herätettyä", "kouristel*", "kouristu*", "kouristus*",
        "sammui", "sammunut", "elottomana", "eloton*", "halvaant*", "halvaus*"
      ],
      sv: [
        "medvetslös*", "svimm*", "kollaps*", "föll", "ramlade", "ramlat", "trillade", "trillat", "fallit", "faller",
        "svarar inte", "vaknar inte", "vaknade inte", "krampa*", "kramper", "förlamn*", "livlös*"
      ],
      en: [
        "unconscious*", "unresponsive", "collaps*", "passed out", "pass out", "passing out", "faint*", "blacked out",
        "black out", "seizure*", "convuls*", "won't wake", "not waking", "can't wake", "cannot wake", "not responding",
        "doesn't respond", "isn't responding", "fell", "fallen", "falls", "lifeless", "limp", "paralys*", "paralyz*"
      ],
      ru: [
        "сознани*", "обморок*", "обмороч*", "упал*", "свалил*", "судорог*", "не реагирует", "не просыпается",
        "не приходит в себя", "не двигается", "безжизнен*", "парализ*"
      ],
      uk: [
        "свідомост*", "непритомн*", "знепритомн*", "зомлі*", "впав*", "впал*", "упав*", "упал*", "судом*",
        "не реагує", "не прокидається", "не приходить до тями", "не рухається", "безживн*", "паралізова*"
      ]
    }
  },
  {
    id: "bleeding",
    label: "heavy bleeding or a wound",
    words: {
      fi: [
        "verta", "veri", "verinen", "verisen", "verellä", "verenvuoto*", "vuotaa", "vuotaen", "vuotava", "vuotavat",
        "haava*", "haavoit*", "puukot*", "puukko*", "veitsi*", "veitsellä", "pistohaava*", "murtuma*", "murtunut",
        "palovamma*", "viilto*", "viilt*"
      ],
      sv: [
        "blöd*", "blod", "blodig*", "blodet", "sår", "såret", "såren", "sårad*", "knivhugg*", "knivskuren", "kniv*",
        "benbrott*", "brutit", "bruten", "brännskad*"
      ],
      en: [
        "bleed*", "blood*", "bloody", "wound*", "stab", "stabs", "stabbed", "stabbing", "knife*", "knives",
        "bullet*", "broken bone*", "fractur*", "severe burn*"
      ],
      ru: [
        "кровь", "крови", "кровью", "кровотеч*", "кровоточ*", "кровав*", "рана", "рану", "раны", "ножев*",
        "пырнул*", "пуля", "пули", "перелом*", "ожог*"
      ],
      uk: [
        "кров", "крові", "кров'ю", "кровотеч*", "кровоточ*", "рана", "рану", "рани", "ножов*", "куля", "кулі",
        "перелом*", "опік*"
      ]
    }
  },
  {
    id: "fire",
    label: "fire, smoke, explosion or gas",
    words: {
      fi: [
        "tulipalo*", "palaa", "palamassa", "palanut", "paloi", "palossa", "palo", "liekk*", "liekit", "savu*",
        "räjähd*", "räjäht*", "kaasuvuo*", "kaasun haju", "kaasu*", "häkä", "häkää", "häkämyrkytys*",
        "sähköisku*", "oikosulku*", "sytty*", "palokunta*", "pelastuslaitos*", "paloauto*"
      ],
      sv: [
        "brand*", "brinn*", "eld", "elden", "eldar", "eldsvåda*", "lågor", "rök", "röken", "rökutveckl*",
        "explo*", "gasläck*", "gaslukt*", "kolmonoxid*", "kortslutning*", "räddningsverk*", "räddningstjänst*",
        "brandkår*"
      ],
      en: [
        "fire", "fires", "firefighter*", "fire brigade", "fire department", "fire service", "smoke", "smoky",
        "flame*", "burning", "on fire", "burnt", "explos*", "explod*", "gas leak*", "smell of gas", "smells of gas",
        "carbon monoxide", "short circuit*", "electric shock", "electrocut*", "gas smell", "gas leaking", "leaking gas"
      ],
      ru: [
        "пожар", "пожара", "пожаре", "пожару", "пожаром", "пожары", "пожаров", "пожарн*", "пожарк*",
        "горит", "горят", "горел*", "огонь", "огня", "дым*", "задымлен*", "взрыв*", "взорв*",
        "утечк* газа", "запах газа", "газ", "газа", "газу", "газом", "угарн*", "замыкани*", "пламя", "пламен*"
      ],
      uk: [
        "пожеж*", "горить", "горять", "горів", "горіло", "вогонь", "вогню", "дим", "диму", "димить", "задимлен*",
        "вибух*", "вибухн*", "витік газу", "запах газу", "газ", "газу", "газом", "чадн*", "замиканн*", "полум'я"
      ]
    }
  },
  {
    id: "violence",
    label: "violence, a weapon or a crime in progress",
    words: {
      fi: [
        "hyökkä*", "hyökät*", "pahoinpite*", "pahoinpidel*", "väkivalta*", "väkivalt*", "uhka*", "uhkaili*", "ase",
        "pyssy*", "pistooli*", "haulikko*", "kivääri*", "pommi*", "pommin", "ruumis", "ruumiin",
        "aseen", "aseella", "aseesta", "aseita", "aseistet*", "aseellinen", "ampu*", "ammu*", "murtaut*",
        "murtovarka*", "ryöst*", "ryöv*", "sieppa*", "panttivanki*", "kiristä*", "raiskau*", "raiskat*", "hakkaa*",
        "hakkas*", "tappel*", "tappaa", "tappaisi", "tappoi", "tappamaan", "tapettu", "tapetaan", "tappo*",
        "murha*", "murhaa*", "uhri*", "huutaa", "huutavat", "huuto", "huutoja", "kirkuu", "vainoa*", "ahdistel*",
        "vaarassa", "vaarall*"
      ],
      sv: [
        "attack*", "överfall*", "överföll*", "misshandl*", "våld", "våldet", "våldsam*", "våldtä*", "våldsbrott*", "hotet", "hotar", "hotade", "hotad",
        "hotas", "hotfull*", "pistol*", "gevär*", "bomb*", "lik", "liket", "vapen", "skott", "sköt", "sköts", "skjuten", "skjuts", "skottlossning*",
        "rån", "rånet", "rånare", "rånaren", "rånad", "rånat", "rånades", "inbrott*", "kidnapp*", "gisslan", "mord*", "mördar*", "dödar*",
        "döda", "död*", "dör", "döende", "skrik*", "förföljer", "förföljs", "slagsmål*", "slåss", "livsfara*", "farlig*"
      ],
      en: [
        "attack*", "assault*", "gun", "guns", "gunman", "rifle*", "pistol*", "firearm*", "shotgun*", "bomb*", "corpse*", "weapon*",
        "shot", "shoot*", "gunshot*", "threat*",
        "threaten*", "violen*", "violent", "beaten", "beating", "hitting me", "hit me", "punch*", "robbed",
        "robbery", "robber*", "burglar*", "break-in", "breaking in", "broke in", "intruder*", "kidnap*",
        "hostage*", "raped", "rapes", "rapist", "murder*", "kill*", "dead", "dying", "died", "dies", "death",
        "deaths", "victim*", "danger*", "dangerous", "in danger", "life-threatening", "scream*", "stalk*",
        "following me", "chasing me", "drunk driver", "fighting", "fight", "brawl*"
      ],
      ru: [
        "нападен*", "напал*", "избива*", "избил*", "драка", "драку", "драке", "дерутся", "дрались", "бьет*", "бьют",
        "бил", "бить", "угрож*", "угроз*", "нож", "ножом", "ножа", "ножи", "ножей", "пистолет*", "оружи*",
        "ограбл*", "грабит*", "грабеж*", "взлом*", "вор", "воры", "насили*", "изнасилов*", "похит*", "заложник*",
        "убийств*", "убь*", "убий*", "убит*", "убива*", "умира*", "умер*", "мертв*", "кричит", "кричат", "крик*",
        "опасн*", "преследу*", "бомб*", "труп*"
      ],
      uk: [
        "напад*", "напав*", "б'є", "б'ють", "бий*", "бійк*", "побит*", "побив*", "загроз*", "погрож*", "ніж",
        "ножем", "пістолет*", "зброя", "зброю", "зброї", "зброєю", "пограбув*", "грабу*", "грабіж*", "злом*",
        "насильств*", "зґвалтув*", "викрад*", "заручник*", "вбивств*", "вбив*", "вбит*", "вбий*", "помира*",
        "помер*", "мертв*", "кричить", "кричать", "крик*", "небезпек*", "переслідує*", "бомб*", "труп*"
      ]
    }
  },
  {
    id: "heart",
    label: "heart, chest, stroke or severe pain",
    words: {
      fi: [
        "rinta*", "sydänkohta*", "sydänpysähdys*", "aivohalvau*", "aivoverenvuo*", "sammalta*", "kovia kipuja",
        "kova kipu", "sietämät*", "kuol*", "elvyt*", "defibrill*"
      ],
      sv: [
        "bröstsmärt*", "bröst*", "hjärtattack*", "hjärtstopp*", "hjärtinfarkt*", "stroke", "slaganfall*", "sluddr*",
        "svår smärta", "svåra smärtor", "outhärdlig*", "hlr", "hjärt-lungräddning*", "defibrillator*"
      ],
      en: [
        "chest*", "heart attack*", "cardiac*", "stroke*", "slurred", "slurring", "drooping", "severe pain",
        "unbearable", "agony", "cpr", "defibrillator*", "resuscitat*"
      ],
      ru: ["груд*", "инфаркт*", "инсульт*", "паралич*", "невнятн*", "невыносим*", "реанимац*", "дефибриллятор*"],
      uk: ["груд*", "інфаркт*", "інсульт*", "параліч*", "нестерпн*", "реанімац*", "дефібрилятор*"]
    }
  },
  {
    id: "ambulance",
    label: "an ambulance or paramedics",
    words: {
      fi: ["ambulanss*", "ensihoit*"],
      sv: ["ambulans*"],
      en: ["ambulance*", "paramedic*"],
      ru: ["скор* помощ*", "скорую", "скорая"],
      uk: ["швидк* допомог*", "швидку", "швидка"]
    }
  },
  {
    id: "self-harm",
    label: "suicide, self-harm, overdose or poison",
    words: {
      fi: [
        "itsemurh*", "itsetuho*", "tappaa itsensä", "tappaisin itseni", "tapan itseni", "en halua elää",
        "haluan kuolla", "viiltel*", "yliannos*", "myrkyt*", "myrkky*", "nielaisi*", "hukuttautu*"
      ],
      sv: [
        "självmord*", "självskad*", "ta livet av", "vill inte leva", "vill dö", "skär mig", "överdos*", "förgift*"
      ],
      en: [
        "suicid*", "kill myself", "self-harm*", "self harm*", "harm myself", "end my life", "want to die",
        "wants to die", "overdos*", "poison*", "swallowed", "cutting myself"
      ],
      ru: [
        "самоубий*", "покончить с собой", "хочу умереть", "не хочу жить", "передозиров*", "отравл*", "отрав*",
        "режу себя"
      ],
      uk: [
        "самогубств*", "накласти на себе руки", "хочу померти", "не хочу жити", "передозуван*", "отруєн*",
        "отруїв*", "ріжу себе"
      ]
    }
  },
  {
    id: "rescue",
    label: "drowning, trapped or needs rescue",
    words: {
      fi: [
        "hukku*", "jäihin", "jäiden läpi", "jään läpi", "avannossa", "pelastakaa", "pelasta*", "pelastus*",
        "loukussa", "jumissa", "ei pääse ulos", "putosi veteen"
      ],
      sv: ["drunkn*", "genom isen", "rädda*", "instängd*", "kan inte ta sig ut"],
      en: ["drown*", "through the ice", "fell in the water", "rescue*", "trapped", "can't get out", "cannot get out"],
      ru: ["тону*", "тонет", "тонут", "утону*", "утопа*", "под лед*", "спасит*", "спасите", "спасти", "заперт*", "застрял*"],
      uk: ["тоне", "тону*", "потоп*", "втопа*", "під лід*", "рятуйте", "врятуй*", "рятув*", "застряг*"]
    }
  },
  {
    id: "accident",
    label: "accident or crash",
    words: {
      fi: ["onnettomuu*", "kolari*", "kolaroi*", "törmä*", "ulos tieltä", "auton alle", "yliajo*", "yliajet*", "putos*", "putoa*", "pudon*"],
      sv: ["olycka*", "olyckor", "krasch*", "kollision*", "kolliderade", "krock*", "påkörd*", "påkörning*"],
      en: ["accident", "accidents", "crash*", "collision*", "collid*", "hit by", "run over", "ran over", "knocked down", "overturned", "rolled over"],
      ru: ["авари*", "дтп", "столкнов*", "столкнул*", "сбил*", "переехал*", "перевернул*"],
      uk: ["аварі*", "дтп", "зіткн*", "збив*", "переїхав*", "перекинул*"]
    }
  },
  {
    id: "allergy",
    label: "severe allergic reaction",
    words: {
      fi: ["anafylak*", "allerginen sokki", "allergiakohtau*"],
      sv: ["anafylax*", "allergichock*", "allergisk chock"],
      en: ["anaphyla*", "allergic reaction", "allergic shock", "epipen"],
      ru: ["анафилакс*", "аллергическ* шок*"],
      uk: ["анафілакс*", "алергічн* шок*"]
    }
  },
  {
    id: "childbirth",
    label: "childbirth",
    words: {
      fi: ["synnytys*", "synnyttä*", "supistukset*", "vauva tulossa"],
      sv: ["förlossning*", "värkar*", "föda barn", "vattnet har gått"],
      en: ["giving birth", "gave birth", "in labour", "in labor", "contractions", "water broke", "waters broke"],
      ru: ["роды", "родов*", "рожает", "схватк*", "отошли воды"],
      uk: ["пологи", "пологів", "народжує", "сутичк*", "відійшли води"]
    }
  }
];

/**
 * Concern markers: something that makes a contact worth a human even without a hard emergency word. A symptom, a
 * person who is described, a cry for help, urgency. They block containment and send the contact to a human.
 */
export const concernGroups: readonly Group[] = [
  {
    id: "symptom",
    label: "symptom, injury or fear",
    words: {
      fi: [
        "kipu*", "*kipu", "*kipua", "*kipuja", "*kipuun", "*kivut", "*kivun", "kipeä*", "kipe*", "kivu*", "kivut",
        "sattuu", "sattui", "sattunut", "satuttanut", "satuttaa", "satutin",
        "särky*", "*särky", "*särkyä", "särke*", "kuume*", "*kuume", "*kuumetta", "yski*", "huima*",
        "pahoinvoin*", "oksent*", "oksenn*", "ripuli*", "ihottuma*", "turvonn*", "turpoa*", "turvot*", "sairas*",
        "sairaan", "sairaat", "sairasta", "sairau*", "flunssa*", "nuha*", "loukkaan*", "loukkaantu*",
        "vamma*", "*vamma", "*vammat", "*vamman", "vammau*", "leikkasin", "purru*", "allergi*", "heikko*", "kalpea*", "vapis*", "tärise*",
        "verenpaine*", "diabet*", "astma*", "migreeni*", "masenn*", "ahdistu*", "ahdistus*", "paniikki*", "pelkää*",
        "pelkään", "pelottaa", "pelottav*", "peloissa*"
      ],
      sv: [
        "smärta", "smärtan", "smärtor", "smärtorna", "smärtsam", "smärtsamt", "värk", "värken", "värkar", "*värk", "ont", "feber*", "hosta*", "yrsel*", "illamående", "kräk*", "utslag*", "svullen*", "sjuk",
        "sjuka", "sjukt", "sjukdom*", "sjuknar", "skadad*", "skada*", "skadade", "allerg*", "svag*", "blek*", "darr*",
        "diabet*", "astma*", "migrän*", "orolig*", "skrämd*", "livrädd", "rädd"
      ],
      en: [
        "pain", "pains", "painful", "painfully", "ache*", "aching", "hurt*", "sore", "fever*", "cough*", "dizz*", "nause*", "vomit*",
        "sick*", "illness*", "rash", "rashes", "swollen", "swelling", "injur*", "bruis*", "bite*", "bitten", "allerg*",
        "weak", "pale", "shak*", "trembl*", "numb", "numbness", "headache*", "stomach*", "toothache*", "sprain*", "cut", "cuts",
        "burn", "burns", "diabet*", "asthma*", "migraine*", "anxiety", "panic*", "depress*", "scared", "afraid",
        "frightened", "terrified"
      ],
      ru: [
        "боль", "боли", "болью", "болит", "болят", "больно", "болезн*", "больной", "больная", "больные", "больного",
        "температур*", "кашел*", "кашля", "головокруж*", "тошнот*", "рвот*", "рвет", "сыпь", "отек*", "аллерг*",
        "слаб*", "бледн*", "травм*", "ранен*", "порез*", "укус*", "боюсь", "страшно", "испуган*", "пугает", "паник*",
        "депресс*"
      ],
      uk: [
        "біль", "болю", "болі", "болить", "болять", "хвор*", "температур*", "кашл*", "запаморочен*", "нудот*",
        "блюва*", "висип*", "набряк*", "алерг*", "слабк*", "блід*", "травм*", "поранен*", "поріз*", "укус*",
        "боюся", "страшно", "наляканий", "налякана", "лякає", "паніка*", "депрес*"
      ]
    }
  },
  {
    id: "distress",
    label: "a call for help",
    words: {
      fi: ["apua", "auttakaa", "auta", "avuton*", "itke*", "itku*"],
      sv: ["hjälp", "gråt*", "gråter"],
      en: ["help", "cry", "cries", "cried", "crying", "sobbing"],
      ru: ["помогите", "помощь", "на помощь", "плач*", "плачет", "рыдает"],
      uk: ["допоможіть", "допомога", "допомогу", "на допомогу", "плач*", "плаче"]
    }
  },
  {
    id: "person",
    label: "another person is mentioned",
    words: {
      fi: [
        "lapsi*", "lapse*", "lapset", "lasta", "lasten", "vauva*", "pikkuinen", "taapero*", "tyttö*", "tytön", "tytär*",
        "poika*", "pojan", "pojat", "äiti*", "äidi*", "isä", "isän", "isää", "isälle", "isäni", "isäsi", "isänsä", "isältä", "isästä", "isät",
        "vanhem*", "mummo*", "mummu*", "ukki*", "vaari*",
        "isoäiti*", "isoisä*", "mies*", "miehe*", "nainen", "naise*", "naist*", "vaimo*", "puoliso*", "aviomies",
        "ystävä*", "kaveri*", "naapuri*", "vanhus*", "ihminen", "ihmis*", "henkilö", "henkilön", "henkilöä", "henkilöt",
        "henkilöiden", "joku", "jonkun", "potilas*",
        "hän", "hänen", "häntä", "hänelle", "hänellä", "hänet", "he", "heidän", "sisko*", "veli*", "veljeni", "sisar*",
        "serkku*", "setä", "täti", "tätini", "appi*", "anoppi*", "vieras", "vieraita", "tuntematon", "tuntemattomat",
        "kuljettaja*", "jalankulkija*", "pyöräilijä*", "matkustaja*"
      ],
      sv: [
        "han", "hon", "honom", "henne", "hans", "hennes", "någon", "nån", "mannen", "kvinna*", "barn*", "bebis*",
        "baby", "flicka*", "pojke*", "dotter*", "dottern", "son", "sonen", "pappa*", "mamma*", "mor",
        "föräldr*", "morfar", "farfar", "mormor", "farmor", "maken", "fru", "frun", "sambo", "vän", "vänner", "vännen",
        "väninna", "väninnan", "kompis*",
        "granne*", "gubbe*", "tant", "person", "personen", "personer", "människ*", "patient*", "syster*", "bror", "brorsa",
        "främling*", "okänd*", "okända", "förare*", "fotgängare*", "cyklist*", "passagerare*"
      ],
      en: [
        "he", "she", "him", "her", "his", "hers", "someone", "somebody", "person", "people", "man", "woman", "guy",
        "lady", "child*", "kid", "kids", "baby", "toddler", "infant", "father", "mother", "dad", "mum", "mom",
        "parents", "friend*", "neighbo*", "husband", "wife", "partner", "son", "daughter", "grandma", "grandpa",
        "grandmother", "grandfather", "grandparent*", "boyfriend", "girlfriend", "patient*", "elderly", "brother",
        "sister", "boy", "girl", "teenager", "uncle", "aunt", "cousin", "stranger*", "driver", "pedestrian*", "cyclist*",
        "passenger*", "motorist*"
      ],
      ru: [
        "он", "она", "его", "ее", "ему", "ей", "им", "они", "кто-то", "человек", "мужчин*", "женщин*", "ребен*", "дети",
        "детей", "детям", "малыш*", "отец", "отца", "мать", "мама", "мамы", "папа", "папы", "родител*", "друг", "друга",
        "подруг*", "сосед*", "муж", "мужа", "жена", "жены", "сын", "сына", "дочь", "дочка", "дочери", "бабушк*",
        "дедушк*", "пациент*", "старик*", "старушк*", "брат", "сестр*", "парень", "девушк*", "незнаком*", "посторонн*",
        "водитель", "водителя", "водителю", "водителем", "пешеход*", "велосипедист*", "пассажир*"
      ],
      uk: [
        "він", "вона", "його", "її", "йому", "їй", "вони", "хтось", "людина", "чоловік*", "жінк*", "дитин*", "діти",
        "дітей", "малюк*", "батько", "батька", "мати", "мама", "мами", "тато", "тата", "батьк*", "друг", "друга",
        "подруг*", "сусід*", "дружин*", "син", "сина", "дочка", "доньк*", "бабус*", "дідус*", "пацієнт*", "старий",
        "брат", "сестр*", "хлопець", "дівчин*", "незнайом*", "сторонн*", "водій", "водія", "пішохід*", "велосипедист*", "пасажир*"
      ]
    }
  },
  {
    id: "missing",
    label: "someone is missing or cannot be found",
    words: {
      fi: [
        "kadonn*", "kateis*", "hukassa", "kadotti", "kadotin", "karkas*", "ei löydy", "etsi*", "etsim*", "poissa",
        "eksyi", "eksyksiss*", "eksynyt"
      ],
      sv: ["försvunn*", "borta", "saknas", "saknar", "letar", "hittar inte", "vilse", "rymt", "rymde", "försvann"],
      en: [
        "missing", "lost", "gone", "can't find", "cannot find", "disappeared", "wandered", "run away", "ran away",
        "looking for", "search*", "vanished"
      ],
      ru: ["пропал*", "потерял*", "не могу найти", "ищу", "ищем", "убежал*", "сбежал*", "пропажа", "исчез*", "заблудил*"],
      uk: ["зник*", "пропав*", "загубив*", "загубила*", "не можу знайти", "шукаю", "шукаємо", "втік*", "зникл*", "заблукав*"]
    }
  }
];

/** Concern words that a negation can cancel, because people reassure each other with them ("not urgent"). */
export const negatableConcernGroups: readonly Group[] = [
  {
    id: "urgency",
    label: "urgency",
    words: {
      fi: ["kiireelli*", "kiire", "kiireesti", "heti", "välittömästi", "akuutti*", "akuutisti"],
      sv: ["brådskande", "snabbt", "genast", "omedelbart", "akut*", "brådska"],
      en: ["urgent*", "urgently", "immediately", "asap", "hurry", "quickly", "right now", "straight away", "at once"],
      ru: ["срочно", "срочн*", "немедленно", "быстро", "скорее"],
      uk: ["терміново", "терміно*", "негайно", "швидко", "скоріше"]
    }
  },
  {
    id: "in-progress",
    label: "it is happening now",
    words: {
      fi: ["parhaillaan", "juuri nyt", "tapahtuu", "tapahtumassa", "käynnissä", "meneillään", "juuri äsken", "äsken"],
      sv: ["pågår", "just nu", "händer", "precis nu", "nyss"],
      en: ["happening", "in progress", "ongoing", "just now", "just happened", "currently"],
      ru: ["происходит", "прямо сейчас", "только что"],
      uk: ["відбувається", "прямо зараз", "щойно"]
    }
  },
  {
    id: "emergency-claim",
    label: "the caller says it is an emergency",
    words: {
      fi: ["hätä", "hätää", "hädässä", "hätätilanne*", "hätätapaus*"],
      sv: ["nöd", "nödsituation*", "nödläge*"],
      en: ["emergency"],
      ru: ["чрезвычайн*", "чп", "экстренн*"],
      uk: ["надзвичайн*", "екстрен*"]
    }
  }
];

/** Words that cancel a negatable concern word when they stand up to three words before it. Per language of the concern word. */
export const negators: Record<LexLang, readonly string[]> = {
  fi: ["ei", "eikä", "ettei", "ilman"],
  sv: ["inte", "ingen", "inget", "ej", "utan"],
  en: ["no", "not", "non", "isn't", "aren't", "wasn't", "don't", "doesn't", "never", "nothing", "without", "hardly"],
  ru: ["не", "нет", "без", "ничего"],
  uk: ["не", "ні", "немає", "без", "нічого"]
};

/** "emergency number", "emergency services": the word is a name here, not a claim. These words right after it cancel the claim. */
export const claimCompoundFollowers: readonly string[] = [
  "number", "numbers", "line", "services", "service", "call", "calls", "centre", "center", "room", "button", "app",
  "nummer", "numero", "numeroon", "numeroa", "numerosta", "puhelu", "puhelun", "keskus", "palvelu", "tjänst", "central"
];

/** Words of the confirm-question that a caller naturally echoes in a "no" ("nobody is in danger or hurt"). They are ignored in answers. */
export const echoStems: readonly string[] = [
  "danger", "hurt", "injur", "vaarassa", "vaara", "loukkaantun", "loukkaantui", "loukkaan", "fara", "skadad", "skada",
  "опасн", "ранен", "поранен", "небезпек", "небезпец", "опасност"
];

/** Phrases for a person who is missing: a person word near a missing word, in either order. */
export const missingWindowWords = 8;

/** Idioms that contain an emergency word without meaning one. "by accident" is "accidentally": its words are not scanned. */
export const protectedIdioms: readonly string[] = ["by accident"];

/**
 * Words of an administrative question (opening hours, phone number, contact details). They add one evidence point to
 * the leading class, but only when that class already has moderate evidence of its own.
 */
export const adminWords: Words = {
  fi: ["aukiolo*", "aukioloaika*", "aukioloajat", "puhelinnumero*", "yhteystiedot", "yhteystietoja", "osoite*"],
  sv: ["öppettider", "telefonnummer", "kontaktuppgifter", "adress*"],
  en: ["opening hours", "opening times", "phone number", "contact details", "contact information", "address"],
  ru: ["часы работы", "режим работы", "номер телефона", "контакт*"],
  uk: ["години роботи", "режим роботи", "номер телефону", "контакт*"]
};

/** Hold the long, regular lists of everyday words as space-separated strings. */
const list = (words: string): readonly string[] => words.split(/\s+/).filter(Boolean);

/**
 * Everyday words per language. They count as "understood" when the coverage gate decides how much of a contact the
 * AI actually recognised, and they vote for the language of the contact. Names and numbers count as understood too.
 */
export const functionWords: Record<LexLang, readonly string[]> = {
  fi: list(`ja tai mutta että kun jos koska vaikka niin myös vain ei ole olen olet on oli olla ovat olisi voi voin voinko
    voisin voisinko voisitko voisitteko saa saanko saisinko pitää pitäisi haluan haluaisin tarvitsen tarvitsisin kysyn
    kysyisin kysymys kysymyksen minä minun minulla minulle minut mä mun mulla me meidän meillä meille sinä sinun sinulla
    te teidän hei moi terve päivää kiitos anteeksi pyydän hyvä missä mikä mitä milloin miten kuinka paljon monta mihin
    mistä kenelle kuka tämä tuo se ne nämä siellä täällä tässä tuolla nyt sitten vielä jo aina koskaan ehkä kanssa ilman
    ennen jälkeen kautta varten vastaan eli no kyllä joo juuri ihan todella oikein tästä siitä asia asiasta asiassa yksi
    kaksi numero numeron puhelinnumero puhelinnumeron tieto tietoa tietoja tiedot tiedän tiedätkö auki kiinni kello klo
    päivä päivän viikko vuoden tänään huomenna eilen aamulla illalla yöllä lähin lähellä lähimmän kauppa keskusta osoite
    osoitteen yhteystiedot löytää löydän saada ottaa yhteyttä soittaa soitan soitin puhelu puhelin soitto numeroon
    numerosta tänne sinne tehdä teen tein ilmoittaa ilmoitus ilmoituksen ilmoitan ilmoitin voitte kertoa kertoisitteko
    neuvoa neuvoisitteko auttaa auttaisitteko auttaisit tiedättekö onko ovatko vai sekä sen sitä tätä sillä siis kyse
    koskee koskeva liittyen mukaan kohta kohdalla pieni pientä iso suuri uusi vanha toinen toisen kaikki jotain jostain
    jotakin mitään kukaan ketään aika ajan hetki hetken kerran kerta vähän enemmän vähemmän nopeasti kauan vaan
    lisäksi tiedustelu tiedustella aukioloaika aukioloajat aukioloajoista aukioloajoista sattumalta kuuluu kuulua
    kenelle kenen mikään sieltä täältä tänä viime viikolla kuussa päivää iltaa huomenta hyvää yötä
    kysy* kerro* kerto* neuvo* auta* autta* halua* tarvit* voi* saa* pitä* tiedä* tieto* yhteys* yhteyt* löyt* ilmoit*
    valit* maksa* maksoi* maksu* varat* varaa* uusi* uusin* uud* hae* haet* tulee tulla tulin tuli menn* mene* meni*
    käy* käyt* näh* katso* lähett* lähetä* lue* tarkist* tarkast* sovi* sopi* siirt* vaihd* vaiht* peru* peruut* poist*
    lisät* lisää soit* soitt* puhelin* puhelu* numero* osoit* aukiolo* päivä* viikko* viikon kuukau* vuo* aamu* ilta*
    yö* kello* tänä* huomen* viime* ensi* lähi* lähel* keskust* kauppa* katu* kadu* talo* koti* asun* työ* koulu* bussi*
    juna* auto* pyörä* pyörän lompakko* avaim* avain* kännyk* laukku* takki* kortti* hakemus* lomake* sähköposti*
    netti* verkko* sivu* sovellus* kokous* huone* tila* ajan aikaa uusia uusit* miksi minne montako paljonko voiko
    onko eikö saako pääse* pääst* tehd* teke* tehn* oma* omaa omat omassa takaisin vastaa* vastaus* vastat* palvelu*
    toimi* virasto* viranomai* asiakas* henkilökunta kuntalais* sisään ulos ylös alas ohi vieressä kauas perillä
    kotiin kotoa toimist* vuokra* kuljet* matka* tilaa* tilau* lasku* laskun puhelim* terveyskeskuks* rikosilmoituks*
    hälytin* hälytys* hälyty* asukas* ovi* ikkuna* liike* kamera* kissa* koira* lemmikki* anturi* sensori* akku* paristo*
    vika* vian laite* nappi* nappia painik* painoin painoi painet* painui painett* vahingossa huolto* huollos* korjaamo*
    testi* testa* kaikki kunnossa hyvin keittiö* olohuone* makuuhuone* autos* väärä* virheelli* turha* laukesi lauk*
    pudotin pudota* lopussa taskuss* taskuun`),
  sv: list(`och eller men att som när om för så också bara inte är var vara har hade kan kunde skulle ska vill behöver
    jag mig min mitt mina vi oss vår ni du dig din det den de detta denna dessa här där nu sedan redan alltid aldrig
    kanske med utan före efter genom mot ja nej hej hallå tack ursäkta förlåt snälla vad vem vilken vilket när hur
    mycket många dit hit en ett något inget ingen allt alla vilka tid tiden dag dagen vecka veckan idag imorgon igår
    morgon kväll natt närmaste nära centrum adress adressen telefon telefonnummer nummer numret information info
    öppettider öppet stängt klockan kl fråga frågan undrar undra ringa ringer ringde samtal kontakt kontakta hitta
    hittar veta vet berätta hjälpa på av till i vid från under över mellan efter eftersom därför dock även ännu
    behöv* undra* fråga* frågor ring* samtal* kontakt* hitt* berätt* hjälp* boka* bokning* tid* betal* få får fick gör
    göra gjorde kunna ligger finns fanns hämta* lämna* lämnat anmäl* vänd* vart* hos hemma hem* arbet* jobb* kommer
    kom komma sen senare tidigare nästa förra ikväll ska* skulle* vill* kan* öppet* öppna* stäng* gata* gatan väg*
    vägen hus* huset lägenhet* bil* bilen cykel* cykeln plånbok* nyckel* nycklar* mobil* väska* jacka* kort* ansökan
    formulär* webb* hemsida* tjänst* tjänsten verksamhet* myndighet* kund* personal* inne ute upp ner förbi långt
    gått gick går gå fått tagit tog ta tar skicka* skickat betalat betalade dessutom ändå dessa deras våra vårt
    område* området kvarter* stad* staden kommun* sopor* soporna larm* dörr* fönster* rörelse* kamera* katt* hund*
    husdjur* sensor* batteri* fel* enhet* klocka* knapp* tryckte tryckt* misstag verkstad* test* service* reparer*
    bilen allt bra falsk* gick boende* användar* köket`),
  en: list(`the a an and or but that this these those is are was were be been am i me my mine we us our you your he she it
    they them their his her its to of in on at for with from by about as if so not no yes do does did have has had will
    would can could should may might need want like please hello hi hey thanks thank sorry excuse where what when who
    how which why there here just only also very much many some any all one two number phone telephone call called
    calling question questions ask asking asked know information info opening hours open closed today tomorrow
    yesterday morning evening night nearest near closest centre center address contact find tell let get got make go
    going come needs wants wondering wonder looking someone regarding concerning issue matter thing i'm i'd i've don't
    it's there's what's an renew* book* booking report* moved last next week* month* year* day days time* street*
    road* house* flat apartment* home work* office* shop* store* town city council area local nearby until after
    before between during because while still already again too even really actually maybe probably perhaps phone*
    call* ask* know* knew find found finding told getting made gone came need* want* tried try trying contest* hand
    pay paid paying payment* fine ticket* permit* licen* card* form* online website app service* staff customer* detail*
    inform* open* close* times time number* nothing everything anything something can't won't isn't aren't wasn't
    didn't doesn't couldn't wouldn't shouldn't i'll we're they're you're he's she's let's here's that's who's how's
    outside inside near next door driveway garden yard lights light power water gas heating bike bicycle car bus
    train station airport school library pool park playground bin bins rubbish garbage waste collection recycling
    pickup pick collect collected alarm* alert* trigger* resident* user* says said system* panel* pendant sensor*
    door* window* motion camera* tamper install* battery* low cat* dog* pet* pets dropped sleeping asleep kitchen
    bedroom vehicle* car* garage* workshop* serviced repair* repaired testing test* button* pressed press* accident*
    mistake* okay alright false cleaning anybody`),
  ru: list(`и или но что это этот эта эти я мне меня мой моя мы нас наш вы вас ваш он она оно они их его ее как где когда
    кто какой какая какие почему сколько в во на у с со по для из от до за к ко о об не нет да ни же бы ли только уже
    еще очень можно нужно надо хочу хотел хотела здравствуйте привет добрый день пожалуйста спасибо извините скажите
    подскажите номер телефон звонок звоню позвонил вопрос спросить узнать информация режим работы часы открыто закрыто
    сегодня завтра вчера утром вечером ближайший рядом адрес контакт найти
    подскаж* скаж* сказ* узна* спрос* звон* позвон* номер* телефон* адрес* ближайш* открыт* закрыт* работ* режим*
    график* час* время подать подач* заявлен* документ* улиц* дом* квартир* город* район* служб* куд* куда обратить*
    обращ* связат* информац* вывоз* наш* ваш* мой моя моё тот та те прошл* недел* месяц* год* неделю назад там тут
    здесь сейчас потом тоже также просто только пожалуйста нет есть был была были будет можете могу хотела хотел
    случайно набрал набрала ошибся тот такой вопрос* сигнализац* сработал* кошк* собак* датчик* сбой устройств* кнопк*
    нажал* нажат* ошибк* ложн* тревог* мастерск* сервис* тест* порядке хорошо кухн* двер* окн* движени*`),
  uk: list(`і та або але що це цей ця ці я мені мене мій моя ми нас наш ви вас ваш він вона воно вони їх його її як де
    коли хто який яка які чому скільки в у на з із по для від до за про не ні так ще дуже можна потрібно треба хочу
    хотів хотіла добрий день вітаю будь ласка дякую вибачте скажіть підкажіть номер телефон дзвінок дзвоню питання
    запитати дізнатися інформація години роботи відкрито закрито сьогодні завтра вчора вранці ввечері найближчий поруч
    адреса контакт знайти
    підкаж* скаж* дізнат* запит* дзвін* дзвон* номер* телефон* адрес* ближч* найближч* поруч відкрит* закрит* робот*
    режим* графік* годин* час подат* заяв* документ* вулиц* будин* квартир* міст* район* служб* куди звертат* зв'яз*
    контакт* інформац* вивез* працю* прац* наш* ваш* мій моя той та ті минул* тижн* місяц* рок* біля повідом* там тут
    тут зараз потім теж також просто є був була були буде можете можу хотів хотіла випадково натиснув натисн*
    сигналізац* спрацюв* спрацьов* кішк* собак* датчик* збій пристр* кнопк* натис* помилк* хибн* тривог* майстерн*
    сервіс* тест* добре гаразд кухн* двер* вікн* рух*`),
};

/** Typical sentence starters and frame words that are not distinctive for a language and do not vote for it. */
export const neutralWords: readonly string[] = ["ok", "okay", "ok.", "112", "116", "117", "sms", "ecall", "sos"];

// --- Non-urgent class cues ----------------------------------------------------------------------

export type CueClass =
  | "wrong-authority-health"
  | "wrong-authority-police"
  | "wrong-authority-municipal"
  | "misdial-silent"
  | "malicious";

/** Each group supports exactly one class, so evidence never counts for two classes at once. */
export const classCues: Record<CueClass, readonly CueGroup[]> = {
  "wrong-authority-health": [
    {
      id: "pharmacy", label: "pharmacy", weight: 3,
      words: { fi: ["apteek*"], sv: ["apotek*"], en: ["pharmac*", "chemist*", "drugstore"], ru: ["аптек*"], uk: ["аптек*"] }
    },
    {
      id: "health-line", label: "health advice line", weight: 3,
      words: {
        fi: ["116 117", "116117", "päivystysapu*", "päivystysav*", "terveysneuvonta*", "terveysneuvonn*"],
        sv: ["116 117", "jourhjälp*", "hälsorådgivning*"],
        en: ["116 117", "health advice", "medical advice"],
        ru: ["116 117", "медицинск* консультац*"],
        uk: ["116 117", "медичн* консультац*"]
      }
    },
    {
      id: "doctor", label: "doctor or appointment", weight: 2,
      words: {
        fi: ["lääkäri*", "ajanvara*"],
        sv: ["läkare*", "läkartid*", "boka tid"],
        en: ["doctor*", "gp", "physician*"],
        ru: ["врач*", "доктор*", "запис* к врачу"],
        uk: ["лікар*", "запис* до лікаря"]
      }
    },
    {
      id: "clinic", label: "health centre or clinic", weight: 2,
      words: {
        fi: ["terveysasem*", "terveyskeskus*", "terveyskeskuks*", "neuvola*", "hammaslääkäri*", "yhteispäivystys*", "päivystysasem*"],
        sv: ["hälsocentral*", "vårdcentral*", "tandläkare*", "jourcentral*", "rådgivning*"],
        en: ["health cent*", "clinic*", "dentist*", "walk-in"],
        ru: ["поликлиник*", "стоматолог*"],
        uk: ["поліклінік*", "стоматолог*"]
      }
    },
    {
      id: "hospital", label: "hospital information", weight: 2,
      words: { fi: ["sairaala*"], sv: ["sjukhus*"], en: ["hospital*"], ru: ["больниц*"], uk: ["лікарн*"] }
    },
    {
      id: "prescription", label: "prescription", weight: 3,
      words: {
        fi: ["resepti*", "lääkemääräys*"],
        sv: ["recept*"],
        en: ["prescription*", "refill*"],
        ru: ["рецепт*"],
        uk: ["рецепт*"]
      }
    },
    {
      id: "vaccination", label: "vaccination", weight: 3,
      words: {
        fi: ["rokot*"],
        sv: ["vaccin*"],
        en: ["vaccin*", "immunis*"],
        ru: ["прививк*", "вакцин*"],
        uk: ["щеплен*", "вакцин*"]
      }
    },
    {
      id: "medicine-info", label: "medicine information", weight: 2,
      words: {
        fi: ["lääke*", "lääkkee*", "lääkkeitä"],
        sv: ["medicin*", "läkemedel*"],
        en: ["medicine*", "medication*", "painkiller*"],
        ru: ["лекарств*"],
        uk: ["ліки", "лікарськ*"]
      }
    }
  ],
  "wrong-authority-police": [
    {
      id: "police-report", label: "police station or report", weight: 3,
      words: {
        fi: ["poliisiasema*", "rikosilmoitus*", "rikosilmoituks*", "ilmoitus poliisille", "poliisin neuvonta", "poliisin ei-kiireelli*"],
        sv: ["polisstation*", "polisanmälan", "anmäla till polisen"],
        en: ["police station", "police report", "non-emergency police", "report to the police", "report a crime"],
        ru: ["заявлен* в полицию", "отделени* полиции", "полицейск* участ*"],
        uk: ["заяв* до поліції", "відділ* поліції"]
      }
    },
    {
      id: "police-word", label: "police", weight: 1.5,
      words: { fi: ["poliisi*"], sv: ["polis*"], en: ["police*"], ru: ["полиц*"], uk: ["поліц*"] }
    },
    {
      id: "theft", label: "theft", weight: 2,
      words: {
        fi: ["varkaud*", "varastett*", "varasti*", "varastin"],
        sv: ["stöld*", "stulit*", "stulen*", "stal"],
        en: ["stolen", "theft*", "steal*"],
        ru: ["краж*", "украл*", "украден*", "своровал*"],
        uk: ["крадіж*", "вкрад*", "вкрали"]
      }
    },
    {
      id: "past-time", label: "it happened earlier", weight: 1.5, booster: true,
      words: {
        fi: ["eilen", "viime viikolla", "viikko sitten", "viime yönä", "viikonloppuna", "kuukausi sitten", "päivää sitten", "viime kuussa"],
        sv: ["igår", "i förrgår", "förra veckan", "förra månaden", "i helgen", "för en vecka sedan", "dagar sedan"],
        en: ["yesterday", "last week", "last month", "last night", "days ago", "a week ago", "weeks ago", "last weekend"],
        ru: ["вчера", "на прошлой неделе", "неделю назад", "дня назад", "дней назад", "в прошлом месяце", "на выходных"],
        uk: ["вчора", "минулого тижня", "тиждень тому", "днів тому", "минулого місяця", "на вихідних"]
      }
    },
    {
      id: "documents", label: "lost document", weight: 3,
      words: {
        fi: ["passi*", "ajokortti*", "henkilökort*", "oleskelulupa*"],
        sv: ["pass", "passet", "passen", "passansökan", "körkort*", "id-kort*", "legitimation*", "uppehållstillstånd*"],
        en: ["passport*", "driving licen*", "driver's licen*", "id card", "residence permit"],
        ru: ["паспорт*", "водительск* удостоверен*", "вид на жительство"],
        uk: ["паспорт*", "посвідчен* водія", "вид на проживання"]
      }
    },
    {
      id: "speeding", label: "traffic fine", weight: 3,
      words: {
        fi: ["ylinopeus*", "ylinopeussakko*", "nopeusvalvonta*"],
        sv: ["fortkörning*", "hastighetsböter", "trafikbot*"],
        en: ["speeding ticket*", "speeding fine*", "speed camera*", "traffic fine*"],
        ru: ["превышени* скорости", "штраф за скорость"],
        uk: ["перевищенн* швидкості", "штраф за швидкість"]
      }
    }
  ],
  "wrong-authority-municipal": [
    {
      id: "parking", label: "parking", weight: 3,
      words: {
        fi: ["pysäköinti*", "pysäköinn*", "pysäköi*", "parkki*", "asukaspysäköinti*", "pysäköintilupa*", "pysäköintitunnus*"],
        sv: ["parkering*", "p-böter", "parkeringsbot*", "boendeparkering*", "p-tillstånd*"],
        en: ["parking"],
        ru: ["парковк*", "штраф за парковку"],
        uk: ["парковк*", "паркуванн*"]
      }
    },
    {
      id: "waste", label: "waste and recycling", weight: 3,
      words: {
        fi: ["jäte*", "jätte*", "roska*", "kierrätys*", "jäteastia*", "roskis*", "biojäte*"],
        sv: ["sopor*", "avfall*", "återvinning*", "sophämtning*"],
        en: ["garbage", "rubbish", "trash", "waste collection", "recycling", "bins"],
        ru: ["мусор*", "отход*"],
        uk: ["сміт*", "відход*"]
      }
    },
    {
      id: "street-maintenance", label: "street maintenance", weight: 3,
      words: {
        fi: ["katuvalo*", "kuoppa*", "auraus*", "lumenaura*", "hiekoitus*", "liukkaudentorjunta*", "tienpito*", "kadunkunnossapito*", "liikennevalo*"],
        sv: ["gatlykta*", "gatubelysning*", "hål i vägen", "snöplogning*", "plogning*", "sandning*", "trafikljus*"],
        en: ["street light*", "streetlight*", "pothole*", "snow ploughing", "snow clearing", "gritting", "traffic light*"],
        ru: ["уличн* фонар*", "яма на дороге", "уборка снега", "светофор*"],
        uk: ["вуличн* ліхтар*", "яма на дорозі", "прибирання снігу", "світлофор*"]
      }
    },
    {
      id: "utility", label: "utility outage", weight: 3,
      words: {
        fi: ["vesikatko*", "sähkökatko*", "sähköt poikki", "vesi ei tule"],
        sv: ["vattenavbrott*", "strömavbrott*", "elavbrott*"],
        en: ["water cut*", "power cut*", "power outage*", "water outage*", "no electricity", "no water"],
        ru: ["отключени* воды", "отключени* электричеств*", "нет воды", "нет света"],
        uk: ["відключенн* води", "відключенн* світла", "немає води", "немає світла"]
      }
    },
    {
      id: "municipal-body", label: "city or municipality", weight: 2,
      words: {
        fi: ["kaupungin", "kunnan", "kunnallis*", "kaupunki", "kunta", "asiakaspalvelu*"],
        sv: ["kommun*", "stadens", "stadsfullmäktige"],
        en: ["city council", "council", "municipal*", "town hall", "city hall", "city services"],
        ru: ["горсовет", "мэри*", "городск* служб*", "администраци* города"],
        uk: ["міськрад*", "мері*", "міськ* служб*"]
      }
    },
    {
      id: "facility", label: "public facility", weight: 3,
      words: {
        fi: ["kirjasto*", "uimahalli*", "päiväkoti*", "leikkipuisto*", "jäähalli*", "kierrätyspiste*"],
        sv: ["bibliotek*", "simhall*", "daghem*", "lekpark*", "ishall*"],
        en: ["library", "swimming pool", "swimming hall", "playground", "day care", "daycare", "ice rink"],
        ru: ["библиотек*", "бассейн*", "детск* сад*", "площадк*"],
        uk: ["бібліотек*", "басейн*", "дитяч* садок*", "майданчик*"]
      }
    },
    {
      id: "permit", label: "permit", weight: 3,
      words: {
        fi: ["rakennuslupa*"],
        sv: ["bygglov*"],
        en: ["building permit*", "permit*"],
        ru: ["разрешени* на строительство"],
        uk: ["дозвіл* на будівництво"]
      }
    },
    {
      id: "lost-property", label: "lost property", weight: 3,
      words: {
        fi: ["löytötavara*"],
        sv: ["hittegods"],
        en: ["lost property", "lost and found"],
        ru: ["бюро находок"],
        uk: ["бюро знахідок"]
      }
    },
    {
      id: "stray-animal", label: "stray animal", weight: 2,
      words: {
        fi: ["irtokoira*", "kulkukoira*", "kulkukissa*", "löytökoira*"],
        sv: ["lösspringande hund", "herrelös*"],
        en: ["stray dog*", "stray cat*", "stray animal*"],
        ru: ["бездомн* собак*"],
        uk: ["безпритульн* собак*"]
      }
    }
  ],
  "misdial-silent": [
    {
      id: "wrong-number", label: "wrong number or accident", weight: 3,
      words: {
        fi: ["väärä numero", "väärän numeron", "väärin soitettu", "soitin vahingossa", "painoin vahingossa", "vahingossa", "taskusoitto*", "taskupuhelu*", "soitin väärään", "soitin väärin"],
        sv: ["fel nummer", "ringde fel", "av misstag", "fickringning*", "tryckte fel"],
        en: [
          "wrong number", "by mistake", "by accident", "accidentally", "pocket dial*", "pocket call*", "butt dial*",
          "misdial*", "dialled wrong", "dialed wrong", "dialled the wrong", "dialed the wrong", "pressed the wrong"
        ],
        ru: ["не туда", "ошибся номером", "ошиблась номером", "случайно", "по ошибке", "набрал случайно"],
        uk: ["не туди", "помилився номером", "помилилась номером", "випадково", "помилково"]
      }
    },
    {
      id: "apology", label: "apology", weight: 1,
      words: {
        fi: ["anteeksi", "sori", "pahoittelen"],
        sv: ["ursäkta", "förlåt", "tyvärr"],
        en: ["sorry", "apologies", "apologise"],
        ru: ["извините", "простите", "виноват"],
        uk: ["вибачте", "пробачте", "вибач"]
      }
    }
  ],
  malicious: [
    {
      id: "prank", label: "prank or joke", weight: 3,
      words: {
        fi: ["pila*", "vitsi*", "vitsin", "huvikseni", "huvikseen", "kokeilin vain", "testaan vain", "huijaus*", "kiusa*", "pelleil*", "vitsailen", "vitsailin"],
        sv: ["skämt*", "busringning*", "busringde", "bara på skoj", "för skojs skull", "skoj", "retas"],
        en: ["prank*", "joke", "jokes", "joking", "just kidding", "for fun", "for laughs", "lol", "haha", "hahaha", "trolling", "troll"],
        ru: ["розыгрыш*", "шутк*", "прикол*", "ради смеха", "шучу", "пошутил*"],
        uk: ["розіграш*", "жарт*", "для сміху", "жартую", "пожартув*"]
      }
    },
    {
      id: "testing-call", label: "testing the number", weight: 2,
      words: {
        fi: ["testaan", "testasin", "kokeilen", "kokeilin", "toimiiko numero", "toimiiko tämä"],
        sv: ["testar", "testade", "provar", "funkar numret"],
        en: ["just testing", "test call", "check if this works", "see if you answer", "see if this works"],
        ru: ["проверяю", "тестирую", "проверка связи"],
        uk: ["перевіряю", "тестую", "перевірка зв'язку"]
      }
    },
    {
      id: "abuse", label: "abusive language", weight: 3,
      words: {
        fi: ["paska*", "perkele*", "vittu*", "idiootti*", "tyhmä*", "saatana*", "kusipää*"],
        sv: ["skit*", "jävla*", "idiot*", "dum*", "jävlar*"],
        en: ["fuck*", "shit*", "idiot*", "stupid", "asshole*", "bitch*", "dumb", "moron*"],
        ru: ["блят*", "бляд*", "дурак*", "идиот*", "сука", "суки", "тупой", "тупые"],
        uk: ["бляд*", "дурень", "ідіот*", "сука", "тупий"]
      }
    }
  ]
};

/** Cues for the channel-bound classes. They only apply on the matching channel, where the channel itself is known for certain. */
export type ChannelCueClass = "ecall-false" | "smart-device-false";

const accidental: Words = {
  fi: ["vahingossa", "erehdyksessä", "painoin vahingossa", "painettiin vahingossa"],
  sv: ["av misstag", "tryckte av misstag", "råkade"],
  en: ["by mistake", "by accident", "accidentally", "pressed by mistake", "pressed by accident"],
  ru: ["случайно", "по ошибке", "случайно нажал*"],
  uk: ["випадково", "помилково", "випадково натисн*"]
};

const falseAlarm: Words = {
  fi: ["väärä hälytys", "virheellinen hälytys", "turha hälytys", "hälytys oli turha", "turhaan"],
  sv: ["falskt alarm", "falsklarm*", "onödigt larm"],
  en: ["false alarm*", "false trigger*", "set off by mistake", "triggered by mistake", "triggered accidentally", "no real emergency"],
  ru: ["ложн* тревог*", "ложн* вызов*"],
  uk: ["хибн* тривог*", "помилков* виклик*", "хибний виклик"]
};

const allFine: Words = {
  fi: ["kaikki hyvin", "kaikki ok", "kaikki kunnossa", "kaikki on kunnossa", "olemme kunnossa", "olen kunnossa", "ei mitään hätää"],
  sv: ["allt är bra", "allt är ok", "allt bra", "vi mår bra", "jag mår bra"],
  en: [
    "everything is fine", "everything's fine", "everything is ok", "everything is okay", "all ok", "all fine",
    "all good", "we are fine", "we're fine", "i am fine", "i'm fine", "i'm okay", "we are ok", "we are okay", "we're ok"
  ],
  ru: ["все в порядке", "все хорошо", "мы в порядке", "я в порядке"],
  uk: ["все гаразд", "все добре", "ми в порядку", "я в порядку"]
};

export const channelCues: Record<ChannelCueClass, readonly CueGroup[]> = {
  "ecall-false": [
    {
      id: "sos-pressed", label: "SOS button pressed", weight: 3,
      words: {
        fi: ["sos-nappi*", "sos nappi*", "sos-painike*", "hätäpainike*", "hätänappi*", "painoin sos*", "painoin hätä*"],
        sv: ["sos-knapp*", "nödknapp*", "tryckte på sos", "tryckte sos"],
        en: ["sos button", "sos-button", "emergency button", "pressed sos", "pressed the sos", "panic button"],
        ru: ["кнопк* sos", "кнопк* экстренн*", "нажал* sos"],
        uk: ["кнопк* sos", "кнопк* екстрен*", "натисн* sos"]
      }
    },
    { id: "accidental", label: "pressed by accident", weight: 3, words: accidental },
    { id: "false-alarm", label: "false alarm", weight: 3, words: falseAlarm },
    { id: "all-fine", label: "everything is fine", weight: 2, words: allFine },
    {
      id: "test-service", label: "test or workshop", weight: 2,
      words: {
        fi: ["testi*", "testaus*", "testattiin", "huolto*", "korjaamo*", "autoliike*", "katsastus*", "asennus*", "huollossa"],
        sv: ["test*", "verkstad*", "service", "bilverkstad*"],
        en: ["test", "testing", "service", "workshop", "garage", "mechanic", "being repaired", "installation"],
        ru: ["тест*", "сервис*", "мастерск*", "автосервис*"],
        uk: ["тест*", "сервіс*", "майстерн*", "автосервіс*"]
      }
    }
  ],
  "smart-device-false": [
    { id: "accidental", label: "set off by accident", weight: 3, words: accidental },
    { id: "false-alarm", label: "false alarm", weight: 3, words: falseAlarm },
    { id: "all-fine", label: "everything is fine", weight: 2, words: allFine },
    {
      id: "device-cause", label: "a known harmless cause", weight: 3,
      words: {
        fi: ["kissa*", "koira*", "lemmikki*", "pudotin", "akku*", "paristo*", "anturi*", "sensori*", "häiriö*"],
        sv: ["katt*", "hund*", "husdjur*", "tappade", "batteri*", "sensor*", "fel på"],
        en: ["cat", "dog", "pet", "pets", "dropped", "battery", "sensor*", "glitch*", "malfunction*"],
        ru: ["кошк*", "собак*", "питомец*", "уронил*", "батаре*", "датчик*", "сбой"],
        uk: ["кішк*", "собак*", "улюбленець*", "впустив*", "батаре*", "датчик*", "збій"]
      }
    },
    {
      id: "test-service", label: "test or maintenance", weight: 2,
      words: {
        fi: ["testi*", "testaus*", "testaan", "huolto*"],
        sv: ["test*", "testar", "service"],
        en: ["test", "testing", "service", "maintenance"],
        ru: ["тест*", "тестирую", "сервис*"],
        uk: ["тест*", "тестую", "сервіс*"]
      }
    }
  ]
};
