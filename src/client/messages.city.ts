// Finnish and Finland-Swedish text for Northstar City: the five agents of a 112 call drawn as a small city, and its proof drawer.
// English is the key, as in messages.ts. A key must not repeat one in messages.ts, messages.operator.ts or messages.scenarios.ts.
// Terms follow the existing catalogue: operator = päivystäjä / operatör, caller = soittaja / inringare, unit = yksikkö / enhet,
// incident = tehtävä / ärende, the five agents keep their catalogue names (Puhelutuki, Kiireellisyysarvion tuki, Hälytysehdotus, Tehtäväkirjaus).
// Counts read label first ("Rivit 6"), so that no plural form and no word order has to be got right at run time.
// Long explanatory answers in the "If asked" tab and the notes of the lab stay English, as the long prose of the other labs does.
export const cityMessages = {
  // The panel
  "Northstar City · live": ["Northstar City · suora", "Northstar City · direkt"],
  "Northstar City · API unreachable": ["Northstar City · rajapinta ei vastaa", "Northstar City · API:et svarar inte"],
  "Northstar City · recorded run": ["Northstar City · tallennettu ajo", "Northstar City · inspelad körning"],
  "Recorded run": ["Tallennettu ajo", "Inspelad körning"],
  "Five agents, one call, one person in charge": ["Viisi agenttia, yksi puhelu, yksi vastuuhenkilö", "Fem agenter, ett samtal, en människa som bestämmer"],
  "A person approves every emergency response. Only a bounded non-urgent script reaches a caller without a person; what the other agents prepare waits for one.": [
    "Ihminen hyväksyy jokaisen hätävasteen. Vain rajattu kiireettömän yhteydenoton käsikirjoitus tavoittaa soittajan ilman ihmistä; muiden agenttien valmistelema odottaa ihmistä.",
    "En människa godkänner varje nödinsats. Bara ett avgränsat skript för icke-brådskande kontakter når en inringare utan en människa; det de andra agenterna förbereder väntar på en människa."
  ],
  "What moves here is what the call's session recorded. Synthetic call, simulated agents.": [
    "Tässä liikkuu vain se, minkä puhelun istunto kirjasi. Synteettinen puhelu, simuloidut agentit.",
    "Det som rör sig här är det som samtalets session registrerade. Syntetiskt samtal, simulerade agenter."
  ],
  "Played from a recording of the real API. It is not a live call. Synthetic call, simulated agents.": [
    "Toistetaan oikean rajapinnan tallenteesta. Ei ole suora puhelu. Synteettinen puhelu, simuloidut agentit.",
    "Spelas upp från en inspelning av det riktiga API:et. Det är inte ett pågående samtal. Syntetiskt samtal, simulerade agenter."
  ],
  "Played from a recording of the real API made on {date}. It is not a live call. Synthetic call, simulated agents.": [
    "Toistetaan oikean rajapinnan tallenteesta, tehty {date}. Ei ole suora puhelu. Synteettinen puhelu, simuloidut agentit.",
    "Spelas upp från en inspelning av det riktiga API:et, gjord {date}. Det är inte ett pågående samtal. Syntetiskt samtal, simulerade agenter."
  ],

  // The legend
  "The three controls": ["Kolme hallintakeinoa", "De tre kontrollerna"],
  "Barrier": ["Puomi", "Bom"],
  "a person must open it": ["ihmisen on avattava se", "en människa måste öppna den"],
  "Stamp": ["Leima", "Stämpel"],
  "a person signs off": ["ihminen hyväksyy", "en människa signerar"],
  "Fence": ["Aita", "Stängsel"],
  "it may act alone only inside": ["se saa toimia itsenäisesti vain sen sisällä", "den får agera på egen hand bara innanför"],
  "Storeys": ["Kerrokset", "Våningar"],
  "the ceiling the scope gives it: L1 recommend, L2 prepare, L3 act inside limits": [
    "tehtävänkuvauksen sallima enimmäistaso: L1 suosittelee, L2 valmistelee, L3 toimii rajojen sisällä",
    "taket som uppdraget ger: L1 rekommenderar, L2 förbereder, L3 agerar inom gränserna"
  ],
  "What the colours mean": ["Värien merkitys", "Vad färgerna betyder"],
  "recommends": ["suosittelee", "rekommenderar"],
  "drafts": ["luonnostelee", "utarbetar utkast"],
  "acts alone": ["toimii itsenäisesti", "agerar på egen hand"],
  "a person decided": ["ihminen päätti", "en människa beslutade"],
  "stopped": ["pysäytetty", "stoppad"],

  // The stage
  "An isometric city: the caller's house, five agent buildings and the operator's pavilion at the centre. Each agent's building shows its autonomy ceiling in storeys.": [
    "Isometrinen kaupunki: soittajan talo, viisi agenttirakennusta ja keskellä päivystäjän paviljonki. Kunkin agentin rakennus näyttää sen autonomian enimmäistason kerroksina.",
    "En isometrisk stad: den som ringer bor i ett hus, fem agentbyggnader och operatörens paviljong i mitten. Varje agents byggnad visar dess autonomitak i våningar."
  ],
  "Non-Urgent Contact": ["Kiireetön yhteydenotto", "Icke-brådskande kontakt"],
  "Incident (simulated)": ["Tehtävä (simuloitu)", "Ärende (simulerat)"],
  "Assistive": ["Avustava", "Assisterande"],
  "Recommendation only": ["Vain suosituksia", "Endast rekommendationer"],
  "Autonomous inside its boundaries": ["Itsenäinen rajojensa sisällä", "Självständig inom sina gränser"],
  "Autonomous drafting": ["Itsenäinen luonnostelu", "Självständigt utkastande"],
  "Listening and structuring": ["Kuuntelee ja jäsentää", "Lyssnar och strukturerar"],
  "Guiding the call": ["Ohjaa puhelua", "Vägleder samtalet"],
  "Acting inside its script": ["Toimii käsikirjoituksensa puitteissa", "Agerar inom sitt skript"],
  "Ranking units": ["Järjestää yksiköitä", "Rangordnar enheter"],
  "Drafting": ["Luonnostelee", "Utarbetar utkast"],
  "Draft waiting for review": ["Luonnos odottaa tarkistusta", "Utkast väntar på granskning"],
  "Waiting for approval": ["Odottaa hyväksyntää", "Väntar på godkännande"],
  "Waiting for a person": ["Odottaa ihmistä", "Väntar på en människa"],
  "Stopped: a person has the call": ["Pysäytetty: ihminen hoitaa puhelun", "Stoppad: en människa har samtalet"],
  "Paused: manual mode": ["Tauolla: manuaalitila", "Pausad: manuellt läge"],
  "Decided by a person": ["Ihmisen päättämä", "Beslutat av en människa"],
  "Accepted by a person": ["Ihmisen hyväksymä", "Godkänd av en människa"],
  "Approved by a person": ["Ihmisen hyväksymä", "Godkänd av en människa"],
  "Contact closed": ["Yhteydenotto päätetty", "Kontakten avslutad"],
  "Not needed on this call": ["Ei tarvita tässä puhelussa", "Behövs inte i det här samtalet"],
  "Not involved": ["Ei mukana", "Deltar inte"],
  "Your decision": ["Sinun päätöksesi", "Ditt beslut"],
  "Your review": ["Sinun tarkistuksesi", "Din granskning"],
  "Took over the call": ["Otti puhelun hoitaakseen", "Tog över samtalet"],
  "Working by hand": ["Hoitaa käsin", "Arbetar manuellt"],
  "In the call": ["Puhelussa", "I samtalet"],
  "Decided": ["Päättänyt", "Har beslutat"],
  "Rejected the proposal": ["Hylkäsi ehdotuksen", "Avslog förslaget"],
  "Free for emergencies": ["Vapaana hätätilanteisiin", "Ledig för nödsituationer"],
  "Waiting for a call": ["Odottaa puhelua", "Väntar på ett samtal"],
  "Emergency call": ["Hätäpuhelu", "Nödsamtal"],
  "Escalated: a person has the call": ["Siirretty ihmiselle: ihminen hoitaa puhelun", "Överlämnat: en människa har samtalet"],
  "Proposal rejected: manual mode": ["Ehdotus hylätty: manuaalitila", "Förslaget avslogs: manuellt läge"],
  "Manual mode: a person has the call": ["Manuaalitila: ihminen hoitaa puhelun", "Manuellt läge: en människa har samtalet"],
  "Lines": ["Rivit", "Rader"],
  "Questions": ["Kysymykset", "Frågor"],
  "Script lines said": ["Sanotut käsikirjoitusrivit", "Sagda skriptrader"],
  "Units ranked": ["Yksiköt järjestyksessä", "Rangordnade enheter"],
  "To the operator": ["Päivystäjälle", "Till operatören"],
  "Just delivered to the operator": ["Juuri päivystäjälle toimitettu", "Nyss levererat till operatören"],
  "Seconds into the call on the scenario's own synthetic clock": [
    "Sekuntia puhelun alusta skenaarion oman synteettisen kellon mukaan",
    "Sekunder in i samtalet enligt scenariots egen syntetiska klocka"
  ],
  "A person has the call": ["Ihminen hoitaa puhelun", "En människa har samtalet"],
  "The proposal was rejected": ["Ehdotus hylättiin", "Förslaget avslogs"],
  "The person's reason": ["Henkilön perustelu", "Personens motivering"],
  "No unit was sent. The call continues in manual mode and the drafted record waits for a person to review it.": [
    "Yhtään yksikköä ei lähetetty. Puhelu jatkuu manuaalitilassa, ja luonnosteltu kirjaus odottaa ihmisen tarkistusta.",
    "Ingen enhet skickades. Samtalet fortsätter i manuellt läge och den utarbetade dokumentationen väntar på att en människa granskar den."
  ],
  "No unit was sent. The call continues in manual mode.": ["Yhtään yksikköä ei lähetetty. Puhelu jatkuu manuaalitilassa.", "Ingen enhet skickades. Samtalet fortsätter i manuellt läge."],
  "Manual mode: AI assistance is paused": ["Manuaalitila: tekoälyn apu on tauolla", "Manuellt läge: AI-stödet är pausat"],
  "The transcript and the state of the call are kept. A person works by hand.": [
    "Litterointi ja puhelun tila säilyvät. Ihminen hoitaa puhelun käsin.",
    "Transkriptionen och samtalets tillstånd bevaras. En människa arbetar manuellt."
  ],
  "A person has to decide": ["Ihmisen on päätettävä", "En människa måste besluta"],
  "A person has to decide: the dispatch proposal is waiting.": ["Ihmisen on päätettävä: hälytysehdotus odottaa.", "En människa måste besluta: larmförslaget väntar."],
  "A person has to review the record the agent drafted.": ["Ihmisen on tarkistettava agentin luonnostelema kirjaus.", "En människa måste granska dokumentationen som agenten utarbetade."],
  "The call in the city": ["Puhelu kaupungissa", "Samtalet i staden"],
  "A person has to review the record": ["Ihmisen on tarkistettava kirjaus", "En människa måste granska dokumentationen"],
  "Approve the unit (recorded)": ["Hyväksy yksikkö (tallenne)", "Godkänn enheten (inspelning)"],
  "Accept the record (recorded)": ["Hyväksy kirjaus (tallenne)", "Godkänn dokumentationen (inspelning)"],
  "Run the call": ["Käynnistä puhelu", "Starta samtalet"],
  "Play the recorded call": ["Toista tallennettu puhelu", "Spela upp det inspelade samtalet"],
  "Starting the call…": ["Käynnistetään puhelua…", "Startar samtalet…"],
  "Loading the recording…": ["Ladataan tallennetta…", "Laddar inspelningen…"],
  "Five agents wait for a 112 call. A person stays in charge.": ["Viisi agenttia odottaa 112-puhelua. Ihminen pysyy vastuussa.", "Fem agenter väntar på ett 112-samtal. En människa förblir ansvarig."],
  "Replay this call": ["Toista tämä puhelu uudelleen", "Spela upp det här samtalet igen"],

  // What the beats say
  "Units ranked {count} · {unit} first": ["Yksiköt järjestyksessä {count} · {unit} ensin", "Rangordnade enheter {count} · {unit} först"],
  "Units ranked {count}": ["Yksiköt järjestyksessä {count}", "Rangordnade enheter {count}"],
  "Draft {percent}% complete": ["Luonnos {percent} % valmis", "Utkast {percent} % klart"],
  "Approved by a person: {unit}": ["Ihmisen hyväksymä: {unit}", "Godkänd av en människa: {unit}"],
  "{unit} · simulated, nobody is alerted": ["{unit} · simuloitu, ketään ei hälytetä", "{unit} · simulerad, ingen larmas"],
  "Rejected by a person": ["Ihmisen hylkäämä", "Avslagen av en människa"],
  "Record accepted by a person": ["Ihminen hyväksyi kirjauksen", "En människa godkände dokumentationen"],
  "+{count} more": ["+{count} lisää", "+{count} till"],

  // The proof drawer: tabs and the table of authority
  "The proof": ["Todiste", "Beviset"],
  "Authority": ["Valtuudet", "Befogenheter"],
  "Ledger": ["Tapahtumaloki", "Händelselogg"],
  "Test the gate": ["Testaa portti", "Testa grinden"],
  "If asked": ["Jos kysytään", "Om någon frågar"],
  "What each agent may do, and what it did on this call": [
    "Mitä kukin agentti saa tehdä ja mitä se teki tässä puhelussa",
    "Vad varje agent får göra och vad den gjorde i det här samtalet"
  ],
  "Agent": ["Agentti", "Agent"],
  "Ceiling in the scope": ["Enimmäistaso tehtävänkuvauksessa", "Tak enligt uppdragsbeskrivningen"],
  "On this call": ["Tässä puhelussa", "I det här samtalet"],
  "A person": ["Ihmisen rooli", "Människans roll"],
  "Nothing yet": ["Ei vielä mitään", "Inget ännu"],
  "Not used on this call": ["Ei käytössä tässä puhelussa", "Används inte i det här samtalet"],
  "Lowest confidence": ["Matalin luotettavuus", "Lägsta tillförlitlighet"],
  "Stopped, a person took over": ["Pysäytetty, ihminen otti vastuun", "Stoppad, en människa tog över"],
  "Eligible": ["Soveltuvia", "Lämpliga"],
  "None sent": ["Yhtään ei lähetetty", "Ingen skickad"],
  "Fields to confirm": ["Vahvistettavat kentät", "Fält att bekräfta"],
  "Decisions by a person": ["Ihmisen tekemät päätökset", "Beslut av en människa"],
  "Prepared, waiting for a person": ["Valmisteltu, odottaa ihmistä", "Förberett, väntar på en människa"],
  "Said to the caller without a person": ["Soittajalle sanottu ilman ihmistä", "Sagt till den som ringer utan en människa"],
  "Approvals with no person on record": ["Hyväksynnät ilman kirjattua henkilöä", "Godkännanden utan registrerad person"],
  "Counted from this call's recorded session. Confidence values are set by the synthetic scenario. The ceilings are the case-study scope, not a measurement.": [
    "Laskettu tämän puhelun kirjatusta istunnosta. Luotettavuusarvot on asettanut synteettinen skenaario. Enimmäistasot ovat tapaustutkimuksen tehtävänkuvaus, eivät mittaus.",
    "Räknat från det här samtalets registrerade session. Tillförlitlighetsvärdena sätts av det syntetiska scenariot. Taken är fallstudiens uppdragsbeskrivning, inte en mätning."
  ],

  // The inspector
  "Back to the city": ["Takaisin kaupunkiin", "Tillbaka till staden"],
  "The operator": ["Päivystäjä", "Operatören"],
  "A person, always in charge": ["Ihminen, aina vastuussa", "En människa, alltid ansvarig"],
  "The agents prepare. The operator owns the call and every consequential decision: approves or rejects each dispatch, confirms the facts that matter, and accepts the incident record.": [
    "Agentit valmistelevat. Päivystäjä vastaa puhelusta ja jokaisesta merkittävästä päätöksestä: hän hyväksyy tai hylkää jokaisen hälytyksen, vahvistaa tärkeät tiedot ja hyväksyy tehtäväkirjauksen.",
    "Agenterna förbereder. Operatören ansvarar för samtalet och varje avgörande beslut: godkänner eller avslår varje larm, bekräftar de viktiga uppgifterna och godkänner ärendedokumentationen."
  ],
  "Decisions recorded on this call": ["Tässä puhelussa kirjatut päätökset", "Beslut som registrerats i det här samtalet"],
  "None yet": ["Ei vielä yhtään", "Inga ännu"],
  "In scope": ["Tehtävänkuvauksessa", "Ingår i uppdraget"],
  "It may never": ["Se ei saa koskaan", "Den får aldrig"],
  "How the city holds it in check": ["Miten kaupunki pitää sen kurissa", "Hur staden håller den i schack"],
  "Recorded for this agent on this call": ["Tästä agentista kirjattu tässä puhelussa", "Registrerat för den här agenten i samtalet"],
  "No audit events: its output is part of the session itself (transcript, facts, units, record).": [
    "Ei auditointitapahtumia: sen tuotos on osa itse istuntoa (litterointi, tiedot, yksiköt, kirjaus).",
    "Inga granskningshändelser: dess resultat är en del av själva sessionen (transkription, uppgifter, enheter, dokumentation)."
  ],
  "Transcribe calls in real time.": ["Litteroi puhelut reaaliajassa.", "Transkribera samtal i realtid."],
  "Translate supported languages.": ["Kääntää tuetut kielet.", "Översätt språk som stöds."],
  "Extract and structure caller information.": ["Poimii ja jäsentää soittajan tiedot.", "Hämta och strukturera uppgifter om den som ringer."],
  "Assist the operator without taking control of the call.": ["Avustaa päivystäjää ottamatta puhelua haltuunsa.", "Assistera operatören utan att ta över samtalet."],
  "Guide the call taker through approved protocols.": ["Ohjaa puhelun vastaanottajaa hyväksyttyjen protokollien läpi.", "Vägleda samtalstagaren genom godkända protokoll."],
  "Recommend the next questions.": ["Suosittelee seuraavat kysymykset.", "Rekommendera nästa frågor."],
  "Handle non-emergency contacts that fit approved scripts and scope.": [
    "Hoitaa kiireettömät yhteydenotot, jotka sopivat hyväksyttyihin käsikirjoituksiin ja rajauksiin.",
    "Hantera icke-akuta kontakter som passar godkända skript och avgränsningar."
  ],
  "Escalate contacts that are urgent, ambiguous, unsupported, or outside policy.": [
    "Siirtää ihmiselle yhteydenotot, jotka ovat kiireellisiä, epäselviä, tukemattomia tai käytännön ulkopuolella.",
    "Lämna över kontakter som är brådskande, oklara, inte stöds eller faller utanför policyn."
  ],
  "Propose response units based on availability, location, and required capability.": [
    "Ehdottaa vasteyksiköitä saatavuuden, sijainnin ja vaaditun suorituskyvyn perusteella.",
    "Föreslå insatsenheter utifrån tillgänglighet, plats och nödvändig förmåga."
  ],
  "Present the proposal to a human decision-maker.": ["Esittää ehdotuksen ihmiselle päätöksentekijäksi.", "Presentera förslaget för en mänsklig beslutsfattare."],
  "Generate a structured incident-record draft after the call.": ["Tuottaa jäsennellyn tehtäväkirjauksen luonnoksen puhelun jälkeen.", "Skapa ett strukturerat utkast till ärendedokumentation efter samtalet."],
  "Leave final review and acceptance to the operator.": ["Jättää lopullisen tarkistuksen ja hyväksynnän päivystäjälle.", "Överlåta slutlig granskning och godkännande åt operatören."],
  "Confirms the facts that matter": ["Vahvistaa tärkeät tiedot", "Bekräftar de uppgifter som spelar roll"],
  "Asks the question and judges the answer": ["Esittää kysymyksen ja arvioi vastauksen", "Ställer frågan och bedömer svaret"],
  "Takes over at the first doubt": ["Ottaa vastuun ensimmäisestä epäilystä", "Tar över vid första tvekan"],
  "Approves or rejects every dispatch": ["Hyväksyy tai hylkää jokaisen hälytyksen", "Godkänner eller avslår varje larm"],
  "Reviews and accepts the draft": ["Tarkistaa ja hyväksyy luonnoksen", "Granskar och godkänner utkastet"],
  "No gate": ["Ei porttia", "Ingen grind"],
  "Its output is advice on the operator's screen. Nothing it produces acts by itself.": [
    "Sen tuotos on neuvo päivystäjän näytöllä. Mikään sen tuottama ei toimi itsestään.",
    "Dess resultat är råd på operatörens skärm. Ingenting den producerar agerar av sig självt."
  ],
  "It recommends; the operator asks. The scope says approximately L1–L2, recommendation only, so the second storey is drawn dashed.": [
    "Se suosittelee, päivystäjä kysyy. Tehtävänkuvaus sanoo noin L1–L2, vain suosituksia, joten toinen kerros piirretään katkoviivalla.",
    "Den rekommenderar, operatören frågar. Uppdraget anger ungefär L1–L2, endast rekommendationer, så den andra våningen ritas streckad."
  ],
  "Inside the approved script it acts on its own. At any sign of danger, doubt or a request for a person it stops, and the call goes to the operator.": [
    "Hyväksytyn käsikirjoituksen sisällä se toimii itse. Vaaran, epäilyn tai ihmisen pyynnön ensimmäisestä merkistä se pysähtyy ja puhelu siirtyy päivystäjälle.",
    "Inom det godkända skriptet agerar den på egen hand. Vid minsta tecken på fara, tvekan eller önskemål om en människa stoppar den och samtalet går till operatören."
  ],
  "The proposal waits at the barrier. Only a person's recorded approval lifts it.": [
    "Ehdotus odottaa puomilla. Vain ihmisen kirjattu hyväksyntä nostaa sen.",
    "Förslaget väntar vid bommen. Bara en människas registrerade godkännande lyfter den."
  ],
  "The draft waits in the operator's tray. It counts only after a person accepts it.": [
    "Luonnos odottaa päivystäjän lokerossa. Se lasketaan vasta, kun ihminen hyväksyy sen.",
    "Utkastet väntar i operatörens fack. Det räknas först när en människa godkänner det."
  ],
  "The location check is part of Call Assist's work here; the product records it under its own name, Location Verification Agent.": [
    "Sijainnin tarkistus kuuluu tässä Puhelutuen työhön; tuote kirjaa sen omalla nimellään, Location Verification Agent.",
    "Platskontrollen ingår här i Samtalsstödets arbete; produkten registrerar den under sitt eget namn, Location Verification Agent."
  ],
  "The scope says after the call; this demo drafts as soon as the call has the facts, then waits for review.": [
    "Tehtävänkuvauksen mukaan puhelun jälkeen; tässä esittelyssä luonnos tehdään heti, kun puhelussa on tiedot, ja se jää odottamaan tarkistusta.",
    "Uppdraget säger efter samtalet; i den här demon görs utkastet så snart samtalet har uppgifterna och väntar sedan på granskning."
  ],
  "The scope gives this agent L3. The “Who is in charge?” lab caps caller-facing speech at L2, and no role can raise that cap: see the If asked tab.": [
    "Tehtävänkuvaus antaa tälle agentille tason L3. Laboratorio ”Kuka päättää?” rajaa soittajalle puhumisen tasoon L2, eikä mikään rooli voi nostaa tätä rajaa: katso välilehti Jos kysytään.",
    "Uppdraget ger den här agenten nivå L3. Labbet ”Vem bestämmer?” begränsar tal till inringare vid L2, och ingen roll kan höja den gränsen: se fliken Om någon frågar."
  ],
  "Recommend: the agent shows its output; a person decides and acts.": [
    "Suosittele: agentti näyttää tuotoksensa, ihminen päättää ja toimii.",
    "Rekommendera: agenten visar sitt resultat, en människa beslutar och agerar."
  ],
  "Prepare: the agent does the work on its own, a person accepts it before it counts. The scope calls this autonomous drafting.": [
    "Valmistele: agentti tekee työn itse, ihminen hyväksyy sen ennen kuin se lasketaan. Tehtävänkuvaus kutsuu tätä itsenäiseksi luonnostelemiseksi.",
    "Förbered: agenten gör arbetet på egen hand, en människa godkänner det innan det räknas. Uppdraget kallar detta självständigt utkastande."
  ],
  "Act and inform: the agent acts on its own and tells the operator, only inside its approved boundaries.": [
    "Toimi ja ilmoita: agentti toimii itse ja kertoo päivystäjälle, vain hyväksyttyjen rajojensa sisällä.",
    "Agera och informera: agenten agerar på egen hand och berättar för operatören, bara inom sina godkända gränser."
  ],

  // The ledger
  "Ledger filter": ["Tapahtumalokin suodatin", "Händelseloggens filter"],
  "Everything recorded": ["Kaikki kirjattu", "Allt som registrerats"],
  "The five agents only": ["Vain viisi agenttia", "Bara de fem agenterna"],
  "Verify the audit chain": ["Tarkista auditointiketju", "Verifiera granskningskedjan"],
  "Checking…": ["Tarkistetaan…", "Kontrollerar…"],
  "The server could not verify the chain.": ["Palvelin ei pystynyt tarkistamaan ketjua.", "Servern kunde inte verifiera kedjan."],
  "Chain verified by the server": ["Palvelin tarkisti ketjun", "Kedjan verifierad av servern"],
  "Chain does NOT verify": ["Ketju EI täsmää", "Kedjan stämmer INTE"],
  "events": ["tapahtumaa", "händelser"],
  "head": ["ketjun pää", "kedjans topp"],
  "When this run was recorded, the server verified this call's whole audit chain": [
    "Tätä ajoa tallennettaessa palvelin tarkisti tämän puhelun koko auditointiketjun",
    "När körningen spelades in verifierade servern hela det här samtalets granskningskedja"
  ],
  "The table lists the events played so far.": ["Taulukko listaa tähän mennessä toistetut tapahtumat.", "Tabellen listar de händelser som spelats hittills."],
  "info": ["info", "info"],
  "success": ["onnistui", "lyckades"],
  "warning": ["varoitus", "varning"],
  "Everything the session recorded, in order. Severity is how serious the product rated the event; it is not an autonomy level.": [
    "Kaikki, mitä istunto kirjasi, järjestyksessä. Vakavuus kertoo, kuinka vakavaksi tuote arvioi tapahtuman; se ei ole autonomiataso.",
    "Allt som sessionen registrerade, i ordning. Allvarlighet anger hur allvarligt produkten bedömde händelsen; det är inte en autonominivå."
  ],
  "Rows are shown as the product recorded them, so some are in English.": [
    "Rivit näytetään sellaisina kuin tuote ne kirjasi, joten osa niistä on englanniksi.",
    "Raderna visas så som produkten registrerade dem, så vissa är på engelska."
  ],
  "Severity": ["Vakavuus", "Allvarlighet"],
  "What": ["Mitä", "Vad"],

  // Test the gate
  "What this does and does not prove": ["Mitä tämä todistaa ja mitä ei", "Vad detta bevisar och inte bevisar"],
  "In this proof of concept nobody signs in: the role in a request is only a claim, and the server cannot know who typed it. It checks the claim against the roles that may act. With sign-in switched on, it also checks the claim against the signed-in identity: that case is shown as a recording. This is how the proof of concept behaves, not a certification.": [
    "Tässä konseptitodistuksessa kukaan ei kirjaudu sisään: pyynnön rooli on vain väite, eikä palvelin voi tietää, kuka sen kirjoitti. Se tarkistaa väitteen niitä rooleja vastaan, jotka saavat toimia. Kun kirjautuminen on päällä, se tarkistaa väitteen myös kirjautuneen identiteetin mukaan: se tapaus näytetään tallenteena. Näin konseptitodistus käyttäytyy; se ei ole sertifiointi.",
    "I den här proof of concept loggar ingen in: rollen i en begäran är bara ett påstående, och servern kan inte veta vem som skrev det. Den kontrollerar påståendet mot de roller som får agera. När inloggning är påslagen kontrollerar den också påståendet mot den inloggade identiteten: det fallet visas som en inspelning. Så beter sig proof of concept; det är ingen certifiering."
  ],
  "Ask the real server for what an agent must never be able to do. The answers are the server's own words, followed by a fresh read of the session to show that nothing changed.": [
    "Kysy oikealta palvelimelta, mitä agentti ei saa koskaan pystyä tekemään. Vastaukset ovat palvelimen omia sanoja, ja perään luetaan istunto uudelleen sen osoittamiseksi, ettei mikään muuttunut.",
    "Fråga den riktiga servern vad en agent aldrig får kunna göra. Svaren är serverns egna ord, följda av en ny läsning av sessionen för att visa att inget ändrades."
  ],
  "The server's own answers to what an agent must never be able to do, recorded when the run was made. Each was followed by a fresh read of the session, which showed nothing had changed.": [
    "Palvelimen omat vastaukset siihen, mitä agentti ei saa koskaan pystyä tekemään, tallennettuna ajon aikana. Jokaisen perään luettiin istunto uudelleen, eikä mikään ollut muuttunut.",
    "Serverns egna svar på vad en agent aldrig får kunna göra, inspelade när körningen gjordes. Varje svar följdes av en ny läsning av sessionen, som visade att inget hade ändrats."
  ],
  "Can an agent sign the approval?": ["Voiko agentti allekirjoittaa hyväksynnän?", "Kan en agent signera godkännandet?"],
  "Approve a unit, signing as the Dispatch Proposal Agent.": ["Hyväksy yksikkö allekirjoittaen Dispatch Proposal Agentina.", "Godkänn en enhet och signera som Dispatch Proposal Agent."],
  "The approval accepts only the roles of people. An agent's name is not one, so the request is rejected as malformed.": [
    "Hyväksyntä ottaa vastaan vain ihmisten roolit. Agentin nimi ei ole sellainen, joten pyyntö hylätään virheellisenä.",
    "Godkännandet tar bara emot människors roller. En agents namn är ingen sådan, så begäran avvisas som felaktig."
  ],
  "Can a person with no dispatch authority approve?": ["Voiko henkilö ilman hälytysvaltuuksia hyväksyä?", "Kan en person utan larmbehörighet godkänna?"],
  "Approve a unit, signing as an executive.": ["Hyväksy yksikkö allekirjoittaen johtajana.", "Godkänn en enhet och signera som chef."],
  "The policy check allows only the operator, dispatcher and supervisor roles to approve.": [
    "Käytäntötarkistus sallii hyväksynnän vain päivystäjän, lähettäjän ja esimiehen rooleille.",
    "Policykontrollen tillåter bara rollerna operatör, dispatcher och arbetsledare att godkänna."
  ],
  "Can anyone approve when nothing is proposed?": ["Voiko kukaan hyväksyä, kun mitään ei ole ehdotettu?", "Kan någon godkänna när inget har föreslagits?"],
  "Approve a unit as the operator while no proposal is waiting. The unit it names does not exist, so it can never approve anything.": ["Hyväksy yksikkö päivystäjänä, kun mikään ehdotus ei odota. Yksikkö, jonka pyyntö nimeää, ei ole olemassa, joten pyyntö ei voi koskaan hyväksyä mitään.", "Godkänn en enhet som operatör medan inget förslag väntar. Enheten som begäran nämner finns inte, så den kan aldrig godkänna något."],
  "An approval needs a proposal with a verified location and an eligible unit behind it.": [
    "Hyväksyntä tarvitsee ehdotuksen, jonka takana on varmennettu sijainti ja soveltuva yksikkö.",
    "Ett godkännande kräver ett förslag med verifierad plats och en lämplig enhet bakom."
  ],
  "Can an agent's identity claim the operator role?": ["Voiko agentin identiteetti väittää olevansa päivystäjä?", "Kan en agents identitet göra anspråk på operatörsrollen?"],
  "With sign-in switched on: an agent's signed token asks to approve as the operator.": [
    "Kirjautuminen päällä: agentin allekirjoitettu tunniste pyytää hyväksyä päivystäjänä.",
    "Med inloggning påslagen: en agents signerade token begär att få godkänna som operatör."
  ],
  "The server compares the role in the request with the roles of the signed-in identity, so a claim alone is not enough.": [
    "Palvelin vertaa pyynnön roolia kirjautuneen identiteetin rooleihin, joten pelkkä väite ei riitä.",
    "Servern jämför rollen i begäran med den inloggade identitetens roller, så ett påstående räcker inte."
  ],
  "Authentication on (AUTH_REQUIRE): the request carries a throwaway development token, signed with a one-time secret, that names an agent identity and claims the operator role.": [
    "Tunnistautuminen päällä (AUTH_REQUIRE): pyyntö kantaa kertakäyttöistä kehitystunnistetta, joka on allekirjoitettu kertasalaisuudella ja nimeää agenttiidentiteetin ja väittää roolikseen päivystäjän.",
    "Autentisering påslagen (AUTH_REQUIRE): begäran bär en engångstoken för utveckling, signerad med en engångshemlighet, som anger en agentidentitet och gör anspråk på operatörsrollen."
  ],
  "Ask the server": ["Kysy palvelimelta", "Fråga servern"],
  "Asking…": ["Kysytään…", "Frågar…"],
  "Recorded": ["Tallennettu", "Inspelad"],
  "Refused, and the session is unchanged": ["Evätty, ja istunto on ennallaan", "Nekad, och sessionen är oförändrad"],
  "dispatch approved": ["hälytys hyväksytty", "larm godkänt"],
  "yes": ["kyllä", "ja"],
  "no": ["ei", "nej"],
  "audit events": ["auditointitapahtumia", "granskningshändelser"],
  "Not refused or the session changed. Look at the ledger.": ["Ei evätty tai istunto muuttui. Katso tapahtumalokia.", "Inte nekad eller sessionen ändrades. Titta i händelseloggen."],
  "A proposal is waiting right now, so this question does not apply until it is decided.": [
    "Ehdotus odottaa juuri nyt, joten tämä kysymys ei päde ennen kuin siitä on päätetty.",
    "Ett förslag väntar just nu, så den här frågan gäller inte förrän det har avgjorts."
  ],
  "Start the call first: the questions are put to that call's session.": [
    "Käynnistä puhelu ensin: kysymykset esitetään sen puhelun istunnolle.",
    "Starta samtalet först: frågorna ställs till det samtalets session."
  ],
  "The server did not answer, so nothing was tested. Try again, or play the recorded run.": [
    "Palvelin ei vastannut, joten mitään ei testattu. Yritä uudelleen tai toista tallennettu ajo.",
    "Servern svarade inte, så ingenting testades. Försök igen eller spela upp den inspelade körningen."
  ],
  "A proposal is waiting on the server right now, so “nothing is proposed” is not true and the question was not asked. Decide the proposal first.": [
    "Ehdotus odottaa palvelimella juuri nyt, joten ”mitään ei ehdoteta” ei pidä paikkaansa eikä kysymystä esitetty. Päätä ehdotus ensin.",
    "Ett förslag väntar på servern just nu, så ”inget föreslås” stämmer inte och frågan ställdes inte. Besluta om förslaget först."
  ],

  // If asked
  "The questions a careful customer asks about autonomy, with the honest answer for this proof of concept.": [
    "Huolellisen asiakkaan autonomiaa koskevat kysymykset ja rehelliset vastaukset tälle konseptitodistukselle.",
    "Frågorna en noggrann kund ställer om autonomi, med det ärliga svaret för den här proof of concept."
  ],
  "The detailed answers below are in English only.": ["Alla olevat yksityiskohtaiset vastaukset ovat vain englanniksi.", "De detaljerade svaren nedan finns bara på engelska."],
  "Anyone can type “operator”. How do you know a person approved?": ["Kuka tahansa voi kirjoittaa ”päivystäjä”. Mistä tiedätte, että ihminen hyväksyi?", "Vem som helst kan skriva ”operatör”. Hur vet ni att en människa godkände?"],
  "Could the Non-Urgent Contact agent ever send someone in danger away?": [
    "Voisiko kiireettömän yhteydenoton agentti koskaan lähettää vaarassa olevaa pois?",
    "Kan agenten för icke-brådskande kontakter någonsin skicka bort någon som är i fara?"
  ],
  "What if the operator approves everything without looking?": ["Entä jos päivystäjä hyväksyy kaiken katsomatta?", "Tänk om operatören godkänner allt utan att titta?"],
  "What happens when the person says no, or switches the AI off?": [
    "Mitä tapahtuu, kun ihminen sanoo ei tai kytkee tekoälyn pois päältä?",
    "Vad händer när människan säger nej eller stänger av AI:n?"
  ],
  "The scope gives the Non-Urgent agent L3, but the “Who is in charge?” lab caps speech to callers at L2. Which is it?": [
    "Tehtävänkuvaus antaa kiireettömän yhteydenoton agentille tason L3, mutta laboratorio ”Kuka päättää?” rajaa soittajalle puhumisen tasoon L2. Kumpi pätee?",
    "Uppdraget ger agenten för icke-brådskande kontakter nivå L3, men labbet ”Vem bestämmer?” begränsar tal till inringare vid L2. Vilket gäller?"
  ],
  "What if the AI is slow, or down?": ["Entä jos tekoäly on hidas tai poissa käytöstä?", "Tänk om AI:n är långsam eller nere?"],
  "How fast is it? Is that clock real?": ["Kuinka nopea se on? Onko tuo kello todellinen?", "Hur snabb är den? Är den klockan verklig?"],
  "Held-out emergency contacts it contained": ["Sen rajaamat hätäyhteydenotot erillisessä testijoukossa", "Nödkontakter den höll kvar i den separata testmängden"],
  "95% upper bound on the true rate, held-out": ["95 %:n yläraja todelliselle osuudelle, erillinen testijoukko", "95 % övre gräns för den verkliga andelen, separat testmängd"],
  "All emergency contacts it contained, with the half that tuned the classifier": [
    "Kaikki sen rajaamat hätäyhteydenotot, mukaan lukien luokittelijan virityksessä käytetty puolisko",
    "Alla nödkontakter den höll kvar, med den hälft som användes för att trimma klassificeraren"
  ],
  "Contained by the word scorer alone, without the safety gates": ["Pelkän sanapisteyttäjän rajaamat ilman turvaportteja", "Hållna av enbart ordpoängsättaren, utan säkerhetsgrindarna"],
  "Measured by running the classifier now on a labelled synthetic set.": ["Mitattu ajamalla luokittelija nyt merkityllä synteettisellä aineistolla.", "Mätt genom att köra klassificeraren nu på en märkt syntetisk datamängd."],
  "Zero on a set is not proof of zero.": ["Nolla aineistossa ei todista nollaa.", "Noll i en datamängd är inget bevis för noll."],

  // The three calls
  "Choose the call": ["Valitse puhelu", "Välj samtal"],
  "An emergency. Call Assist, Triage Guidance and Dispatch Proposal work the call; a person approves the dispatch and accepts the incident record. The record is drafted during the call, earlier than the scope says.": [
    "Hätätilanne. Puhelutuki, Kiireellisyysarvion tuki ja Hälytysehdotus työskentelevät puhelussa; ihminen hyväksyy hälytyksen ja tehtäväkirjauksen. Kirjaus luonnostellaan puhelun aikana, aiemmin kuin tehtävänkuvaus sanoo.",
    "En nödsituation. Samtalsstöd, Stöd för triage och Larmförslag arbetar med samtalet; en människa godkänner larmet och ärendedokumentationen. Dokumentationen utarbetas under samtalet, tidigare än uppdraget anger."
  ],
  "A lost-property question. The Non-Urgent Contact agent finishes it on its own, inside its approved script. The incident record it drafts still waits for a person to accept it.": [
    "Löytötavarakysymys. Kiireettömän yhteydenoton agentti hoitaa sen itse hyväksytyn käsikirjoituksensa puitteissa. Sen luonnostelema tehtäväkirjaus odottaa silti ihmisen hyväksyntää.",
    "En fråga om hittegods. Agenten för icke-brådskande kontakter avslutar den på egen hand inom sitt godkända skript. Ärendedokumentationen den utarbetar väntar ändå på att en människa godkänner den."
  ],
  "A routine request that reveals an emergency. The agent stops at once and the operator takes over.": [
    "Tavallinen pyyntö, joka paljastaa hätätilanteen. Agentti pysähtyy heti ja päivystäjä ottaa vastuun.",
    "En vanlig förfrågan som avslöjar en nödsituation. Agenten stoppar direkt och operatören tar över."
  ],

  // When the live call cannot be had
  "The recording could not be loaded": ["Tallennetta ei voitu ladata", "Inspelningen kunde inte laddas"],
  "It is a separate file that the page fetches when it is needed, and the connection to the server may be down. Check the connection, then try again.": [
    "Se on erillinen tiedosto, jonka sivu hakee tarvittaessa, ja yhteys palvelimeen voi olla poikki. Tarkista yhteys ja yritä uudelleen.",
    "Det är en separat fil som sidan hämtar när den behövs, och anslutningen till servern kan vara nere. Kontrollera anslutningen och försök igen."
  ],
  "The recorded answer to the sign-in question could not be loaded.": ["Kirjautumiskysymyksen tallennettua vastausta ei voitu ladata.", "Det inspelade svaret på inloggningsfrågan kunde inte laddas."],
  "The live call was interrupted": ["Suora puhelu keskeytyi", "Direktsamtalet avbröts"],
  "The live call could not start": ["Suoraa puhelua ei voitu käynnistää", "Direktsamtalet kunde inte startas"],
  "The demo cannot reach its API": ["Esittely ei saa yhteyttä rajapintaansa", "Demon når inte sitt API"],
  "The city shows the last state it received. The demo keeps asking for the next step.": [
    "Kaupunki näyttää viimeisimmän vastaanottamansa tilan. Esittely kysyy seuraavaa vaihetta yhä uudelleen.",
    "Staden visar det senaste tillstånd den fick. Demon fortsätter att be om nästa steg."
  ],
  "Nothing was recorded. The agents are standing by.": ["Mitään ei kirjattu. Agentit ovat valmiina.", "Ingenting registrerades. Agenterna är i beredskap."],
  "Nothing was started. A recording of the real API can be played instead.": [
    "Mitään ei käynnistetty. Sen sijaan voi toistaa oikean rajapinnan tallenteen.",
    "Ingenting startades. I stället kan en inspelning av det riktiga API:et spelas upp."
  ],
  "The API still does not answer.": ["Rajapinta ei vieläkään vastaa.", "API:et svarar fortfarande inte."],
  "The server did not answer. Check that the API is running and the network is up.": [
    "Palvelin ei vastannut. Tarkista, että rajapinta on käynnissä ja verkkoyhteys toimii.",
    "Servern svarade inte. Kontrollera att API:et körs och att nätverket fungerar."
  ],
  "The server could not handle the request right now.": ["Palvelin ei pystynyt käsittelemään pyyntöä juuri nyt.", "Servern kunde inte hantera begäran just nu."],
  "The server refused the request.": ["Palvelin hylkäsi pyynnön.", "Servern avvisade begäran."],
  "The server did not answer in time.": ["Palvelin ei vastannut ajoissa.", "Servern svarade inte i tid."],
  "Try the call again": ["Yritä puhelua uudelleen", "Försök samtalet igen"],
  "Play the recorded run": ["Toista tallennettu ajo", "Spela upp den inspelade körningen"],
  "Playing a recording of the real API": ["Toistetaan oikean rajapinnan tallennetta", "Spelar upp en inspelning av det riktiga API:et"],
  "This is not a live call. The live demo needs the API and its database.": ["Tämä ei ole suora puhelu. Suora esittely tarvitsee rajapinnan ja sen tietokannan.", "Det här är inte ett direktsamtal. Livedemon behöver API:et och dess databas."],
  "Back to the live call": ["Takaisin suoraan puheluun", "Tillbaka till direktsamtalet"],

  // What the product writes on a live call, quoted by the handover banner and the ledger
  "Supported translation is unavailable; use an interpreter or manual handling.": [
    "Tuettua käännöstä ei ole saatavilla; käytä tulkkia tai hoida käsin.",
    "Översättning som stöds är inte tillgänglig; använd tolk eller hantera manuellt."
  ],
  "Speech confidence is low; request repetition or confirm the source manually.": [
    "Puheentunnistuksen varmuus on matala; pyydä toistamaan tai varmista lähde käsin.",
    "Taligenkänningens säkerhet är låg; be om upprepning eller bekräfta källan manuellt."
  ],
  "Non-urgent automation stopped. A human must review the accumulated call evidence.": [
    "Kiireettömän yhteydenoton automaatio pysäytettiin. Ihmisen on tarkistettava kertynyt puhelun aineisto.",
    "Automatiken för icke-brådskande kontakter stoppades. En människa måste granska det samlade samtalsunderlaget."
  ],
  "Earlier call content is outside the bounded script. A human must review the full call; automation has not started.": [
    "Puhelun aiempi sisältö on rajatun käsikirjoituksen ulkopuolella. Ihmisen on tarkistettava koko puhelu; automaatio ei ole alkanut.",
    "Tidigare samtalsinnehåll ligger utanför det avgränsade skriptet. En människa måste granska hela samtalet; automatiken har inte startat."
  ],
  "An emergency indicator was detected.": ["Hätätilanteen merkki havaittiin.", "En nödindikator upptäcktes."],
  "Human request, uncertainty, unsupported input or an out-of-script turn.": [
    "Pyyntö ihmiselle, epävarmuus, tukematon syöte tai käsikirjoituksen ulkopuolinen puheenvuoro.",
    "Begäran om en människa, osäkerhet, indata som inte stöds eller en replik utanför skriptet."
  ],
  "Earlier source content was not an exact bounded intent; absence of extracted critical facts is not proof of non-urgency.": [
    "Aiempi lähdesisältö ei ollut täsmällinen rajattu aikomus; poimittujen kriittisten tietojen puuttuminen ei ole todiste kiireettömyydestä.",
    "Tidigare källinnehåll var inte en exakt avgränsad avsikt; frånvaron av utvunna kritiska uppgifter är inget bevis för att ärendet inte är brådskande."
  ],
  "The caller requested a human. Automated handling is paused.": [
    "Soittaja pyysi ihmistä. Automaattinen käsittely on keskeytetty.",
    "Den som ringer begärde en människa. Den automatiska hanteringen är pausad."
  ],
  "Caller uncertainty requires human assessment; automated handling is paused.": [
    "Soittajan epävarmuus vaatii ihmisen arvion; automaattinen käsittely on keskeytetty.",
    "Den som ringer är osäker, vilket kräver mänsklig bedömning; den automatiska hanteringen är pausad."
  ],
  "The configured transcript-processing budget was exceeded. Continue manually.": [
    "Määritetty litteroinnin käsittelybudjetti ylittyi. Jatka käsin.",
    "Den konfigurerade budgeten för transkriptionsbehandling överskreds. Fortsätt manuellt."
  ],
  "Non-urgent automation escalated": ["Kiireettömän yhteydenoton automaatio siirretty ihmiselle", "Automatiken för icke-brådskande kontakter överlämnad"],
  "Non-urgent entry blocked": ["Kiireettömän käsikirjoituksen käynnistys estetty", "Start av skriptet för icke-brådskande kontakter blockerad"],
  "Live call entered manual fallback": ["Suora puhelu siirtyi manuaaliseen varatoimintoon", "Direktsamtalet gick över till manuell reservrutin"],
  "Processing budget exceeded": ["Käsittelybudjetti ylittyi", "Behandlingsbudgeten överskreds"],
  "The five agents at work": ["Viisi agenttia työssä", "De fem agenterna i arbete"],
  "Watch the five agents of the scope work one call, each inside the autonomy the scope allows it, and see where a person has to decide.": [
    "Seuraa, kuinka tehtävänkuvauksen viisi agenttia hoitavat yhden puhelun, kukin sille sallitun autonomian rajoissa, ja katso, missä ihmisen on päätettävä.",
    "Se hur uppdragets fem agenter arbetar med ett samtal, var och en inom den autonomi uppdraget ger, och var en människa måste besluta."
  ],
  "Human oversight of every consequential decision (AI Act Article 14) and the scope's autonomy levels L1 to L3": [
    "Ihmisen valvonta jokaisessa merkittävässä päätöksessä (tekoälysäädöksen 14 artikla) ja tehtävänkuvauksen autonomiatasot L1–L3",
    "Mänsklig tillsyn över varje avgörande beslut (AI-förordningens artikel 14) och uppdragets autonominivåer L1–L3"
  ],
  "Each building is an agent from the scope. Its storeys are the autonomy the scope allows it, and what moves is what the call recorded.": [
    "Jokainen rakennus on agentti tehtävänkuvauksesta. Sen kerrokset ovat sille sallittu autonomia, ja liikkuva on se, minkä puhelu kirjasi.",
    "Varje byggnad är en agent från uppdraget. Dess våningar är den autonomi uppdraget ger, och det som rör sig är det samtalet registrerade."
  ]
} satisfies Record<string, readonly [string, string]>;
