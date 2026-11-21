/**
 * Dialogue acts, wording and detection patterns for the QA copilot demonstration.
 *
 * The synthetic call generator writes `covered` wording that the copilot's lexicon recognises
 * and, at a stated rate, `gaps` wording (paraphrase or speech-recognition artefacts) that it does
 * not. A rule engine only finds what its lexicon lists; the gap wording makes that limit visible
 * instead of hiding it. The checklists below are a demonstration set, not an approved protocol.
 */

export type QaLanguage = "fi" | "sv" | "en";
export type UrgencyClass = "A" | "B" | "C" | "D";
export type Authority = "ems" | "rescue" | "police";
export type IncidentClass = "cardiac" | "stroke" | "fall-injury" | "breathing" | "collapse" | "fire" | "disturbance";
export type QuestionId =
  | "conscious" | "breathing" | "age" | "onset" | "history" | "face-speech" | "bleeding" | "mechanism"
  | "witnessed" | "people-at-risk" | "what-burns" | "weapons" | "injured" | "perpetrator-present";
export type InstructionId = "stay-on-line" | "call-again";

export const urgencyClasses: readonly UrgencyClass[] = ["A", "B", "C", "D"];
export const qaLanguages: readonly QaLanguage[] = ["fi", "sv", "en"];

export type Localised<T> = Readonly<Record<QaLanguage, T>>;

export interface IncidentClassInfo {
  id: IncidentClass;
  authority: Authority;
  medical: boolean;
  label: string;
  /** Rubric item R4: the questions the copilot expects to find asked for this class. */
  checklist: readonly QuestionId[];
  /** Share of this class among the synthetic calls. */
  weight: number;
  /**
   * Prior over the urgency class the patient's final condition warranted (medical classes) or the
   * urgency class the operator assesses directly (other authorities). MODELLED, not observed.
   */
  prior: Readonly<Record<UrgencyClass, number>>;
}

export const incidentClasses: Readonly<Record<IncidentClass, IncidentClassInfo>> = {
  cardiac: {
    id: "cardiac", authority: "ems", medical: true, label: "Chest pain", checklist: ["age", "onset", "history"],
    weight: 0.2, prior: { A: 0.45, B: 0.35, C: 0.15, D: 0.05 }
  },
  stroke: {
    id: "stroke", authority: "ems", medical: true, label: "Suspected stroke", checklist: ["onset", "face-speech", "age"],
    weight: 0.12, prior: { A: 0.5, B: 0.35, C: 0.1, D: 0.05 }
  },
  "fall-injury": {
    id: "fall-injury", authority: "ems", medical: true, label: "Fall or injury", checklist: ["age", "bleeding", "mechanism"],
    weight: 0.2, prior: { A: 0.1, B: 0.3, C: 0.4, D: 0.2 }
  },
  breathing: {
    id: "breathing", authority: "ems", medical: true, label: "Breathing difficulty", checklist: ["age", "onset", "history"],
    weight: 0.14, prior: { A: 0.3, B: 0.4, C: 0.2, D: 0.1 }
  },
  collapse: {
    id: "collapse", authority: "ems", medical: true, label: "Collapse", checklist: ["age", "history", "witnessed"],
    weight: 0.1, prior: { A: 0.55, B: 0.3, C: 0.1, D: 0.05 }
  },
  fire: {
    id: "fire", authority: "rescue", medical: false, label: "Fire (rescue)", checklist: ["people-at-risk", "what-burns"],
    weight: 0.12, prior: { A: 0.5, B: 0.3, C: 0.15, D: 0.05 }
  },
  disturbance: {
    id: "disturbance", authority: "police", medical: false, label: "Disturbance (police)",
    checklist: ["weapons", "injured", "perpetrator-present"], weight: 0.12, prior: { A: 0.3, B: 0.4, C: 0.2, D: 0.1 }
  }
};

export const incidentClassList: readonly IncidentClassInfo[] = Object.values(incidentClasses);

/** Words are matched as whole words; `\p{L}*` allows an inflected ending. */
const lex = (source: string): RegExp => new RegExp(`(?<![\\p{L}\\p{N}])(?:${source})(?![\\p{L}\\p{N}])`, "iu");

