# Spoken calls in the operator workstation

The calls of the [operator workstation](operator-workstation.md) can be **heard**. Answer one and a calm operator speaks to a caller whose voice, telephone line and surroundings are those of the scene: a mobile signal that breaks up, traffic and wind, a horn, a vehicle going past, someone screaming, bystanders shouting, a siren on its way. The calls are in Finnish, Swedish, English, Ukrainian and Polish (and the Russian call of the shift).

Everything is synthetic. The audio is generated from the scripts that already drive the shift, with Microsoft's speech models in Azure AI Speech. There is no microphone, no real caller, no telephony and nothing is recorded or stored beyond a cache in the server's memory. Without Azure AI Speech the calls stay written, exactly as before.

**Try it.** Sign in (`az login`), set `SPEECH_REGION` and `SPEECH_ENDPOINT` (README, "Azure Maps, crew contact and Azure AI Speech"), run `npm run dev`, open `/?mode=operator` and answer a call with `A`. Use headphones, and start with the *Road accident* calls. The first call after a start can take a few seconds to prepare ("Preparing the voice…"): the first time the workstation asks, the server renders the shift's ten spoken calls in the background (about half a minute on a development machine, about a minute on the deployed replica), and a call answered before its turn starts as text and gains its voice a moment later. Once rendered, each call is ready when it arrives. To listen without the application: `npm run voice:render -- en-road-accident realistic voice --out call.wav --recognise`.

## What you hear

Eleven of the shift's fourteen contacts are voice or eCall contacts and every one of them is spoken. The three app and text contacts (a lost-property enquiry, two hidden emergencies) stay written, as they would be.

| Contact | Language | The caller is | What is in the sound |
|---|---|---|---|
| Chest pain (twice) | Finnish | At home | A quiet room, heavy breathing between sentences, a mobile line |
| Chest pain | Polish | At home | The same, a little more strained |
| Fall, reduced responsiveness | Swedish | At home | A quiet room, strained breath |
| eCall, fall | Swedish | In a vehicle | Engine, hazard lights ticking, wind, traffic, through the line of a car's built-in modem |
| Address corrected during call | Finnish, Polish | Indoors | A quiet room; calm voices |
| Collapse, ambiguous location | Polish | A railway station | A crowd, traffic, horns, vehicles passing; bystanders shout *"Czy ktoś jest lekarzem?"* and *"Zadzwońcie po karetkę!"* |
| Accident, ambiguous location | Russian | A street | Heavy traffic, wind, a horn, a vehicle going past, a scream, a siren approaching, a weak signal |
| **Road accident** | **English** | **Roadside** | Traffic, wind, an engine running, hazard lights; a horn, a vehicle passing, a sharp breath and heavy breathing, **a scream**, a bystander shouting *"Somebody call an ambulance!"*, a thud, *"Don't move him! Stay back from the car!"*, a second horn, a siren approaching; a caller in panic on a weak line |
| **Road accident** | **Ukrainian** | **A street by a tram stop** | A tram bell, traffic, wind, a crowd gathering, a horn, **a scream**, bystanders shouting *"Викличте швидку!"* and *"Не рухайте його!"*, a siren approaching; a caller in panic on a weak line |

While a sound lasts, the strip above the transcript names it ("Roadside · Engine running · Hazard lights ticking · People talking nearby").

## The voices and the models

| Language | Operator | Caller |
|---|---|---|
| English | MAI-Voice-2.1 *Grant*, call-centre style | MAI-Voice-2.1 *Olivia* (female) or *Ethan* (male), with the `fearful` and `shouting` styles |
| Finnish | MAI-Voice-2.1 *Grant* | MAI-Voice-2.1 *Harper* (female); `fi-FI-HarriNeural` (male) |
| Swedish | MAI-Voice-2.1 *Grant* | MAI-Voice-2.1 *Harper*; `sv-SE-MattiasNeural` |
| Polish | MAI-Voice-2.1 *Grant* | MAI-Voice-2.1 *Harper*; `pl-PL-MarekNeural` |
| Russian | MAI-Voice-2.1 *Grant* | MAI-Voice-2.1 *Harper* |
| Ukrainian | `uk-UA-OstapNeural` | `uk-UA-PolinaNeural` |

