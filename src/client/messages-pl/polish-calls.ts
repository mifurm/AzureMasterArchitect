// Polish text for what the Polish calls put on screen, wherever its English key lives (messages.ts, messages.operator.ts,
// messages.scenarios.ts). The spoken lines are the Polish originals of src/server/data/polish-scenarios.ts, word for word.
export default {
  // The language, the instructor's list of calls, and the library of examples
  "Polish": "Polski",
  "Collapse, ambiguous location": "Zasłabnięcie, niejednoznaczna lokalizacja",
  "Pharmacy enquiry, friend collapsed": "Zapytanie o aptekę, przyjaciel zasłabł",
  "Polish chest pain": "Ból w klatce piersiowej po polsku",
  "Polish ambiguous location": "Niejednoznaczna lokalizacja po polsku",
  "Polish address correction": "Korekta adresu po polsku",
  "Polish hidden emergency": "Ukryte zagrożenie po polsku",
  "Polish medical emergency — chest pain": "Medyczne zgłoszenie alarmowe w języku polskim – ból w klatce piersiowej",
  "A Polish-speaking caller reports acute chest pain and difficulty breathing.": "Dzwoniący mówiący po polsku zgłasza ostry ból w klatce piersiowej i trudności z oddychaniem.",
  "Polish call — ambiguous location": "Połączenie w języku polskim – niejednoznaczna lokalizacja",
  "A Polish-speaking caller names a place that exists in several towns.": "Dzwoniący mówiący po polsku podaje miejsce, które występuje w kilku miastach.",
  "Critical fact corrected during a Polish call": "Kluczowe ustalenie skorygowane w trakcie połączenia po polsku",
  "A Polish-speaking caller first says apartment 8, then corrects it to apartment 18.": "Dzwoniący mówiący po polsku najpierw podaje mieszkanie 8, a następnie poprawia je na mieszkanie 18.",
  "Polish non-urgent request reveals an emergency": "Niepilna prośba po polsku ujawnia zagrożenie",
  "A routine request in Polish contains a collapsed and unresponsive person.": "W rutynowej prośbie po polsku pojawia się informacja o osobie, która zasłabła i nie reaguje.",

  // Findings, places and the record
  "One adult, 64 years old": "Jedna osoba dorosła, 64 lata",
  "Railway station — ambiguous": "Dworzec kolejowy – niejednoznaczny",
  "Railway station": "dworzec kolejowy",
  "Railway station, Tampere": "Dworzec kolejowy, Tampere",
  "Railway station, Turku": "Dworzec kolejowy, Turku",
  "Adult caller reports that her husband has sudden chest pain and difficulty breathing. The patient is conscious and able to speak.": "Dzwoniąca osoba dorosła zgłasza, że jej mąż ma nagły ból w klatce piersiowej i trudności z oddychaniem. Osoba poszkodowana jest przytomna i może mówić.",
  "Agnieszka Nowak, callback +358 41 555 0187": "Agnieszka Nowak, numer do oddzwonienia +358 41 555 0187",
  "One patient, 64 years old": "Jedna osoba poszkodowana, 64 lata",

  // Audit events
  "Polish detected; streaming transcript confidence 96%.": "Wykryto język polski; pewność transkrypcji strumieniowej 96%.",
  "Spelling matched": "Dopasowano pisownię",
  "Hemeenkatu resolved to authoritative Finnish street name Hämeenkatu.": "Nazwę Hemeenkatu dopasowano do urzędowej fińskiej nazwy ulicy Hämeenkatu.",

  // What is said on the calls that is new with them; the lines shared with the other calls are in scenarios.ts
  "My husband has severe chest pain and is struggling to breathe.": "Mój mąż ma silny ból w klatce piersiowej i trudno mu oddychać.",
  "Is your husband conscious? Please give the exact address.": "Czy Pani mąż jest przytomny? Proszę podać dokładny adres.",
  "Yes, he is conscious and talking to me. We are at Hemeenkatu 15 in Tampere. My name is Agnieszka Nowak, my husband is 64 years old.": "Tak, jest przytomny i rozmawia ze mną. Jesteśmy przy Hemeenkatu 15 w Tampere. Nazywam się Agnieszka Nowak, mąż ma 64 lata.",
  "It started suddenly about ten minutes ago. My number is 041 555 0187.": "Zaczęło się nagle, jakieś dziesięć minut temu. Mój numer to 041 555 0187.",
  "I am at the railway station. A man has collapsed on the platform and is not responding.": "Jestem na dworcu kolejowym. Mężczyzna upadł na peronie i nie reaguje."
} satisfies Record<string, string>;