const patterns = (fi: string, sv: string, en: string): Localised<RegExp> => ({ fi: lex(fi), sv: lex(sv), en: lex(en) });

export interface QuestionDefinition {
  pattern: Localised<RegExp>;
  covered: Localised<readonly string[]>;
  gaps: Localised<readonly string[]>;
  /** Caller's answer. `{age}` and `{minutes}` are filled by the generator. */
  answers: Localised<readonly string[]>;
  /** Caller's answer when the patient is in a bad way (consciousness and breathing only). */
  severeAnswers?: Localised<readonly string[]>;
}

export const questions: Readonly<Record<QuestionId, QuestionDefinition>> = {
  conscious: {
    pattern: patterns("tajuissa\\p{L}*|hereillä|tajuton|tajunnan\\p{L}*", "vid medvetande|medvetslös\\p{L}*|medveten\\p{L}*", "conscious|awake|responsive|responding"),
    covered: {
      fi: ["Onko potilas tajuissaan?", "Onko hän hereillä?"],
      sv: ["Är patienten vid medvetande?", "Är hen medvetslös?"],
      en: ["Is the patient conscious?", "Is he awake and responding to you?"]
    },
    gaps: {
      fi: ["Vastaako hän, kun hänelle puhuu?"],
      sv: ["Svarar hen när du pratar med hen?"],
      en: ["Does she answer when you talk to her?"]
    },
    answers: {
      fi: ["Kyllä, hän on tajuissaan mutta heikko.", "Hän on hereillä ja puhuu."],
      sv: ["Ja, hen är vid medvetande men svag.", "Hen är vaken och pratar."],
      en: ["Yes, he is conscious but weak.", "He is awake and talking."]
    },
    severeAnswers: {
      fi: ["Ei, hän ei reagoi mihinkään.", "Hän ei vastaa, silmät ovat kiinni."],
      sv: ["Nej, hen reagerar inte alls.", "Hen svarar inte, ögonen är slutna."],
      en: ["No, he is not reacting at all.", "He is not answering, his eyes are closed."]
    }
  },
  breathing: {
    pattern: patterns("hengit\\p{L}*", "andas|andning\\p{L}*|andedrag\\p{L}*", "breath\\p{L}*"),
    covered: {
      fi: ["Hengittääkö hän normaalisti?", "Onko hengityksessä jotain epätavallista?"],
      sv: ["Andas patienten normalt?", "Hur är andningen?"],
      en: ["Is the patient breathing normally?", "How is their breathing?"]
    },
    gaps: {
      fi: ["Nouseeko hänen rintakehänsä tasaisesti?"],
      sv: ["Rör sig bröstkorgen jämnt?"],
      en: ["Can you see their chest moving?"]
    },
    answers: {
      fi: ["Hän hengittää, mutta se kuulostaa raskaalta.", "Hengitys on normaalia."],
      sv: ["Hen andas, men det låter tungt.", "Andningen verkar normal."],
      en: ["He is breathing, but it sounds heavy.", "His breathing seems normal."]
    },
    severeAnswers: {
      fi: ["En kuule hengitystä.", "Hän haukkoo henkeä."],
      sv: ["Jag hör ingen andning.", "Hen kippar efter andan."],
      en: ["I cannot hear any breathing.", "He is gasping for air."]
    }
  },
  age: {
    pattern: patterns("kuinka vanha\\p{L}*|minkä ikäi\\p{L}*|ikä", "hur gammal\\p{L}*|ålder\\p{L}*", "how old|age"),
    covered: {
      fi: ["Kuinka vanha potilas on?", "Minkä ikäinen hän on?"],
      sv: ["Hur gammal är patienten?", "Vilken ålder har patienten?"],
      en: ["How old is the patient?", "What age is the patient?"]
    },
    gaps: {
      fi: ["Onko hän nuori vai iäkäs?"],
      sv: ["Är det en ung eller äldre person?"],
      en: ["Is it a young person or an older adult?"]
    },
    answers: { fi: ["Hän on {age}-vuotias."], sv: ["Hen är {age} år gammal."], en: ["He is {age} years old."] }
  },
  onset: {
    pattern: patterns("milloin\\s+\\p{L}+\\s+alkoi\\p{L}*|kuinka\\s+kauan", "när\\s+började|hur\\s+länge", "when\\s+did|how\\s+long"),
    covered: {
      fi: ["Milloin oireet alkoivat?", "Kuinka kauan oireita on ollut?"],
      sv: ["När började symtomen?", "Hur länge har det pågått?"],
      en: ["When did the symptoms start?", "How long has this been going on?"]
    },
    gaps: {
      fi: ["Mistä lähtien hän on voinut näin?"],
      sv: ["Sedan när har hen mått så här?"],
      en: ["Since what time has this been going on?"]
    },
    answers: {
      fi: ["Se alkoi noin {minutes} minuuttia sitten."],
      sv: ["Det började för ungefär {minutes} minuter sedan."],
      en: ["It started about {minutes} minutes ago."]
    }
  },
  history: {
    pattern: patterns("perussairau\\p{L}*|sairaut\\p{L}*|lääkity\\p{L}*", "sjukdom\\p{L}*|mediciner\\p{L}*|läkemedel\\p{L}*", "medical\\s+(?:conditions|history)|medication\\p{L}*|medicines?"),
    covered: {
      fi: ["Onko hänellä sydänsairautta tai muita perussairauksia?", "Onko hänellä säännöllistä lääkitystä?"],
      sv: ["Har patienten några kända sjukdomar?", "Tar hen några mediciner?"],
      en: ["Does the patient have any medical conditions?", "Do they take any regular medication?"]
    },
    gaps: {
      fi: ["Onko tällaista tapahtunut aiemminkin?"],
      sv: ["Har hen haft något liknande tidigare?"],
      en: ["Has this happened to him before?"]
    },
    answers: {
      fi: ["Hänellä on verenpainetauti ja käytössä lääkitys.", "Ei tiettävästi mitään sairauksia."],
      sv: ["Hen har högt blodtryck och tar medicin.", "Inga kända sjukdomar."],
      en: ["He has high blood pressure and takes medication.", "No known conditions."]
    }
  },
  "face-speech": {
    pattern: patterns("sammalt\\p{L}*|velttou\\p{L}*|suupiel\\p{L}*|kasvo\\p{L}*", "ansikt\\p{L}*|slud\\p{L}*|mungipa\\p{L}*", "facial|droop\\p{L}*|slurr\\p{L}*"),
    covered: {
      fi: ["Onko kasvoissa velttoutta tai puheessa sammaltamista?", "Roikkuuko suupieli?"],
      sv: ["Hänger ansiktet på ena sidan?", "Är talet sluddrigt?"],
      en: ["Is there any facial drooping or slurred speech?", "Is the speech slurred?"]
    },
    gaps: {
      fi: ["Näyttääkö naama vinolta tai onko ääni outo?"],
      sv: ["Ser leendet snett ut, eller låter rösten konstig?"],
      en: ["Does his smile look lopsided, or is he talking oddly?"]
    },
    answers: {
      fi: ["Kyllä, suu on vinossa ja puhe on epäselvää."],
      sv: ["Ja, mungipan hänger och talet är otydligt."],
      en: ["Yes, the mouth is crooked and the speech is unclear."]
    }
  },
  bleeding: {
    pattern: patterns("verenvuo\\p{L}*|vuota\\p{L}*", "blödning\\p{L}*|blöd\\p{L}*", "bleed\\p{L}*"),
    covered: {
      fi: ["Onko runsasta verenvuotoa?", "Vuotaako hän verta?"],
      sv: ["Är det kraftig blödning?", "Blöder det mycket?"],
      en: ["Is there heavy bleeding?", "Is he bleeding a lot?"]
    },
    gaps: {
      fi: ["Valuuko verta paljon?"],
      sv: ["Rinner det mycket blod?"],
      en: ["Is a lot of blood coming out?"]
    },
    answers: {
      fi: ["Verta tulee jonkin verran, mutta ei hirveästi."],
      sv: ["Det blöder lite, men inte våldsamt."],
      en: ["There is some blood, but not a huge amount."]
    }
  },
  mechanism: {
    pattern: patterns("mitä\\s+(?:tarkalleen\\s+)?tapahtui|miten\\s+\\p{L}+\\s+tapahtui", "vad\\s+hände|hur\\s+gick\\s+det\\s+till", "what\\s+(?:exactly\\s+)?happened|how\\s+did\\s+(?:it|this)\\s+happen"),
    covered: {
      fi: ["Mitä tarkalleen tapahtui?", "Miten tämä tapahtui?"],
      sv: ["Vad hände exakt?", "Hur gick det till?"],
      en: ["What exactly happened?", "How did it happen?"]
    },
    gaps: {
      fi: ["Kertokaa vielä, miten hän päätyi lattialle?"],
      sv: ["Berätta hur han hamnade där."],
      en: ["Talk me through how he ended up on the ground."]
    },
    answers: {
      fi: ["Hän kompastui kynnykseen ja löi päänsä."],
      sv: ["Hen snubblade på tröskeln och slog huvudet."],
      en: ["He tripped on the doorstep and hit his head."]
    }
  },
  witnessed: {
    pattern: patterns("näittekö|näitkö|olitteko\\s+paikalla", "såg\\s+(?:du|ni)|var\\s+(?:du|ni)\\s+där", "did\\s+you\\s+(?:see|witness)|were\\s+you\\s+there"),
    covered: {
      fi: ["Näittekö, kun se tapahtui?", "Olitteko paikalla, kun hän kaatui?"],
      sv: ["Såg ni när det hände?", "Var du där när det hände?"],
      en: ["Did you see it happen?", "Were you there when it happened?"]
    },
    gaps: {
      fi: ["Olitteko itse siinä, kun tämä alkoi?"],
      sv: ["Fanns du på plats när det började?"],
      en: ["Were you right next to him when it started?"]
    },
    answers: {
      fi: ["Kyllä, olin samassa huoneessa."],
      sv: ["Ja, jag var i samma rum."],
      en: ["Yes, I was in the same room."]
    }
  },
  "people-at-risk": {
    pattern: patterns("ihmisiä|ihmisten|asukkaita|asukkaat", "människor\\p{L}*|personer\\p{L}*|boende", "people|anyone\\s+inside|persons|residents"),
    covered: {
      fi: ["Onko rakennuksessa ihmisiä?", "Onko asukkaita vielä sisällä?"],
      sv: ["Finns det människor i byggnaden?", "Är det några boende kvar inne?"],
      en: ["Are there any people inside the building?", "Is anyone inside?"]
    },
    gaps: {
      fi: ["Onko joku vielä sisällä vai pääsivätkö kaikki ulos?"],
      sv: ["Är någon kvar inne, eller kom alla ut?"],
      en: ["Is somebody still in there, or did everyone get out?"]
    },
    answers: {
      fi: ["Kaksi asukasta on vielä sisällä."],
      sv: ["Två boende är fortfarande inne."],
      en: ["Two residents are still inside."]
    }
  },
  "what-burns": {
    pattern: patterns("(?:mikä|mitä)\\s+(?:\\p{L}+\\s+)?palaa", "vad\\s+(?:\\p{L}+\\s+){0,3}brinner", "what\\s+(?:exactly\\s+)?is\\s+(?:on\\s+fire|burning)"),
    covered: {
      fi: ["Mikä palaa tarkalleen?", "Mitä siellä palaa?"],
      sv: ["Vad brinner exakt?", "Vad är det som brinner?"],
      en: ["What exactly is on fire?", "What is burning?"]
    },
    gaps: {
      fi: ["Mistä savu tulee ja mitä siellä on?"],
      sv: ["Varifrån kommer röken?"],
      en: ["Where is the smoke coming from?"]
    },
    answers: {
      fi: ["Kellarin varasto palaa."],
      sv: ["Förrådet i källaren brinner."],
      en: ["The storage room in the basement is burning."]
    }
  },
  weapons: {
    pattern: patterns("ase(?:ita|et|ella|istettu|ellinen)?|vaarallisi\\p{L}*\\s+esineit\\p{L}*", "vapen\\p{L}*|farliga\\s+föremål", "weapon\\p{L}*|dangerous\\s+objects"),
    covered: {
      fi: ["Onko käsillä aseita tai muita vaarallisia esineitä?", "Onko joku aseistettu?"],
      sv: ["Finns det vapen eller andra farliga föremål?", "Har någon ett vapen?"],
      en: ["Are there any weapons or other dangerous objects?", "Does anyone have a weapon?"]
    },
    gaps: {
      fi: ["Onko kellään veistä tai muuta, millä voi vahingoittaa?"],
      sv: ["Har någon kniv eller något annat man kan skada med?"],
      en: ["Does anyone have a knife or anything they could hurt someone with?"]
    },
    answers: {
      fi: ["En näe aseita, mutta hänellä on pullo kädessä."],
      sv: ["Jag ser inga vapen, men han har en flaska i handen."],
      en: ["I can't see any weapons, but he has a bottle in his hand."]
    }
  },
  injured: {
    pattern: patterns("loukkaantun\\p{L}*|vammo\\p{L}*|vammau\\p{L}*", "skadad\\p{L}*", "injur\\p{L}*"),
    covered: {
      fi: ["Onko joku loukkaantunut?", "Onko jollakin vammoja?"],
      sv: ["Är någon skadad?", "Finns det några skadade?"],
      en: ["Is anyone injured?", "Are there any injuries?"]
    },
    gaps: {
      fi: ["Onko kenelläkään verta tai kipuja?"],
      sv: ["Är någon i smärta eller behöver hjälp?"],
      en: ["Is anybody in pain or in need of help?"]
    },
    answers: {
      fi: ["Yksi henkilö vuotaa verta kasvoista."],
      sv: ["En person blöder från ansiktet."],
      en: ["One person has a cut on the face."]
    }
  },
  "perpetrator-present": {
    pattern: patterns("epäilty\\p{L}*|tekijä\\p{L}*|hyökkääjä\\p{L}*", "gärningsman\\p{L}*|misstänkt\\p{L}*", "suspect\\p{L}*|perpetrator\\p{L}*|offender\\p{L}*"),
    covered: {
      fi: ["Onko epäilty vielä paikalla?", "Onko tekijä yhä paikalla?"],
      sv: ["Är gärningsmannen kvar på platsen?", "Är den misstänkte kvar?"],
      en: ["Is the suspect still at the scene?", "Is the perpetrator still there?"]
    },
    gaps: {
      fi: ["Onko se henkilö yhä siellä vai lähtikö hän pois?"],
      sv: ["Är personen fortfarande där, eller har hen gått?"],
      en: ["Is that person still there, or have they left?"]
    },
    answers: {
      fi: ["Kyllä, hän on yhä pihalla."],
      sv: ["Ja, han är fortfarande på gården."],
      en: ["Yes, he is still in the yard."]
    }
  }
};

