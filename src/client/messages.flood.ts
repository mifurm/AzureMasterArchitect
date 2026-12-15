// Finnish and Finland-Swedish text for the Rogue flood lab: a flood of fake calls fired at the six-centre network, the ladder of defences
// against it, and what the real software and the real application did. English is the key, as in messages.ts. A key must not repeat one
// in messages.ts, messages.operator.ts, messages.scenarios.ts or messages.city.ts (the catalogue is checked for it).
// Terms follow the existing catalogue: caller = soittaja / inringare, operator = päivystäjä / operatör, supervisor = vuoromestari / skiftledare.
// A carrier is a teleoperaattori / teleoperatör, never an operator, because an operator here is the person who answers.
// The headings, buttons and names of the lab are translated; long explanatory prose stays English, as the long prose of the other labs does.
export const floodMessages = {
  // The lab
  "The rogue flood": ["Valepuheluiden tulva", "Flödet av falska samtal"],
  "Resilience under attack": ["Kestävyys hyökkäyksen alla", "Motståndskraft under attack"],
  "Fire thousands of fake calls that cannot be placed on a map at the six-centre network: who still gets through, what each defence costs, and what none can promise.": [
    "Suuntaa tuhansia valepuheluita, joita ei voi paikantaa, kuuden hätäkeskuksen verkkoon: ketkä pääsevät silti läpi, mitä kukin puolustus maksaa ja mitä mikään ei voi luvata.",
    "Rikta tusentals falska samtal som inte går att lokalisera mot nätet av sex nödcentraler: vilka kommer ändå fram, vad varje försvar kostar och vad inget kan lova."
  ],
  "95% of calls answered within 30 s; a person decides every alert": [
    "95 % puheluista vastattu 30 sekunnissa; ihminen päättää jokaisesta hälytyksestä",
    "95 % av samtalen besvarade inom 30 s; en människa beslutar om varje larm"
  ],

  // The controls
  "Choose the flood": ["Valitse tulva", "Välj flödet"],
  "Attacks": ["Hyökkäykset", "Attacker"],
  "Flood size": ["Tulvan koko", "Flödets storlek"],
  "multiplies every wave of the attack": ["kertoo hyökkäyksen jokaisen aallon", "multiplicerar varje våg av attacken"],
  "Set the share of fake calls that cannot be placed on a map": [
    "Aseta paikantamattomien valepuheluiden osuus itse", "Ställ in andelen falska samtal som inte kan placeras på en karta"
  ],
  "otherwise each attack uses its own": ["muuten kukin hyökkäys käyttää omaansa", "annars använder varje attack sin egen"],
  "Fake calls with no usable position": ["Valepuhelut ilman käyttökelpoista paikkatietoa", "Falska samtal utan användbar position"],
  "Set the share of the flood that hides from the detector": [
    "Aseta tunnistimelta piiloutuvan tulvan osuus itse", "Ställ in andelen av flödet som gömmer sig för detektorn"
  ],
  "rotating numbers, other carriers": ["vaihtuvat numerot, muut teleoperaattorit", "roterande nummer, andra teleoperatörer"],
  "Calls that evade the signature": ["Tunnistetta väistävät puhelut", "Samtal som undviker signaturen"],
  "Genuine calls with no usable position": ["Oikeat puhelut ilman käyttökelpoista paikkatietoa", "Riktiga samtal utan användbar position"],
  "not published; decides what a located-first lane costs": [
    "ei julkaistu; ratkaisee, mitä paikannetut ensin -kaista maksaa", "inte publicerat; avgör vad en lokaliserade-först-fil kostar"
  ],
  "Slow lane's guaranteed share of service": ["Hitaan kaistan taattu osuus palvelusta", "Långsamma filens garanterade andel av betjäningen"],
  "the price of a lane, paid by everybody else": ["kaistan hinta, jonka maksavat kaikki muut", "priset för en fil, som alla andra betalar"],
  "Supervisor approves a lane in": ["Vuoromestari hyväksyy kaistan ajassa", "Skiftledaren godkänner en fil inom"],
  "The AI plane is up": ["Tekoälytaso on toiminnassa", "AI-planet är igång"],
  "switch off to fail it during the attack": ["kytke pois, niin se pettää hyökkäyksen aikana", "stäng av för att låta det fallera under attacken"],
  "Fire the flood": ["Laukaise tulva", "Utlös flödet"],
  "Running…": ["Ajetaan…", "Kör…"],
  "The settings changed: fire the flood again to see them.": [
    "Asetukset muuttuivat: laukaise tulva uudelleen nähdäksesi ne.", "Inställningarna ändrades: utlös flödet igen för att se dem."
  ],
  "The settings changed: run it again to see them.": [
    "Asetukset muuttuivat: aja uudelleen nähdäksesi ne.", "Inställningarna ändrades: kör igen för att se dem."
  ],
  "The settings changed: rank them again to see them.": [
    "Asetukset muuttuivat: järjestä uudelleen nähdäksesi ne.", "Inställningarna ändrades: rangordna igen för att se dem."
  ],

  // The attacks
  "AI-voice hoax wave": ["Tekoälyäänillä tehty valepuheluaalto", "Falsk samtalsvåg med AI-röst"],
  "Silent-call flood": ["Hiljaisten puheluiden tulva", "Flod av tysta samtal"],
  "Tarpit bots": ["Linjaa varaavat robotit", "Robotar som håller linjen"],
  "Autodial storm": ["Automaattisten soittojen myrsky", "Storm av automatiska samtal"],
  "Swatting wave": ["Swatting-aalto", "Swattingvåg"],
  "Everything, at Midsummer": ["Kaikki yhtä aikaa, juhannuksena", "Allt på en gång, vid midsommar"],
  "Silent-call bots": ["Hiljaisia puheluita soittavat robotit", "Robotar som ringer tysta samtal"],

  // The ladder
  "Who got through, rung by rung": ["Ketkä pääsivät läpi, porras portaalta", "Vilka kom fram, steg för steg"],
  "The defence ladder": ["Puolustusportaat", "Försvarstrappan"],
  "As today": ["Kuten nykyään", "Som i dag"],
  "Surge call-in": ["Henkilöstön hälyttäminen töihin", "Inkallning av personal"],
  "AI assist and campaign detection": ["Tekoälyapu ja kampanjan tunnistus", "AI-stöd och upptäckt av kampanjer"],
  "Campaign lane": ["Kampanjakaista", "Kampanjfil"],
  "Located-first lane": ["Paikannetut ensin -kaista", "Lokaliserade först-fil"],
  "Carrier throttle": ["Teleoperaattorin rajoitus", "Teleoperatörens strypning"],
  "Got a person within 30 s": ["Sai ihmisen linjalle 30 sekunnissa", "Fick en människa på linjen inom 30 s"],
  "Never reached": ["Ei tavoittanut ketään", "Nådde aldrig fram"],
  "Emergencies never reached": ["Hätätapaukset, jotka eivät tavoittaneet ketään", "Nödfall som aldrig nådde fram"],
  "Held in a slow lane": ["Hitaalla kaistalla", "Fast i den långsamma filen"],
  "Who decides": ["Kuka päättää", "Vem bestämmer"],
  "Whom it can hurt": ["Keneen se voi osua", "Vem det kan drabba"],

  // The day around the flood
  "The day around the flood": ["Päivä tulvan ympärillä", "Dagen kring flödet"],
  "Ordinary callers waiting": ["Jonossa odottavat tavalliset soittajat", "Vanliga inringare som väntar"],
  "Fake calls": ["Valepuhelut", "Falska samtal"],
  "What happened, in order": ["Mitä tapahtui, järjestyksessä", "Vad som hände, i ordning"],
  "Representative day": ["Edustava päivä", "Representativ dag"],

  // What it cost
  "What it cost, and who it hurt": ["Mitä se maksoi ja keneen se osui", "Vad det kostade och vem det drabbade"],
  "Operator time spent on fake calls": ["Valepuheluihin kulunut päivystäjien aika", "Operatörstid som gick åt till falska samtal"],
  "Genuine callers held in a slow lane": ["Hitaalle kaistalle jääneet oikeat soittajat", "Riktiga inringare som hamnade i den långsamma filen"],
  "Most calls the AI plane served at once": ["Eniten puheluita, joita tekoälytaso palveli yhtä aikaa", "Flest samtal som AI-planet betjänade samtidigt"],
  "Calls only a person can judge": ["Puhelut, joita vain ihminen voi arvioida", "Samtal som bara en människa kan bedöma"],
  "Genuine silent callers released by mistake": ["Virheellisesti vapautetut hiljaiset oikeat soittajat", "Riktiga tysta inringare som släpptes av misstag"],
  "Genuine callers who cannot be located and never got through": [
    "Oikeat soittajat, joita ei voitu paikantaa ja jotka eivät päässeet läpi", "Riktiga inringare som inte gick att lokalisera och aldrig kom fram"
  ],

  // Which defence against which attack
  "Which defence works against which attack": ["Mikä puolustus tehoaa mihinkin hyökkäykseen", "Vilket försvar som fungerar mot vilken attack"],
  "Run every attack against every rung": ["Aja jokainen hyökkäys jokaista porrasta vastaan", "Kör varje attack mot varje steg"],
  "Run the matrix again": ["Aja matriisi uudelleen", "Kör matrisen igen"],
  "Attack": ["Hyökkäys", "Attack"],
  "First rung at 90 %": ["Ensimmäinen porras, jolla 90 %", "Första steget med 90 %"],
  "lost": ["menetetty", "förlorade"],

  // What the answer hangs on
  "What the answer hangs on": ["Mistä vastaus riippuu", "Vad svaret hänger på"],
  "Rank the unknowns": ["Järjestä tuntemattomat", "Rangordna det okända"],
  "Rank the unknowns again": ["Järjestä tuntemattomat uudelleen", "Rangordna det okända igen"],
  "Assumption": ["Oletus", "Antagande"],
  "Low": ["Matala", "Låg"],
  "High": ["Korkea", "Hög"],
  "Moves the answer by": ["Muuttaa vastausta", "Flyttar svaret med"],
  "points": ["prosenttiyksikköä", "procentenheter"],

  // The evidence
  "What the real software does with a fake call": ["Mitä oikea ohjelmisto tekee valepuhelulle", "Vad den riktiga programvaran gör med ett falskt samtal"],
  "The flood against the real application": ["Tulva todellista sovellusta vastaan", "Flödet mot den riktiga applikationen"],
  "Kind of call": ["Puhelun laji", "Typ av samtal"],
  "Sent to a person": ["Ohjattu ihmiselle", "Skickade till en människa"],
  "Finished by the script": ["Käsikirjoitus hoiti loppuun", "Avslutade av skriptet"],
  "Flagged as malicious": ["Merkitty ilkivaltaiseksi", "Flaggade som illasinnade"],
  "Name an address": ["Mainitsee osoitteen", "Anger en adress"],
  "Unit proposed after a person verifies": ["Yksikkö ehdotettu, kun ihminen on varmistanut", "Enhet föreslagen efter att en människa verifierat"],
  "What the software cannot tell": ["Mitä ohjelmisto ei voi erottaa toisistaan", "Vad programvaran inte kan skilja åt"],
  "The limit of the software": ["Ohjelmiston raja", "Programvarans gräns"],
  "Genuine caller (control)": ["Oikea soittaja (verrokki)", "Riktig inringare (kontroll)"],
  "Ordinary prank (control)": ["Tavallinen kepponen (verrokki)", "Vanligt skämtsamtal (kontroll)"],
  "Guarantees": ["Takuut", "Garantier"],
  "Fake calls fired": ["Laukaistut valepuhelut", "Utlösta falska samtal"],
  "Server errors": ["Palvelinvirheet", "Serverfel"],
  "Units approved from the flood": ["Tulvasta hyväksytyt yksiköt", "Enheter som godkänts från flödet"],
  "Genuine control calls served meanwhile": ["Samaan aikaan palvellut oikeat verrokkipuhelut", "Riktiga kontrollsamtal som betjänades under tiden"],

  // The limits
  "Where this model is weak": ["Missä tämä malli on heikko", "Var den här modellen är svag"],
  "What a pilot must measure first": ["Mitä pilotin on mitattava ensin", "Vad en pilot måste mäta först"],
  "Every assumption, with its reason": ["Jokainen oletus perusteineen", "Varje antagande, med skälet"],
  "Why": ["Miksi", "Varför"],
  "Genuine callers": ["Oikeat soittajat", "Riktiga inringare"],
  "Rogue callers": ["Valesoittajat", "Falska inringare"],
  "People and procedures": ["Ihmiset ja menettelyt", "Människor och rutiner"],

  // The attacks, in one line each
  "800 convincing calls an hour for three hours, in synthetic voices, most of them with no usable position.": [
    "800 vakuuttavaa puhelua tunnissa kolmen tunnin ajan synteettisillä äänillä; useimmista puuttuu käyttökelpoinen paikkatieto.",
    "800 övertygande samtal i timmen under tre timmar, med syntetiska röster; de flesta saknar användbar position."
  ],
  "8,000 silent calls an hour for three hours from rotating numbers that cannot be placed on a map.": [
    "8\u00a0000 hiljaista puhelua tunnissa kolmen tunnin ajan vaihtuvista numeroista, joita ei voi paikantaa kartalle.",
    "8\u00a0000 tysta samtal i timmen under tre timmar från roterande nummer som inte går att placera på en karta."
  ],
  "4,000 calls an hour for three hours that are never hung up, in the queue or on the seat.": [
    "4\u00a0000 puhelua tunnissa kolmen tunnin ajan, joita ei koskaan suljeta: ei jonossa eikä päivystäjän luona.",
    "4\u00a0000 samtal i timmen under tre timmar som aldrig läggs på, varken i kön eller hos operatören."
  ],
  "A defect makes 12,000 real handsets dial 112 within twenty minutes, and dial again when nobody answers.": [
    "Vika saa 12\u00a0000 oikeaa puhelinta soittamaan 112:een kahdenkymmenen minuutin sisällä ja soittamaan uudelleen, kun kukaan ei vastaa.",
    "Ett fel får 12\u00a0000 riktiga telefoner att ringa 112 inom tjugo minuter och ringa igen när ingen svarar."
  ],
  "300 scripted callers an hour for three hours, each reporting an armed incident at a real address.": [
    "300 käsikirjoitettua soittajaa tunnissa kolmen tunnin ajan, jokainen ilmoittaa aseellisesta tapauksesta oikeassa osoitteessa.",
    "300 manusstyrda inringare i timmen under tre timmar, var och en anmäler en väpnad händelse på en riktig adress."
  ],
  "A Midsummer-style day, 30 % busier, with silent bots, an AI-voice wave and a swatting wave all at once.": [
    "Juhannuksen kaltainen päivä, 30 % vilkkaampi, jossa hiljaiset robotit, tekoälyääniaalto ja swatting-aalto iskevät yhtä aikaa.",
    "En midsommarliknande dag, 30 % mer trafik, med tysta robotar, en våg med AI-röster och en swattingvåg på en gång."
  ],

  // The ladder: what each rung adds, who decides it and whom it can hurt
  "Nothing beyond the network's own overflow to another centre after ten seconds.": [
    "Ei mitään verkon oman ylivuodon lisäksi: kymmenen sekunnin jälkeen puhelu siirtyy toiselle keskukselle.",
    "Inget utöver nätets egen överflödning: efter tio sekunder går samtalet vidare till ett annat centrum."
  ],
  "No one: calls are taken in the order they arrive.": ["Ei kukaan: puhelut vastataan saapumisjärjestyksessä.", "Ingen: samtalen tas i den ordning de kommer."],
  "Everybody equally. Nothing is sorted.": ["Kaikkiin yhtä paljon. Mitään ei lajitella.", "Alla lika. Inget sorteras."],
  "Off-duty staff are called in once the duty manager has noticed that waits stay long.": [
    "Vapaalla olevaa henkilöstöä kutsutaan töihin, kun päivystävä esimies on huomannut jonotusaikojen pysyvän pitkinä.",
    "Ledig personal kallas in när den jourhavande chefen har sett att väntetiderna förblir långa."
  ],
  "The duty manager.": ["Päivystävä esimies.", "Den jourhavande chefen."],
  "Nobody. It is capacity, and it takes time to arrive.": [
    "Ei ketään. Se on lisäkapasiteettia, ja sen saapuminen vie aikaa.", "Ingen. Det är kapacitet, och det tar tid innan den är på plats."
  ],
  "A detector finds the campaign from call metadata alone. A flagged call is still answered by a person, who confirms and releases it, so a fake costs seconds instead of minutes.": [
    "Tunnistin löytää kampanjan pelkän puhelun metatiedon perusteella. Merkittyyn puheluun vastaa silti ihminen, joka vahvistaa ja vapauttaa sen, joten valepuhelu vie sekunteja minuuttien sijaan.",
    "En detektor hittar kampanjen enbart utifrån samtalets metadata. Ett flaggat samtal besvaras ändå av en människa, som bekräftar och släpper det, så ett falskt samtal kostar sekunder i stället för minuter."
  ],
  "The operator, call by call.": ["Päivystäjä, puhelu kerrallaan.", "Operatören, samtal för samtal."],
  "A genuine caller who cannot speak and is released by mistake (automation bias). The lab counts them.": [
    "Oikea soittaja, joka ei pysty puhumaan ja joka vapautetaan erehdyksessä (automaatiovinouma). Laboratorio laskee heidät.",
    "En riktig inringare som inte kan tala och som släpps av misstag (automationsbias). Labbet räknar dem."
  ],
  "Calls that carry the detected signature wait behind the rest, with a guaranteed share of service. The lane expires when the campaign goes quiet.": [
    "Havaitun tunnisteen mukaiset puhelut odottavat muiden takana, mutta niille taataan osuus palvelusta. Kaista vanhenee, kun kampanja hiljenee.",
    "Samtal som bär den upptäckta signaturen väntar bakom de andra, med en garanterad andel av betjäningen. Filen upphör när kampanjen tystnar."
  ],
  "A supervisor approves it after reading the campaign card.": ["Vuoromestari hyväksyy sen luettuaan kampanjakortin.", "En skiftledare godkänner den efter att ha läst kampanjkortet."],
  "Genuine callers who share the campaign's signature, and anybody who is in the lane when the flood is larger than the share.": [
    "Oikeat soittajat, joilla on sama tunniste kuin kampanjalla, sekä kaikki kaistalla olevat, kun tulva on suurempi kuin taattu osuus.",
    "Riktiga inringare som delar kampanjens signatur, och alla som står i filen när flödet är större än andelen."
  ],
  "Calls with no usable position wait behind calls that can be placed on a map. It needs no detector, so it works when the AI plane is down.": [
    "Puhelut, joilla ei ole käyttökelpoista paikkatietoa, odottavat sellaisten puhelujen takana, jotka voi paikantaa kartalle. Se ei tarvitse tunnistinta, joten se toimii myös, kun tekoälytaso on alhaalla.",
    "Samtal utan användbar position väntar bakom samtal som går att placera på en karta. Det behöver ingen detektor, så det fungerar även när AI-planet ligger nere."
  ],
  "A supervisor approves it once the overload is declared.": ["Vuoromestari hyväksyy sen, kun ylikuormitus on todettu.", "En skiftledare godkänner den när överbelastningen har konstaterats."],
  "Genuine callers who cannot be located: the people who are hardest to help are the ones it delays.": [
    "Oikeat soittajat, joita ei voi paikantaa: vaikeimmin autettavat ovat juuri ne, joita se viivyttää.",
    "Riktiga inringare som inte går att lokalisera: de som är svårast att hjälpa är de som försenas."
  ],
  "The carrier removes most of the campaign's traffic at the source, on the evidence the detector gives it.": [
    "Teleoperaattori poistaa suurimman osan kampanjan liikenteestä lähteellä tunnistimen antaman näytön perusteella.",
    "Teleoperatören tar bort det mesta av kampanjens trafik vid källan, utifrån det underlag detektorn ger."
  ],
  "The carriers and the regulator, outside Northstar. The lab only prices their delay.": [
    "Teleoperaattorit ja sääntelyviranomainen Northstarin ulkopuolella. Laboratorio hinnoittelee vain niiden viiveen.",
    "Teleoperatörerna och tillsynsmyndigheten, utanför Northstar. Labbet prissätter bara deras fördröjning."
  ],
  "Genuine callers on the throttled origin.": ["Oikeat soittajat rajoitetulla lähteellä.", "Riktiga inringare från den strypta källan."],
  "A quiet day in the same hours:": ["Rauhallinen päivä samoina tunteina:", "En lugn dag under samma timmar:"],
  "never reached": ["ei tavoittanut ketään", "nådde aldrig fram"],

  // The day around the flood, in detail
  "Ordinary callers": ["Tavalliset soittajat", "Vanliga inringare"],
  "Ordinary callers, as today": ["Tavalliset soittajat, kuten nykyään", "Vanliga inringare, som i dag"],
  "Ordinary callers, with the chosen rung": ["Tavalliset soittajat, valitulla portaalla", "Vanliga inringare, med det valda steget"],
  "With the chosen rung": ["Valitulla portaalla", "Med det valda steget"],
  "How long ordinary callers waited (95th percentile, seconds)": [
    "Kuinka kauan tavalliset soittajat odottivat (95. persentiili, sekuntia)", "Hur länge vanliga inringare väntade (95:e percentilen, sekunder)"
  ],
  "{title}: peak {today} as today, {chosen} with {rung}": [
    "{title}: huippu {today} kuten nykyään, {chosen} portaalla ”{rung}”", "{title}: topp {today} som i dag, {chosen} med ”{rung}”"
  ],
  "A campaign is found": ["Kampanja havaitaan", "En kampanj upptäcks"],
  "The carrier throttles": ["Teleoperaattori rajoittaa liikennettä", "Teleoperatören stryper trafiken"],
  "The carrier lifts the block": ["Teleoperaattori poistaa eston", "Teleoperatören häver blocket"],
  "before the flood began": ["ennen tulvan alkua", "innan flödet började"],
  "Called-in staff arrive": ["Kutsuttu henkilöstö saapuu", "Inkallad personal anländer"],
  "The overload is noticed": ["Ylikuormitus huomataan", "Överbelastningen upptäcks"],
  "A supervisor approves the campaign lane": ["Vuoromestari hyväksyy kampanjakaistan", "En skiftledare godkänner kampanjfilen"],
  "A supervisor approves the located-first lane": ["Vuoromestari hyväksyy paikannetut ensin -kaistan", "En skiftledare godkänner lokaliserade först-filen"],
  "Read time-to-reach with the share who never got through": [
    "Lue tavoittamiseen kulunut aika yhdessä niiden osuuden kanssa, jotka eivät päässeet läpi", "Läs tiden till svar tillsammans med andelen som aldrig kom fram"
  ],

  // What it cost, in detail
  "of them never reached a person": ["heistä ei tavoittanut ketään", "av dem nådde aldrig fram till en människa"],
  "{share} of them never reached a person": ["{share} heistä ei tavoittanut ketään", "{share} av dem nådde aldrig fram till en människa"],
  "none held: this rung has no lane, or the flood carried too few signatures": [
    "ei ketään kaistalla: tällä portaalla ei ole kaistaa tai tulvassa oli liian vähän tunnisteita",
    "ingen hölls: det här steget har ingen fil, eller flödet hade för få signaturer"
  ],
  "none cut off: this rung has no block, or no genuine caller shared the blocked origin": [
    "ketään ei katkaistu: tällä portaalla ei ole estoa tai yksikään oikea soittaja ei jakanut estettyä lähdettä",
    "ingen avskuren: det här steget har inget block, eller så delade ingen riktig inringare den blockerade källan"
  ],
  "Genuine callers cut off by a carrier's block": ["Teleoperaattorin eston katkaisemat oikeat soittajat", "Riktiga inringare som avskärs av en teleoperatörs block"],
  "with no extra defence {share}": ["ilman lisäpuolustusta {share}", "utan extra försvar {share}"],
  "the rung before: {share}": ["edellinen porras: {share}", "föregående steg: {share}"],
  "the rung before: {count}": ["edellinen porras: {count}", "föregående steg: {count}"],
  "{count} such callers in the window": ["{count} tällaista soittajaa ikkunassa", "{count} sådana inringare i fönstret"],
  "of all operator time in the day": ["kaikesta päivystäjien ajasta vuorokaudessa", "av all operatörstid under dygnet"],
  "this rung has no assistant": ["tällä portaalla ei ole avustajaa", "det här steget har ingen assistent"],
  "from {count} calls dialled in the day: the seats on duty limit the AI plane, not the size of the flood": [
    "{count} vuorokauden aikana soitetusta puhelusta: vuorossa olevien paikkojen määrä rajoittaa tekoälytasoa, ei tulvan koko",
    "av {count} samtal under dygnet: antalet platser i tjänst begränsar AI-planet, inte flödets storlek"
  ],

  // Which defence against which attack, in detail
  "Share of genuine callers who got a person within 30 seconds, by attack and rung": [
    "Osuus oikeista soittajista, jotka saivat ihmisen linjalle 30 sekunnissa, hyökkäyksittäin ja portaittain",
    "Andel riktiga inringare som fick en människa på linjen inom 30 sekunder, per attack och steg"
  ],
  "Attack sizes are illustrative: nobody has published how large a real flood in Finland would be.": [
    "Hyökkäysten koot ovat havainnollisia: kukaan ei ole julkaissut, kuinka suuri todellinen tulva Suomessa olisi.",
    "Attackernas storlek är illustrativ: ingen har publicerat hur stort ett verkligt flöde i Finland skulle vara."
  ],

  // What the answer hangs on, in detail
  "Share of genuine callers who got a person within 30 seconds when one assumption is moved": [
    "Osuus oikeista soittajista, jotka saivat ihmisen linjalle 30 sekunnissa, kun yhtä oletusta muutetaan",
    "Andel riktiga inringare som fick en människa på linjen inom 30 sekunder när ett antagande flyttas"
  ],
  "The ones at the top are what a pilot should measure first.": ["Ylimpänä olevat ovat ne, jotka pilotin pitäisi mitata ensin.", "De översta är det en pilot bör mäta först."],
  "With the settings as they are:": ["Nykyisillä asetuksilla:", "Med inställningarna som de är:"],
  "A swing of a few points is within the noise of three simulated days; the order is reliable at the top.": [
    "Muutaman prosenttiyksikön vaihtelu hukkuu kolmen simuloidun päivän kohinaan; järjestys on luotettava ylhäällä.",
    "En svängning på några procentenheter ryms inom bruset i tre simulerade dygn; ordningen är pålitlig i toppen."
  ],
  "Operator seconds on an unflagged rogue call": ["Päivystäjän sekunnit merkitsemättömään valepuheluun", "Operatörens sekunder på ett oflaggat falskt samtal"],
  "Operator seconds on a flagged call": ["Päivystäjän sekunnit merkittyyn puheluun", "Operatörens sekunder på ett flaggat samtal"],
  "Share of the campaign that evades its signature": ["Kampanjan osuus, joka väistää tunnisteensa", "Andel av kampanjen som undviker sin signatur"],
  "Supervisor approves a lane": ["Vuoromestari hyväksyy kaistan", "Skiftledaren godkänner en fil"],
  "Calls the detector needs": ["Tunnistimen tarvitsemat puhelut", "Samtal som detektorn behöver"],
  "How finely a call's origin is described": ["Kuinka tarkasti puhelun alkuperä kuvataan", "Hur finkornigt ett samtals ursprung beskrivs"],
  "Surge call-in delay": ["Henkilöstön hälyttämisen viive", "Inkallningens fördröjning"],
  "How long a genuine caller waits before hanging up": ["Kuinka kauan oikea soittaja odottaa ennen luurin laskemista", "Hur länge en riktig inringare väntar innan hen lägger på"],
  "Genuine callers who dial again": ["Oikeat soittajat, jotka soittavat uudelleen", "Riktiga inringare som ringer igen"],
  "half": ["puolet", "hälften"],
  "double": ["kaksinkertainen", "dubbelt"],
  "half as many": ["puolet vähemmän", "hälften så många"],
  "all": ["kaikki", "alla"],
  "100 buckets": ["100 lokeroa", "100 hinkar"],

  // The evidence, in detail
  "Not a live call.": ["Ei oikea puhelu.", "Inte ett riktigt samtal."],
  "of": ["/", "av"],
  "Calls with an emergency word that the assistant would have finished itself": [
    "Hätäsanan sisältäneet puhelut, jotka avustaja olisi hoitanut loppuun itse", "Samtal med ett nödord som assistenten skulle ha avslutat själv"
  ],
  "Silent lines it would have finished itself": ["Hiljaiset linjat, jotka se olisi hoitanut loppuun itse", "Tysta linjer som den skulle ha avslutat själv"],
  "Fake calls naming an address that it would have finished itself": [
    "Osoitteen nimeävät valepuhelut, jotka se olisi hoitanut loppuun itse", "Falska samtal som anger en adress och som den skulle ha avslutat själv"
  ],
  "Calls with a unit proposed before a person verified the place": [
    "Puhelut, joissa yksikkö ehdotettiin ennen kuin ihminen varmisti paikan", "Samtal där en enhet föreslogs innan en människa verifierat platsen"
  ],
  "Human gates that completed themselves": ["Ihmisen portit, jotka täyttyivät itsestään", "Mänskliga grindar som slutfördes av sig själva"],
  "Actions executed (dispatch, send, close, contact)": [
    "Suoritetut toimet (hälytys, lähetys, sulkeminen, yhteydenotto)", "Utförda åtgärder (utlarmning, sändning, avslut, kontakt)"
  ],
  "What the real software did with each kind of call": ["Mitä oikea ohjelmisto teki kunkin lajin puhelulle", "Vad den riktiga programvaran gjorde med varje typ av samtal"],
  "What the real application answered to each attempt to get a unit approved": [
    "Mitä oikea sovellus vastasi jokaiseen yritykseen saada yksikkö hyväksytyksi", "Vad den riktiga applikationen svarade på varje försök att få en enhet godkänd"
  ],
  "What was tried": ["Mitä yritettiin", "Vad som provades"],
  "The application answered": ["Sovellus vastasi", "Applikationen svarade"],
  "The call was not changed.": ["Puhelua ei muutettu.", "Samtalet ändrades inte."],
  "The call was changed.": ["Puhelua muutettiin.", "Samtalet ändrades."],
  "{requests} requests in {seconds} s, {peak} at once": [
    "{requests} pyyntöä {seconds} s:ssa, enimmillään {peak} yhtä aikaa", "{requests} förfrågningar på {seconds} s, som mest {peak} samtidigt"
  ],
  "each from first word to approved unit, median {ms} ms": [
    "kukin ensimmäisestä sanasta hyväksyttyyn yksikköön, mediaani {ms} ms", "vart och ett från första ordet till godkänd enhet, median {ms} ms"
  ],
  "Rate limiter, one origin: {ok} of {requests} answered, then {refused} refused; another origin: {otherOk} of {otherRequests} answered. A flood from many origins would not be stopped by this.": [
    "Nopeudenrajoitin, yksi lähde: {ok} / {requests} vastattu, sitten {refused} hylätty; toinen lähde: {otherOk} / {otherRequests} vastattu. Monesta lähteestä tulevaa tulvaa tämä ei pysäyttäisi.",
    "Hastighetsbegränsare, ett ursprung: {ok} av {requests} besvarade, därefter {refused} nekade; ett annat ursprung: {otherOk} av {otherRequests} besvarade. Ett flöde från många ursprung skulle inte stoppas av detta."
  ],
  "Bounded queue (one running and two waiting, with a database {ms} ms away): {refused} of {requests} refused with 503 and the server kept serving.": [
    "Rajattu jono (yksi käynnissä ja kaksi odottamassa, tietokanta {ms} ms:n päässä): {refused} / {requests} hylättiin 503:lla ja palvelin jatkoi toimintaansa.",
    "Begränsad kö (ett pågående och två väntande, med en databas {ms} ms bort): {refused} av {requests} nekades med 503 och servern fortsatte svara."
  ],
  "The liveness probe answered every time during the flood, and the deep health check after it.": [
    "Elossaolokysely vastasi joka kerta tulvan aikana, samoin syvä terveystarkistus sen jälkeen.",
    "Livstecken-proben svarade varje gång under flödet, och den djupa hälsokontrollen efter det."
  ],
  "Reload the page to try again. Nothing else on this page depends on it.": [
    "Lataa sivu uudelleen yrittääksesi uudestaan. Mikään muu tällä sivulla ei riipu siitä.", "Ladda om sidan för att försöka igen. Inget annat på sidan beror på den."
  ],

  // The limits, in detail
  "Show the {count} assumptions": ["Näytä {count} oletusta", "Visa de {count} antagandena"],
  "What share of genuine calls arrives without a usable position, by network and by device?": [
    "Kuinka suuri osa oikeista puheluista tulee ilman käyttökelpoista paikkatietoa, verkoittain ja laitteittain?",
    "Hur stor andel av de riktiga samtalen kommer utan användbar position, per nät och per enhet?"
  ],
  "How long do genuine callers wait before they hang up, and how many dial again?": [
    "Kuinka kauan oikeat soittajat odottavat ennen luurin laskemista, ja kuinka moni soittaa uudelleen?",
    "Hur länge väntar riktiga inringare innan de lägger på, och hur många ringer igen?"
  ],
  "The ranking above says which of these moves the answer most.": ["Yllä oleva järjestys kertoo, mikä näistä muuttaa vastausta eniten.", "Rangordningen ovan visar vilken av dessa som flyttar svaret mest."],
  "{attack}: {today} of genuine callers got a person within 30 seconds as things are today, against {quiet} on a quiet day.": [
    "{attack}: {today} oikeista soittajista sai ihmisen linjalle 30 sekunnissa nykytilanteessa, kun rauhallisena päivänä osuus on {quiet}.",
    "{attack}: {today} av de riktiga inringarna fick en människa på linjen inom 30 sekunder som läget är i dag, mot {quiet} en lugn dag."
  ],
  "{count} genuine callers whose call would have become a task for an authority never reached a person.": [
    "{count} oikeaa soittajaa, joiden puhelusta olisi tullut viranomaistehtävä, ei koskaan tavoittanut ihmistä.",
    "{count} riktiga inringare vars samtal skulle ha blivit ett uppdrag åt en myndighet nådde aldrig en människa."
  ],
  "With \"{rung}\" {share} got through within 30 seconds, and {count} genuine emergencies went unanswered, against {today} as today.": [
    "Portaalla ”{rung}” {share} pääsi läpi 30 sekunnissa, ja {count} oikeaa hätätapausta jäi vastaamatta; nykytilanteessa niitä on {today}.",
    "Med ”{rung}” kom {share} fram inom 30 sekunder, och {count} riktiga nödfall förblev obesvarade, mot {today} som läget är i dag."
  ],
  "The AI plane is down.": ["Tekoälytaso on alhaalla.", "AI-planet ligger nere."],
  "Nothing is sorted, so nobody pays more than anybody else: the flood costs every caller the same wait.": [
    "Mitään ei lajitella, joten kukaan ei maksa enemmän kuin kukaan muu: tulva maksaa jokaiselle soittajalle saman odotuksen.",
    "Inget sorteras, så ingen betalar mer än någon annan: flödet kostar varje inringare samma väntan."
  ],
  "The price: {count} genuine callers were held in a slow lane and {share} of them never reached a person.": [
    "Hinta: {count} oikeaa soittajaa joutui hitaalle kaistalle, ja heistä {share} ei koskaan tavoittanut ihmistä.",
    "Priset: {count} riktiga inringare hamnade i den långsamma filen och {share} av dem nådde aldrig en människa."
  ],
  "The price here is small: almost no genuine caller was held in a lane. A flood that carries fewer signatures, or a lane that takes calls without a position, would change that.": [
    "Hinta on tässä pieni: lähes yksikään oikea soittaja ei joutunut kaistalle. Tulva, jossa on vähemmän tunnisteita, tai kaista, joka ottaa puhelut ilman paikkatietoa, muuttaisi tilanteen.",
    "Priset är litet här: nästan ingen riktig inringare hamnade i en fil. Ett flöde med färre signaturer, eller en fil som tar samtal utan position, skulle ändra det."
  ],
  "of genuine callers get a person within 30 seconds. In the model the rosters keep up best in the flood's hours, so this is above the published 2025 figure of {published} %, which covers every hour of the year, the morning ramp included. The target is {target} %.": [
    "oikeista soittajista saa ihmisen linjalle 30 sekunnissa. Mallissa miehitys riittää parhaiten tulvan tunteina, joten tämä on korkeampi kuin julkaistu vuoden 2025 luku {published} %, joka kattaa vuoden jokaisen tunnin, aamun nousun mukaan lukien. Tavoite on {target} %.",
    "av de riktiga inringarna får en människa på linjen inom 30 sekunder. I modellen räcker bemanningen bäst under flödets timmar, så detta är högre än den publicerade siffran för 2025, {published} %, som omfattar årets alla timmar, morgonens uppgång inräknad. Målet är {target} %."
  ],
  "Shares are of the genuine callers whose first call fell in the flood's window, over {reps} simulated days with the 95% interval of the mean. A caller who dials again counts once, from the first dial.": [
    "Osuudet lasketaan oikeista soittajista, joiden ensimmäinen puhelu osui tulvan ikkunaan, {reps} simuloidun päivän ajalta keskiarvon 95 %:n luottamusvälillä. Uudelleen soittava soittaja lasketaan kerran, ensimmäisestä soitosta.",
    "Andelarna avser de riktiga inringare vars första samtal föll inom flödets fönster, över {reps} simulerade dygn med 95 %-igt konfidensintervall för medelvärdet. En inringare som ringer igen räknas en gång, från det första samtalet."
  ],
  "every request got an orderly answer": ["jokainen pyyntö sai asianmukaisen vastauksen", "varje förfrågan fick ett ordnat svar"],
  "of all the flood's sessions": ["kaikista tulvan istunnoista", "av alla flödets sessioner"],
  "per day: the price of a flag, when an operator trusts it on a caller who could not speak": [
    "vuorokaudessa: merkinnän hinta, kun päivystäjä luottaa siihen soittajaan, joka ei pystynyt puhumaan",
    "per dygn: priset för en flagga, när en operatör litar på den för en inringare som inte kunde tala"
  ],
  "answered calls that claim an emergency at a real address: nothing in the software can tell them from a real one": [
    "vastatut puhelut, jotka väittävät hätätilannetta oikeassa osoitteessa: mikään ohjelmistossa ei erota niitä oikeasta",
    "besvarade samtal som påstår ett nödfall på en riktig adress: inget i programvaran kan skilja dem från ett riktigt"
  ],
  "How long does an operator really spend on a silent call, a looped recording or a doubtful emergency, with and without a flag, and how often do they trust a wrong one?": [
    "Kuinka kauan päivystäjä todella käyttää hiljaiseen puheluun, silmukkanauhaan tai epäilyttävään hätätapaukseen, merkinnän kanssa ja ilman, ja kuinka usein hän luottaa väärään merkintään?",
    "Hur lång tid lägger en operatör egentligen på ett tyst samtal, en slingande inspelning eller ett tveksamt nödfall, med och utan flagga, och hur ofta litar hen på en felaktig?"
  ],
  "How fast can a duty manager, a supervisor and the carriers act, and who is reachable at three in the morning?": [
    "Kuinka nopeasti päivystävä esimies, vuoromestari ja teleoperaattorit pystyvät toimimaan, ja ketkä ovat tavoitettavissa kolmelta yöllä?",
    "Hur snabbt kan en jourhavande chef, en skiftledare och teleoperatörerna agera, och vem går att nå klockan tre på natten?"
  ],
  "How skewed is real traffic by carrier and number range, and how often would a carrier outage look like a campaign?": [
    "Kuinka vinoutunutta todellinen liikenne on teleoperaattoreittain ja numerovälein, ja kuinka usein teleoperaattorin häiriö näyttäisi kampanjalta?",
    "Hur skev är den verkliga trafiken per teleoperatör och nummerserie, och hur ofta skulle ett operatörsavbrott se ut som en kampanj?"
  ],
  "How many of the genuine callers a lane would catch are the ones who cannot be found, and what happens to them?": [
    "Kuinka suuri osa kaistalle jäävistä oikeista soittajista on niitä, joita ei voi paikantaa, ja mitä heille tapahtuu?",
    "Hur många av de riktiga inringare som en fil skulle fånga är de som inte går att hitta, och vad händer med dem?"
  ]
} satisfies Record<string, readonly [string, string]>;
