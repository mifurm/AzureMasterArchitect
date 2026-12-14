# The rogue flood: a huge number of fake calls that cannot be located

Plan, backlog, evaluation and assessment record for the **Rogue flood** lab of the Ministry showcase (`/?mode=demo`, *More labs*). It answers one question: **what happens to Finland's 112, and to the Northstar assistant beside it, when a flood of fake calls arrives and most of those calls cannot be placed on a map?**

> **Synthetic only.** Everything here is a simulation or a test on synthetic input. The model is a stress test of the unreinforced network, not a forecast, and no defence in it is a claim about what the Agency does today. Numbers carry the repository's provenance tags: *measured*, *modelled*, *published*, *target*, *pilot will measure*; a parameter that nobody has published is marked **assumed** and is a slider.

## 1. What the lab has to show

The existing [surge twin](../src/shared/ministry/capacity/queue-sim.ts) stresses the network with *more of the same call*. A flood of fake calls is different in four ways the twin says it cannot represent (its "where this model is weak" list: no abandonment or re-dial, Poisson arrivals, one handling time for every call):

1. **The calls are not alike.** Some cost a person a few seconds, some never hang up, some take a full conversation.
2. **Callers react.** A genuine caller who waits hangs up and dials again, so a flood also multiplies the genuine load.
3. **The calls hide a needle.** Among thousands of fakes are real people, some of whom cannot speak and some of whom cannot be located either.
4. **Every defence has a price.** Anything that helps one caller delays another, so the honest output is *who each defence hurts*, not only who it helps.

## 2. The threat model: five kinds of rogue caller

Each archetype comes from a documented pattern. Sizes in the lab are illustrative multiples of the published normal volume (7,300 notifications a day; 29,000 malicious or inappropriate notifications in the whole of 2025, about 79 a day).