export const questionIds = Object.keys(questions) as QuestionId[];

export interface InstructionDefinition {
  pattern: Localised<RegExp>;
  covered: Localised<readonly string[]>;
  gaps: Localised<readonly string[]>;
}

export const instructions: Readonly<Record<InstructionId, InstructionDefinition>> = {
  "stay-on-line": {
    pattern: patterns("pysy(?:kää)?\\s+linjalla|älkää\\s+(?:katkaisko|sulkeko)|älä\\s+(?:katkaise|sulje)", "stanna\\s+kvar\\s+(?:på|i)\\s+(?:linjen|telefonen)|lägg\\s+inte\\s+på|håll\\s+linjen\\s+öppen", "stay\\s+on\\s+the\\s+line|(?:do\\s+not|don't)\\s+hang\\s+up|keep\\s+the\\s+line\\s+open"),
    covered: {
      fi: ["Pysykää linjalla, apu on tulossa.", "Älkää katkaisko puhelua."],
      sv: ["Stanna kvar på linjen, hjälp är på väg.", "Lägg inte på luren."],
      en: ["Stay on the line, help is on the way.", "Do not hang up."]
    },
    gaps: {
      fi: ["Jääkää vielä kuuntelemaan, olen täällä."],
      sv: ["Fortsätt lyssna på mig tills de kommer."],
      en: ["Keep listening to me until they arrive."]
    }
  },
  "call-again": {
    pattern: patterns("soit(?:takaa|a)\\s+(?:heti\\s+)?uudelleen", "ring\\s+(?:igen|tillbaka)", "call\\s+(?:us\\s+)?(?:back|again)|ring\\s+back"),
    covered: {
      fi: ["Soittakaa heti uudelleen, jos tilanne muuttuu.", "Soita uudelleen, jos jokin muuttuu."],
      sv: ["Ring igen direkt om situationen förändras."],
      en: ["Call back immediately if anything changes."]
    },
    gaps: {
      fi: ["Jos jokin muuttuu, ottakaa yhteyttä taas."],
      sv: ["Hör av er på nytt om något ändras."],
      en: ["Get in touch again if the situation gets worse."]
    }
  }
};

