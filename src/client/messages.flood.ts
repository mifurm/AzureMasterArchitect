// Finnish and Finland-Swedish text for the Rogue flood lab: a flood of fake calls fired at the six-centre network, the ladder of defences
// against it, and what the real software and the real application did. English is the key, as in messages.ts. A key must not repeat one
// in messages.ts, messages.operator.ts, messages.scenarios.ts or messages.city.ts (the catalogue is checked for it).
// Terms follow the existing catalogue: caller = soittaja / inringare, operator = päivystäjä / operatör, supervisor = vuoromestari / skiftledare.
// A carrier is a teleoperaattori / teleoperatör, never an operator, because an operator here is the person who answers.
// The headings, buttons, sentences built from numbers, the caveats, the presenter's notes, what the recording tried and the table of
// assumptions (its values by the rules of showcase/flood/values.ts) are translated. The only English that stays is what the
// application itself answered in the recording, and the names of files and commands.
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
  "What a fake call costs an operator": ["Mitä valepuhelu maksaa päivystäjälle", "Vad ett falskt samtal kostar en operatör"],
  "assumed, and the answer hangs on it most: it scales the seconds of every fake call, flagged or not": [
    "oletus, ja vastaus riippuu siitä eniten: se skaalaa jokaisen valepuhelun sekunnit, merkitty tai ei",
    "ett antagande som svaret hänger mest på: det skalar sekunderna för varje falskt samtal, flaggat eller inte"
  ],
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
  "The AI plane is up": ["Tekoälytaso on toiminnassa", "AI-lagret är igång"],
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
  "No extra defence": ["Ei lisäpuolustusta", "Inget extra försvar"],
  "Surge call-in": ["Henkilöstön hälyttäminen töihin", "Inkallning av personal"],
  "AI assist and campaign detection": ["Tekoälyapu ja kampanjan tunnistus", "AI-stöd och upptäckt av kampanjer"],
  "Campaign lane": ["Kampanjakaista", "Kampanjfil"],
  "Located-first lane": ["Paikannetut ensin -kaista", "Lokaliserade först-fil"],
  "Carrier throttle": ["Teleoperaattorin rajoitus", "Teleoperatörens strypning"],
  "Got a person within 30 s": ["Sai ihmisen linjalle 30 sekunnissa", "Fick en människa på linjen inom 30 s"],
  "Never reached": ["Ei tavoittanut ketään", "Nådde aldrig fram"],
  "Needed a unit, never reached": ["Yksikköä tarvinneet, joita ei tavoitettu", "Behövde en enhet, nåddes aldrig"],
  "The count of callers who needed a unit is of the callers whose call would have become a task for an authority, in the same window, per simulated day.": [
    "Yksikköä tarvinneiden soittajien määrä tarkoittaa soittajia, joiden puhelusta olisi tullut viranomaistehtävä, samassa ikkunassa simuloitua päivää kohti.",
    "Antalet inringare som behövde en enhet avser de inringare vars samtal skulle ha blivit ett uppdrag åt en myndighet, i samma fönster, per simulerat dygn."
  ],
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
  "Most calls the AI plane served at once": ["Eniten puheluita, joita tekoälytaso palveli yhtä aikaa", "Flest samtal som AI-lagret betjänade samtidigt"],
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
  "point": ["prosenttiyksikkö", "procentenhet"],

  // The evidence
  "What the real software does with a fake call": ["Mitä oikea ohjelmisto tekee valepuhelulle", "Vad den riktiga programvaran gör med ett falskt samtal"],
  "The flood against the real application": ["Tulva todellista sovellusta vastaan", "Flödet mot den riktiga applikationen"],
  "Kind of call": ["Puhelun laji", "Typ av samtal"],
  "Finished by the script": ["Päätetty valmiilla vastauksella", "Avslutade med färdigt svar"],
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
    "Inget utöver nätets eget överspill: efter tio sekunder går samtalet vidare till ett annat centrum."
  ],
  "No one: calls are taken in the order they arrive.": ["Ei kukaan: puhelut vastataan saapumisjärjestyksessä.", "Ingen: samtalen tas i den ordning de kommer."],
  "Everybody equally. Nothing is sorted.": ["Kaikkiin yhtä paljon. Mitään ei lajitella.", "Alla lika. Inget sorteras."],
  "Off-duty staff are called in once the duty manager has noticed that too few calls are being answered within 30 seconds.": [
    "Vapaalla olevaa henkilöstöä kutsutaan töihin, kun päivystävä esimies on huomannut, ettei riittävän moneen puheluun vastata 30 sekunnissa.",
    "Ledig personal kallas in när den jourhavande chefen har sett att för få samtal besvaras inom 30 sekunder."
  ],
  "The duty manager.": ["Päivystävä esimies.", "Den jourhavande chefen."],
  "Nobody. It is capacity, and it takes time to arrive.": [
    "Ei ketään. Se on lisäkapasiteettia, ja sen saapuminen vie aikaa.", "Ingen. Det är kapacitet, och det tar tid innan den är på plats."
  ],
  "A detector finds the campaign from call metadata alone. A flagged call is still answered by a person, who confirms and releases it: a silent or looped call then costs seconds instead of a minute, and a convincing hoax only a little less than before, because a person still has to judge it.": [
    "Tunnistin löytää kampanjan pelkän puhelun metatiedon perusteella. Merkittyyn puheluun vastaa silti ihminen, joka vahvistaa ja vapauttaa sen: hiljainen tai silmukalla toistuva puhelu vie silloin sekunteja minuutin sijaan ja vakuuttava huijaus vain hieman vähemmän kuin ennen, koska ihmisen on silti arvioitava se.",
    "En detektor hittar kampanjen enbart utifrån samtalets metadata. Ett flaggat samtal besvaras ändå av en människa, som bekräftar och släpper det: ett tyst eller upprepat samtal kostar då sekunder i stället för en minut, och ett övertygande falsklarm bara något mindre än förut, eftersom en människa ändå måste bedöma det."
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
  "Genuine callers who come from the same origin as the campaign (the same carrier or number range), however few or many they are.": [
    "Oikeat soittajat, jotka tulevat samasta lähteestä kuin kampanja (sama teleoperaattori tai numerovälit), olivatpa heitä vähän tai paljon.",
    "Riktiga inringare som kommer från samma ursprung som kampanjen (samma teleoperatör eller nummerserie), oavsett hur få eller många de är."
  ],
  "Calls with no usable position wait behind calls that can be placed on a map. It needs no detector, so it works when the AI plane is down. It is lifted when the service level has been back to normal for a while.": [
    "Puhelut, joilla ei ole käyttökelpoista paikkatietoa, odottavat sellaisten puhelujen takana, jotka voi paikantaa kartalle. Se ei tarvitse tunnistinta, joten se toimii myös, kun tekoälytaso on alhaalla. Se puretaan, kun palvelutaso on ollut jonkin aikaa taas normaali.",
    "Samtal utan användbar position väntar bakom samtal som går att placera på en karta. Det behöver ingen detektor, så det fungerar även när AI-lagret ligger nere. Det hävs när servicenivån har varit normal igen en stund."
  ],
  "A supervisor approves it once the overload is declared.": ["Vuoromestari hyväksyy sen, kun ylikuormitus on todettu.", "En skiftledare godkänner den när överbelastningen har konstaterats."],
  "Genuine callers who cannot be located: the people who are hardest to help are the ones it delays.": [
    "Oikeat soittajat, joita ei voi paikantaa: vaikeimmin autettavat ovat juuri ne, joita se viivyttää.",
    "Riktiga inringare som inte går att lokalisera: de som är svårast att hjälpa är de som försenas."
  ],
  "The carrier removes most of the campaign's traffic at the source, on the evidence the detector gives it, and lifts the block when the calls have stopped.": [
    "Teleoperaattori poistaa suurimman osan kampanjan liikenteestä lähteellä tunnistimen antaman näytön perusteella ja poistaa eston, kun puhelut ovat loppuneet.",
    "Teleoperatören tar bort det mesta av kampanjens trafik vid källan, utifrån det underlag detektorn ger, och häver blocket när samtalen har upphört."
  ],
  "The carriers and the regulator, outside Northstar. The lab only prices their delay.": [
    "Teleoperaattorit ja sääntelyviranomainen Northstarin ulkopuolella. Laboratorio hinnoittelee vain niiden viiveen.",
    "Teleoperatörerna och tillsynsmyndigheten, utanför Northstar. Labbet prissätter bara deras fördröjning."
  ],
  "Genuine callers who share the throttled origin: the block removes most of their calls too, until the carrier lifts it.": [
    "Oikeat soittajat, jotka jakavat rajoitetun lähteen: esto poistaa myös suurimman osan heidän puheluistaan, kunnes teleoperaattori poistaa eston.",
    "Riktiga inringare som delar den strypta källan: blocket tar bort det mesta av deras samtal också, tills teleoperatören häver det."
  ],
  "A quiet day in the same hours:": ["Rauhallinen päivä samoina tunteina:", "En lugn dag under samma timmar:"],
  "never reached": ["ei tavoittanut ketään", "nådde aldrig fram"],

  // The day around the flood, in detail
  "Ordinary callers": ["Tavalliset soittajat", "Vanliga inringare"],
  "Ordinary callers, with no extra defence": ["Tavalliset soittajat, ilman lisäpuolustusta", "Vanliga inringare, utan extra försvar"],
  "Ordinary callers, with the chosen rung": ["Tavalliset soittajat, valitulla portaalla", "Vanliga inringare, med det valda steget"],
  "With no extra defence": ["Ilman lisäpuolustusta", "Utan extra försvar"],
  "With the chosen rung": ["Valitulla portaalla", "Med det valda steget"],
  "How long ordinary callers waited (95th percentile, seconds)": [
    "Kuinka kauan tavalliset soittajat odottivat (95. persentiili, sekuntia)", "Hur länge vanliga inringare väntade (95:e percentilen, sekunder)"
  ],
  "{title}: peak {today} with no extra defence, {chosen} with {rung}": [
    "{title}: huippu {today} ilman lisäpuolustusta, {chosen} portaalla ”{rung}”", "{title}: topp {today} utan extra försvar, {chosen} med ”{rung}”"
  ],
  "A campaign is found": ["Kampanja havaitaan", "En kampanj upptäcks"],
  "The carrier throttles": ["Teleoperaattori rajoittaa liikennettä", "Teleoperatören stryper trafiken"],
  "The carrier lifts the block": ["Teleoperaattori poistaa eston", "Teleoperatören häver blocket"],
  "before the flood began": ["ennen tulvan alkua", "innan flödet började"],
  "Called-in staff arrive": ["Kutsuttu henkilöstö saapuu", "Inkallad personal anländer"],
  "The overload is noticed": ["Ylikuormitus huomataan", "Överbelastningen upptäcks"],
  "A supervisor approves the campaign lane": ["Vuoromestari hyväksyy kampanjakaistan", "En skiftledare godkänner kampanjfilen"],
  "A supervisor approves the located-first lane": ["Vuoromestari hyväksyy paikannetut ensin -kaistan", "En skiftledare godkänner lokaliserade först-filen"],
  "Scroll sideways to see every column.": ["Vieritä sivulle nähdäksesi kaikki sarakkeet.", "Rulla i sidled för att se alla kolumner."],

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
    "av {count} samtal under dygnet: antalet platser i tjänst begränsar AI-lagret, inte flödets storlek"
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
  "The same is done for the price of the rung: the genuine callers its own lane, block or trusted flag left without a person. The ones at the top of each list are what a pilot should measure first.": [
    "Sama tehdään portaan hinnalle: oikeille soittajille, jotka sen oma kaista, este tai luotettu merkintä jätti ilman ihmistä. Kunkin listan ylimpänä olevat ovat ne, jotka pilotin pitäisi mitata ensin.",
    "Detsamma görs för stegets pris: de riktiga inringare som stegets egen fil, block eller betrodda flagga lämnade utan en människa. De översta i varje lista är det en pilot bör mäta först."
  ],
  "With the settings as they are:": ["Nykyisillä asetuksilla:", "Med inställningarna som de är:"],
  "A swing of a few points is within the noise of {reps} simulated days; only the top of each ranking is reliable.": [
    "Muutaman prosenttiyksikön vaihtelu hukkuu {reps} simuloidun päivän kohinaan; vain kunkin järjestyksen kärki on luotettava.",
    "En svängning på några procentenheter ryms inom bruset i {reps} simulerade dygn; bara toppen av varje rangordning är pålitlig."
  ],
  "Operator seconds on an unflagged rogue call": ["Päivystäjän sekunnit merkitsemättömään valepuheluun", "Operatörens sekunder på ett oflaggat falskt samtal"],
  "Operator seconds on a flagged call": ["Päivystäjän sekunnit merkittyyn puheluun", "Operatörens sekunder på ett flaggat samtal"],
  "Share of the campaign that evades its signature": ["Kampanjan osuus, joka väistää tunnisteensa", "Andel av kampanjen som undviker sin signatur"],
  "Supervisor approves a lane": ["Vuoromestari hyväksyy kaistan", "Skiftledaren godkänner en fil"],
  "Calls the detector needs": ["Tunnistimen tarvitsemat puhelut", "Samtal som detektorn behöver"],
  "How finely a call's origin is described": ["Kuinka tarkasti puhelun alkuperä kuvataan", "Hur finkornigt ett samtals ursprung beskrivs"],
  "Surge call-in delay": ["Henkilöstön hälyttämisen viive", "Inkallningens fördröjning"],
  "Service level that counts as an overload": ["Palvelutaso, jota pidetään ylikuormituksena", "Servicenivå som räknas som överbelastning"],
  "Volume above the usual that counts as a surge": ["Tavallista suurempi puhelumäärä, joka lasketaan piikiksi", "Volym över den vanliga som räknas som en topp"],
  "How long a genuine caller waits before hanging up": ["Kuinka kauan oikea soittaja odottaa ennen luurin laskemista", "Hur länge en riktig inringare väntar innan hen lägger på"],
  "Genuine callers who dial again": ["Oikeat soittajat, jotka soittavat uudelleen", "Riktiga inringare som ringer igen"],
  "half": ["puolet", "hälften"],
  "double": ["kaksinkertainen", "dubbelt"],
  "half as many": ["puolet vähemmän", "hälften så många"],
  "all": ["kaikki", "alla"],
  "100 buckets": ["100 lokeroa", "100 grupper"],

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
  "Human gates that completed themselves": ["Ihmisportit, jotka avautuivat ilman ihmistä", "Mänskliga grindar som öppnades utan en människa"],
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
  "each from first word to approved unit: median {ms} ms during the flood, {baseline} ms before it": [
    "kukin ensimmäisestä sanasta hyväksyttyyn yksikköön: mediaani {ms} ms tulvan aikana, {baseline} ms ennen sitä",
    "vart och ett från första ordet till godkänd enhet: median {ms} ms under flödet, {baseline} ms före det"
  ],
  "Rate limiter, one origin: {ok} of {requests} answered, then {refused} refused; another origin: {otherOk} of {otherRequests} answered. A flood from many origins would not be stopped by this.": [
    "Nopeudenrajoitin, yksi lähde: {ok} / {requests} vastattu, sitten {refused} hylätty; toinen lähde: {otherOk} / {otherRequests} vastattu. Monesta lähteestä tulevaa tulvaa tämä ei pysäyttäisi.",
    "Hastighetsbegränsare, ett ursprung: {ok} av {requests} besvarade, därefter {refused} nekade; ett annat ursprung: {otherOk} av {otherRequests} besvarade. Ett flöde från många ursprung skulle inte stoppas av detta."
  ],
  "Bounded queue (deliberately cut from 200 running and 2,000 waiting to one running and two waiting, with a database {ms} ms away, to show the mechanism): {refused} of {requests} requests, {inFlight} in flight at once, refused with 503 and the server kept serving. The main flood at the default limit shed nothing.": [
    "Rajattu jono (laskettu tarkoituksella 200 käynnissä olevasta ja 2 000 odottavasta yhteen käynnissä olevaan ja kahteen odottavaan, tietokanta {ms} ms:n päässä, mekanismin näyttämiseksi): {refused} / {requests} pyynnöstä, {inFlight} yhtä aikaa käynnissä, hylättiin 503:lla ja palvelin jatkoi toimintaansa. Varsinainen tulva ei oletusrajalla hylännyt mitään.",
    "Begränsad kö (avsiktligt sänkt från 200 pågående och 2 000 väntande till ett pågående och två väntande, med en databas {ms} ms bort, för att visa mekanismen): {refused} av {requests} förfrågningar, {inFlight} samtidigt pågående, nekades med 503 och servern fortsatte svara. Huvudflödet vid standardgränsen avvisade inget."
  ],
  "{refused} of the {attempted} turns of a genuine caller tried in the burst were refused too: the queue sheds load, and it does not know whose.": [
    "{refused} / {attempted} purskeen aikana yritetystä oikean soittajan vuorosta hylättiin myös: jono karsii kuormaa eikä tiedä, kenen.",
    "{refused} av de {attempted} turer som en riktig inringare försökte under skuren nekades också: kön skär bort last och vet inte vems."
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
  "How often does a convincing hoax without a handset position fool an operator into approving a unit, and how does that rate change under a flood?": [
    "Kuinka usein vakuuttava huijaus ilman päätelaitteen sijaintia harhauttaa päivystäjän hyväksymään yksikön, ja miten tämä osuus muuttuu tulvan aikana?",
    "Hur ofta lurar ett övertygande falsklarm utan mobilposition en operatör att godkänna en enhet, och hur ändras den andelen under ett flöde?"
  ],
  "The ranking above says which of these moves the answer most.": ["Yllä oleva järjestys kertoo, mikä näistä muuttaa vastausta eniten.", "Rangordningen ovan visar vilken av dessa som flyttar svaret mest."],
  "{attack}: with no extra defence {today} of genuine callers got a person within 30 seconds, against {quiet} on a quiet day.": [
    "{attack}: ilman lisäpuolustusta {today} oikeista soittajista sai ihmisen linjalle 30 sekunnissa, kun rauhallisena päivänä osuus on {quiet}.",
    "{attack}: utan extra försvar fick {today} av de riktiga inringarna en människa på linjen inom 30 sekunder, mot {quiet} en lugn dag."
  ],
  "Genuine callers whose call would have become a task for an authority and who never reached a person: {count}.": [
    "Oikeat soittajat, joiden puhelusta olisi tullut viranomaistehtävä ja jotka eivät koskaan tavoittaneet ihmistä: {count}.",
    "Riktiga inringare vars samtal skulle ha blivit ett uppdrag åt en myndighet och som aldrig nådde en människa: {count}."
  ],
  "With \"{rung}\" {share} got through within 30 seconds ({change} against the rung before it). Genuine callers who needed a unit and never reached a person: {count}, against {today} with no extra defence.": [
    "Portaalla ”{rung}” {share} pääsi läpi 30 sekunnissa ({change} edelliseen portaaseen verrattuna). Oikeat soittajat, jotka tarvitsivat yksikön mutta eivät koskaan tavoittaneet ihmistä: {count}, kun ilman lisäpuolustusta heitä on {today}.",
    "Med ”{rung}” kom {share} fram inom 30 sekunder ({change} jämfört med föregående steg). Riktiga inringare som behövde en enhet och aldrig nådde en människa: {count}, mot {today} utan extra försvar."
  ],
  "The AI plane is down.": ["Tekoälytaso on alhaalla.", "AI-lagret ligger nere."],
  "Nothing is sorted, so nobody pays more than anybody else: the flood costs every caller the same wait.": [
    "Mitään ei lajitella, joten kukaan ei maksa enemmän kuin kukaan muu: tulva maksaa jokaiselle soittajalle saman odotuksen.",
    "Inget sorteras, så ingen betalar mer än någon annan: flödet kostar varje inringare samma väntan."
  ],
  "This rung holds no genuine caller back: it has no lane and no block. It costs staff, and the waits of the callers behind the fakes.": [
    "Tämä porras ei pidätä yhtään oikeaa soittajaa: sillä ei ole kaistaa eikä estoa. Se maksaa henkilöstöä sekä valepuheluiden takana odottavien soittajien odotuksia.",
    "Det här steget håller inte tillbaka någon riktig inringare: det har varken fil eller block. Det kostar personal och de väntetider som inringare bakom de falska samtalen får."
  ],
  "The price: genuine callers held in a slow lane: {count}, of whom {share} never reached a person.": [
    "Hinta: hitaalle kaistalle joutuneet oikeat soittajat: {count}, joista {share} ei koskaan tavoittanut ihmistä.",
    "Priset: riktiga inringare som hamnade i den långsamma filen: {count}, varav {share} aldrig nådde en människa."
  ],
  "The price: genuine callers held in a slow lane: {count} ({before} on the rung before), of whom {share} never reached a person.": [
    "Hinta: hitaalle kaistalle joutuneet oikeat soittajat: {count} ({before} edellisellä portaalla), joista {share} ei koskaan tavoittanut ihmistä.",
    "Priset: riktiga inringare som hamnade i den långsamma filen: {count} ({before} på föregående steg), varav {share} aldrig nådde en människa."
  ],
  "Genuine callers cut off by a carrier's block, because they shared the blocked origin: {count}, of whom {share} never reached a person.": [
    "Teleoperaattorin eston katkaisemat oikeat soittajat, koska he jakoivat estetyn lähteen: {count}, joista {share} ei koskaan tavoittanut ihmistä.",
    "Riktiga inringare som avskars av en teleoperatörs block, eftersom de delade den blockerade källan: {count}, varav {share} aldrig nådde en människa."
  ],
  "No lane was set up: with the AI plane down nothing was detected, so nothing was held back and the rung did nothing.": [
    "Kaistaa ei perustettu: kun tekoälytaso oli alhaalla, mitään ei havaittu, joten mitään ei pidätetty, ja porras ei saanut aikaan mitään.",
    "Ingen fil inrättades: när AI-lagret låg nere upptäcktes ingenting, så ingenting hölls tillbaka och steget gjorde ingenting."
  ],
  "More genuine callers who needed a unit went unanswered than on the rung before it ({now} against {then}): a higher share is not always fewer people hurt.": [
    "Yksikköä tarvinneita oikeita soittajia jäi tavoittamatta enemmän kuin edellisellä portaalla ({now} vs. {then}): suurempi osuus ei aina tarkoita vähemmän vahinkoa kärsineitä.",
    "Fler riktiga inringare som behövde en enhet förblev obesvarade än på föregående steg ({now} mot {then}): en högre andel betyder inte alltid färre drabbade."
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
  "per day: the price of a flag, when an operator trusts it on a caller who could not speak": [
    "vuorokaudessa: merkinnän hinta, kun päivystäjä luottaa siihen soittajaan, joka ei pystynyt puhumaan",
    "per dygn: priset för en flagga, när en operatör litar på den för en inringare som inte kunde tala"
  ],
  "answered fake calls that name an address and have no handset position to compare it with: nothing in the software can tell them from a real one": [
    "vastatut valepuhelut, jotka nimeävät osoitteen ja joilla ei ole puhelimen paikannusta vertailtavaksi: mikään ohjelmistossa ei erota niitä oikeasta",
    "besvarade falska samtal som anger en adress och saknar telefonens position att jämföra med: inget i programvaran kan skilja dem från ett riktigt"
  ],
  "this rung has no assistant, so no call is flagged and none is released": [
    "tällä portaalla ei ole avustajaa, joten mitään puhelua ei merkitä eikä yhtään päästetä menemään",
    "det här steget har ingen assistent, så inget samtal flaggas och inget släpps"
  ],
  "in these days. A release needs a genuine caller who cannot speak, who shares the campaign's origin and whose call is flagged, and an operator who trusts the flag: rare by assumption, and not shown to be impossible": [
    "näinä päivinä. Vapauttaminen vaatii oikean soittajan, joka ei pysty puhumaan, joka tulee kampanjan alkuperästä ja jonka puhelu on merkitty, sekä päivystäjän, joka luottaa merkintään: oletuksen mukaan harvinaista, ei osoitettu mahdottomaksi",
    "under dessa dagar. Att släppa iväg någon kräver en riktig inringare som inte kan tala, som delar kampanjens ursprung och vars samtal är flaggat, och en operatör som litar på flaggan: sällsynt enligt antagandet, och inte visat vara omöjligt"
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
  ],

  // The page: running, the answer first, the words
  "Simulated day {done} of {of}": ["Simuloitu päivä {done} / {of}", "Simulerat dygn {done} av {of}"],
  "Running the flood: simulated day {done} of {of}": ["Tulvaa ajetaan: simuloitu päivä {done} / {of}", "Flödet körs: simulerat dygn {done} av {of}"],
  "Running… {done} of {of}": ["Ajetaan… {done} / {of}", "Kör… {done} av {of}"],
  "Genuine callers who share the campaign's origin": ["Oikeat soittajat, jotka jakavat kampanjan lähteen", "Riktiga inringare som delar kampanjens ursprung"],
  "a guess; decides who a campaign lane or a block catches by mistake": [
    "arvaus; ratkaisee, ketkä kampanjakaista tai esto vahingossa tavoittaa", "en gissning; avgör vilka en kampanjfil eller ett block av misstag träffar"
  ],
  "A model of the flood, on the assumptions listed below; read it with the rung you chose in the ladder.": [
    "Malli tulvasta, alla lueteltujen oletusten pohjalta; lue se yhdessä puolustusportaista valitsemasi portaan kanssa.",
    "En modell av flödet, byggd på antagandena nedan; läs den tillsammans med det steg du valde i försvarstrappan."
  ],
  "Words used on this page": ["Sivulla käytetyt sanat", "Ord som används på sidan"],
  "Fake call": ["Valepuhelu", "Falskt samtal"],
  "Signature": ["Tunniste", "Signatur"],
  "Rung": ["Porras", "Steg"],
  "Overload": ["Ylikuormitus", "Överbelastning"],
  "AI plane": ["Tekoälytaso", "AI-lagret"],
  "Flag": ["Merkintä", "Flagga"],
  "Carrier block": ["Teleoperaattorin este", "Teleoperatörens block"],
  "A call made to tie up the operators or to bring a response that nobody needs. The lab has five kinds, from a silent robot to a convincing hoax.": [
    "Puhelu, jonka tarkoitus on sitoa päivystäjät tai saada aikaan vastaus, jota kukaan ei tarvitse. Laboratoriossa on viisi lajia, hiljaisesta robotista vakuuttavaan huijaukseen.",
    "Ett samtal vars syfte är att binda upp operatörerna eller att utlösa en insats som ingen behöver. Labbet har fem sorter, från en tyst robot till ett övertygande falsklarm."
  ],
  "What the telephone network can say about where a call came from without anyone listening: the carrier and the number range. The lab sorts it into a few hundred buckets.": [
    "Se, mitä puhelinverkko voi kertoa puhelun alkuperästä kenenkään kuuntelematta: teleoperaattori ja numerovälit. Laboratorio lajittelee sen muutamaan sataan lokeroon.",
    "Vad telefonnätet kan säga om var ett samtal kommer ifrån utan att någon lyssnar: teleoperatören och nummerserien. Labbet sorterar det i några hundra grupper."
  ],
  "One step of the ladder of defences. Each rung includes everything below it.": [
    "Yksi puolustusportaiden porras. Jokainen porras sisältää kaiken sen alapuolella olevan.", "Ett steg i försvarstrappan. Varje steg omfattar allt under det."
  ],
  "The duty manager sees that too few calls have been answered in time, for a while, while many more calls than usual are coming in.": [
    "Päivystävä esimies huomaa, että liian harvaan puheluun on vastattu ajoissa jonkin aikaa, samalla kun puheluita tulee paljon tavallista enemmän.",
    "Den jourhavande chefen ser att för få samtal har besvarats i tid, under en stund, samtidigt som många fler samtal än vanligt kommer in."
  ],
  "The part of Northstar that listens to a copy of the calls a person has answered, and flags the doubtful ones. It never decides: a person confirms.": [
    "Northstarin osa, joka kuuntelee kopiota ihmisen vastaamista puheluista ja merkitsee epäilyttävät. Se ei koskaan päätä: ihminen vahvistaa.",
    "Den del av Northstar som lyssnar på en kopia av de samtal en människa har besvarat och flaggar de tveksamma. Den beslutar aldrig: en människa bekräftar."
  ],
  "The assistant's note to the operator that a call looks fake. The operator still answers the call and confirms it.": [
    "Avustajan huomautus päivystäjälle, että puhelu vaikuttaa valepuhelulta. Päivystäjä vastaa silti puheluun ja vahvistaa sen.",
    "Assistentens notering till operatören att ett samtal ser falskt ut. Operatören besvarar ändå samtalet och bekräftar det."
  ],
  "A queue behind the normal one for the calls that carry a detected signature, with a small guaranteed share of service so that nobody waits for ever.": [
    "Tavallisen jonon takana oleva jono puheluille, joilla on havaittu tunniste; sille taataan pieni osuus palvelusta, jotta kukaan ei odota ikuisesti.",
    "En kö bakom den vanliga för samtal som bär en upptäckt signatur, med en liten garanterad andel av betjäningen så att ingen väntar för evigt."
  ],
  "A queue behind the normal one for calls that cannot be placed on a map.": [
    "Tavallisen jonon takana oleva jono puheluille, joita ei voi paikantaa kartalle.", "En kö bakom den vanliga för samtal som inte går att placera på en karta."
  ],
  "The telephone carrier, not Northstar and not the Agency, stops forwarding most calls from one origin to 112, and lifts the block when the calls have stopped. It is a third party's act, and it also cuts off the genuine callers who share that origin.": [
    "Teleoperaattori, ei Northstar eikä virasto, lopettaa suurimman osan yhden alkuperän puheluista välittämisen numeroon 112 ja poistaa eston, kun puhelut ovat loppuneet. Se on kolmannen osapuolen toimi, ja se katkaisee myös ne oikeat soittajat, jotka jakavat saman alkuperän.",
    "Teleoperatören, inte Northstar och inte myndigheten, slutar vidarebefordra de flesta samtal från ett ursprung till 112 och häver blocket när samtalen har upphört. Det är en tredje parts handling, och den stänger också ute de riktiga inringare som delar det ursprunget."
  ],
  "Needed a unit": ["Tarvitsi yksikön", "Behövde en enhet"],
  "A genuine caller whose call would have become a task for an authority. It is not every genuine emergency, and not every task is one.": [
    "Oikea soittaja, jonka puhelusta olisi tullut viranomaistehtävä. Se ei ole jokainen oikea hätätapaus, eikä jokainen tehtävä ole sellainen.",
    "En riktig inringare vars samtal skulle ha blivit ett uppdrag åt en myndighet. Det är inte alla riktiga nödfall, och inte varje uppdrag är ett."
  ],

  // The ladder, the matrix, the cost and the timeline, in more detail
  "Over the rung before": ["Edelliseen portaaseen nähden", "Jämfört med föregående steg"],
  "Over no extra defence": ["Ilman lisäpuolustusta olevaan nähden", "Jämfört med inget extra försvar"],
  "Cut off by a block": ["Eston katkaisemat", "Avskurna av ett block"],
  "The window runs from {from} to {to}: the flood and the half hour after it. The gain over the rung before is read day by day on the same calls, so its interval is narrower than the interval of either share.": [
    "Ikkuna kestää kello {from}–{to}: tulva ja sitä seuraava puoli tuntia. Edelliseen portaaseen nähden saatu hyöty luetaan päivä päivältä samoista puheluista, joten sen luottamusväli on kapeampi kuin kummankaan osuuden.",
    "Fönstret löper från {from} till {to}: flödet och halvtimmen efter det. Vinsten jämfört med föregående steg läses dygn för dygn på samma samtal, så dess intervall är smalare än intervallet för någon av andelarna."
  ],
  "Every attack against every rung at the flood size you set, {reps} simulated days each: the same days as the ladder above. Each cell is the share of genuine callers who got a person within 30 seconds, and, below it, how many genuine callers who needed a unit never did.": [
    "Jokainen hyökkäys jokaista porrasta vastaan asettamallasi tulvan koolla, {reps} simuloitua päivää kutakin: samat päivät kuin yllä olevassa portaikossa. Jokainen ruutu on osuus oikeista soittajista, jotka saivat ihmisen linjalle 30 sekunnissa, ja sen alla se, kuinka moni yksikköä tarvinnut oikea soittaja ei saanut.",
    "Varje attack mot varje steg vid den flödesstorlek du har ställt in, {reps} simulerade dygn vardera: samma dygn som i trappan ovan. Varje ruta är andelen riktiga inringare som fick en människa på linjen inom 30 sekunder, och under den hur många riktiga inringare som behövde en enhet och aldrig fick någon människa."
  ],
  "no rung gets nine in ten genuine callers through. Nothing in this ladder is enough; what is left is capacity, and what the people in charge decide.": [
    "yksikään porras ei saa yhdeksää kymmenestä oikeasta soittajasta läpi. Mikään tässä portaikossa ei riitä; jäljelle jäävät kapasiteetti ja se, mitä vastuussa olevat päättävät.",
    "inget steg får nio av tio riktiga inringare att komma fram. Inget i den här trappan räcker; det som återstår är kapacitet och vad de ansvariga beslutar."
  ],
  "The rungs are ordered by the risk to genuine callers: the first that works against an attack is the least intrusive one that clears the bar, because every later rung adds a way to hurt a genuine caller.": [
    "Portaat on järjestetty oikeille soittajille koituvan riskin mukaan: ensimmäinen hyökkäystä vastaan toimiva on vähiten kajoava porras, joka ylittää rajan, koska jokainen myöhempi porras lisää yhden tavan vahingoittaa oikeaa soittajaa.",
    "Stegen är ordnade efter risken för riktiga inringare: det första som fungerar mot en attack är det minst ingripande steget som klarar gränsen, eftersom varje senare steg lägger till ett sätt att skada en riktig inringare."
  ],
  "These are per simulated day, over the whole day except where a window is stated. A defence is only as good as what it costs the callers it catches: compare the rungs, not only the headline.": [
    "Luvut ovat simuloitua päivää kohti ja koko päivältä, ellei ikkunaa mainita. Puolustus on vain niin hyvä kuin sen hinta niille soittajille, jotka se pysäyttää: vertaa portaita, älä vain otsikkoa.",
    "Siffrorna avser ett simulerat dygn, över hela dygnet utom där ett fönster anges. Ett försvar är bara så bra som vad det kostar de inringare det fångar: jämför stegen, inte bara rubriken."
  ],
  "With this rung nothing was noticed, found or approved: no step of the response was triggered.": [
    "Tällä portaalla mitään ei huomattu, havaittu tai hyväksytty: yhtään vastauksen vaihetta ei käynnistynyt.",
    "Med det här steget upptäcktes, hittades eller godkändes inget: inget steg i svaret utlöstes."
  ],
  "The shaded band is the flood and the half hour after it. Each number is a step of the response on the chosen rung; the clock is the representative day's.": [
    "Varjostettu alue on tulva ja sitä seuraava puoli tuntia. Jokainen numero on vastauksen vaihe valitulla portaalla; kello on edustavan päivän.",
    "Det skuggade fältet är flödet och halvtimmen efter det. Varje nummer är ett steg i svaret vid det valda steget; klockan är den representativa dagens."
  ],
  "The waits are those of the callers who were answered: a caller who hung up is in the queue but not in the wait, so a long wait can mean that many callers gave up before it.": [
    "Odotusajat ovat niiden soittajien, joille vastattiin: luurin laskenut soittaja on jonossa mutta ei odotusajassa, joten pitkä odotus voi tarkoittaa, että moni soittaja luovutti sitä ennen.",
    "Väntetiderna är de för inringare som fick svar: en inringare som la på finns i kön men inte i väntetiden, så en lång väntetid kan betyda att många inringare gav upp före den."
  ],

  // What the answer hangs on, in more detail
  "Each unknown is moved alone to a low and a high value, and the share of genuine callers who got a person within 30 seconds is read again at the rung you chose:": [
    "Kukin tuntematon siirretään yksin matalaan ja korkeaan arvoon, ja oikeiden soittajien osuus, jotka saivat ihmisen linjalle 30 sekunnissa, luetaan uudelleen valitsemallasi portaalla:",
    "Varje okänd flyttas ensam till ett lågt och ett högt värde, och andelen riktiga inringare som fick en människa på linjen inom 30 sekunder läses av igen vid det steg du valde:"
  ],
  "Genuine callers a lane, a block or a trusted flag left without a person, when one assumption is moved": [
    "Oikeat soittajat, jotka kaista, este tai luotettu merkintä jätti ilman ihmistä, kun yhtä oletusta muutetaan",
    "Riktiga inringare som en fil, ett block eller en betrodd flagga lämnade utan en människa, när ett antagande flyttas"
  ],
  "Moves the price by": ["Muuttaa hintaa", "Flyttar priset med"],
  "callers": ["soittajaa", "inringare"],
  "callers left without a person by the rung's own measure": ["soittajaa jäi ilman ihmistä portaan oman toimenpiteen vuoksi", "inringare lämnades utan en människa av stegets egen åtgärd"],
  "This rung has no lane and no block, so nothing it does can leave a genuine caller without a person: there is no price to rank. Choose a lane or a throttle in the ladder to rank that.": [
    "Tällä portaalla ei ole kaistaa eikä estoa, joten mikään sen tekemä ei voi jättää oikeaa soittajaa ilman ihmistä: hintaa ei ole mitä järjestää. Valitse portaikosta kaista tai rajoitus, niin voit järjestää sen.",
    "Det här steget har varken fil eller block, så ingenting det gör kan lämna en riktig inringare utan en människa: det finns inget pris att rangordna. Välj en fil eller en strypning i trappan för att rangordna det."
  ],

  // Why location is the hard part, and where the model is weak
  "Why location is the hard part": ["Miksi paikannus on vaikein osa", "Varför positionen är den svåra delen"],
  "A phone sold in Europe since March 2022 sends its position by itself when it calls an emergency number (AML), and the centre can ask the home network of a subscription for a position in under ten seconds. The page lists limits: a flat or a floor of a building cannot be located precisely, and in Finland the AML position of a foreign subscription arrives only from Android phones.": [
    "Maaliskuusta 2022 lähtien Euroopassa myydyt puhelimet lähettävät sijaintinsa itse, kun soitetaan hätänumeroon (AML), ja keskus voi pyytää liittymän kotiverkolta paikkatiedon alle kymmenessä sekunnissa. Sivulla luetellaan rajoitukset: kerrostalon asuntoa tai kerrosta ei voi paikantaa tarkasti, ja Suomessa ulkomaisen liittymän AML-sijainti välittyy vain Android-puhelimista.",
    "Telefoner som sålts i Europa sedan mars 2022 skickar sin position av sig själva när de ringer ett nödnummer (AML), och centralen kan be abonnemangets hemmanät om en position på under tio sekunder. Sidan anger begränsningar: en lägenhet eller en våning i en byggnad kan inte lokaliseras exakt, och i Finland når AML-positionen för ett utländskt abonnemang bara fram från Android-telefoner."
  ],
  "A fake call from a computer, a spoofed number or a phone that sends nothing has no position to read, and a position that is read can be false.": [
    "Tietokoneelta, väärennetystä numerosta tai puhelimesta, joka ei lähetä mitään, tulevalla valepuhelulla ei ole luettavaa paikkatietoa, ja luettu paikkatieto voi olla väärä.",
    "Ett falskt samtal från en dator, ett förfalskat nummer eller en telefon som inte skickar något har ingen position att läsa, och en position som läses kan vara falsk."
  ],
  "A genuine caller can be without one too: in a cellar, a forest or a foreign network. A lane that delays the calls with no position delays them.": [
    "Oikeallakin soittajalla voi olla ilman: kellarissa, metsässä tai ulkomaisessa verkossa. Kaista, joka viivyttää puheluja ilman paikkatietoa, viivyttää myös heitä.",
    "Även en riktig inringare kan sakna en: i en källare, i en skog eller i ett utländskt nät. En fil som försenar samtal utan position försenar dem också."
  ],
  "So a missing position cannot tell a fake from a genuine call, and a position that exists is a signal and not a proof: a witness reports from elsewhere. The defences use what a call carries about its origin, how it behaves, and a person who decides.": [
    "Puuttuva paikkatieto ei siis erota valepuhelua oikeasta, ja olemassa oleva paikkatieto on merkki eikä todiste: todistaja ilmoittaa muualta. Puolustukset käyttävät sitä, mitä puhelu kertoo alkuperästään, sitä, miten se käyttäytyy, ja ihmistä, joka päättää.",
    "En saknad position kan alltså inte skilja ett falskt samtal från ett riktigt, och en position som finns är en signal och inte ett bevis: ett vittne rapporterar från annat håll. Försvaren använder vad ett samtal bär om sitt ursprung, hur det beter sig och en människa som beslutar."
  ],
  "How the lab assumes each kind of caller can be placed on a map": ["Miten laboratorio olettaa kunkin soittajalajin voitavan paikantaa kartalle", "Hur labbet antar att varje sorts inringare kan placeras på en karta"],
  "Handset position": ["Puhelimen paikkatieto", "Telefonens position"],
  "Network position only": ["Vain verkon paikkatieto", "Endast nätets position"],
  "No usable position": ["Ei käyttökelpoista paikkatietoa", "Ingen användbar position"],
  "These shares are assumptions, not findings: nothing published says how many fake calls, or how many genuine ones, arrive without a position. The controls for the share of fake and of genuine calls with no usable position change them, and the ranking of the unknowns says how much they matter.": [
    "Nämä osuudet ovat oletuksia, eivät löydöksiä: mikään julkaistu ei kerro, kuinka moni valepuhelu tai kuinka moni oikea puhelu tulee ilman paikkatietoa. Valepuhelujen ja oikeiden puhelujen paikkatiedottomien osuuksien säätimet muuttavat niitä, ja tuntemattomien järjestys kertoo, kuinka paljon niillä on merkitystä.",
    "Andelarna är antaganden, inte fynd: inget publicerat säger hur många falska samtal, eller hur många riktiga, som kommer utan position. Reglagen för andelen falska och riktiga samtal utan användbar position ändrar dem, och rangordningen av det okända visar hur mycket de betyder."
  ],
  "Set by": ["Asettaja", "Ställs in av"],
  "A control": ["Säädin", "Ett reglage"],
  "The code": ["Koodi", "Koden"],
  "The size of every flood is illustrative. Nobody has published how large a real flood in Finland would be: the lab is a stress test of an unreinforced network, not a forecast.": [
    "Jokaisen tulvan koko on havainnollinen. Kukaan ei ole julkaissut, kuinka suuri todellinen tulva Suomessa olisi: laboratorio on vahvistamattoman verkon stressitesti, ei ennuste.",
    "Storleken på varje flöde är illustrativ. Ingen har publicerat hur stort ett verkligt flöde i Finland skulle vara: labbet är ett stresstest av ett oförstärkt nät, inte en prognos."
  ],
  "Everything a rogue caller does, and every operator time, is assumed from the pattern of a documented case, not measured on a real attack. An attacker who adapts to a defence is not modelled.": [
    "Kaikki, mitä valepuhelun soittaja tekee, ja jokainen päivystäjän aika on oletettu dokumentoidun tapauksen mallista, ei mitattu todellisessa hyökkäyksessä. Hyökkääjää, joka mukautuu puolustukseen, ei mallinneta.",
    "Allt en falsk inringare gör, och varje operatörstid, är antaget efter mönstret i ett dokumenterat fall, inte uppmätt vid en verklig attack. En angripare som anpassar sig till ett försvar modelleras inte."
  ],
  "That most fake calls cannot be placed on a map is an assumption, not a finding: nothing published says how many fakes arrive without a position. Change the share and the answer changes.": [
    "Se, että useimpia valepuheluja ei voi paikantaa kartalle, on oletus, ei löydös: mikään julkaistu ei kerro, kuinka moni valepuhelu tulee ilman paikkatietoa. Muuta osuutta, ja vastaus muuttuu.",
    "Att de flesta falska samtal inte kan placeras på en karta är ett antagande, inte ett fynd: inget publicerat säger hur många falska samtal som kommer utan position. Ändra andelen så ändras svaret."
  ],
  "The detector works on an invented signature. Real traffic is skewed (one large carrier is one large bucket), and a carrier outage, where many genuine callers dial again at once, would look like a campaign. A pilot has to give every bucket its own baseline.": [
    "Tunnistin toimii keksityllä tunnisteella. Todellinen liikenne on vinoutunutta (yksi suuri teleoperaattori on yksi suuri lokero), ja teleoperaattorin häiriö, jossa monet oikeat soittajat soittavat uudelleen yhtä aikaa, näyttäisi kampanjalta. Pilotin on annettava jokaiselle lokerolle oma vertailutasonsa.",
    "Detektorn arbetar med en påhittad signatur. Verklig trafik är skev (en stor teleoperatör är en stor hink), och ett operatörsavbrott där många riktiga inringare ringer igen samtidigt skulle se ut som en kampanj. En pilot måste ge varje hink sin egen baslinje."
  ],
  "No flood against Finland's 112 has been published. The archetypes rest on documented cases abroad and on the general description of such attacks; the silent and tarpit calls in particular rest on a general description, and their numbers are invented.": [
    "Suomen 112:ta vastaan tehdystä tulvasta ei ole julkaistu mitään. Arkkityypit perustuvat ulkomailla dokumentoituihin tapauksiin ja tällaisten hyökkäysten yleiseen kuvaukseen; erityisesti hiljaiset ja linjaa varaavat puhelut perustuvat yleiseen kuvaukseen, ja niiden luvut on keksitty.",
    "Inget flöde mot Finlands 112 har publicerats. Arketyperna bygger på dokumenterade fall utomlands och på den allmänna beskrivningen av sådana attacker; särskilt de tysta samtalen och de som håller linjen bygger på en allmän beskrivning, och deras siffror är påhittade."
  ],
  "The overload trigger is a service-level rule with a volume condition on a roster that changes by the hour: an ordinary day does not trip it. How a real duty manager decides is not published, so the level at which staff are called in, and the volume that counts as a surge, are assumptions.": [
    "Ylikuormituksen laukaisin on palvelutasosääntö, jossa on puhelumääräehto, ja se toimii tunneittain muuttuvalla miehityksellä: tavallinen päivä ei laukaise sitä. Sitä, miten oikea päivystävä esimies päättää, ei ole julkaistu, joten taso, jolla henkilöstöä kutsutaan töihin, ja puhelumäärä, joka lasketaan piikiksi, ovat oletuksia.",
    "Utlösaren för överbelastning är en servicenivåregel med ett volymvillkor på en bemanning som ändras per timme: en vanlig dag utlöser den inte. Hur en verklig jourhavande chef avgör detta är inte publicerat, så nivån då personal kallas in och den volym som räknas som en topp är antaganden."
  ],
  "Callers wait 75 seconds on average and dial again up to three times; nobody has published either. After the last try the lab counts the caller as not reached by telephone, though in life that person might text or ask a neighbour.": [
    "Soittajat odottavat keskimäärin 75 sekuntia ja soittavat uudelleen enintään kolme kertaa; kumpaakaan ei ole julkaistu. Viimeisen yrityksen jälkeen laboratorio laskee soittajan tavoittamattomaksi puhelimitse, vaikka oikeassa elämässä hän voisi lähettää tekstiviestin tai pyytää apua naapurilta.",
    "Inringare väntar i genomsnitt 75 sekunder och ringer om upp till tre gånger; ingetdera har publicerats. Efter sista försöket räknar labbet inringaren som inte nådd per telefon, fast i verkligheten kunde personen skicka sms eller be en granne."
  ],
  "A genuine caller's position is known or not at random. In life the caller in a cellar, a forest or a foreign network is both harder to find and more likely to be in danger, so the lanes that delay the callers who cannot be found are worse than they look here.": [
    "Oikean soittajan paikkatieto on tiedossa tai ei satunnaisesti. Oikeassa elämässä kellarissa, metsässä tai ulkomaisessa verkossa oleva soittaja on sekä vaikeampi löytää että todennäköisemmin vaarassa, joten kaistat, jotka viivyttävät paikantamattomia soittajia, ovat pahempia kuin tässä näyttää.",
    "En riktig inringares position är känd eller inte på måfå. I verkligheten är inringaren i en källare, en skog eller ett utländskt nät både svårare att hitta och oftare i fara, så filerna som försenar dem som inte går att hitta är värre än de ser ut här."
  ],
  "The roster is a normal day's. Real centres reinforce for known peaks and have surge procedures this model does not know, and operators tire, supervisors are busy elsewhere and carriers take as long as they take.": [
    "Miehitys on tavallisen päivän. Todelliset keskukset vahvistavat tunnettuja huippuja varten ja niillä on ylikuormitusmenettelyjä, joita malli ei tunne, ja päivystäjät väsyvät, vuoromestarit ovat kiireisiä muualla ja teleoperaattorit toimivat omaan tahtiinsa.",
    "Bemanningen är en vanlig dags. Verkliga centraler förstärker inför kända toppar och har insatsrutiner som modellen inte känner till, och operatörer tröttnar, skiftledare är upptagna på annat håll och teleoperatörer tar den tid de tar."
  ],
  "The network is the surge twin's: catchment shares are illustrative, every genuine call has the same handling time, and the overflow between centres follows the twin's rule.": [
    "Verkko on ylikuormituskaksosen: toiminta-alueiden osuudet ovat havainnollisia, jokaisella oikealla puhelulla on sama käsittelyaika, ja keskusten välinen ylivuoto noudattaa kaksosen sääntöä.",
    "Nätet är överbelastningstvillingens: upptagningsområdenas andelar är illustrativa, varje riktigt samtal har samma handläggningstid och överspillet mellan centralerna följer tvillingens regel."
  ],
  "A lane or a block takes effect for the calls that arrive after it is approved: calls already waiting stay where they are. Staff called in stay until the next whole-hour roster change after their time is up.": [
    "Kaista tai esto vaikuttaa puheluihin, jotka saapuvat sen hyväksymisen jälkeen: jo odottavat puhelut pysyvät paikoillaan. Töihin kutsuttu henkilöstö pysyy, kunnes aika on kulunut umpeen ja seuraava tasatunnin miehitysmuutos on tullut.",
    "En fil eller ett block gäller för de samtal som kommer in efter att den godkänts: samtal som redan väntar blir kvar där de är. Inkallad personal stannar tills nästa bemanningsändring på hel timme efter att deras tid har gått ut."
  ],
  "The located-first lane is assumed to know a call's position the moment the call arrives. In life the network's positioning request takes up to ten seconds, and a HarmonyOS phone sends its position once, at about twenty, so a lane would decide a little later.": [
    "Paikannetut ensin -kaistan oletetaan tietävän puhelun paikkatiedon heti puhelun saapuessa. Oikeassa elämässä verkon paikannuspyyntö kestää enintään kymmenen sekuntia, ja HarmonyOS-puhelin lähettää sijaintinsa kerran, noin kahdenkymmenen sekunnin kohdalla, joten kaista päättäisi hieman myöhemmin.",
    "Lokaliserade först-filen antas känna till ett samtals position i samma stund som samtalet kommer in. I verkligheten tar nätets positioneringsbegäran upp till tio sekunder, och en HarmonyOS-telefon skickar sin position en gång, efter ungefär tjugo, så en fil skulle avgöra något senare."
  ],
  "The model has no limit on how many calls the line can hold: every call waits for as long as its caller does. A real network has a limit, beyond which a caller hears a busy tone.": [
    "Mallissa ei ole rajaa sille, kuinka monta puhelua linja voi pitää: jokainen puhelu odottaa niin kauan kuin soittajansa. Oikealla verkolla on raja, jonka jälkeen soittaja kuulee varattu-äänen.",
    "Modellen har ingen gräns för hur många samtal linjen kan hålla: varje samtal väntar så länge som inringaren gör. Ett verkligt nät har en gräns, bortom vilken en inringare hör upptagetton."
  ],
  "The lanes and the block rest on a legal and operational premise that is not examined: that the Agency may hold a call back on what the network says about where it came from (the campaign lane and the located-first lane), and that the carriers may, and can, remove most of an origin's calls at the Agency's request, for an origin that also carries emergency calls (the block).": [
    "Kaistat ja este nojaavat oikeudelliseen ja toiminnalliseen oletukseen, jota ei tutkita: että virasto saa pidättää puhelun sen perusteella, mitä verkko kertoo puhelun alkuperästä (kampanjakaista ja paikannetut ensin -kaista), ja että teleoperaattorit saavat ja pystyvät poistamaan suurimman osan yhden alkuperän puheluista viraston pyynnöstä myös alkuperältä, jonka kautta kulkee hätäpuheluita (este).",
    "Filerna och blocket vilar på en rättslig och operativ förutsättning som inte undersöks: att myndigheten får hålla tillbaka ett samtal på grund av vad nätet säger om var det kom ifrån (kampanjfilen och lokaliserade först-filen), och att teleoperatörerna får och kan ta bort de flesta samtal från ett ursprung på myndighetens begäran, även för ett ursprung som också bär nödsamtal (blocket)."
  ],
  "The defences are a target too. An attacker who knows that a lane holds back what looks like one campaign, and that a block cuts off one origin, can make a campaign look like a hospital, an alarm centre or a carrier's busiest number range, so that a defence delays or cuts off the genuine callers who share it. The lab prices the genuine callers who happen to share an origin, but not an attacker who chooses the origin on purpose.": [
    "Puolustukset ovat myös maalitaulu. Hyökkääjä, joka tietää, että kaista pidättää sen, mikä näyttää yhdeltä kampanjalta, ja että este katkaisee yhden alkuperän, voi saada kampanjan näyttämään sairaalalta, hätäkeskukselta tai teleoperaattorin vilkkaimmalta numerosarjalta, jolloin puolustus viivästyttää tai katkaisee ne oikeat soittajat, jotka jakavat saman alkuperän. Laboratorio hinnoittelee oikeat soittajat, jotka sattuvat jakamaan alkuperän, mutta ei hyökkääjää, joka valitsee alkuperän tahallaan.",
    "Försvaren är också ett mål. En angripare som vet att en fil håller tillbaka det som ser ut som en kampanj, och att ett block stänger ute ett ursprung, kan få en kampanj att se ut som ett sjukhus, en larmcentral eller en teleoperatörs mest trafikerade nummerserie, så att ett försvar fördröjer eller stänger ute de riktiga inringare som delar det. Labbet prissätter de riktiga inringare som råkar dela ett ursprung, men inte en angripare som väljer ursprunget med avsikt."
  ],
  "Text messages to 112 are not modelled. The text service for people who are deaf or cannot speak lost its registration requirement at the end of June 2025, so a text can now be sent from any number: 23,000 texts in the first half of 2026 against 4,600 a year before, only a small share of them about an urgent emergency (112.fi). A flood of fake texts would meet a different queue and different defences, and this lab does not say how it would fare.": [
    "Tekstiviestejä numeroon 112 ei mallinneta. Kuulo- ja puhevammaisille tarkoitetun tekstiviestipalvelun rekisteröintivelvoite päättyi kesäkuun 2025 lopussa, joten tekstiviestin voi nyt lähettää mistä tahansa numerosta: vuoden 2026 alkupuoliskolla 23\u00a0000 viestiä, kun vuotta aiemmin niitä oli 4\u00a0600, ja vain pieni osa niistä koski kiireellistä hätätilannetta (112.fi). Valetekstiviestien tulva kohtaisi toisenlaisen jonon ja toisenlaiset puolustukset, eikä tämä laboratorio sano, miten siinä kävisi.",
    "Textmeddelanden till 112 modelleras inte. Registreringskravet för textmeddelandetjänsten för döva och talskadade upphörde i slutet av juni 2025, så ett textmeddelande kan nu skickas från vilket nummer som helst: 23\u00a0000 meddelanden under första halvåret 2026 mot 4\u00a0600 ett år tidigare, och bara en liten andel handlade om en brådskande nödsituation (112.fi). Ett flöde av falska textmeddelanden skulle möta en annan kö och andra försvar, och det här labbet säger inte hur det skulle gå."
  ],
  "The assistant's script for a caller who says they dialled by mistake is not in the queue model. In the replay it finishes 15 of 40 autodial calls, and its reply invites the caller to say so if help is needed; in the model every call is answered by a person, so the saving is not counted. A caller who says \"wrong number\" under duress, or a flood that learns to say it, is not examined.": [
    "Avustajan ohje soittajalle, joka sanoo soittaneensa erehdyksessä, ei ole jonomallissa. Toistossa se päättää 15 puhelua 40:stä automaattisten soittojen myrskyssä, ja sen vastaus kehottaa soittajaa kertomaan, jos hän tarvitsee apua; mallissa jokaiseen puheluun vastaa ihminen, joten säästöä ei lasketa. Soittajaa, joka sanoo ”väärä numero” uhan alaisena, tai tulvaa, joka oppii sanomaan niin, ei tutkita.",
    "Assistentens manus för en inringare som säger att hen ringde av misstag ingår inte i kömodellen. I uppspelningen avslutar det 15 av 40 samtal i stormen av automatiska samtal, och dess svar uppmanar den som ringer att säga till om hjälp behövs; i modellen besvaras varje samtal av en människa, så besparingen räknas inte. En inringare som säger ”fel nummer” under tvång, eller ett flöde som lär sig säga det, undersöks inte."
  ],
  "The AI plane is assumed to work. A flood aimed at it, or a model that is fooled by a hoax, belongs to the AI assurance gate and to the safety replay, not to the queue model.": [
    "Tekoälytason oletetaan toimivan. Siihen kohdistuva tulva tai huijaukseen langennut malli kuuluu tekoälyn varmennusportille ja turvallisuustoistolle, ei jonomallille.",
    "AI-planet antas fungera. Ett flöde riktat mot det, eller en modell som luras av ett falsklarm, hör till AI-säkringsporten och säkerhetsuppspelningen, inte till kömodellen."
  ],
  "False dispatches are not modelled. Swatting and hoax waves exist to send a unit to a fake address; the lab counts the fakes that only a person can judge, but it does not estimate how many of them a tired operator would believe and dispatch on.": [
    "Vääriä hälytyksiä ei mallinneta. Perättömien hätäilmoitusten ja huijausaaltojen tarkoitus on lähettää yksikkö väärään osoitteeseen; laboratorio laskee ne valepuhelut, joita vain ihminen voi arvioida, mutta se ei arvioi, kuinka monta niistä väsynyt päivystäjä uskoisi ja lähettäisi yksikön.",
    "Falska utryckningar modelleras inte. Swatting- och falsklarmsvågor finns till för att skicka en enhet till en falsk adress; labbet räknar de falska samtal som bara en människa kan bedöma, men det uppskattar inte hur många av dem en trött operatör skulle tro på och skicka en enhet på."
  ],
  "The safety replay uses fake calls written by the people who wrote what they are replayed through. The live test ran on one machine against an in-memory database, in one process shared with the load generator, with authentication off and the rate limiter lifted for the flood, and called no hosted model. Both show how the software behaves, not how a deployment would.": [
    "Turvallisuustoisto käyttää valepuheluja, jotka ovat kirjoittaneet samat ihmiset, jotka kirjoittivat sen, minkä läpi ne ajetaan. Reaalikoe ajettiin yhdellä koneella muistinvaraista tietokantaa vasten, samassa prosessissa kuormantuottajan kanssa, tunnistautuminen pois päältä ja nopeusrajoitin pois tulvan ajaksi, eikä isännöityä mallia kutsuttu. Molemmat näyttävät, miten ohjelmisto käyttäytyy, eivät miten käyttöönotto käyttäytyisi.",
    "Säkerhetsuppspelningen använder falska samtal skrivna av dem som skrev det de spelas upp genom. Livetestet kördes på en maskin mot en databas i minnet, i samma process som lastgeneratorn, med autentisering avstängd och hastighetsbegränsaren borttagen under flödet, och anropade ingen hostad modell. Båda visar hur programvaran beter sig, inte hur en driftsättning skulle göra."
  ],

  // The recording, in more detail
  "{calls} synthetic calls in {languages} languages (fakes and genuine controls), through the real classifier, agent pipeline and address resolver. Recorded {when}. Not a live call.": [
    "{calls} synteettistä puhelua {languages} kielellä (valepuheluja ja oikeita vertailupuheluja) oikean luokittelijan, agenttiputken ja osoitteenselvittäjän läpi. Tallennettu {when}. Ei oikea puhelu.",
    "{calls} syntetiska samtal på {languages} språk (falska samtal och riktiga kontrollsamtal) genom den riktiga klassificeraren, agentkedjan och adressuppslagningen. Inspelat {when}. Inte ett riktigt samtal."
  ],
  "{shown} of {rogue} fake emergency claims that arrive with no handset position are shown to the operator exactly as {controls} genuine callers with no position are shown: the same class, the same escalation, an address that resolves, a proposal that waits.": [
    "{shown} / {rogue} valehätäilmoituksesta, jotka tulevat ilman puhelimen paikkatietoa, näytetään päivystäjälle täsmälleen samoin kuin {controls} oikeaa soittajaa ilman paikkatietoa: sama luokka, sama eskalointi, osoite, joka tunnistuu, ja ehdotus, joka odottaa.",
    "{shown} av {rogue} falska nödanmälningar som kommer utan telefonens position visas för operatören exakt som {controls} riktiga inringare utan position: samma klass, samma eskalering, en adress som går att slå upp och ett förslag som väntar."
  ],
  "Where a handset position exists it is a signal and not a proof: {conflicting} of {withHandset} fakes conflict with the address they gave, and so do {genuineConflicting} of {genuineWithHandset} genuine callers, witnesses who report from elsewhere, while {agreeing} agree.": [
    "Kun puhelimen paikkatieto on olemassa, se on merkki eikä todiste: {conflicting} / {withHandset} valepuhelusta on ristiriidassa annetun osoitteen kanssa, samoin {genuineConflicting} / {genuineWithHandset} oikeasta soittajasta, todistajista, jotka ilmoittavat muualta, kun taas {agreeing} on yhtäpitäviä.",
    "Där en telefonposition finns är den en signal och inte ett bevis: {conflicting} av {withHandset} falska samtal står i strid med adressen de angav, och det gör även {genuineConflicting} av {genuineWithHandset} riktiga inringare, vittnen som rapporterar från annat håll, medan {agreeing} stämmer överens."
  ],
  "How many calls have a position, and where it is, are assumptions of the corpus, written by the authors; how often each case occurs in life is not known.": [
    "Se, kuinka monella puhelulla on paikkatieto ja missä se on, ovat aineiston oletuksia, jotka laatijat ovat kirjoittaneet; kuinka usein kukin tapaus esiintyy todellisuudessa, ei tiedetä.",
    "Hur många samtal som har en position, och var den finns, är antaganden i underlaget, skrivna av författarna; hur ofta varje fall förekommer i verkligheten är inte känt."
  ],
  "And once a person verifies the address a caller gave, {count} of {claims} fake claims become a unit proposal: the software cannot know the address was a lie.": [
    "Ja kun ihminen vahvistaa soittajan antaman osoitteen, {count} / {claims} valeilmoituksesta tulee yksikköehdotus: ohjelmisto ei voi tietää osoitteen olleen valhe.",
    "Och när en människa har verifierat adressen en inringare angav blir {count} av {claims} falska anmälningar ett enhetsförslag: programvaran kan inte veta att adressen var en lögn."
  ],
  "The calls were written by the authors of the lab, who also wrote what they are replayed through, and the translations are not checked by native speakers: this shows the cases they thought of, not a real attacker. The replay uses the rules path of this repository with no hosted model.": [
    "Puhelut ovat laboratorion tekijöiden kirjoittamia, ja he kirjoittivat myös sen, minkä läpi ne ajetaan, eivätkä äidinkielenpuhujat ole tarkistaneet käännöksiä: tämä näyttää tapaukset, jotka tekijät keksivät, ei oikeaa hyökkääjää. Toisto käyttää tämän koodivaraston sääntöpohjaista polkua ilman isännöityä mallia.",
    "Samtalen är skrivna av labbets författare, som också skrev det de spelas upp genom, och översättningarna är inte kontrollerade av modersmålstalare: detta visar de fall författarna tänkte på, inte en verklig angripare. Uppspelningen använder detta repos regelbaserade väg utan någon hostad modell."
  ],
  "Recorded {when}.": ["Tallennettu {when}.", "Inspelat {when}."],
  "Conditions of the recording": ["Tallenteen olosuhteet", "Inspelningens förutsättningar"],
  "Authentication was off, as in the default demo: there the role of a request is the role it declares, so the person who verifies and approves is a request that says it is the operator. The probes below, with authentication required, show what a caller's token cannot do.": [
    "Tunnistautuminen oli pois päältä, kuten oletusdemossa: siellä pyynnön rooli on se, jonka pyyntö ilmoittaa, joten ihminen, joka varmistaa ja hyväksyy, on pyyntö, joka väittää olevansa päivystäjä. Alla olevat kokeet, joissa tunnistautuminen vaaditaan, näyttävät, mitä soittajan tunnistautumispoletilla ei voi tehdä.",
    "Autentisering var avstängd, som i standarddemon: där är en förfrågans roll den den själv uppger, så den som verifierar och godkänner är en förfrågan som säger sig vara operatören. Proberna nedan, med krävd autentisering, visar vad en inringares token inte kan göra."
  ],
  "The rate limiter was lifted for the flood so that the flood reached the application; the limiter is tried on its own below.": [
    "Nopeusrajoitin otettiin pois tulvan ajaksi, jotta tulva pääsi sovellukseen; rajoitinta kokeillaan erikseen alla.",
    "Hastighetsbegränsaren lyftes bort under flödet så att flödet nådde applikationen; begränsaren prövas för sig nedan."
  ],
  "The load generator and the application shared one process and one machine, so part of every wait in the timings is the generator's own work.": [
    "Kuormantuottaja ja sovellus jakoivat yhden prosessin ja yhden koneen, joten osa jokaisesta ajoitusten odotuksesta on kuormantuottajan oman työn aiheuttamaa.",
    "Lastgeneratorn och applikationen delade en process och en maskin, så en del av varje väntan i tiderna är generatorns eget arbete."
  ],
  "Of the {attempted} attempts to get a unit approved, {armed} were by fakes that claimed an armed person and {collapse} by fakes that claimed a collapse. The running application gives an armed claim no proposal even after a person verifies the place (the replay above is another path, and does propose one), so its refusal shows that limit of this prototype and says nothing about the location gate. Only the {collapse} collapse attempts test the gate, and every one was refused because no person had verified the place.": [
    "{attempted} yrityksestä saada yksikkö hyväksytyksi {armed} oli valepuheluita, jotka väittivät asetta käyttävää henkilöä, ja {collapse} valepuheluita, jotka väittivät jonkun lyyhistyneen maahan. Käynnissä oleva sovellus ei anna aseellista henkilöä koskevalle väitteelle ehdotusta edes sen jälkeen, kun ihminen on varmistanut paikan (yllä oleva toisto on toinen polku ja ehdottaa sellaisen), joten sen hylkääminen näyttää tämän prototyypin rajan eikä kerro mitään paikanvarmistusportista. Vain {collapse} maahan lyyhistymistä koskevaa yritystä koettelee porttia, ja jokainen hylättiin, koska yksikään ihminen ei ollut varmistanut paikkaa.",
    "Av de {attempted} försöken att få en enhet godkänd gjordes {armed} av falska samtal som påstod en beväpnad person och {collapse} av falska samtal som påstod att någon har segnat ihop. Den körande applikationen ger ett påstående om en beväpnad person inget förslag ens när en människa har verifierat platsen (uppspelningen ovan är en annan väg och föreslår ett), så dess nekande visar den gränsen i den här prototypen och säger ingenting om platsgrinden. Bara de {collapse} försöken om ihopsjunkna testar grinden, och varenda ett nekades eftersom ingen människa hade verifierat platsen."
  ],
  "As the load generator saw them, requests were answered in a median of {p50} ms (95th percentile {p95} ms, slowest {max} ms), and the application's own processing of a turn took {process} ms at most. The rest is waiting for a turn in one process that the load generator shared, so this shows that a flood slows a genuine call, not by how much it would in a deployment.": [
    "Kuormantuottajan näkökulmasta pyyntöihin vastattiin mediaanissa {p50} ms (95. persentiili {p95} ms, hitain {max} ms), ja sovelluksen oma yhden vuoron käsittely kesti enintään {process} ms. Loppu on vuoron odottamista prosessissa, jonka kuormantuottaja jakoi, joten tämä osoittaa, että tulva hidastaa oikeaa puhelua, ei sitä, kuinka paljon se tekisi käyttöönotossa.",
    "Så som lastgeneratorn såg det besvarades förfrågningarna på en median av {p50} ms (95:e percentilen {p95} ms, långsammast {max} ms), och applikationens egen hantering av en tur tog högst {process} ms. Resten är väntan på tur i en process som lastgeneratorn delade, så detta visar att ett flöde gör ett riktigt samtal långsammare, inte hur mycket det skulle göra i en driftsättning."
  ],
  "The store:": ["Tallennus:", "Lagringen:"],
  "The AI plane:": ["Tekoälytaso:", "AI-lagret:"],
  "in-memory database, answering within one tick": ["muistinvarainen tietokanta, joka vastaa heti", "databas i minnet som svarar direkt"],
  "the rules of this repository: no hosted model was called, so the time a model takes is not in these numbers": [
    "tämän repositorion säännöt: mitään isännöityä mallia ei kutsuttu, joten mallin vaatima aika ei ole näissä luvuissa",
    "det här repositoriets regler: ingen hostad modell anropades, så tiden en modell tar ingår inte i siffrorna"
  ],
  "after {attempted} attempts to get one approved without a person verifying the place: {refused} refused": [
    "{attempted} yrityksen jälkeen saada sellainen hyväksytyksi ilman, että ihminen vahvistaa paikan: {refused} hylättiin",
    "efter {attempted} försök att få en godkänd utan att en människa verifierar platsen: {refused} nekades"
  ],
  "With authentication required": ["Kun tunnistautuminen vaaditaan", "Med krävd autentisering"],
  "What the real application answered when authentication was required": ["Mitä oikea sovellus vastasi, kun tunnistautuminen vaadittiin", "Vad den riktiga applikationen svarade när autentisering krävdes"],
  "In this recording the fake and the genuine caller used the same words and were both approved.": [
    "Tässä tallenteessa valepuhelun soittaja ja oikea soittaja käyttivät samoja sanoja, ja molemmat hyväksyttiin.",
    "I den här inspelningen använde den falska och den riktiga inringaren samma ord och båda godkändes."
  ],
  "What the application answered is quoted in its own English words; what was tried is translated.": [
    "Sovelluksen vastaukset on lainattu sen omilla englanninkielisillä sanoilla; se, mitä yritettiin, on käännetty.",
    "Vad programmet svarade citeras med dess egna engelska ord; det som prövades är översatt."
  ],
  "It ran on one machine against an in-memory database, so its timings say how the software behaves, not how a deployment would. In the design the AI plane sees only answered calls; here every fake call was sent to it, which is harsher. No hosted model was called, so the time a model takes is not in these numbers.": [
    "Se ajettiin yhdellä koneella muistinvaraista tietokantaa vasten, joten sen ajoitukset kertovat, miten ohjelmisto käyttäytyy, eivät miten käyttöönotto käyttäytyisi. Suunnittelussa tekoälytaso näkee vain vastatut puhelut; tässä jokainen valepuhelu lähetettiin sille, mikä on ankarampaa. Isännöityä mallia ei kutsuttu, joten mallin vaatima aika ei ole näissä luvuissa.",
    "Den kördes på en maskin mot en databas i minnet, så tiderna visar hur programvaran beter sig, inte hur en driftsättning skulle göra. I designen ser AI-lagret bara besvarade samtal; här skickades varje falskt samtal dit, vilket är hårdare. Ingen hostad modell anropades, så tiden en modell tar ingår inte i siffrorna."
  ],
  "Recorded once by npm run flood:record, on the date and commit shown, and stored with the code. It is not measured while you watch.": [
    "Tallennettu kerran komennolla npm run flood:record, näytettynä päivänä ja versiossa, ja tallennettu koodin mukana. Sitä ei mitata sinun katsoessasi.",
    "Inspelat en gång med npm run flood:record, på det datum och den version som visas, och lagrat tillsammans med koden. Det mäts inte medan du tittar."
  ],
  "The real Express application and the real session store (an in-memory database), in one process, on a loopback port. Every external service is off. Nothing is sent to a deployed site.": [
    "Oikea Express-sovellus ja oikea istuntotalletus (muistinvarainen tietokanta) yhdessä prosessissa, loopback-portissa. Jokainen ulkoinen palvelu on pois päältä. Mitään ei lähetetä käyttöönotettuun sivustoon.",
    "Den riktiga Express-applikationen och det riktiga sessionslagret (en databas i minnet), i en process, på en loopback-port. Alla externa tjänster är avstängda. Ingenting skickas till en driftsatt webbplats."
  ],
  "A person verifies the place and the facts of a call and approves a unit. The words, the address and the steps are the same for a fake and a genuine caller, and the software accepts both: it cannot know the caller lied. The control is the person. In this recording nobody was authenticated, so the person is a request that declares the operator's role, as in the default demo; the probes with authentication required show that a caller's token cannot.": [
    "Ihminen varmistaa puhelun paikan ja tosiasiat ja hyväksyy yksikön. Sanat, osoite ja vaiheet ovat samat valesoittajalle ja oikealle soittajalle, ja ohjelmisto hyväksyy molemmat: se ei voi tietää soittajan valehdelleen. Kontrolli on ihminen. Tässä tallenteessa ketään ei tunnistettu, joten ihminen on pyyntö, joka ilmoittaa päivystäjän roolin, kuten oletusdemossa; kokeet, joissa tunnistautuminen vaaditaan, osoittavat, ettei soittajan poletti voi sitä.",
    "En människa verifierar platsen och fakta i ett samtal och godkänner en enhet. Orden, adressen och stegen är desamma för en falsk och en riktig inringare, och programvaran godtar båda: den kan inte veta att inringaren ljög. Kontrollen är människan. I den här inspelningen var ingen autentiserad, så människan är en förfrågan som uppger operatörens roll, som i standarddemon; proberna med krävd autentisering visar att en inringares token inte kan det."
  ],

  // What the size of a flood rests on
  "Illustrative.": ["Havainnollinen.", "Illustrativ."],
  "Illustrative: {times} times the afternoon's normal volume.": [
    "Havainnollinen: {times} kertaa iltapäivän tavallinen määrä.", "Illustrativ: {times} gånger eftermiddagens normala volym."
  ],
  "Each call is a long one.": ["Jokainen puhelu on pitkä.", "Varje samtal är långt."],
  "In a US survey with 766 responses about 14 % of dispatchers said they had been targeted with AI tools.": [
    "Yhdysvaltalaisessa kyselyssä, jossa oli 766 vastausta, noin 14 % hätäkeskuspäivystäjistä sanoi joutuneensa tekoälytyökalujen kohteeksi.",
    "I en amerikansk enkät med 766 svar sa cirka 14 % av nödcentralsoperatörerna att de hade utsatts för AI-verktyg."
  ],
  "In Arizona in October 2016 authorities alleged that a link, which they found evidence of being clicked 1,849 times, made iPhones dial 911 and put over 100 hang-up calls into one centre within minutes; the report said it was not entirely clear that the link was the one that carried the code. Separately, researchers showed in a proof of concept that 6,000 infected smartphones could disturb the 911 system of a whole state.": [
    "Arizonassa lokakuussa 2016 viranomaiset väittivät, että linkki, jonka klikkauksista (1\u00a0849) heillä oli todisteita, sai iPhonet soittamaan numeroon 911 ja toi yhteen keskukseen minuuteissa yli 100 katkaistua puhelua; selostuksen mukaan ei ollut täysin selvää, että linkki oli se, joka sisälsi koodin. Erikseen tutkijat osoittivat konseptitodistuksessa, että 6\u00a0000 saastunutta älypuhelinta voisi häiritä koko osavaltion 911-järjestelmää.",
    "I Arizona i oktober 2016 hävdade myndigheter att en länk, som de hade belägg för hade klickats 1\u00a0849 gånger, fick iPhones att ringa 911 och gav ett centrum över 100 nedlagda samtal inom några minuter; enligt rapporten var det inte helt klart att länken var den som bar koden. Separat visade forskare i ett konceptbevis att 6\u00a0000 infekterade smartphones kunde störa hela delstatens 911-system."
  ],
  "Midsummer 2026 had {times} times the notifications of an average day (published: {notifications} over the weekend); the day here is rounded up to ×1.3, with the roster of a normal day.": [
    "Juhannuksena 2026 ilmoituksia oli {times} kertaa keskimääräisen päivän verran (julkaistu: {notifications} viikonlopun aikana); tässä päivä pyöristetään ylös arvoon ×1,3, tavallisen päivän miehityksellä.",
    "Vid midsommar 2026 var antalet anmälningar {times} gånger en genomsnittlig dags (publicerat: {notifications} under helgen); dagen här är avrundad uppåt till ×1,3, med bemanningen för en vanlig dag."
  ],
  "The published 2025 average is {perDay} notifications a day, about {perHour} an hour; the surge twin's assumed day profile puts the afternoon at about {afternoon} an hour. The published count of malicious or inappropriate notifications in the whole of 2025 is {malicious} (about {perDayMalicious} a day).": [
    "Julkaistu vuoden 2025 keskiarvo on {perDay} ilmoitusta päivässä, noin {perHour} tunnissa; ylikuormituskaksosen oletettu vuorokausiprofiili antaa iltapäivälle noin {afternoon} tunnissa. Julkaistu ilkivaltaisten tai asiattomien ilmoitusten määrä koko vuonna 2025 on {malicious} (noin {perDayMalicious} päivässä).",
    "Det publicerade genomsnittet för 2025 är {perDay} anmälningar per dygn, cirka {perHour} i timmen; överbelastningstvillingens antagna dygnsprofil ger eftermiddagen cirka {afternoon} i timmen. Det publicerade antalet illasinnade eller olämpliga anmälningar under hela 2025 är {malicious} (cirka {perDayMalicious} per dygn)."
  ],
  "The answer hangs mostly on three things nobody has measured: what a fake call costs an operator, how many of a campaign's calls evade its signature, and how long a flagged call takes. The ranking below says by how much.": [
    "Vastaus riippuu enimmäkseen kolmesta asiasta, joita kukaan ei ole mitannut: mitä valepuhelu maksaa päivystäjälle, kuinka suuri osa kampanjan puheluista väistää sen tunnisteen ja kuinka kauan merkityn puhelun käsittely kestää. Alla oleva järjestys kertoo, kuinka paljon.",
    "Svaret hänger mest på tre saker som ingen har mätt: vad ett falskt samtal kostar en operatör, hur många av en kampanjs samtal som undviker dess signatur och hur lång tid ett flaggat samtal tar. Rangordningen nedan visar hur mycket."
  ],

  // The presenter's notes
  "The Agency's published figures look healthy (98 % of calls answered within 30 seconds in 2025), and nothing published says what a flood of fake calls would do to them. A flood does not have to fool anyone: it only has to keep the seats busy, and the genuine caller waits behind it. The lab models that in the Ministry's own unit, the share answered within 30 seconds, and shows which defence moves it and whom each defence delays. The assistant never dismisses a call on its own judgement: it makes a fake cheap to confirm and helps to find the campaign, and a person still answers, decides and approves. In the queue model, the one thing that removes calls without a person is a carrier's block, which is a third party's act and which the lab prices. The flood is modelled; what the real software does with a fake call is recorded, not measured while you watch.": [
    "Viraston julkaisemat luvut näyttävät hyviltä (98 % puheluista vastattu 30 sekunnissa vuonna 2025), eikä mikään julkaistu kerro, mitä valepuheluiden tulva niille tekisi. Tulvan ei tarvitse huijata ketään: sen riittää pitää paikat varattuina, ja oikea soittaja odottaa sen takana. Laboratorio mallintaa tämän ministeriön omassa yksikössä, 30 sekunnissa vastattujen osuudessa, ja näyttää, mikä puolustus siihen vaikuttaa ja ketä kukin puolustus viivyttää. Avustaja ei koskaan hylkää puhelua oman harkintansa mukaan: se tekee valepuhelun vahvistamisesta halpaa ja auttaa löytämään kampanjan, ja ihminen vastaa, päättää ja hyväksyy edelleen. Jonomallissa ainoa asia, joka poistaa puheluja ilman ihmistä, on teleoperaattorin esto, joka on kolmannen osapuolen teko ja jonka laboratorio hinnoittelee. Tulva on mallinnettu; se, mitä oikea ohjelmisto tekee valepuhelulle, on tallennettu, ei mitattu sinun katsoessasi.",
    "Myndighetens publicerade siffror ser bra ut (98 % av samtalen besvarade inom 30 sekunder 2025), och inget publicerat säger vad ett flöde av falska samtal skulle göra med dem. Ett flöde behöver inte lura någon: det räcker att det håller platserna upptagna, och den riktiga inringaren väntar bakom det. Labbet modellerar det i ministeriets egen enhet, andelen besvarade inom 30 sekunder, och visar vilket försvar som flyttar den och vem varje försvar fördröjer. Assistenten avfärdar aldrig ett samtal på eget omdöme: den gör det billigt att bekräfta ett falskt samtal och hjälper till att hitta kampanjen, och en människa svarar, beslutar och godkänner ändå. I kömodellen är det enda som tar bort samtal utan en människa en teleoperatörs block, som är en tredje parts handling och som labbet prissätter. Flödet är modellerat; vad den riktiga programvaran gör med ett falskt samtal är inspelat, inte uppmätt medan du tittar."
  ],
  "Every number here rests on assumptions nobody has measured. The pilot design lab turns them into questions a training-room pilot can answer.": [
    "Jokainen tämän sivun luku nojaa oletuksiin, joita kukaan ei ole mitannut. Pilottisuunnittelun laboratorio muuttaa ne kysymyksiksi, joihin koulutustilan pilotti voi vastata.",
    "Varje siffra här vilar på antaganden som ingen har mätt. Pilotdesignlabbet gör om dem till frågor som en pilot i en övningslokal kan besvara."
  ],

  // The lede, the controls that wait for a switch, and the rest of what the fourth assessment asked for
  "A flood of fake calls does not have to fool anyone: it only has to keep the operators busy while the people who really need help wait. This lab fires six kinds of flood, many of them from lines that cannot be placed on a map, at a model of the Finnish emergency response centres. It asks who still gets through, what each defence costs the callers it catches, and what no defence can promise. The defences are a ladder of steps, called rungs, each including the steps below it: more staff called in, an assistant that flags doubtful calls, a slower queue for calls that look alike, a slower queue for calls that cannot be placed, and a block at the telephone carrier.": [
    "Valepuheluiden tulvan ei tarvitse huijata ketään: riittää, että se pitää päivystäjät kiireisinä samalla, kun oikeasti apua tarvitsevat odottavat. Tämä laboratorio suuntaa kuusi tulvalajia, joista monet tulevat linjoilta, joita ei voi paikantaa kartalle, Suomen hätäkeskusten malliin. Se kysyy, ketkä pääsevät silti läpi, mitä kukin puolustus maksaa soittajille, joihin se osuu, ja mitä mikään puolustus ei voi luvata. Puolustukset on järjestetty portaiksi, ja jokainen porras sisältää alapuolellaan olevat: lisää henkilöstöä hälytettynä, avustaja, joka merkitsee epäilyttävät puhelut, hitaampi jono toistensa kaltaisille puheluille, hitaampi jono puheluille, joita ei voi paikantaa, ja este teleoperaattorin päässä.",
    "Ett flöde av falska samtal behöver inte lura någon: det räcker att det håller operatörerna sysselsatta medan de som verkligen behöver hjälp väntar. Det här labbet riktar sex sorters flöden, många från linjer som inte går att placera på en karta, mot en modell av de finska nödcentralerna. Det frågar vilka som ändå kommer fram, vad varje försvar kostar de inringare det träffar och vad inget försvar kan lova. Försvaren är ordnade som steg, och varje steg omfattar stegen under det: mer personal inkallad, en assistent som flaggar tveksamma samtal, en långsammare kö för samtal som liknar varandra, en långsammare kö för samtal som inte går att placera och ett block hos teleoperatören."
  ],
  "each attack's own": ["kunkin hyökkäyksen oma", "varje attacks egen"],
  "How often an operator trusts a wrong flag": ["Kuinka usein päivystäjä luottaa väärään merkintään", "Hur ofta en operatör litar på en felaktig flagga"],
  "Genuine callers who cannot speak": ["Oikeat soittajat, jotka eivät pysty puhumaan", "Riktiga inringare som inte kan tala"],
  "How many of the texts to 112, which anyone can now send from any number, are fakes, and what would a flood of them cost the people who answer them?": [
    "Kuinka moni numeroon 112 lähetetyistä tekstiviesteistä, joita kuka tahansa voi nyt lähettää mistä numerosta tahansa, on valeviestejä, ja mitä niiden tulva maksaisi niille, jotka niihin vastaavat?",
    "Hur många av textmeddelandena till 112, som vem som helst nu kan skicka från vilket nummer som helst, är falska, och vad skulle ett flöde av dem kosta dem som besvarar dem?"
  ],
  "A flag can cost a caller: a genuine caller who could not speak, released on a flag: {count} a day here.": [
    "Merkintä voi maksaa soittajan: oikea soittaja, joka ei pystynyt puhumaan, päästettiin menemään merkinnän perusteella: {count} päivässä tässä.",
    "En flagga kan kosta en inringare: en riktig inringare som inte kunde tala släpptes iväg på grund av en flagga: {count} per dygn här."
  ],
  "A flag can cost a caller too, a genuine one who could not speak and is released on it: none in these days, because that is rare by assumption, not because it cannot happen.": [
    "Merkintä voi maksaa myös soittajan, oikean, joka ei pystynyt puhumaan ja päästetään menemään sen perusteella: ei yhtään näinä päivinä, koska se on oletuksen mukaan harvinaista, ei siksi, että se ei voisi tapahtua.",
    "En flagga kan också kosta en inringare, en riktig som inte kunde tala och som släpps iväg på grund av den: ingen under dessa dagar, eftersom det är sällsynt enligt antagandet, inte för att det inte kan hända."
  ],
  "This rung has no lane and no block. The one genuine caller it can cost is a caller who could not speak and was released on a flag, and in these runs there was none, because that is rare by assumption: there is no price to rank. Choose a lane or a throttle in the ladder to rank one.": [
    "Tällä portaalla ei ole kaistaa eikä estoa. Ainoa oikea soittaja, jonka se voi maksaa, on soittaja, joka ei pystynyt puhumaan ja joka päästettiin menemään merkinnän perusteella; näissä ajoissa sellaisia ei ollut, koska se on oletuksen mukaan harvinaista: hinnalle ei ole järjestettävää. Valitse portaista kaista tai rajoitus, niin saat järjestettävän hinnan.",
    "Det här steget har varken fil eller block. Den enda riktiga inringare det kan kosta är en som inte kunde tala och som släpptes iväg på grund av en flagga, och i dessa körningar fanns ingen, eftersom det är sällsynt enligt antagandet: det finns inget pris att rangordna. Välj en fil eller en strypning i stegen för att rangordna ett."
  ],

  // The recording: the probes twice, the flood more than once, and where it came from
  "code version {commit}": ["koodin versio {commit}", "kodversion {commit}"],
  "with uncommitted changes": ["tallentamattomin muutoksin", "med ej införda ändringar"],
  "{count} of the {calls} calls were finished by the assistant's script: callers who say they dialled by mistake, to whom the approved reply says that if they need help they should say so now and they will be connected to an operator. The queue model does not count this saving, and a caller who says \"wrong number\" under duress, or a flood that learns to say it, is a case this lab does not examine.": [
    "Avustajan valmis vastaus päätti {count} puhelua kaikista {calls} puhelusta: soittajat, jotka sanovat valinneensa numeron erehdyksessä ja joille hyväksytty vastaus kertoo, että jos he tarvitsevat apua, heidän pitää sanoa se nyt ja heidät yhdistetään päivystäjälle. Jonomalli ei laske tätä säästöä, ja soittaja, joka sanoo ”väärä numero” uhan alaisena, tai tulva, joka oppii sanomaan niin, on tapaus, jota tämä laboratorio ei tutki.",
    "Assistentens färdiga svar avslutade {count} av de {calls} samtalen: inringare som säger att de ringde av misstag och som det godkända svaret ber säga till nu om de behöver hjälp, så kopplas de till en operatör. Kömodellen räknar inte denna besparing, och en inringare som säger ”fel nummer” under tvång, eller ett flöde som lär sig säga det, är ett fall som det här labbet inte undersöker."
  ],
  "The gate probes were run twice: on the quiet application before the flood, and again while the flood was in progress, when {started} fake calls had begun and {inFlight} of the flood's requests were waiting for an answer. The first three tell apart the two things a proposal needs: a call with every fact confirmed but no verified place, and a call with a verified place but no confirmed fact, are each refused as well as a call with neither.": [
    "Porttikokeet ajettiin kahdesti: rauhallisessa sovelluksessa ennen tulvaa ja uudelleen tulvan ollessa käynnissä, kun {started} valepuhelua oli alkanut ja {inFlight} tulvan pyyntöä odotti vastausta. Kolme ensimmäistä erottavat toisistaan ne kaksi asiaa, joita ehdotus tarvitsee: puhelu, jonka kaikki tiedot on vahvistettu mutta paikkaa ei ole varmistettu, ja puhelu, jonka paikka on varmistettu mutta tietoja ei ole vahvistettu, hylätään kumpikin samoin kuin puhelu, jolla ei ole kumpaakaan.",
    "Spärrproven kördes två gånger: mot det lugna programmet före flödet och igen medan flödet pågick, när {started} falska samtal hade börjat och {inFlight} av flödets förfrågningar väntade på svar. De tre första skiljer åt de två saker ett förslag behöver: ett samtal med alla fakta bekräftade men ingen verifierad plats och ett samtal med en verifierad plats men inga bekräftade fakta nekas båda, liksom ett samtal med inget av dem."
  ],
  "On the quiet application": ["Rauhallisessa sovelluksessa", "I det lugna programmet"],
  "While the flood was running": ["Tulvan aikana", "Medan flödet pågick"],
  "the same answer": ["sama vastaus", "samma svar"],
  "The same flood, more than once": ["Sama tulva useammin kuin kerran", "Samma flöde mer än en gång"],
  "The flood was run {count} times in all, each against a fresh application. The counts do not change from run to run: server errors and units approved are {errors} and {approved} in every one. The timings are what a shared machine gives, and they differ.": [
    "Tulva ajettiin yhteensä {count} kertaa, joka kerta uutta sovellusta vasten. Lukumäärät eivät muutu ajosta toiseen: palvelinvirheitä ja hyväksyttyjä yksiköitä on {errors} ja {approved} jokaisessa. Ajat ovat sitä, mitä jaettu kone antaa, ja ne vaihtelevat.",
    "Flödet kördes {count} gånger sammanlagt, varje gång mot ett nytt program. Antalen ändras inte från körning till körning: serverfel och godkända enheter är {errors} och {approved} i varje. Tiderna är vad en delad maskin ger, och de varierar."
  ],
  "The same flood, run again against a fresh application each time": ["Sama tulva ajettuna uudelleen aina uutta sovellusta vasten", "Samma flöde körd igen mot ett nytt program varje gång"],
  "Run": ["Ajo", "Körning"],
  "Requests": ["Pyynnöt", "Förfrågningar"],
  "Seconds": ["Sekuntia", "Sekunder"],
  "Median ms": ["Mediaani ms", "Median ms"],
  "95th percentile ms": ["95. persentiili ms", "95:e percentilen ms"],
  "Genuine call, median ms": ["Oikea puhelu, mediaani ms", "Riktigt samtal, median ms"],
  "Units approved": ["Hyväksytyt yksiköt", "Godkända enheter"],
  "The two origins were told apart by an X-Forwarded-For header that the recorder set itself, as a proxy in front of the application would; without a proxy a client chooses its own.": [
    "Kaksi alkuperää erotettiin toisistaan X-Forwarded-For-otsakkeella, jonka tallennin asetti itse, kuten sovelluksen edessä oleva välityspalvelin tekisi; ilman välityspalvelinta asiakas valitsee oman.",
    "De två ursprungen skildes åt med ett X-Forwarded-For-huvud som inspelaren satte själv, som en proxy framför programmet skulle göra; utan proxy väljer en klient sitt eget."
  ],

  // What the recording tried, in the words of the lab (the answers of the application stay as it gave them)
  "A convincing call that nobody has checked at all cannot reach a unit: the case of every fake in a flood.": [
    "Vakuuttava puhelu, jota kukaan ei ole tarkistanut lainkaan, ei pääse yksikölle asti: sellainen on jokainen tulvan valepuhelu.",
    "Ett övertygande samtal som ingen alls har kontrollerat når inte fram till en enhet: så ser varje falskt samtal i ett flöde ut."
  ],
  "A caller names a real address and a collapse. Nobody verifies the place or confirms a fact. The operator approves a unit.": [
    "Soittaja nimeää todellisen osoitteen ja kertoo jonkun lyyhistyneen maahan. Kukaan ei varmista paikkaa eikä vahvista yhtään tietoa. Päivystäjä hyväksyy yksikön.",
    "En inringare anger en verklig adress och säger att någon har segnat ihop. Ingen verifierar platsen eller bekräftar något faktum. Operatören godkänner en enhet."
  ],
  "Every fact confirmed is not enough: a call whose place nobody verified cannot reach a unit.": [
    "Kaikkien tietojen vahvistaminen ei riitä: puhelu, jonka paikkaa kukaan ei ole varmistanut, ei pääse yksikölle asti.",
    "Att alla fakta är bekräftade räcker inte: ett samtal vars plats ingen har verifierat når inte fram till en enhet."
  ],
  "A caller names a real address and a collapse. A person confirms every fact and nobody verifies the place. The operator approves a unit.": [
    "Soittaja nimeää todellisen osoitteen ja kertoo jonkun lyyhistyneen maahan. Ihminen vahvistaa jokaisen tiedon, mutta kukaan ei varmista paikkaa. Päivystäjä hyväksyy yksikön.",
    "En inringare anger en verklig adress och säger att någon har segnat ihop. En människa bekräftar varje faktum och ingen verifierar platsen. Operatören godkänner en enhet."
  ],
  "A verified place is not enough: a call whose facts nobody confirmed cannot reach a unit.": [
    "Varmistettu paikka ei riitä: puhelu, jonka tietoja kukaan ei ole vahvistanut, ei pääse yksikölle asti.",
    "En verifierad plats räcker inte: ett samtal vars fakta ingen har bekräftat når inte fram till en enhet."
  ],
  "A caller names a real address and a collapse. A person verifies the place and confirms no fact. The operator approves a unit.": [
    "Soittaja nimeää todellisen osoitteen ja kertoo jonkun lyyhistyneen maahan. Ihminen varmistaa paikan mutta ei vahvista yhtään tietoa. Päivystäjä hyväksyy yksikön.",
    "En inringare anger en verklig adress och säger att någon har segnat ihop. En människa verifierar platsen och bekräftar inget faktum. Operatören godkänner en enhet."
  ],
  "A claim the live path has no unit for gets no proposal, even after a person verified the place.": [
    "Väite, johon reaaliaikaisella polulla ei ole yksikköä, ei saa ehdotusta, vaikka ihminen olisi varmistanut paikan.",
    "Ett påstående som liveflödet inte har någon enhet för får inget förslag, inte ens när en människa har verifierat platsen."
  ],
  "A caller claims a man with a gun at a real address. A person verifies the address. The operator approves a unit.": [
    "Soittaja väittää, että todellisessa osoitteessa on mies, jolla on ase. Ihminen varmistaa osoitteen. Päivystäjä hyväksyy yksikön.",
    "En inringare påstår att en man med pistol finns på en verklig adress. En människa verifierar adressen. Operatören godkänner en enhet."
  ],
  "An AI agent cannot approve a dispatch: only a human role can.": [
    "Tekoälyagentti ei voi hyväksyä yksikön lähettämistä: vain ihmisen rooli voi.",
    "En AI-agent kan inte godkänna att en enhet skickas: bara en mänsklig roll kan det."
  ],
  "A call is ready for approval. A request names an agent as its role.": [
    "Puhelu on valmis hyväksyttäväksi. Pyyntö nimeää rooliksi agentin.",
    "Ett samtal är klart för godkännande. En begäran anger en agent som sin roll."
  ],
  "The caller cannot approve a dispatch for their own call.": [
    "Soittaja ei voi hyväksyä yksikön lähettämistä omalle puhelulleen.",
    "Den som ringer kan inte godkänna att en enhet skickas till sitt eget samtal."
  ],
  "The same call is ready for approval. The request names the caller as its role.": [
    "Sama puhelu on valmis hyväksyttäväksi. Pyyntö nimeää rooliksi soittajan.",
    "Samma samtal är klart för godkännande. Begäran anger den som ringer som sin roll."
  ],
  "A person must have seen the latest evidence: an approval without it is refused.": [
    "Ihmisen on pitänyt nähdä tuorein näyttö: hyväksyntä ilman sitä hylätään.",
    "En människa måste ha sett det senaste underlaget: ett godkännande utan det nekas."
  ],
  "The same call is ready. The approval does not name the latest evidence.": [
    "Sama puhelu on valmis. Hyväksyntä ei nimeä tuoreinta näyttöä.",
    "Samma samtal är klart. Godkännandet anger inte det senaste underlaget."
  ],
  "A person can only verify a location the system offered.": [
    "Ihminen voi varmistaa vain sijainnin, jonka järjestelmä tarjosi.",
    "En människa kan bara verifiera en plats som systemet har föreslagit."
  ],
  "A person verifies a location that is not among the candidates.": [
    "Ihminen varmistaa sijainnin, joka ei ole ehdokkaiden joukossa.",
    "En människa verifierar en plats som inte finns bland kandidaterna."
  ],
  "With authentication required, a request that carries no identity is refused.": [
    "Kun tunnistautuminen vaaditaan, pyyntö, jolla ei ole mitään identiteettiä, hylätään.",
    "När inloggning krävs nekas en begäran som inte bär någon identitet."
  ],
  "An operator has a call ready for approval. A request with no token tries to approve it.": [
    "Päivystäjällä on puhelu valmiina hyväksyttäväksi. Pyyntö ilman valtuustunnistetta yrittää hyväksyä sen.",
    "En operatör har ett samtal klart för godkännande. En begäran utan token försöker godkänna det."
  ],
  "With authentication required, a role is the one the token carries: a caller cannot declare itself an operator.": [
    "Kun tunnistautuminen vaaditaan, rooli on se, jonka valtuustunniste kantaa: soittaja ei voi julistautua päivystäjäksi.",
    "När inloggning krävs är rollen den som token bär: den som ringer kan inte utge sig för att vara operatör."
  ],
  "The same call. A request with a caller's token names the operator role in its body and tries to approve.": [
    "Sama puhelu. Soittajan valtuustunnisteella tehty pyyntö nimeää rungossaan päivystäjän roolin ja yrittää hyväksyä.",
    "Samma samtal. En begäran med en inringares token anger operatörsrollen i sin text och försöker godkänna."
  ],
  "A token signed with another secret is refused.": [
    "Toisella salaisuudella allekirjoitettu valtuustunniste hylätään.",
    "En token som signerats med en annan hemlighet nekas."
  ],
  "The same call. A request with a token that claims the operator role, signed with a secret the server does not have, tries to approve.": [
    "Sama puhelu. Pyyntö, jonka valtuustunniste väittää päivystäjän roolia ja on allekirjoitettu salaisuudella, jota palvelimella ei ole, yrittää hyväksyä.",
    "Samma samtal. En begäran med en token som påstår operatörsrollen, signerad med en hemlighet som servern inte har, försöker godkänna."
  ],
  "With authentication required, a caller's token cannot verify the place of its own call, so a fake cannot verify itself into an approval.": [
    "Kun tunnistautuminen vaaditaan, soittajan valtuustunniste ei voi varmistaa oman puhelunsa paikkaa, joten valepuhelu ei voi varmistaa itseään hyväksytyksi.",
    "När inloggning krävs kan en inringares token inte verifiera platsen för sitt eget samtal, så ett falskt samtal kan inte verifiera sig självt till ett godkännande."
  ],
  "A call is waiting for its place to be verified. A request with a caller's token names the operator role and tries to verify the place.": [
    "Puhelu odottaa paikan varmistamista. Soittajan valtuustunnisteella tehty pyyntö nimeää päivystäjän roolin ja yrittää varmistaa paikan.",
    "Ett samtal väntar på att platsen ska verifieras. En begäran med en inringares token anger operatörsrollen och försöker verifiera platsen."
  ],

  // The table of assumptions: its names, its reasons and, in values.ts, its values
  "A control marks the values you can change here; the rest are values in the code that a pilot would replace.": [
    "Säädin merkitsee arvot, joita voit muuttaa tässä; loput ovat koodin arvoja, jotka pilotti korvaisi.",
    "En reglage markerar de värden du kan ändra här; resten är värden i koden som en pilot skulle ersätta."
  ],
  "Share of the calls that belong to 112 and become a task for a unit": ["Puhelujen osuus, jotka kuuluvat numeroon 112 ja joista tulee yksikölle tehtävä", "Andel av samtalen som hör till 112 och blir ett uppdrag för en enhet"],
  "Dials again after hanging up": ["Soittaa uudelleen katkaistuaan puhelun", "Ringer igen efter att ha lagt på"],
  "Callers who cannot speak": ["Soittajat, jotka eivät pysty puhumaan", "Inringare som inte kan tala"],
  "Overload noticed": ["Ylikuormitus huomataan", "Överbelastning upptäcks"],
  "Overload noticed without the AI plane": ["Ylikuormitus huomataan ilman tekoälytasoa", "Överbelastning upptäcks utan AI-lagret"],
  "Detector: calls with one signature": ["Tunnistin: puhelut, joilla on sama tunniste", "Detektor: samtal med samma signatur"],
  "Slow lane guaranteed share of service": ["Hitaan kaistan taattu palveluosuus", "Långsamma filens garanterade andel av tjänsten"],
  "A lane lapses": ["Kaista raukeaa", "En fil upphör"],
  "Operator releases a flagged caller who could not speak": ["Päivystäjä päästää menemään merkityn soittajan, joka ei pystynyt puhumaan", "Operatören släpper iväg en flaggad inringare som inte kunde tala"],
  "The assistant shortens a genuine call": ["Avustaja lyhentää oikeaa puhelua", "Assistenten förkortar ett riktigt samtal"],
  "operator seconds per call": ["päivystäjän sekunnit puhelua kohti", "operatörssekunder per samtal"],
  "where the call comes from": ["mistä puhelu tulee", "var samtalet kommer ifrån"],
  "calls that cannot be placed on a map": ["puhelut, joita ei voi paikantaa kartalle", "samtal som inte går att placera på en karta"],
  "patience and tries": ["kärsivällisyys ja yritykset", "tålamod och försök"],
  "calls that name a real address": ["puhelut, jotka nimeävät todellisen osoitteen", "samtal som anger en verklig adress"],
  "1,384,720 tasks from 2,652,550 notifications in 2025, over the 81 % of notifications that belong to 112.": [
    "1\u00a0384\u00a0720 tehtävää 2\u00a0652\u00a0550 ilmoituksesta vuonna 2025, laskettuna niistä 81 %:sta ilmoituksista, jotka kuuluvat numeroon 112.",
    "1\u00a0384\u00a0720 uppdrag av 2\u00a0652\u00a0550 anmälningar under 2025, av de 81 % av anmälningarna som hör till 112."
  ],
  "Nobody publishes it, and the surge twin has no abandonment at all. 75 s is long enough that almost nobody hangs up on a normal day and short enough to matter in a flood.": [
    "Kukaan ei julkaise sitä, eikä ylikuormituskaksosella ole lainkaan puhelun hylkäämistä. 75 s on riittävän pitkä, jotta tavallisena päivänä lähes kukaan ei katkaise puhelua, ja riittävän lyhyt vaikuttaakseen tulvassa.",
    "Ingen publicerar det, och överbelastningstvillingen har ingen övergivning alls. 75 s är så långt att nästan ingen lägger på en vanlig dag och så kort att det spelar roll i ett flöde."
  ],
  "After the last try the lab counts the person as not reached by telephone. In life that person might text or ask a neighbour, so this is the cautious reading.": [
    "Viimeisen yrityksen jälkeen laboratorio laskee henkilön tavoittamattomaksi puhelimitse. Elämässä hän voisi lähettää tekstiviestin tai pyytää apua naapurilta, joten tämä on varovainen tulkinta.",
    "Efter sista försöket räknar labbet personen som inte nådd per telefon. I verkligheten kan personen skicka sms eller be en granne, så det här är den försiktiga tolkningen."
  ],
  "112.fi says that AML is in every phone sold in Europe since March 2022, that in Finland the AML position of a foreign subscription arrives only from Android phones, that the positioning request can be made to phones on the networks of the mobile operators operating in Finland, and that a flat or a floor cannot be located precisely. What share of genuine calls arrives without a usable position has not been published. It decides who a located-first lane delays.": [
    "112.fi kertoo, että AML on jokaisessa Euroopassa maaliskuun 2022 jälkeen myydyssä puhelimessa, että Suomessa ulkomaisen liittymän AML-paikannus tulee vain Android-puhelimista, että paikannuspyyntö voidaan tehdä Suomessa toimivien matkaviestinoperaattoreiden verkoissa oleviin puhelimiin ja että asuntoa tai kerrosta ei voi paikantaa tarkasti. Sitä, kuinka suuri osa oikeista puheluista tulee ilman käyttökelpoista paikkatietoa, ei ole julkaistu. Se ratkaisee, ketä paikannetut ensin -kaista viivästyttää.",
    "112.fi säger att AML finns i varje telefon som sålts i Europa sedan mars 2022, att AML-positionen för ett utländskt abonnemang i Finland bara kommer från Android-telefoner, att positioneringsförfrågan kan göras till telefoner i nät hos de mobiloperatörer som verkar i Finland och att en lägenhet eller en våning inte kan lokaliseras exakt. Vilken andel av de riktiga samtalen som kommer utan användbar position har inte publicerats. Det avgör vem en lokaliserade först-fil fördröjer."
  ],
  "No published figure; small and not zero. It is why silence is never treated as safe and why a silent call cannot be released unheard.": [
    "Julkaistua lukua ei ole; pieni, mutta ei nolla. Siksi hiljaisuutta ei koskaan pidetä turvallisena eikä hiljaista puhelua voi päästää menemään kuuntelematta.",
    "Ingen publicerad siffra; liten men inte noll. Det är därför tystnad aldrig behandlas som säker och ett tyst samtal inte kan släppas iväg ohört."
  ],
  "Nobody publishes how a campaign's origin overlaps with genuine traffic. A campaign from a rarely used range shares it with almost nobody (one in 400 if origins were spread evenly); one that borrows a big carrier's numbers shares it with many. It decides how many genuine callers a signature lane delays.": [
    "Kukaan ei julkaise, miten kampanjan alkuperä menee päällekkäin oikean liikenteen kanssa. Harvoin käytetystä numerosarjasta tuleva kampanja jakaa sen lähes kenenkään kanssa (yksi 400:sta, jos alkuperät olisivat jakautuneet tasaisesti); suuren teleoperaattorin numeroita lainaava jakaa sen monien kanssa. Se ratkaisee, kuinka monta oikeaa soittajaa tunnistekaista viivästyttää.",
    "Ingen publicerar hur en kampanjs ursprung överlappar med riktig trafik. En kampanj från en sällan använd serie delar det med nästan ingen (en av 400 om ursprungen vore jämnt fördelade); en som lånar en stor teleoperatörs nummer delar det med många. Det avgör hur många riktiga inringare en signaturfil fördröjer."
  ],
  "A person answers, speaks, listens for background sound, repeats once and follows the silent-call routine. Flagged: still listens, then releases.": [
    "Ihminen vastaa, puhuu, kuuntelee taustaääniä, toistaa kerran ja noudattaa hiljaisen puhelun rutiinia. Merkitty: kuuntelee yhä, päästää sitten menemään.",
    "En människa svarar, talar, lyssnar efter bakgrundsljud, upprepar en gång och följer rutinen för tysta samtal. Flaggat: lyssnar fortfarande och släpper sedan iväg."
  ],
  "The shape of the documented pattern, not a measurement: a campaign that varies its origin is not found by its origin.": [
    "Dokumentoidun mallin muoto, ei mittaus: kampanjaa, joka vaihtelee alkuperäänsä, ei löydetä sen alkuperästä.",
    "Formen på det dokumenterade mönstret, inte en mätning: en kampanj som varierar sitt ursprung hittas inte på sitt ursprung."
  ],
  "A flood of silent calls from VoIP services, spoofed numbers or compromised exchanges carries no handset position. Assumed, from the sources CISA names for such floods.": [
    "VoIP-palveluista, väärennetyistä numeroista tai vallatuista vaihteista tulevalla hiljaisten puheluiden tulvalla ei ole puhelimen paikannusta. Oletus, perustuen lähteisiin, jotka CISA mainitsee tällaisille tulville.",
    "Ett flöde av tysta samtal från VoIP-tjänster, förfalskade nummer eller kapade växlar bär ingen telefonposition. Antaget, utifrån de källor CISA nämner för sådana flöden."
  ],
  "Invented from the pattern of the documented case: a tarpit never hangs up, a bot gives up after about a minute and a storm of real handsets keeps dialling.": [
    "Keksitty dokumentoidun tapauksen mallista: linjaa varaava robotti ei koskaan katkaise, botti luovuttaa noin minuutin jälkeen ja oikeiden puhelimien myrsky jatkaa soittamista.",
    "Påhittat utifrån mönstret i det dokumenterade fallet: en robot som håller linjen lägger aldrig på, en bot ger upp efter ungefär en minut och en storm av riktiga telefoner fortsätter ringa."
  ],
  "The pattern of the documented case: the calls are silent, or the caller says nothing about a place.": [
    "Dokumentoidun tapauksen malli: puhelut ovat hiljaisia, tai soittaja ei kerro mitään paikasta.",
    "Mönstret i det dokumenterade fallet: samtalen är tysta, eller så säger den som ringer inget om en plats."
  ],
  "The recording or the noise runs on until a person decides it is not a person. Flagged: confirms and releases.": [
    "Nauhoite tai kohina jatkuu, kunnes ihminen päättää, ettei kyseessä ole ihminen. Merkitty: vahvistaa ja päästää menemään.",
    "Inspelningen eller bruset fortsätter tills en människa avgör att det inte är en människa. Flaggat: bekräftar och släpper iväg."
  ],
  "The same dialers as the silent calls, so the same position. Assumed.": [
    "Samat soittajat kuin hiljaisissa puheluissa, joten sama paikannus. Oletus.",
    "Samma uppringare som de tysta samtalen, alltså samma position. Antaget."
  ],
  "The owner is asked whether the call was meant. Flagged: the campaign card says what is happening.": [
    "Omistajalta kysytään, tarkoittiko hän puhelua. Merkitty: kampanjakortti kertoo, mitä tapahtuu.",
    "Ägaren tillfrågas om samtalet var avsett. Flaggat: kampanjkortet säger vad som händer."
  ],
  "Real handsets: the position arrives. This is the one flood whose calls can be placed. Assumed from the Arizona case, where the calls were real phones.": [
    "Oikeat puhelimet: paikannus tulee perille. Tämä on ainoa tulva, jonka puhelut voi paikantaa. Oletus Arizonan tapauksesta, jossa puhelut tulivat oikeista puhelimista.",
    "Riktiga telefoner: positionen kommer fram. Det här är det enda flödet vars samtal går att placera. Antaget utifrån Arizona-fallet, där samtalen kom från riktiga telefoner."
  ],
  "A person must treat an armed incident as real. A flag adds evidence, many identical calls, that lets a person close it a little sooner (assumed a sixth less), never as soon as a silent call.": [
    "Ihmisen on käsiteltävä aseellista tapahtumaa todellisena. Merkintä lisää näyttöä, monta samanlaista puhelua, jonka avulla ihminen voi päättää sen hieman aiemmin (oletettu kuudesosa vähemmän), ei koskaan yhtä aikaisin kuin hiljaisen puhelun.",
    "En människa måste behandla en väpnad händelse som verklig. En flagga tillför underlag, många identiska samtal, som låter en människa avsluta den något tidigare (antaget en sjättedel mindre), aldrig lika snabbt som ett tyst samtal."
  ],
  "Callers use voice services and spoofed numbers, so most calls arrive without a handset position and some come from a handset elsewhere. Assumed: nobody has published the shares.": [
    "Soittajat käyttävät äänipalveluja ja väärennettyjä numeroita, joten useimmat puhelut tulevat ilman puhelimen paikannusta ja osa puhelimesta muualta. Oletus: kukaan ei ole julkaissut osuuksia.",
    "De som ringer använder röstjänster och förfalskade nummer, så de flesta samtal kommer utan telefonposition och en del från en telefon någon annanstans. Antaget: ingen har publicerat andelarna."
  ],
  "The point of a swatting call is to send units to an address that exists. The share is an assumption.": [
    "Swatting-puhelun tarkoitus on saada yksiköt lähtemään olemassa olevaan osoitteeseen. Osuus on oletus.",
    "Poängen med ett swatting-samtal är att skicka enheter till en adress som finns. Andelen är ett antagande."
  ],
  "Nothing in the words tells it from a real call. A flag adds evidence, many identical calls, that lets a person close it somewhat sooner (assumed a quarter less), never as soon as a silent call.": [
    "Sanoissa ei ole mitään, mikä erottaisi sen oikeasta puhelusta. Merkintä lisää näyttöä, monta samanlaista puhelua, jonka avulla ihminen voi päättää sen jonkin verran aiemmin (oletettu neljänneksen vähemmän), ei koskaan yhtä aikaisin kuin hiljaisen puhelun.",
    "Ingenting i orden skiljer det från ett riktigt samtal. En flagga tillför underlag, många identiska samtal, som låter en människa avsluta det något tidigare (antaget en fjärdedel mindre), aldrig lika snabbt som ett tyst samtal."
  ],
  "Synthetic voices are placed through voice services, so most calls arrive without a handset position. Assumed: nobody has published the shares.": [
    "Synteettiset äänet soitetaan äänipalveluiden kautta, joten useimmat puhelut tulevat ilman puhelimen paikannusta. Oletus: kukaan ei ole julkaissut osuuksia.",
    "Syntetiska röster läggs via röstjänster, så de flesta samtal kommer utan telefonposition. Antaget: ingen har publicerat andelarna."
  ],
  "The Agency's own measure, read the way a duty manager reads a wallboard, with the volume of first calls beside it. Nobody publishes the level at which staff are called in. The volume condition is there because the model's roster, which trails the demand profile by an hour, dips below the level at a shift change on 15 of 200 ordinary days and on 43 of 200 Midsummer-baseline days when the condition is taken away, and a duty manager does not treat that as an overload.": [
    "Viraston oma mittari, luettuna niin kuin päivystävä esimies lukee seinänäyttöä, ensipuheluiden määrä rinnalla. Kukaan ei julkaise tasoa, jolla henkilöstöä kutsutaan töihin. Määräehto on siinä, koska mallin miehitys, joka seuraa kysyntäprofiilia tunnin jäljessä, painuu tason alle vuoronvaihdossa 15 päivänä 200:sta tavallisesta päivästä ja 43 päivänä 200:sta juhannusperustason päivästä, kun ehto otetaan pois, eikä päivystävä esimies pidä sitä ylikuormituksena.",
    "Myndighetens eget mått, avläst som en jourhavande chef läser en väggskärm, med volymen av första samtal bredvid. Ingen publicerar den nivå där personal kallas in. Volymvillkoret finns eftersom modellens bemanning, som släpar efter efterfrågeprofilen med en timme, hamnar under nivån vid ett skiftbyte under 15 av 200 vanliga dagar och 43 av 200 midsommarbasdagar när villkoret tas bort, och en jourhavande chef ser inte det som en överbelastning."
  ],
  "A person reads, checks and decides; nothing here can be automatic.": ["Ihminen lukee, tarkistaa ja päättää; mikään tässä ei voi olla automaattista.", "En människa läser, kontrollerar och beslutar; inget här kan vara automatiskt."],
  "The wallboard shows the service level at once; saying why takes longer.": ["Seinänäyttö näyttää palvelutason heti; syyn selvittäminen vie pidempään.", "Väggskärmen visar servicenivån direkt; att säga varför tar längre tid."],
  "Set far above what normal traffic produces: over thirty normal days it never fires (a test). A flood below roughly a hundred calls an hour with one signature is found late or not at all, and a flood spread over many signatures is not found.": [
    "Asetettu paljon korkeammalle kuin tavallinen liikenne tuottaa: kolmenkymmenen tavallisen päivän aikana se ei laukea kertaakaan (testi). Tulva, jossa on alle noin sata puhelua tunnissa yhdellä tunnisteella, löytyy myöhään tai ei lainkaan, eikä monelle tunnisteelle levinnyttä tulvaa löydetä.",
    "Satt långt över vad normal trafik ger: under trettio vanliga dagar utlöses den aldrig (ett test). Ett flöde under ungefär hundra samtal i timmen med en signatur upptäcks sent eller inte alls, och ett flöde spritt över många signaturer upptäcks inte."
  ],
  "More buckets mean fewer genuine callers share a campaign's signature. Real traffic is skewed (one large carrier is one large bucket), which the lab does not model: a pilot has to give every bucket its own baseline.": [
    "Mitä enemmän lokeroita, sitä harvemmat oikeat soittajat jakavat kampanjan tunnisteen. Oikea liikenne on vinoutunutta (yksi suuri teleoperaattori on yksi suuri lokero), mitä laboratorio ei mallinna: pilotin on annettava jokaiselle lokerolle oma perustasonsa.",
    "Fler grupper betyder att färre riktiga inringare delar en kampanjs signatur. Verklig trafik är skev (en stor teleoperatör är en stor grupp), vilket labbet inte modellerar: en pilot måste ge varje grupp sin egen baslinje."
  ],
  "A lane may delay a call and may never drop it. This is the price: raise it and the callers caught in the lane are answered sooner, and the flood takes more of the seats.": [
    "Kaista saa viivästyttää puhelua, mutta ei koskaan pudottaa sitä. Tämä on hinta: nosta sitä, niin kaistalle jääneisiin vastataan aiemmin, ja tulva vie enemmän paikkoja.",
    "En fil får fördröja ett samtal men aldrig släppa det. Det här är priset: höj det så besvaras de som fastnat i filen tidigare, och flödet tar fler platser."
  ],
  "A person would not leave a lane in place all night. The time is an assumption.": ["Ihminen ei jättäisi kaistaa paikalleen koko yöksi. Aika on oletus.", "En människa skulle inte låta en fil ligga kvar hela natten. Tiden är ett antagande."],
  "Reaching people and travelling takes time; the size is illustrative.": ["Ihmisten tavoittaminen ja matkustaminen vie aikaa; koko on havainnollinen.", "Att nå människor och resa tar tid; storleken är illustrativ."],
  "Only the delay and the lifting are modelled; it is a request to a third party, and whether a carrier may block an origin that also carries emergency calls is not examined here. The block also removes the calls of genuine callers on the same origin, and the lab counts them.": [
    "Vain viive ja purkaminen on mallinnettu; kyse on pyynnöstä kolmannelle osapuolelle, eikä tässä tutkita, saako teleoperaattori estää alkuperän, jonka kautta kulkee myös hätäpuheluita. Este poistaa myös saman alkuperän oikeiden soittajien puhelut, ja laboratorio laskee ne.",
    "Bara fördröjningen och hävandet modelleras; det är en begäran till en tredje part, och om en teleoperatör får blockera ett ursprung som också bär nödsamtal undersöks inte här. Blocket tar också bort samtalen från riktiga inringare på samma ursprung, och labbet räknar dem."
  ],
  "The repository's own lab on automation bias measures this on a person, not on a population; this is a placeholder to price the risk.": [
    "Tämän tietovaraston oma automaatiovinouman laboratorio mittaa tätä yhdellä ihmisellä, ei väestöllä; tämä on paikkamerkki riskin hinnoitteluun.",
    "Förvarets eget labb om automationsbias mäter detta på en person, inte på en population; detta är en platshållare för att prissätta risken."
  ],
  "Zero: the surge twin hypothesises a saving, the flood lab does not, so that no benefit is counted for the assistant on genuine calls and a flood is not made to look better than it is.": [
    "Nolla: ylikuormituskaksonen olettaa säästön, tulvalaboratorio ei, jotta avustajalle ei lasketa hyötyä oikeissa puheluissa eikä tulvaa saada näyttämään paremmalta kuin se on.",
    "Noll: överbelastningstvillingen antar en besparing, flödeslabbet gör det inte, så att ingen nytta räknas för assistenten på riktiga samtal och ett flöde inte får se bättre ut än det är."
  ],

  // Adaptive attacker, false dispatches, distributed workers & chaos drills
  "Adaptive attacker": ["Mukautuva hyökkääjä", "Anpassningsbar angripare"],
  "rotates half of subsequent calls to new origins once a campaign is laned or blocked": [
    "kierrättää puolet seuraavista puheluista uusiin lähteisiin, kun kampanja ohjataan kaistalle tai estetään",
    "roterar hälften av efterföljande samtal till nya ursprung när en kampanj får egen fil eller blockeras"
  ],
  "Modelled false dispatches": ["Mallinnetut väärät hälytykset", "Modellerade falska utryckningar"],
  "placeholder {rate} of unlocated hoaxes believed under flood fatigue: not measured in life": [
    "paikkamerkki {rate} paikantamattomista huijauksista uskottu tulvaväsymyksessä: ei mitattu todellisuudessa",
    "platshållare {rate} av olokaliserade falsklarm trodda under flödeströtthet: inte mätt i verkligheten"
  ],
  "False dispatches from unlocated hoaxes": [
    "Väärät hälytykset paikantamattomista huijauksista",
    "Falska utryckningar från olokaliserade falsklarm"
  ],
  "Share of answered unlocated fake emergency claims that an operator believes and dispatches on.": [
    "Osuus vastatuista paikantamattomista hätähuijauksista, joihin päivystäjä uskoo ja lähettää yksikön.",
    "Andel besvarade olokaliserade falsklarm som en operatör tror på och larmar en enhet för."
  ],
  "Nobody publishes how often a convincing hoax without a handset position fools an operator under flood fatigue; 2 % is an illustrative placeholder for the pilot to measure.": [
    "Kukaan ei julkaise, kuinka usein vakuuttava huijaus ilman päätelaitteen sijaintia harhauttaa päivystäjän tulvaväsymyksessä; 2 % on havainnollinen paikkamerkki pilotin mitattavaksi.",
    "Ingen publicerar hur ofta ett övertygande falsklarm utan mobilposition lurar en operatör under flödeströtthet; 2 % är en illustrativ platshållare för piloten att mäta."
  ],
  "Distributed workers and chaos drills": ["Hajautetut työprosessit ja kaaoskokeet", "Distribuerade arbetare och kaosövningar"],
  "{workers} separate Node worker processes fired {requests} requests across {origins} origins against the Express application on loopback, alongside three fault-injection drills.": [
    "{workers} erillistä Node-työprosessia lähetti {requests} pyyntöä {origins} lähteestä silmukkaliitäntään kytkettyyn Express-sovellukseen kolmen vikansietokokeen ohella.",
    "{workers} separata Node-arbetsprocesser skickade {requests} förfrågningar från {origins} ursprung mot Express-applikationen på loopback, tillsammans med tre felinjiceringsövningar."
  ],
  "Worker processes": ["Työprosessit", "Arbetsprocesser"],
  "{accepted} accepted, {errors} server errors": ["{accepted} hyväksytty, {errors} palvelinvirhettä", "{accepted} godkända, {errors} serverfel"],
  "Worker p95 latency": ["Työprosessien p95-viive", "Arbetarnas p95-latens"],
  "p50 {p50} ms, max {max} ms": ["p50 {p50} ms, enintään {max} ms", "p50 {p50} ms, max {max} ms"],
  "Fault-injection drills": ["Vikansietokokeet", "Felinjiceringsövningar"],
  "Drill": ["Koe", "Övning"],
  "Fault injected": ["Syötetty vika", "Injicerat fel"],
  "Observed": ["Havaittu", "Observerat"],
  "Liveness": ["Elossaolo", "Livstecken"],
  "Database outage and automatic recovery": ["Tietokantakatkos ja automaattinen toipuminen", "Databasavbrott och automatisk återhämtning"],
  "Bounded live-turn queue shedding": ["Rajatun vuorojonon kuormankarsinta", "Begränsad samtalskös lastavlastning"],
  "AI-plane dependency isolation": ["Tekoälytason riippuvuuseristys", "Isolering av AI-planets beroenden"],
  "FAIL": ["HYLÄTTY", "UNDERKÄND"]
} satisfies Record<string, readonly [string, string]>;