- **Speech:** MAI-Voice-2.1, Microsoft's most expressive speech model (preview). It has **no Ukrainian voice**, so the Ukrainian call uses the Azure neural voices (Ostap and Polina), which are the best Microsoft offers in that language today. Every voice is in [catalogue.ts](../src/shared/voice/catalogue.ts) with the styles it really has: a style a voice lacks is refused by the service (HTTP 400), so only the ones in its list are ever sent.
- **Recognition:** MAI-Transcribe-2.5 through Fast Transcription, which supports all five languages. If the resource cannot run it, the standard recogniser answers instead, and the answer says which one spoke.
- **The two sides never sound alike.** The operator is always the same calm male voice, in every language that has one; the caller is another voice, a woman's by default, and bystanders are other voices again. The operator is also **clean**: wideband and untouched, because the control room's end of a call is good. Only the caller's end goes through the line.
- **Panic.** Emotional styles exist only on the English MAI voices (`fearful`, `shouting`), so in the other languages panic is made of four things that work in any voice: faster and higher delivery in proportion to how strained the scene says the line is, clipping of the voice in proportion to the same figure, a sharp breath before a panicked line, and what the line and the street do to it.
- **The scream** is a shouting voice (`en-US-JennyNeural`, `shouting`, pitch raised by 45 %) saying a long vowel, roughened and placed at a distance. It is a synthetic scream: it carries the alarm, not the horror, of a real one.

## How a call is made

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Server
    participant A as Azure AI Speech
    B->>S: A call arrives: GET /api/voice/calls/{id}
    S-->>B: 202, rendering
    S->>A: Speech for each line
    A-->>S: Audio
    Note over S: Voices, street, line and mix make one WAV
    B->>S: Asks again
    S-->>B: 200, the manifest
    B->>S: GET /api/voice/audio/{hash}.wav
    S-->>B: The whole call
    S->>A: Each caller line, clear and through the line
    B->>S: GET /api/voice/recognition/{hash}
    S-->>B: How much of each line survived