export const instructionIds = Object.keys(instructions) as InstructionId[];

/** Acts that carry no rubric item of their own. `{address}` and `{phone}` are filled by the generator. */
export const script = {
  open: {
    fi: ["Hätäkeskus, mikä on hätänä?"],
    sv: ["Nödcentralen, vad har hänt?"],
    en: ["Emergency centre, what is your emergency?"]
  },
  askLocation: {
    fi: ["Missä osoitteessa olette?", "Mikä on osoite, jonne apua tarvitaan?"],
    sv: ["Vilken adress befinner ni er på?", "Vilken är adressen dit hjälp behövs?"],
    en: ["What is the address?", "Where are you, what is the address?"]
  },
  giveLocation: {
    fi: ["Osoite on {address}.", "Olemme osoitteessa {address}."],
    sv: ["Adressen är {address}.", "Vi är på {address}."],
    en: ["The address is {address}.", "We are at {address}."]
  },
  readBack: {
    fi: ["Varmistan vielä: {address}. Onko oikein?", "Toistan osoitteen: {address}. Täsmääkö se?"],
    sv: ["Jag upprepar adressen: {address}. Stämmer det?", "Bara för att vara säker: {address}. Är det rätt?"],
    en: ["Let me confirm the address: {address}. Is that correct?", "Just to be sure, that is {address}, right?"]
  },
  confirm: {
    fi: ["Kyllä, oikein.", "Joo, juuri niin."],
    sv: ["Ja, det stämmer.", "Ja, precis."],
    en: ["Yes, that's right.", "Yes, correct."]
  },
  askCallback: {
    fi: ["Mikä on puhelinnumeronne, jos yhteys katkeaa?"],
    sv: ["Vilket telefonnummer har ni om samtalet bryts?"],
    en: ["What is your phone number in case we are cut off?"]
  },
  giveCallback: {
    fi: ["Numeroni on {phone}."],
    sv: ["Mitt nummer är {phone}."],
    en: ["My number is {phone}."]
  },
  callbackReadBack: {
    fi: ["Varmistan numeron: {phone}. Onko oikein?"],
    sv: ["Jag upprepar numret: {phone}. Stämmer det?"],
    en: ["Let me confirm the number: {phone}. Is that correct?"]
  },
  advice: {
    fi: ["Tilanne ei vaadi ambulanssia. Ottakaa yhteys terveyskeskukseen tai päivystykseen."],
    sv: ["Det här kräver ingen ambulans. Kontakta hälsocentralen eller jouren."],
    en: ["This does not need an ambulance. Please contact your health centre or the out-of-hours service."]
  },
  thanks: { fi: ["Kiitos."], sv: ["Tack."], en: ["Thank you."] }
} as const satisfies Record<string, Localised<readonly string[]>>;

