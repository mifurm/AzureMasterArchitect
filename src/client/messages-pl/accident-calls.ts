// Polish text for what the two road-accident calls put on screen. Every English key is in messages.scenarios.ts, in the
// order given here. Every line of the calls is read from its English text, so the Polish here is a reading of the English
// line (the Ukrainian originals are in src/server/data/accident-scenarios.ts and are not translated).
export default {
  // The names of the calls, the instructor's list and the library of examples
  "Road accident": "Wypadek drogowy",
  "Ukrainian road accident": "Wypadek drogowy po ukraińsku",
  "English emergency — road accident": "Zgłoszenie alarmowe w języku angielskim – wypadek drogowy",
  "An English-speaking caller reports a collision on a ring road with an unresponsive driver and a smell of petrol.": "Dzwoniący mówiący po angielsku zgłasza kolizję na obwodnicy; kierowca nie reaguje, czuć zapach benzyny.",
  "Ukrainian emergency — road accident": "Zgłoszenie alarmowe w języku ukraińskim – wypadek drogowy",
  "A Ukrainian-speaking caller reports that a car has hit a cyclist, who is lying in the road.": "Dzwoniący mówiący po ukraińsku zgłasza, że samochód potrącił rowerzystę, który leży na jezdni.",

  // Findings
  "Van and car collision": "Zderzenie vana z samochodem osobowym",
  "Driver not moving": "Kierowca się nie porusza",
  "Kehä III, Jumbo exit, Vantaa": "Kehä III, zjazd Jumbo, Vantaa",
  "Kehä III, Jumbo exit, 01510 Vantaa": "Kehä III, zjazd Jumbo, 01510 Vantaa",
  "Smell of petrol": "Zapach benzyny",
  "Caller cannot tell": "Dzwoniący nie potrafi powiedzieć",
  "A lot of blood reported": "Zgłoszono dużo krwi",
  "Others at the scene": "Inne osoby na miejscu",
  "Someone screaming": "Ktoś krzyczy",
  "Driver not responding; girl trapped in the other car": "Kierowca nie reaguje; dziewczynka uwięziona w drugim samochodzie",
  "Cyclist hit by a car": "Rowerzysta potrącony przez samochód",
  "Cyclist not moving": "Rowerzysta się nie porusza",
  "Casualty lying in the road": "Poszkodowany leży na jezdni",
  "A child crying, the driver shouting": "Dziecko płacze, kierowca krzyczy",
  "One cyclist, bleeding and not answering": "Jeden rowerzysta, krwawi i nie odpowiada",

  // Protocol questions, why they are asked, and the names of the checks
  "Where exactly is the accident: which road or street, and what landmark is nearby?": "Gdzie dokładnie doszło do wypadku: na której drodze lub ulicy i jaki punkt orientacyjny jest w pobliżu?",
  "Is the scene safe from traffic, fuel and fire, and is anyone trapped?": "Czy miejsce zdarzenia jest bezpieczne pod względem ruchu, paliwa i ognia oraz czy ktoś jest uwięziony?",
  "Is the injured person breathing normally, and is there heavy bleeding?": "Czy osoba poszkodowana oddycha normalnie i czy silnie krwawi?",
  "No unit can be proposed until one place is verified.": "Nie można zaproponować jednostki, dopóki nie zostanie zweryfikowane jedno miejsce.",
  "Hazards and trapped people decide which units are needed and where the caller must stand.": "Zagrożenia i osoby uwięzione decydują o tym, jakie jednostki są potrzebne i gdzie ma stać dzwoniący.",
  "Breathing and bleeding decide what the operator tells the caller until help arrives.": "Oddychanie i krwawienie decydują o tym, co operator mówi dzwoniącemu do czasu przyjazdu pomocy.",
  "Accident location check": "Sprawdzenie miejsca wypadku",
  "Scene hazard check": "Sprawdzenie zagrożeń na miejscu zdarzenia",
  "Casualty check": "Sprawdzenie osoby poszkodowanej",

  // What the units can do
  "trauma care": "opieka urazowa",
  "Nearest available ALS unit for a casualty who is not responding": "Najbliższa dostępna jednostka ALS dla osoby poszkodowanej, która nie reaguje",
  "Rescue and fire cover for a trapped person and a smell of petrol": "Ratownictwo i zabezpieczenie przeciwpożarowe dla osoby uwięzionej i zapachu benzyny",
  "Scene safety for a casualty lying in the road": "Zabezpieczenie miejsca zdarzenia, w którym poszkodowany leży na jezdni",

  // The incident record
  "injured": "ranny",
  "unresponsive person": "osoba niereagująca",
  "cyclist injured": "ranny rowerzysta",
  "Caller reports that a van has hit a car on a ring road. The driver is not moving or answering, a girl is trapped in the other car, and there is a smell of petrol.": "Dzwoniący zgłasza, że van uderzył w samochód osobowy na obwodnicy. Kierowca nie porusza się i nie odpowiada, dziewczynka jest uwięziona w drugim samochodzie i czuć zapach benzyny.",
  "Witness reports that a car has hit a cyclist, who is lying in the road, bleeding and not answering. A child is crying and the driver is shouting.": "Świadek zgłasza, że samochód potrącił rowerzystę, który leży na jezdni, krwawi i nie odpowiada. Dziecko płacze, a kierowca krzyczy.",
  "Sarah Mitchell, callback +358 40 555 0151": "Sarah Mitchell, numer do oddzwonienia +358 40 555 0151",
  "Oksana Melnyk, callback +358 41 555 0152": "Oksana Melnyk, numer do oddzwonienia +358 41 555 0152",
  "Driver not responding; a girl trapped in the other car; someone else screaming": "Kierowca nie reaguje; dziewczynka uwięziona w drugim samochodzie; ktoś jeszcze krzyczy",
  "One cyclist, bleeding and not answering; a crying child and the shouting driver at the scene": "Jeden rowerzysta, krwawi i nie odpowiada; płaczące dziecko i krzyczący kierowca na miejscu",
  "Smell of petrol reported; fuel leak not confirmed": "Zgłoszono zapach benzyny; wyciek paliwa niepotwierdzony",
  "Casualty lying in the road by a tram stop": "Poszkodowany leży na jezdni przy przystanku tramwajowym",
  "Ambulance and rescue unit proposed; dispatch requires operator approval": "Zaproponowano ambulans i jednostkę ratowniczą; dysponowanie wymaga zatwierdzenia przez operatora",
  "Ambulance and rescue unit proposed; closed without an operator decision": "Zaproponowano ambulans i jednostkę ratowniczą; zamknięto bez decyzji operatora",
  "Ambulance and police patrol proposed; dispatch requires operator approval": "Zaproponowano ambulans i patrol policji; dysponowanie wymaga zatwierdzenia przez operatora",
  "Ambulance and police patrol proposed; closed without an operator decision": "Zaproponowano ambulans i patrol policji; zamknięto bez decyzji operatora",
  "Injured person's breathing": "Oddychanie osoby poszkodowanej",

  // Audit events
  "English detected; streaming transcript confidence 94%.": "Wykryto język angielski; pewność transkrypcji strumieniowej 94%.",
  "Ukrainian detected; streaming transcript confidence 93%.": "Wykryto język ukraiński; pewność transkrypcji strumieniowej 93%.",
  "Ukrainian translated": "Przetłumaczono z języka ukraińskiego",
  "Road-accident pathway selected from approved corpus.": "Wybrano ścieżkę dla wypadku drogowego z zatwierdzonego zbioru.",
  "Road and landmark matched one synthetic authoritative candidate.": "Drogę i punkt orientacyjny dopasowano do jednego syntetycznego, urzędowego kandydata.",
  "Хямеентіє resolved to authoritative Finnish street name Hämeentie.": "Nazwę Хямеентіє dopasowano do urzędowej fińskiej nazwy ulicy Hämeentie.",
  "Scene hazard flagged": "Oznaczono zagrożenie na miejscu zdarzenia",
  "Smell of petrol reported; the operator is prompted to keep the caller away from the vehicles and the fuel.": "Zgłoszono zapach benzyny; operator otrzymuje podpowiedź, aby odsunąć dzwoniącego od pojazdów i paliwa.",
  "Casualty lying in the road; the operator is prompted to tell the caller not to move the casualty.": "Poszkodowany leży na jezdni; operator otrzymuje podpowiedź, aby polecić dzwoniącemu, żeby nie przemieszczał poszkodowanego.",
  "MED-402 ranked first by eligibility, capability, distance, and availability.": "MED-402 – pierwsze miejsce w rankingu według kwalifikowalności, możliwości, odległości i dostępności.",
  "86% complete; two fields remain unconfirmed.": "Kompletność 86%; dwa pola pozostają niepotwierdzone.",

  // What is said on the two calls
  "Emergency centre. What has happened?": "Centrum alarmowe, co się stało?",
  "There's been a crash! A van hit a car, and the driver, he's not moving!": "Doszło do wypadku! Van uderzył w samochód, a kierowca się nie rusza!",
  "I am sending help now. Where exactly are you? Which road?": "Już wysyłam pomoc. Gdzie dokładnie Państwo się znajdują? Na której drodze?",
  "It's the ring road, Kehä Three! Near the Jumbo shopping centre, in Vantaa! Please hurry!": "To obwodnica, Kehä III! Niedaleko centrum handlowego Jumbo w Vantaa! Proszę się pospieszyć!",
  "Ring III by Jumbo, Vantaa. Stay on the line. Is the driver breathing?": "Kehä III przy Jumbo, Vantaa. Proszę zostać na linii. Czy kierowca oddycha?",
  "I can't tell! There is blood everywhere, and I can smell petrol! Oh God, there's someone screaming!": "Nie wiem! Wszędzie jest krew i czuję zapach benzyny! O Boże, ktoś krzyczy!",
  "Keep away from the vehicles and the fuel. An ambulance and a rescue unit are on their way. What is your name?": "Proszę trzymać się z dala od pojazdów i paliwa. Ambulans i jednostka ratownicza są w drodze. Proszę podać swoje imię i nazwisko.",
  "Sarah Mitchell. Please, they have to come now, he is not answering me!": "Sarah Mitchell. Proszę, oni muszą przyjechać teraz, on mi nie odpowiada!",
  "They are coming, Sarah. Is anyone else hurt?": "Jadą, Sarah. Czy ktoś jeszcze jest ranny?",
  "A girl in the other car, she is crying and she can't get out! Oh, I can hear the sirens!": "Dziewczynka w drugim samochodzie, płacze i nie może wyjść! Och, słyszę syreny!",
  "Good. Stay somewhere safe. Help is almost there.": "Dobrze. Proszę zostać w bezpiecznym miejscu. Pomoc jest już prawie na miejscu.",
  "Help! A car has hit a cyclist! He is lying in the road and not moving!": "Pomocy! Samochód potrącił rowerzystę! Leży na jezdni i się nie rusza!",
  "Help is already on its way. Give the exact address. Where are you?": "Pomoc już jedzie. Proszę podać dokładny adres. Gdzie Państwo się znajdują?",
  "Hämeentie 38, Helsinki! By the tram stop! Faster, please!": "Hämeentie 38, Helsinki! Przy przystanku tramwajowym! Szybciej, proszę!",
  "Is he breathing? Is there blood?": "Czy oddycha? Czy jest krew?",
  "I don't know! There is a lot of blood! A child is crying, the driver is shouting! I don't know what to do!": "Nie wiem! Jest dużo krwi! Dziecko płacze, kierowca krzyczy! Nie wiem, co robić!",
  "Do not move him. Stay on the line. The ambulance is already coming. What is your name?": "Proszę go nie ruszać. Proszę zostać na linii. Karetka już jedzie. Proszę podać swoje imię i nazwisko.",
  "Oksana Melnyk. Please, faster, he is not answering!": "Oksana Melnyk. Proszę, szybciej, on nie odpowiada!",
  "Help is almost there, Oksana. Stay near him.": "Pomoc jest już prawie na miejscu, Oksano. Proszę zostać przy nim.",
  "Yes, yes! I can hear the siren!": "Tak, tak! Słyszę syrenę!"
} satisfies Record<string, string>;