```

The server renders the whole call; the browser only plays it. That decision matters for three reasons: what MAI-Transcribe reads is exactly the audio the operator hears; no audio and no text comes from the browser, so the service cannot be used as a speech relay; and the transcript can follow the audio's own clock.

1. **A script and a scene.** The script is the call's transcript (speaker, language, text, scripted second). The scene ([scenes.ts](../src/shared/voice/scenes.ts)) says who the caller is, how strained each of their lines is (0 calm, 1 beside themselves), which telephone line they are on (`mobile`, `weak` or `vehicle`), the beds (traffic, wind, crowd, engine, hazard lights, room tone, mains hum) and the events (horn, vehicle passing, siren approaching, tram bell, thud, breathing, a scream, bystanders) with their levels in dB against the caller's own speech.
2. **Speech.** Each line is synthesised from SSML with the cast's voice, the style where the voice has one, and rate and pitch raised with the strain. Lines never overlap: when the script would have them overlap, the next starts 0.25 s after the last, and the timeline records when each voice really begins.
3. **The caller's end.** The caller's voice is clipped in proportion to the strain and mixed with the beds and events (the surroundings duck 4 dB under the words, as a phone's noise suppression does), then goes through the **line**: band-limited to about 300–3400 Hz, compressed and saturated, with dropouts, stutter, hiss and, on a weak line or a car's modem, an 8 kHz codec. Screams and bystanders are far away: they take distance (a low-pass, less gain, reverb) and a lighter line, because the line's gain control would squeeze a scream down to the level of the speech.
4. **The mix.** The operator and the caller's end are summed, the speech of the whole call is brought to the same loudness (about −18 dBFS RMS), a limiter keeps every peak at −1 dBFS or lower, and the ends fade. The result is one WAV (24 kHz, 16-bit, mono) with the timeline of the lines and the list of sounds.
5. **The recogniser.** Each caller line is read twice by MAI-Transcribe-2.5, once from the clear voice and once as it comes out of the line. The *agreement* (one minus the word error rate of the second reading against the first) is how much of the line survived the line. Comparing with the clear reading, not with the script, keeps the recogniser's own habits (writing "10" for "kymmenen") out of the figure.

The noise is seeded by scenario, channel and quality, so the same call is the same call every time. The audio's address contains the hash of its bytes (`/api/voice/audio/<hash>.wav`), so it is cached for a year by the browser and never changes under an address.

**Quality.** *Clear voices* is the two voices and nothing else. *Realistic line* is the scene as written. *Poor line* is the same scene made worse: 2.2 times the dropouts, a narrower band (350–3000 Hz), harder clipping, more hiss and surroundings 4 dB louder.

## In the browser

- **Audio** in the call controls (and `M`) turns the sound on or off, sets the volume (*Quiet*, *Normal*, *Loud*) and the quality of the line for the next call. The menu warns that calls can contain simulated screams and loud sounds. The choices are kept in this browser (`localStorage`, `northstar112.operator-audio`).
- A call's audio is fetched when the call arrives in the queue, so that answering it starts it. If it is not ready within 2.5 s the call goes on as text and the voice joins in when it arrives.
- **The transcript follows the voice.** A line appears when its voice begins, and the script's next step follows the last word. This holds at 1× speed. At 2× or 4×, on hold, and in manual mode the text runs on its own clock and the voice stops, because a voice cannot be sped up without turning into something else; the strip says so.
- Browsers refuse sound until the page has been used. The first press of `A` unlocks it; where a browser still blocks it, the strip says so and the next key or click starts the voice.
- Where the recogniser read a caller line as much less than the clear voice (agreement below 80 %), the line shows what it heard ("Recogniser heard …") and the strip counts the lines that came through ("5 of 5 caller lines read as in a clear voice"). It is a demonstration of what a bad line does to a recogniser; it changes nothing in the call, the facts or the evaluation.

## Running it

| | |
|---|---|
| **Needs** | `SPEECH_REGION` and `SPEECH_ENDPOINT` (Microsoft Entra, the deployment's way; the role *Cognitive Services Speech User* on the Speech resource, which the Bicep grants to the application) or `SPEECH_REGION` and `SPEECH_KEY` (local). A Speech resource in a region that offers MAI-Voice and MAI-Transcribe (Sweden Central does at the time of writing); otherwise the calls stay written |
| **Off switch** | `VOICE_ENABLED=false` |
| **Endpoints** | `GET /api/voice/status`, `GET /api/voice/calls/{scenarioId}?quality=clear\|realistic\|poor&channel=voice\|ecall` (202 while rendering, 200 with the manifest, 404 for a call without a voice, 503 when speech is unavailable), `GET /api/voice/audio/{hash}.wav`, `GET /api/voice/recognition/{hash}` |
| **What the client chooses** | A scenario id, a quality and a channel, and nothing else. No text and no audio goes from the client to the speech service |
| **Limits (per replica)** | Two renders at once and six waiting; 150 new syntheses a minute; 64 MB of synthesised speech and 64 MB of finished calls, the oldest forgotten first; 240 voice requests a minute per address (outside the 600 a minute of the rest of the API); a call is cut at 180 s; a call that failed is not asked for again for 30 s |
| **Resilience** | The speech and recognition calls have a timeout, one retry and a circuit breaker. A render that fails, or a recogniser that does, leaves the call written (or without its recognition) and says so |
| **Event loop** | Rendering is computation on the server's one thread; it gives the thread back between stages, so the longest stall while the 86 s road-accident call is built is about 0.3 s on a development machine and the other requests carry on |
| **Warm-up** | The first request for `/api/voice/status` (the workstation asks when it loads, and so does the deployment's smoke test) has the shift's ten spoken calls rendered in the background, one at a time, so that the first operator to answer hears them at once |
| **Cost drivers** | New speech per line of every call, once per replica and kept in memory (a restart renders again), and two recognitions per caller line. Nothing is spent by a call that is already cached |
| **Several replicas** | Each replica renders and caches for itself. If a browser's second request reaches another replica, that replica renders the call again; the audio is the same where the speech service returns the same bytes, and the browser asks again if it does not |

The Bicep needs no change: the application already holds *Cognitive Services Speech User* on the Speech resource and `SPEECH_REGION` and `SPEECH_ENDPOINT` in its environment. The smoke test of the release reports the voice status as information (`GET /api/voice/status`) and never fails the release on it.

## Tuning

Everything that decides how a call sounds is data or one small function:

| To change | Where |
|---|---|
| Which voice speaks for whom, and the styles each has | [catalogue.ts](../src/shared/voice/catalogue.ts) |
| What a call sounds like: the environment, the beds and events and their levels, the bystanders, how strained each line is | [scenes.ts](../src/shared/voice/scenes.ts) |
| How rate and pitch follow the strain, and which style is sent | [ssml.ts](../src/shared/voice/ssml.ts) |
| The telephone lines, the poor line, the distances, the loudness | [render.ts](../src/server/voice/render.ts) (`lineSpecs`, `lineFor`, `distances`, `finishedSpeechRms`) |
| The signal processing itself | [dsp/](../src/server/voice/dsp) |

`npm run voice:render -- <scenario-id|all> [clear|realistic|poor] [voice|ecall] [--out file.wav] [--recognise]` renders with the code the server runs, writes a WAV and prints when each voice is heard, the sounds, and what the recogniser made of every caller line with and without the line. A change to a scene changes the audio, so the hash and the address change with it.

## What was measured, and what was not

Measured on 8 December 2026 with real Azure AI Speech calls (Sweden Central), on the audio the application serves, on a development machine and on the deployed application. `npm run voice:render` reproduces the rows that come from the renderer.

| Check | Result |
|---|---|
| **The two voices differ** (English road-accident call, as the deployed application served it) | The operator's median pitch is 125–156 Hz and the voice is wideband (the share above 3.6 kHz is 20–23 dB below the whole). The caller's median pitch is 303–387 Hz and the voice is telephone-band (the share above 3.6 kHz is 36–41 dB below the whole) |
| **The caller's end is imperfect** | Band-limited to about 300–3400 Hz; between the caller's words the surroundings alone sit about 6 dB (English) and 3 dB (Ukrainian) below the level of her speech, so the street comes up when she stops. Dropouts, stutter and an 8 kHz codec follow the line profile |
| **The scream stands out** | Alone, over 1.5 s, it is 5.6–6.5 dB above the caller's speech in each of the three calls that have one, and the peak of every call is held at −1 dBFS |
| **Speech is levelled** | The speech of every call is brought to about −18 dBFS RMS (in the English call as served, the caller's lines between −17 and −20 dBFS, the operator's between −17 and −18) |
| **Lines never overlap** | Each voice starts at its scripted second or 0.25 s after the one before; a call whose spoken lines are longer than the script allowed runs behind it (the Polish chest-pain call by 6–9 s at its last line, depending on the render), and the transcript follows |
| **The recogniser** (below) | 27 of the 28 caller lines of the ten spoken calls came through the realistic line as the same words MAI-Transcribe wrote from the clear voice (agreement of 80 % or more), and 12 of 13 through the poor line, on a development machine; 28 of 28 through the realistic line on the deployed application |
| **In a browser** | Chromium answered the English road-accident call, locally and on the deployed application, and played it from the first second; the transcript followed the voice (two lines at 4 s, five at 28 s, eight at 56 s of audio); the strip named the surroundings and the sounds; and the audio the page itself played, captured from the audio element, was transcribed by MAI-Transcribe as the call's dialogue line after line. The Ukrainian road-accident call did the same on the deployed application |
| **On a development machine** | A call with new speech renders in 3–7 s (the signal processing of the 86 s call is about 0.7 s); the shift's ten spoken calls were warmed in 29 s, one at a time; the longest stall of the event loop while the 86 s call is built is about 0.3 s |
| **Deployed** (Azure Container Apps, 0.5 vCPU in Italy North, Speech in Sweden Central) | With the application's managed identity and no key, all ten spoken calls were rendered and recognised by MAI-Voice-2.1 and MAI-Transcribe-2.5, with no fallback to the standard recogniser. The warm-up after the release took 61 s (the first call 14 s, the 86 s English call 11 s); a cold render of the 86 s English call on a poor line took 9.4 s from the first request; the health probe stayed at about 0.1 s, the replica did not restart and the logs held no error |

**The recogniser, by call** (a development machine; agreement with the same recogniser's reading of the clear voice; *poor* in the last column):

| Call | Realistic: lines the same | Realistic: mean agreement | Poor |
|---|---|---|---|
| Chest pain, Finnish | 3 of 3 | 95 % | 3 of 3 |
| Chest pain, Polish | 2 of 3 | 88 % | |
| Fall, Swedish (voice; eCall) | 3 of 3 (3 of 3) | 100 % (95 %) | |
| Accident, ambiguous location, Russian | 1 of 1 | 100 % | |
| Collapse, ambiguous location, Polish | 1 of 1 | 100 % | |
| Address corrected, Finnish; Polish | 2 of 2; 2 of 2 | 92 %; 100 % | |
| Road accident, English | 5 of 5 | 99 % | 5 of 5 |
| Road accident, Ukrainian | 5 of 5 | 95 % | 4 of 5 |

MAI-Transcribe copes with the simulated line, which is a finding about the recogniser and not a flaw of the simulation: a street, a weak signal and a frightened voice cost it little. What it does lose is mostly how a number or a place is written (*kymmenen* as "10", *Hämeenkatu* as "Hemeenkatu"), which is why a line is compared with the clear reading and flagged only below 80 %. The same lines are further from the script, because it is the script's spelling they are compared with (75–100 % as a mean per call; a single line can be lower).

**What could not be measured is how it sounds to a person.** Whether the scream is frightening enough, whether a Ukrainian bystander is convincing, whether the panic of the English caller is believable and whether the level is comfortable are judgements for a pair of ears with headphones. Listen to the two road-accident calls first, then change the scene tables where it is not right; they are written to make that cheap.

## Limits, stated plainly

- **Synthetic from end to end.** Text-to-speech voices read scripts. There is no accent or dialect, no overlapping speech, no crying, no real room. The scream is a synthetic clip. Real callers would be harder than anything here.
- **Not telephony.** There is no ringing and no network behind it. The operator's voice is the script's, not the person at the desk, who has no microphone in the workstation.
- **MAI-Voice-2.1 is a preview.** Voice names, regions, styles and prices can change. A region without MAI voices leaves the calls written, and the page says so.
- **Panic outside English is made, not styled** (see above), so the Finnish, Swedish, Polish and Ukrainian callers sound less afraid than the English one. Ukrainian has no MAI voice and no emotional styles. The Ukrainian bystanders are English MAI voices speaking Ukrainian, so their accent is foreign; they are in the background.
- **The recogniser comparison is a demonstration, not an evaluation.** MAI-Transcribe reading a synthetic voice through a synthetic line says how well it copes with a bad line, not how Azure speech recognition does on real emergency calls. The evaluation's speech channel remains **assumed**, as the README says; nothing here changes that figure.
- **Hearing.** The calls contain loud sounds. The limiter holds every peak at −1 dBFS, the default volume is *Normal* and the menu says what is in the calls, but start low with headphones.
- **Pre-existing and out of scope here:** the demonstration's `/api/speech/token` still hands a short-lived Speech token to anyone who asks (README, "Troubleshooting"); protect it before the application is exposed beyond a controlled synthetic demonstration. The voice endpoints take nothing from the client but an identifier and are rate-limited, but like the rest of the API they are unauthenticated unless `AUTH_REQUIRE` is on, and each new render costs speech and recognition calls.