export const alarmAnnouncements: Readonly<Record<Authority, Localised<readonly string[]>>> = {
  ems: {
    fi: ["Hälytän ambulanssin osoitteeseen {address}."],
    sv: ["Jag larmar ambulans till {address}."],
    en: ["I am sending an ambulance to {address}."]
  },
  rescue: {
    fi: ["Hälytän pelastuslaitoksen paikalle."],
    sv: ["Jag larmar räddningsverket."],
    en: ["I am alerting the fire and rescue service."]
  },
  police: {
    fi: ["Hälytän poliisin paikalle."],
    sv: ["Jag larmar polisen."],
    en: ["I am sending the police."]
  }
};

export const complaints: Readonly<Record<IncidentClass, Localised<readonly string[]>>> = {
  cardiac: {
    fi: ["Mieheni valittaa kovaa rintakipua ja hänen on vaikea hengittää.", "Äitini rinnassa puristaa ja kipu säteilee vasempaan käteen."],
    sv: ["Min man har svår bröstsmärta och har svårt att andas.", "Min mamma har tryck över bröstet och smärtan strålar ut i vänster arm."],
    en: ["My husband has severe chest pain and he is struggling to breathe.", "My mother has a crushing pain in her chest and it spreads to her left arm."]
  },
  stroke: {
    fi: ["Isäni suu vääntyi ja puhe on sammaltavaa, oikea käsi ei toimi.", "Vaimoni ei saa sanotuksi sanoja ja toinen suupieli roikkuu."],
    sv: ["Min pappa har en hängande mungipa och sluddrar, högra armen fungerar inte.", "Min fru får inte fram orden och ena sidan av ansiktet hänger."],
    en: ["My father's face is drooping and his speech is slurred, he cannot lift his right arm.", "My wife cannot find her words and one side of her face is hanging."]
  },
  "fall-injury": {
    fi: ["Isoäiti kaatui portaissa ja hänen jalkansa on oudossa asennossa.", "Poika putosi pyörällä ja päästä vuotaa verta."],
    sv: ["Min mormor föll i trappan och hennes ben ligger i konstig vinkel.", "Min son cyklade omkull och det blöder från huvudet."],
    en: ["My grandmother fell down the stairs and her leg is at a strange angle.", "My son came off his bike and his head is bleeding."]
  },
  breathing: {
    fi: ["Tyttäreni hengitys vinkuu ja hän haukkoo henkeä.", "Mieheni on todella hengästynyt eikä pysty puhumaan kokonaisia lauseita."],
    sv: ["Min dotter väser och kippar efter andan.", "Min man är mycket andfådd och kan inte tala hela meningar."],
    en: ["My daughter is wheezing and gasping for air.", "My husband is very short of breath and cannot speak in full sentences."]
  },
  collapse: {
    fi: ["Työkaverini romahti lattialle eikä vastaa, kun puhun hänelle.", "Naapurini makaa liikkumatta olohuoneen lattialla."],
    sv: ["Min kollega föll ihop på golvet och svarar inte när jag pratar med honom.", "Min granne ligger helt stilla på vardagsrumsgolvet."],
    en: ["My colleague collapsed on the floor and does not answer when I speak to him.", "My neighbour is lying completely still on the living room floor."]
  },
  fire: {
    fi: ["Taloyhtiön kellarissa palaa ja rappukäytävään tulee savua.", "Omakotitalon katolta nousee savua ja näkyy liekkejä."],
    sv: ["Det brinner i fastighetens källare och det kommer rök i trapphuset.", "Det stiger rök från taket på huset och man ser lågor."],
    en: ["There is a fire in the basement of our building and smoke is coming into the stairwell.", "Smoke is rising from the roof of the house and I can see flames."]
  },
  disturbance: {
    fi: ["Naapurin asunnossa on meneillään väkivaltainen riita ja kuuluu huutoa.", "Pihalla on humalainen mies, joka uhkailee ohikulkijoita."],
    sv: ["I grannlägenheten pågår ett våldsamt gräl och det hörs skrik.", "Det står en berusad man på gården som hotar förbipasserande."],
    en: ["There is a violent argument in the neighbouring flat and I can hear shouting.", "A drunk man in the yard is threatening passers-by."]
  }
};