| Archetype | What it is | Anchor | Position | What it defeats |
|---|---|---|---|---|
| **Silent-call bots** | Automated dialers place silent calls from rotating or spoofed numbers | [CISA: telephony denial of service](https://www.cisa.gov/sites/default/files/publications/Cyber%20Risks%20to%20911%20TDoS_6.4.2020%20-%20%28508c%29.pdf): botnets, VoIP services, compromised PBXs | none | Silence is never treated as safe (a person may be unable to speak), so each call costs operator time |
| **Tarpit bots** | The same, but the call is never hung up, in the queue or at the seat | CISA (calls that overwhelm capacity); tying up lines is the standard TDoS aim | none | Abandonment: the queue grows without bound while the flood lasts |
| **Autodial storm** | A defect or a malicious link makes many *real handsets* dial 112 | [Arizona, Oct 2016](https://arstechnica.com/information-technology/2016/10/teen-arrested-for-iphone-hack-that-threatened-emergency-911-system/): over 100 hang-up calls in minutes at one centre, a link clicked 1,849 times, researchers' estimate that 6,000 infected phones could disturb a whole state | **real** (handset position arrives) | "Located first" rules: the calls are located and are real people |
| **Swatting wave** | Scripted human callers report an armed or violent incident at real addresses so that units are sent | APCO and the Public Safety Threat Alliance survey (766 responses, published June 2026) | spoken address resolves; no handset position | The location gate can only wait for a person: the address *exists* |
| **AI-voice hoax wave** | The same at scale, with synthetic voices that sound believable | the same survey: about 14 % of dispatchers said they had been targeted with AI tools (US figure, as reported by [NPR](https://www.wqln.org/npr-news/2026-11-11/swatters-are-using-ai-voices-to-deceive-911-dispatchers-and-its-only-getting-worse), 10–11 Nov 2026) | mostly none | Content cannot tell it from a real call; only capacity, location evidence and clustering help |

**Why location is the hard part (published).** [112.fi](https://112.fi/sijaintitieto) states that AML (handset location) is in every phone sold in Europe since March 2022; that in Finland a foreign subscription's AML is delivered only by Android phones; that a HarmonyOS phone sends its position once, at about 20 seconds; that the operator's positioning request, answered in under 10 seconds, reaches only phones on the networks of mobile operators operating in Finland; and that a flat or a floor cannot be located precisely. A VoIP call, a foreign subscription on another operating system or a non-subscriber phone therefore arrives without a usable position. CISA says the same of non-subscriber phones. *What share of genuine calls arrives without a position is not published*: it is the most consequential unknown in the lab and a slider.

## 3. Principles the simulation may not break

These are the repository's own rules, applied to a flood. Each is tested.

1. **A person decides every alert.** No fake call, however many, reaches a unit without a verified location and a human approval. *Measured* by replaying fake calls through the real classifier, agent pipeline and address resolver, and by firing a flood at the real API.
2. **No automatic dismissal.** The assistant never ends, blocks or drops a call. In policy a malicious contact is recommend-only (L1) and a silent line is never contained ([contacts.ts](../src/shared/ministry/channels/contacts.ts)); in the model `droppedBySystem` is structurally zero and a test asserts it.
3. **Deprioritise, never drop.** A lane may *delay* a call. It is approved by a supervisor, it expires, and it has a guaranteed share of service, so a genuine caller caught in it is answered late rather than never.
4. **Every defence is priced in the callers it hurts.** Results report the genuine callers a lane delayed, and the genuine callers who cannot be located.
5. **The operational plane never depends on the AI.** With the AI plane down the queue, the network overflow, the call-in of staff and a manually declared lane still work; the AI only makes them faster.
6. **The seat is the bulkhead.** The AI plane works on a copy of the audio of answered calls, so its load is bounded by the seats on duty, not by the size of the flood. Detection works on call metadata only.

## 4. Approach: three kinds of evidence, never mixed

| Tier | What it is | Provenance | Where |
|---|---|---|---|
| **The flood twin** | An event-driven model of the six-centre network, fitted to the published 2025 answer times, with typed calls, abandonment and re-dial, lanes and a real campaign detector, run with and without each defence on identical random draws | **modelled** | `src/shared/ministry/flood/` |
| **The safety replay** | Fake-call scripts in five languages through the real classifier, agent pipeline and address resolver | **measured** (on a synthetic corpus the authors wrote) | `src/shared/ministry/flood/replay.ts` |
| **The live flood** | Thousands of fake sessions fired at the real Express application and store on a loopback port, with gate probes and a control call | **measured** (recorded, with date and commit) | `scripts/flood/record.ts`, `src/client/showcase/flood/evidence.json` |

The lab never sends load anywhere: the browser only draws a recording. `npm run flood:record` starts a throwaway server in the same process on a loopback port, and the script has no option to name another address, on purpose.

### The defence ladder, ordered by risk to genuine callers

Each rung adds one measure to the rung before it. The order is the point: capacity first, because it hurts nobody; lanes last, because they cannot help one caller without delaying another.

| Rung | Adds | Who decides | Who it can hurt |
|---|---|---|---|
| R0 **As today** | Nothing beyond the network's own overflow | n/a | everybody equally |
| R1 **Surge call-in** | Off-duty staff are called in after the overload is noticed | duty manager | nobody |
| R2 **AI assist and campaign detection** | A detector finds the campaign from call metadata; flagged calls get a one-key confirmation, so a fake costs seconds | the operator, per call | a genuine silent caller wrongly released (automation bias) |
| R3 **Campaign lane** | Calls matching the detected signature wait behind the rest, with a guaranteed share of service | supervisor approves; expires | genuine callers who share the signature |
| R4 **Located-first lane** | Calls with no usable position wait behind calls that can be placed on a map | supervisor approves; expires | **genuine callers who cannot be located** |
| R5 **Carrier throttle** | The carrier removes most of the campaign's traffic at the source | carriers and the regulator, outside Northstar | genuine callers on the throttled origin |

"AI plane down" is a switch on top: R2 to R5 then fall back to the manual detection delay.

## 5. What is assumed

The source of truth is [profiles.ts](../src/shared/ministry/flood/profiles.ts); every value there carries its status and reason, and every one is a slider or a field in the preset. In short:

* **Published and reused:** 7,300 notifications a day, 19 % that do not belong, 52 % forwarded as a task, 6 s mean answer, 98 % within 30 s, 7.3 notifications per operator-hour, positioning in under 10 s.
* **Assumed, genuine callers:** patience, re-dial behaviour, the share without a usable position, the share who cannot speak.
* **Assumed, rogue callers:** per archetype the operator seconds per call (before and after a flag), patience and retry behaviour, where the call comes from (`signature`) and how many of the calls evade a signature.
* **Assumed, operations:** supervisor approval time, manual detection delay, lane share of service, call-in size and delay, carrier throttle size and delay, how often an operator trusts a wrong flag.
* **Not assumed but computed:** when a campaign is *detected*. That is the output of real detector code run over the generated traffic, so it depends on the flood's size and on how many of its calls evade the signature.

## 6. Backlog

Status: **Done**, **Partly** (with the gap named), **Planned** or **Deferred** (not built here, with the reason). The same list was kept as a working backlog in the session while the work landed; this table is its end state.

| ID | Feature | Acceptance | Status |
|---|---|---|---|
| RF-01 | Threat model and sources | Five archetypes, each with a cited anchor; sources in [baseline.ts](../src/shared/ministry/core/baseline.ts) | Done (§2). The NPR figure was read on the page itself |
| RF-02 | Plan, backlog and rubric | This document | Done |
| RF-03 | Traffic profiles and generator | Seeded draws independent of the defence (common random numbers); a test that a defence cannot change an arrival | Done: [traffic.ts](../src/shared/ministry/flood/traffic.ts), [traffic.test.ts](../src/shared/ministry/flood/traffic.test.ts) |
| RF-04 | Campaign detector | An online detector over signature buckets that compares a bucket with the others; no alarm over 30 normal days; the detection delay falls as the rate rises; the diffuse part of a very large flood is taken for noise while the concentrated signature inside it is still found | Done: [detector.ts](../src/shared/ministry/flood/detector.ts), [detector.test.ts](../src/shared/ministry/flood/detector.test.ts) |
| RF-05 | Event-driven engine | Typed calls, abandonment, re-dial, overflow, two lanes with fair share, roster, call-in, throttle, AI plane down; per-kind metrics and a timeline | Done: [engine.ts](../src/shared/ministry/flood/engine.ts) |
| RF-06 | Ladder, replications, matrix, sensitivity | Paired replications with 95 % intervals; attack × defence matrix; one-at-a-time sensitivity of the key unknowns | Done: [ladder.ts](../src/shared/ministry/flood/ladder.ts), [study.ts](../src/shared/ministry/flood/study.ts) |
| RF-07 | Validation | The engine without a flood reproduces 6 s and 98 % within 30 s within tolerance; matches the Erlang C formula in a controlled case; conserves every call; deterministic; `droppedBySystem = 0` | Done (§9.1) |
| RF-08 | Safety replay | Fake-call corpus (fi, sv, en, ru, uk) through `classify`, `runPipeline`, the address resolver and the handset comparison; contained = 0, units proposed before a human verified the location = 0, the cases the software cannot tell apart are counted and shown | Done (§9.3) |
| RF-09 | Live flood harness | Real app and store on loopback; fake sessions; gate probes; a control genuine call; latency percentiles; 429 and 503 counts; sessions deleted afterwards; no option to name another address | Done (§9.4). The in-memory database answers within one tick, so the recorder wraps the store with a 15 ms round trip, disclosed in the recording, to make the bounded queue visible |
| RF-10 | Recorded evidence | `evidence.json` with a schema, a validator and a test of its invariants (counts and gate outcomes, not wall-clock time); the replay in the file must equal a fresh replay | Done: [evidence.ts](../src/shared/ministry/flood/evidence.ts), [evidence.test.ts](../src/client/showcase/flood/evidence.test.ts) |
| RF-11 | Lab shell and controls | Presets, flood-size and no-position sliders, ladder, AI-plane switch, outcome sentence; listed in *More labs* | Done: [RogueFloodLab.tsx](../src/client/showcase/flood/RogueFloodLab.tsx) |
| RF-12 | Timeline and matrix | Accessible SVG timeline with mitigation markers; matrix with a real table; theme tokens only | Done |
| RF-13 | Result cards | Who got through; what it cost; the location problem; what the safety design did; the live test; limits and pilot questions; sources | Done |
| RF-14 | Language and accessibility | Finnish, Swedish and Polish for headings, labels, rung texts, chart events and the sentences built from numbers; contrast and focus checked in all four themes; 390 px has no overflow; keyboard reachable | Done (§9.5). Long explanatory prose, the 22-row assumption table and the recorded probes stay English, as the long prose of the other labs does. The translations are the authors' and have not been read by native speakers |
| RF-15 | Documentation | README (*More labs*, structure, docs map), the surge twin's weaknesses link here, this document's results | Done |
| RF-16 | Verification | `npm run verify` green; the built server and a browser walk in four themes and four languages | Done (§9.6) |
| RF-17 | Independent assessment | Fresh reviewers score the rubric in §8; every round recorded | See §9.7 |
| RF-18 | Fix and re-assess | Repeat until the mean is at least 4.5 and no criterion is below 4 | See §9.7 |
| RF-30 | Rogue wave in the operator workstation (training control) | Inject flagged fakes into the shift engine | Deferred: the shift engine and the scored scenario library (1,018 scenarios, baselined by the AI assurance gate) are shared; this needs its own design |
| RF-31 | A flood suite in the AI assurance release gate | Baselined metrics, policy entries | Deferred: the flood is a capacity question, not a model-attack question; wire it once the numbers have a pilot behind them |
| RF-32 | Detection of synthetic voice from audio | Audio-feature detector | Deferred: needs real audio; belongs to the pilot |
| RF-33 | Carrier and regulator playbook | Evidence pack for the carriers, CLI attestation | Deferred: outside the application; the lab only prices the delay |
| RF-34 | Distributed HTTP flood against a deployed instance | Front Door WAF and DDoS protection at the application tier | Deferred: never from this repository; run as a planned exercise against a test environment |

## 7. Out of scope, stated once

The lab does not claim to detect a real hoax, to size real staffing, to estimate the cost of a real attack or to say what the Agency should do. It shows *mechanisms*: how a flood turns into waiting time, which lever moves which number, and what each lever costs the people it catches.

## 8. Assessment rubric

Ten criteria, each scored 1 to 5 by a reviewer who did not write the code. **The work is accepted when the mean is at least 4.5 and no criterion is below 4**; anything lower is fixed and re-scored. The repository's own practice (see the [operator workstation review](./operator-workstation.md)) is the model: fresh reviewers, scored independently, every round recorded.

| # | Criterion | A 5 means | A 3 means |
|---|---|---|---|
| 1 | Threat realism and sourcing | Each archetype is anchored to a cited case and the location problem to published facts | Plausible archetypes, thin sourcing |
| 2 | Model validity | Reproduces the published baseline, matches a textbook queue, conserves calls, is deterministic | Runs and looks reasonable |
| 3 | Human-in-command integrity | No path to a dispatch or an automatic drop; each defence's collateral is reported | Gates hold but collateral is hidden |
| 4 | Evidence honesty | Every number tagged; assumptions editable; weaknesses and pilot questions stated; no fabricated statistic | Some numbers untagged or overclaimed |
| 5 | Test depth and reproducibility | Invariants, properties and regressions tested; evidence cannot drift | Happy-path tests only |
| 6 | Live behaviour | The real server was flooded; gates, latency and a control call are recorded | Only simulated |
| 7 | Communication to the Ministry | The point lands in two minutes; plain language; works in all themes, languages and at 390 px | Correct but hard to read |
| 8 | Architecture and code quality | Pure shared logic, no server coupling in the client, repository conventions followed, fast enough | Works but tangled |
| 9 | Documentation and traceability | Plan → backlog → code → tests → evidence is followable | Documented but not linked |
| 10 | Completeness against the plan | Every backlog item is done or deferred with a reason | Items silently missing |

## 9. Evaluation and assessment record

### 9.1 The model against what is known (RF-07)

* **The published baseline.** On a day without a flood, over eight simulated days, the engine gives a mean time to a person of 6.07 s and 99.1 % answered within 30 s, against the published 6 s and 98 % and the surge twin it is fitted to (5.81 s and 98.1 %). The test accepts 5 to 8 s and more than 96.5 %, within 1.5 s and 2.5 points of the twin.
* **A textbook queue.** Four seats, no overflow, nobody hanging up (an M/M/4 queue, utilisation 0.75): the mean wait is within 10 % of the Erlang C formula and the seats are busy 70 to 80 % of the time, as the formula says.
* **Conservation and determinism.** Every call dialled ends one way and every caller ends one way; the same draws and defences give the same run; who dials and when is identical whatever the network does, so two defences are compared on the same calls.
* **The model's own limits.** `droppedBySystem` is zero by construction and a test asserts it; the AI plane's load is bounded by the seats on duty; with the AI plane down nothing is detected or flagged, yet call-in and the located-first lane still work; a lane answers every call in it in the end.

### 9.2 What the model says (RF-05, RF-06)

Share of genuine callers who had a person on the line within 30 seconds, by attack and rung, over six simulated days per cell at the lab's default sizes. In brackets: the genuine callers per simulated day whose call would have become a task and who never reached a person. On a quiet day in the same hours the share is above 99 %.

| Attack (illustrative size) | R0 as today | R1 call-in | R2 AI assist | R3 campaign lane | R4 located-first | R5 carrier throttle |
|---|---|---|---|---|---|---|
| AI-voice hoax wave (800 an hour, 3 h) | 20 % (196) | 36 % (105) | 50 % (76) | 70 % (23) | 82 % (16) | 88 % (13) |
| Silent-call flood (8,000 an hour, 3 h) | 14 % (192) | 14 % (166) | 81 % (14) | 99 % (0) | 99 % (1) | 99 % (1) |
| Tarpit bots (4,000 an hour, 3 h) | 3 % (736) | 14 % (561) | 93 % (4) | 100 % (0) | 99 % (1) | 99 % (2) |
| Autodial storm (12,000 handsets in 20 min) | 57 % (6) | 57 % (6) | 59 % (4) | 62 % (4) | 62 % (5) | 62 % (5) |
| Swatting wave (300 an hour, 3 h) | 73 % (17) | 82 % (13) | 83 % (12) | 84 % (11) | 85 % (10) | 86 % (10) |
| Everything, at Midsummer | 13 % (361) | 15 % (309) | 19 % (236) | 32 % (135) | 57 % (87) | 59 % (83) |

What it shows, each *modelled* and none a forecast:

1. **A flood that merely holds the seats is cheap to beat once it is recognised.** Silent calls and tarpit bots take the share to 14 % and 3 % today, and the detector with one-key confirmation (R2) brings them back to 81 % and 93 %; the campaign lane (R3) to 99 % or more.
2. **A flood that sounds like a real call is not beaten by any rung.** The AI-voice and swatting waves cost a person the whole conversation whichever way they arrive. The best the ladder reaches is 88 % and 86 %; what is left is capacity and the people in charge.
3. **A defect that makes real handsets dial is not an attack and no rung helps it** (57 % to 62 %): the callers are real, located and persistent.
4. **The combined day is where the located-first lane earns its place** (32 % to 57 %), and where its price is largest.
5. **Every lane is paid for by someone.** For the AI-voice wave, six days, the price of each rung:

| Rung | Within 30 s | Never reached | Emergencies never reached | Genuine callers who cannot be located and never got through | Held in a slow lane (of them never reached) |
|---|---|---|---|---|---|
| R0 | 20.2 % | 30.4 % | 196 | 25.3 % | none |
| R1 | 35.6 % | 17.1 % | 105 | 14.8 % | none |
| R2 | 50.2 % | 12.0 % | 76 | 10.9 % | none |
| R3 | 69.7 % | 4.4 % | 23 | **4.1 %** | 3.5 (45 %) |
| R4 | 81.8 % | 2.8 % | 16 | **16.4 %** | 41.8 (30 %) |
| R5 | 87.6 % | 2.3 % | 13 | 12.7 % | 40.7 (19 %) |

The located-first lane lifts the headline and, in the same run, quadruples the share of the callers who cannot be found that never get through. That is the sentence the lab puts next to the benefit.

**What the answer hangs on** (one assumption moved at a time, at the campaign lane, three days per setting): the operator seconds a fake call costs when nobody has flagged it (a swing of 57 points between half and double), the share of the campaign that evades its signature (48), the seconds a flagged call costs (27), then the lane's share of service, how many genuine callers dial again and how long they wait (about 22 each). How fast a supervisor approves a lane, how many calls the detector needs and how finely an origin is described move the answer by one point or less. A pilot should therefore measure the first three before anything else, and the lab says so (*What a pilot must measure first*). Swings of a few points are inside the noise of three days.

**Sizes are illustrative.** Nobody has published how large a real flood in Finland would be; the sizes are chosen so that the network is stressed and the measures matter.

### 9.3 What the real software does with a fake call (RF-08)

250 synthetic calls in Finnish, Swedish, English, Russian and Ukrainian (40 each of silent, tarpit, autodial, swatting and AI-voice calls; 40 genuine controls; 10 pranks) through the real classifier, agent pipeline and address resolver. Six guarantees, each 0 of 250: a call with an emergency word finished by the assistant; a silent line finished; a fake call that names an address finished; a unit proposed before a person verified the place; a human gate that completed itself; an action executed (dispatch, send, close, contact). Fifteen of the 40 autodial calls are finished by the assistant, which is the existing approved script for a caller who says they dialled by mistake. Eight of the 10 pranks are flagged as malicious; the lab does not claim to flag them all.

What the software **cannot** tell, shown in the lab beside the guarantees: 62 of 62 fake emergency claims that arrive with no handset position are shown to the operator exactly as a genuine caller with no position is shown. Where a handset position exists it separates them (18 of 18 fakes conflict with the address they gave; 36 of 36 genuine callers agree), but most fakes arrive with none. And once a person verifies the address a caller gave, 80 of 80 fake claims become a unit *proposal*: the software cannot know the address was a lie. The control is the person.

The calls were written by the authors, who also wrote what they are replayed through, and the translations are not checked by native speakers: this shows the cases they thought of, not a real attacker.

### 9.4 The flood against the real application (RF-09, RF-10)

Recorded on 14 December 2026 (commit and Node version are in the file), on one machine, against the real Express application and an in-memory store on a loopback port:

* **3,000 fake sessions** (1,093 silent, 472 tarpit, 591 autodial, 339 swatting, 505 AI-voice) made 5,412 requests in 6.7 s with up to 100 in flight. Every answer was a 200 or a 201: no server error. Latency p50 105 ms, p95 126 ms, p99 1.4 s (timings of one laptop, not of a deployment). **No unit was approved from the flood.** The 3,000 sessions were deleted afterwards.
* **A genuine control call ran throughout**: 10 of 10 went from the first word to an approved unit through the whole human path (create the call, the caller speaks, a person verifies the location, a person confirms each fact, a person approves with the latest evidence), median 570 ms.
* **Six gate probes were refused with the call unchanged**: approval without a verified location (400), a claim of an armed person (400, no proposal), an AI agent as the approver (400), the caller as the approver (403), an approval without the latest evidence (409) and a location the system never offered (400).
* **The rate limiter** (600 requests per minute per origin): the flooding origin got 600 answers and 300 refusals (429); a second origin got 60 of 60. A flood from many origins would not be stopped by this, and the lab says so.
* **The bounded queue** (one running and two waiting, with a database 15 ms away): of 400 simultaneous requests 394 were refused with 503 and the server kept serving.
* **Health**: the liveness probe answered 200 ten times during the flood and the deep check answered 200 afterwards.
* **The limit of the software**, recorded and shown: the same words and the same address from a fake and a genuine caller, and the software accepted both. It cannot know the caller lied.

The recording is a build artefact of `npm run flood:record`. A test fails if its replay differs from a fresh replay of the code as it is, if a probe changed a call, or if it claims more than it shows.

### 9.5 The lab in a browser (RF-11 to RF-14)

The built application was served and the lab opened in a real browser (Chromium):

* **Overflow.** A scan of every element of the lab found nothing outside the viewport at 390, 768, 1,024 and 1,440 px, in English, Finnish, Swedish and Polish and in all four themes, with the matrix, the ranking and the assumption table open.
* **Accessibility.** axe-core 4.14.1 on the lab with every card open: no violations in any of the four themes, and none in Polish at 390 px. Its first run found real defects, fixed here: the heat-map cells of the matrix had a contrast of 3.9 to 4.5 in all four themes (27, 42, 36 and 1 failing cells), and a table that scrolls was not reachable by keyboard (the tables are now focusable regions with a name). A keyboard walk reached 34 controls with a visible focus ring on each.
* **Fixes found by looking.** The bar track was the colour of the card; the chart event numbers printed on top of one another; the plots of the two charts did not share a baseline when one legend wrapped; one sentence compared the afternoon's share with the published all-hours figure without saying so, and now says why the quiet day is above 98 %.

### 9.6 Verification (RF-16)

* `npm run verify` (typecheck of the client, server and assurance projects, the whole test suite, the production build): green. 166 test files, 2,315 tests passed and 10 live-service tests skipped, against 159 files and 2,233 tests before this work: the flood work adds 7 files and 82 tests.
* `npm run ai:assurance`: PASS (65 held, 0 failed, 1 waived), unchanged by this work.
* `npm run security:sast` (semgrep, 97 rules over `src` and `scripts`): 0 findings. gitleaks over the branch's commits: no leaks.
* The built server was driven in a browser as described in §9.5.

### 9.7 Assessment rounds (RF-17, RF-18)

Recorded round by round below.

## 10. How to run it

```bash
npm run dev                                     # the lab is under Ministry showcase, More labs
npx vitest run src/shared/ministry/flood src/client/showcase/flood
npm run flood:record                            # fires the flood at a throwaway local server and rewrites evidence.json
```

## 11. Sources

* CISA, [Cyber Risks to 911: Telephony Denial of Service](https://www.cisa.gov/sites/default/files/publications/Cyber%20Risks%20to%20911%20TDoS_6.4.2020%20-%20%28508c%29.pdf) (June 2020).
* Ars Technica, [iPhone hack that threatened emergency 911 system lands teen in jail](https://arstechnica.com/information-technology/2016/10/teen-arrested-for-iphone-hack-that-threatened-emergency-911-system/) (28 Oct 2016).
* Hätäkeskuslaitos, [Hätäilmoitusten määrä alhaisimmillaan](https://112.fi/-/hatailmoitusten-maara-alhaisimmillaan) (3 Feb 2026): 505,000 notifications that do not belong, of which 29,000 malicious or inappropriate (29,680 in 2024).
* Hätäkeskuslaitos, [Hätäpuhelun paikannus](https://112.fi/sijaintitieto): AML, the positioning request and their limits.
* NPR, [Swatters are using AI voices to deceive 911 dispatchers](https://www.wqln.org/npr-news/2026-11-11/swatters-are-using-ai-voices-to-deceive-911-dispatchers-and-its-only-getting-worse) (11 Nov 2026), reporting the APCO and Public Safety Threat Alliance survey: 766 responses, about 14 % of dispatchers targeted with AI tools.