/** The copilot's detectors for acts that are not questions or instructions. */
export const detectors = {
  /** Cue that an operator turn is repeating something back for confirmation. */
  readBackCue: patterns(
    "varmista\\p{L}*|toista\\p{L}*|onko\\s+oikein|täsmääkö",
    "upprepar|stämmer\\s+det|är\\s+det\\s+rätt|för\\s+att\\s+vara\\s+säker",
    "confirm\\p{L}*|correct|to\\s+be\\s+sure|repeat"
  ),
  affirmative: patterns("kyllä|joo|juuri\\s+niin|oikein|täsmää", "ja|stämmer|precis|rätt", "yes|yeah|correct|right"),
  /** A reply that starts with a refusal is not a confirmation, even if it later says "right". */
  negative: {
    fi: /^\s*ei(?![\p{L}\p{N}])/iu,
    sv: /^\s*nej(?![\p{L}\p{N}])/iu,
    en: /^\s*no(?![\p{L}\p{N}])/iu
  } as Localised<RegExp>,
  alarmAnnouncement: patterns(
    "hälytän|lähetän\\s+(?:apua|ambulanssin|poliisin|pelastus\\p{L}*)",
    "jag\\s+larmar|skickar\\s+(?:ambulans|polis|hjälp)",
    "(?:sending|alerting|dispatching)\\s+(?:an?\\s+|the\\s+)?\\p{L}+"
  ),
  /** A street name (at least four letters) followed by a house number. */
  address: /(?<![\p{L}\p{N}])\p{Lu}\p{Ll}{3,}(?:-\p{L}+)?\s\d{1,3}[A-Z]?(?![\p{L}\p{N}])/u,
  /** A ten-digit Finnish mobile number, with optional spaces or hyphens. */
  phone: /(?<![\d+])0\d{2}[\s-]?\d{3}[\s-]?\d{4}(?!\d)/u
};

export interface SyntheticAddress {
  street: { fi: string; sv?: string };
  number: number;
  city: { fi: string; sv?: string };
}

export const syntheticAddresses: readonly SyntheticAddress[] = [
  { street: { fi: "Mannerheimintie", sv: "Mannerheimvägen" }, number: 20, city: { fi: "Helsinki", sv: "Helsingfors" } },
  { street: { fi: "Aleksanterinkatu", sv: "Alexandersgatan" }, number: 15, city: { fi: "Helsinki", sv: "Helsingfors" } },
  { street: { fi: "Hämeentie", sv: "Tavastvägen" }, number: 45, city: { fi: "Helsinki", sv: "Helsingfors" } },
  { street: { fi: "Yliopistonkatu", sv: "Universitetsgatan" }, number: 18, city: { fi: "Turku", sv: "Åbo" } },
  { street: { fi: "Hovioikeudenpuistikko", sv: "Hovrättsesplanaden" }, number: 14, city: { fi: "Vaasa", sv: "Vasa" } },
  { street: { fi: "Kauppakatu" }, number: 24, city: { fi: "Kuopio" } },
  { street: { fi: "Kauppurienkatu" }, number: 7, city: { fi: "Oulu" } },
  { street: { fi: "Yrjönkatu" }, number: 11, city: { fi: "Pori" } }
];

export const bilingualAddresses: readonly SyntheticAddress[] = syntheticAddresses.filter((address) => address.street.sv !== undefined);

const digitWords: Localised<readonly string[]> = {
  fi: ["nolla", "yksi", "kaksi", "kolme", "neljä", "viisi", "kuusi", "seitsemän", "kahdeksan", "yhdeksän"],
  sv: ["noll", "ett", "två", "tre", "fyra", "fem", "sex", "sju", "åtta", "nio"],
  en: ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]
};

/** A speech recogniser sometimes writes digits as words; the copilot's phone detector does not read those. */
export const spokenDigits = (phone: string, language: QaLanguage): string =>
  phone.split(/\s+/u).map((group) => [...group].map((digit) => digitWords[language][Number(digit)]).join(" ")).join(", ");

/** A speech recogniser sometimes splits a compound street name ("Mannerheimin tie"). */
export const splitCompound = (address: string): string =>
  address.replace(/(tie|katu|kuja|puistikko|vägen|gatan|esplanaden)(?= \d)/u, " $1");

export const fill = (template: string, values: Readonly<Record<string, string | number>>): string =>
  template.replace(/\{(\w+)\}/gu, (_match, key: string) => String(values[key] ?? ""));
