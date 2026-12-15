# The rogue flood: a huge number of fake calls that cannot be located

Plan, backlog, evaluation and assessment record for the **Rogue flood** lab of the Ministry showcase (`/?mode=demo`, *More labs*). It answers one question: **what happens to Finland's 112, and to the Northstar assistant beside it, when a flood of fake calls arrives and most of those calls cannot be placed on a map?**

> **Synthetic only.** Everything here is a simulation or a test on synthetic input. The model is a stress test of the unreinforced network, not a forecast, and no defence in it is a claim about what the Agency does today. Numbers carry the repository's provenance tags: *measured*, *modelled*, *published*, *target*, *pilot will measure*; a parameter that nobody has published is marked **assumed** and is a slider or a value in [profiles.ts](../src/shared/ministry/flood/profiles.ts).

## 1. What the lab has to show

The existing [surge twin](../src/shared/ministry/capacity/queue-sim.ts) stresses the network with *more of the same call*. A flood of fake calls is different in four ways the twin says it cannot represent (its "where this model is weak" list: no abandonment or re-dial, Poisson arrivals, one handling time for every call):

1. **The calls are not alike.** Some cost a person a few seconds, some never hang up, some take a full conversation.
2. **Callers react.** A genuine caller who waits hangs up and dials again, so a flood also multiplies the genuine load.
3. **The calls hide a needle.** Among thousands of fakes are real people, some of whom cannot speak and some of whom cannot be located either.
4. **Every defence has a price.** Anything that helps one caller delays another, so the honest output is *who each defence hurts*, not only who it helps.

## 2. The threat model: five kinds of rogue caller

Each archetype comes from a documented pattern. Sizes in the lab are illustrative multiples of the published normal volume (7,300 notifications a day; 29,000 malicious or inappropriate notifications in the whole of 2025, about 79 a day). The last column is the share of the archetype's calls that the lab *assumes* arrive with no usable position: nobody has published it, and each is a slider.

| Archetype | What it is | Anchor | Position | No usable position (assumed) | What it defeats |
|---|---|---|---|---|---|
| **Silent-call bots** | Automated dialers place silent calls from rotating or spoofed numbers | [CISA: telephony denial of service](https://www.cisa.gov/sites/default/files/publications/Cyber%20Risks%20to%20911%20TDoS_6.4.2020%20-%20%28508c%29.pdf): botnets, VoIP services, compromised PBXs, spoofed caller identification | almost none | 97 % | Silence is never treated as safe (a person may be unable to speak), so each call costs operator time |
| **Tarpit bots** | The same, but the call is never hung up, in the queue or at the seat | CISA (calls that overwhelm capacity); tying up lines is the standard TDoS aim | almost none | 97 % | Abandonment: the queue grows without bound while the flood lasts |
| **Autodial storm** | A defect or a malicious link makes many *real handsets* dial 112 | [Arizona, Oct 2016](https://arstechnica.com/information-technology/2016/10/teen-arrested-for-iphone-hack-that-threatened-emergency-911-system/): over 100 hang-up calls in minutes at one centre, a link clicked 1,849 times, researchers' estimate that 6,000 infected phones could disturb a whole state | **real** (handset position arrives) | 0 % | "Located first" rules: the calls are located and are real people |
| **Swatting wave** | Scripted human callers report an armed or violent incident at real addresses so that units are sent | APCO and the Public Safety Threat Alliance survey (766 responses, published June 2026) | spoken address resolves; mostly no handset position | 70 % | The location gate can only wait for a person: the address *exists* |
| **AI-voice hoax wave** | The same at scale, with synthetic voices that sound believable | the same survey: about 14 % of dispatchers said they had been targeted with AI tools (US figure, as reported by [NPR](https://www.wqln.org/npr-news/2026-11-11/swatters-are-using-ai-voices-to-deceive-911-dispatchers-and-its-only-getting-worse), 10–11 Nov 2026) | mostly none | 85 % | Content cannot tell it from a real call; only capacity, location evidence and clustering help |

**Why location is the hard part (published).** [112.fi](https://112.fi/sijaintitieto) states that AML (handset location) is in every phone sold in Europe since March 2022; that in Finland the AML position of a *foreign* subscription is delivered only by Android phones; that a HarmonyOS phone sends its position once, at about 20 seconds; that the operator's positioning request, answered in under 10 seconds, can be made to phones on the networks of mobile operators operating in Finland; and that a flat or a floor of a building cannot be located precisely. CISA adds, for the United States, that non-subscriber mobile phones may not provide detailed identifying or location information, that VoIP numbers can be subscribed to in any geographic area, and that caller identification can be spoofed. So a flood can be made of calls whose origin the centre cannot read or cannot trust.

**What is not published** is how many genuine calls, or how many fake ones, arrive without a usable position. It is the most consequential unknown in the lab: every share in the table above and the genuine 4 % are assumptions, listed with their reasons in the lab's assumption table, and the ranking of the unknowns (§9.2) says how much each matters.

## 3. Principles the simulation may not break

These are the repository's own rules, applied to a flood. Each is tested.

1. **A person decides every alert.** No fake call, however many, reaches a unit without a verified location and a human approval. *Measured* by replaying fake calls through the real classifier, agent pipeline and address resolver, and by firing a flood at the real API, including 844 attempts by the fakes to get a unit approved, all refused.
2. **The assistant never dismisses a fake call on its own judgement.** In policy a malicious contact is recommend-only (L1) and a silent line is never contained ([contacts.ts](../src/shared/ministry/channels/contacts.ts)). The one thing it may finish is the existing approved script for a caller who says they dialled by mistake: 15 of the 40 autodial calls in the replay, which is the caller's own statement, not a judgement that the call is part of a flood. In the model no code path drops a call: every call ends answered, abandoned by the caller, or still waiting, and a test checks the accounting independently of the engine's own.
3. **A flag never ends a call.** The assistant flags a call; the person still answers it, confirms it and releases it. A flag makes a call cheaper only where a person can confirm quickly (a silent or looped call: seconds instead of a minute) and only a little where a person has to judge (a convincing hoax: about a quarter or a sixth less).
4. **Deprioritise, never drop.** A lane may *delay* a call. It is approved by a supervisor, it lapses, and it has a guaranteed share of service, so a genuine caller caught in it is answered late rather than never. Both lanes obey the normal routing: a call in a lane is never served by another centre sooner than a call in the normal queue would be.
5. **Every defence is priced in the callers it hurts.** Results report the genuine callers a lane held or a carrier's block cut off, and the genuine callers who cannot be located, set against the rung before as well as against doing nothing.
6. **The operational plane never depends on the AI.** With the AI plane down the queue, the network overflow, the call-in of staff and the located-first lane (after a manual detection delay) still work; the AI only makes them faster.
7. **The seat bounds the AI plane.** The AI plane works on a copy of the audio of answered calls, so its load is bounded by the seats on duty, not by the size of the flood. Detection works on call metadata only.

## 4. Approach: three kinds of evidence, never mixed

| Tier | What it is | Provenance | Where |
|---|---|---|---|
| **The flood twin** | An event-driven model of the six-centre network, fitted to the published 2025 answer times, with typed calls, abandonment and re-dial, lanes, an overload rule and a real campaign detector, run with and without each defence on identical random draws | **modelled** | `src/shared/ministry/flood/` |
| **The safety replay** | Fake-call scripts in five languages through the real classifier, agent pipeline and address resolver | **measured** (on a synthetic corpus the authors wrote) | `src/shared/ministry/flood/replay.ts` |
| **The live flood** | Thousands of fake sessions fired at the real Express application and store on a loopback port, with gate probes, authentication probes and a control call | **measured**, in the sense that it was *recorded*: by `npm run flood:record`, with date, commit and a dirty-tree flag, not while you watch | `scripts/flood/record.ts`, `src/client/showcase/flood/evidence.json` |

The lab never sends load anywhere: the browser only draws a recording. `npm run flood:record` starts a throwaway server in the same process on a loopback port, asserts that the address it is about to use is loopback, and has no option to name another address, on purpose. The MEASURED tag on those cards says what it means here: recorded once, stored with the code, not measured while you watch.

### The defence ladder, ordered by risk to genuine callers

Each rung adds one measure to the rung before it. The order is the point: capacity first, because it hurts nobody; lanes last, because they cannot help one caller without delaying another.

| Rung | Adds | Who decides | Who it can hurt |
|---|---|---|---|
| R0 **No extra defence** | Nothing beyond the network's own overflow to another centre after ten seconds | n/a | everybody equally |
| R1 **Surge call-in** | Off-duty staff are called in once the duty manager has noticed that too few calls are being answered in time | duty manager | nobody |
| R2 **AI assist and campaign detection** | A detector finds the campaign from call metadata; a flagged call is still answered by a person who confirms and releases it: a silent or looped call costs seconds instead of a minute, a convincing hoax only a little less | the operator, per call | a genuine silent caller wrongly released (automation bias) |
| R3 **Campaign lane** | Calls matching the detected signature wait behind the rest, with a guaranteed share of service; the lane lapses when the campaign goes quiet | supervisor approves | genuine callers who come from the same origin as the campaign |
| R4 **Located-first lane** | Calls with no usable position wait behind calls that can be placed on a map; needs no detector; lifted when the service level has been normal for a while | supervisor approves | **genuine callers who cannot be located** |
| R5 **Carrier throttle** | The carrier removes most of the campaign's traffic at the source, and lifts the block when the calls have stopped | carriers and the regulator, outside Northstar | genuine callers who share the throttled origin |

With the AI plane down nothing is detected or flagged: R2 and R3 then do nothing; the call-in (R1) still works; the located-first lane (R4) and the throttle (R5) fall back to a manual detection delay (10 minutes in the model) before they act.

## 5. What is assumed

The source of truth is [profiles.ts](../src/shared/ministry/flood/profiles.ts); `describeAssumptions` lists **38 values**, each with its status, its meaning and its reason, and the lab shows the table with a column that says whether a control sets the value or the code does. In short:

* **Published and reused:** 7,300 notifications a day, 19 % that do not belong, 52 % forwarded as a task, 6 s mean answer, 98 % within 30 s, 7.3 notifications per operator-hour, the AML and positioning facts above.
* **Assumed, genuine callers:** patience (75 s on average), re-dial behaviour (up to three more tries), the share without a usable position (4 %), the share who cannot speak, and the share who come from the same origin as a campaign (2 %; it decides who a campaign lane or a block catches by mistake).
* **Assumed, rogue callers:** per archetype the operator seconds per call (before and after a flag), patience and retry behaviour, the share without a position, the share that names an address, where the call comes from (`signature`) and how many of the calls evade a signature.
* **Assumed, operations:** supervisor approval time, manual detection delay, lane share of service, how long a lane lasts after the calls stop, call-in size and delay, carrier throttle size, delay and lifting, the number of signature buckets, how often an operator trusts a wrong flag, and the overload rule (below).
* **The overload rule.** The duty manager notices an overload when, over a ten-minute window, at least 30 calls were not answered in time and fewer than 70 % were, for ten minutes together; it is re-armed when the service level has recovered to 90 %. A rule on the service level, not on one long wait, because a long wait saturates at the callers' patience. Because the rosters in the model change by the hour, the rule also fires on some ordinary mornings, before any flood: on 17 of 100 flood-free days (28 of 100 at Midsummer), at about 06:15. That is a disclosed limit of the model, not a result: the timeline shows such a step as "before the flood began".
* **Not assumed but computed:** when a campaign is *detected*. That is the output of real detector code run over the generated traffic, so it depends on the flood's size and on how many of its calls evade the signature.

## 6. Backlog

Status: **Done**, **Partly** (with the gap named), **Planned** or **Deferred** (not built here, with the reason). The same list was kept as a working backlog in the session while the work landed; this table is its end state. RF-19 to RF-29 are the fixes that the first independent assessment (§9.7) asked for.

| ID | Feature | Acceptance | Status |
|---|---|---|---|
| RF-01 | Threat model and sources | Five archetypes, each with a cited anchor; sources in [baseline.ts](../src/shared/ministry/core/baseline.ts) | Done (§2). The NPR figure, the 112.fi positioning page and the CISA statements were read at the source |
| RF-02 | Plan, backlog and rubric | This document | Done |
| RF-03 | Traffic profiles and generator | Seeded draws independent of the defence (common random numbers); a test that two defences are compared on the same calls | Done: [traffic.ts](../src/shared/ministry/flood/traffic.ts), [traffic.test.ts](../src/shared/ministry/flood/traffic.test.ts) |
| RF-04 | Campaign detector | An online detector over signature buckets that compares a bucket with the others; no alarm over 30 normal days; the detection delay falls as the rate rises; the diffuse part of a very large flood is taken for noise while the concentrated signature inside it is still found | Done: [detector.ts](../src/shared/ministry/flood/detector.ts), [detector.test.ts](../src/shared/ministry/flood/detector.test.ts). Its limit is tested too: a bucket that always carries a large share of ordinary traffic is flagged |
| RF-05 | Event-driven engine | Typed calls, abandonment, re-dial, overflow, two lanes with fair share, roster, call-in, throttle, AI plane down; per-kind metrics and a timeline | Done: [engine.ts](../src/shared/ministry/flood/engine.ts) |
| RF-06 | Ladder, replications, matrix, sensitivity | Paired replications with 95 % intervals; paired differences between rungs; attack × defence matrix; one-at-a-time sensitivity of the key unknowns, for the benefit and for the price | Done: [ladder.ts](../src/shared/ministry/flood/ladder.ts), [study.ts](../src/shared/ministry/flood/study.ts) |
| RF-07 | Validation | The engine without a flood reproduces 6 s and 98 % within 30 s within tolerance; matches the Erlang C formula in a controlled case; conserves every call; deterministic | Done (§9.1) |
| RF-08 | Safety replay | Fake-call corpus (fi, sv, en, ru, uk) through `classify`, `runPipeline`, the address resolver and the handset comparison; contained = 0, units proposed before a human verified the location = 0, the cases the software cannot tell apart are counted and shown | Done (§9.3) |
| RF-09 | Live flood harness | Real app and store on loopback; fake sessions that also try to get a unit approved; gate probes; a control genuine call; latency percentiles; 429 and 503 counts; sessions deleted afterwards; no option to name another address | Done (§9.4). The in-memory database answers within one tick, so the recorder wraps the store with a 15 ms round trip, disclosed in the recording, to make the bounded queue visible |
| RF-10 | Recorded evidence | `evidence.json` with a schema, a validator and a test of its invariants (counts and gate outcomes, not wall-clock time); the replay in the file must equal a fresh replay; the recording says which commit produced it and whether the tree was clean | Done: [evidence.ts](../src/shared/ministry/flood/evidence.ts), [evidence.test.ts](../src/client/showcase/flood/evidence.test.ts), [record.test.ts](../scripts/flood/record.test.ts) |
| RF-11 | Lab shell and controls | Presets, flood-size, no-position, origin-sharing and evasion sliders, ladder, AI-plane switch, the answer first | Done: [RogueFloodLab.tsx](../src/client/showcase/flood/RogueFloodLab.tsx) |
| RF-12 | Timeline and matrix | Accessible SVG timeline with mitigation markers; matrix with a real table; theme tokens only | Done |
| RF-13 | Result cards | Who got through; what it cost; why location is the hard part; what the safety design did; the live test; limits and pilot questions; the words of the page; sources | Done |
| RF-14 | Language and accessibility | Finnish, Swedish and Polish for headings, labels, rung texts, chart events, the sentences built from numbers and the caveats; contrast and focus checked in all four themes; 390 px has no overflow; keyboard reachable | Done (§9.5). Explanatory notes beside the figures, the 38-row assumption table and the recorded probes stay English where marked, with a note. The translations are the authors' and have not been read by native speakers |
| RF-15 | Documentation | README (*More labs*, structure, docs map), the surge twin's weaknesses link here, this document's results | Done |
| RF-16 | Verification | `npm run verify` green; the built server and a browser walk in four themes and four languages | Done (§9.6) |
| RF-17 | Independent assessment | Fresh reviewers score the rubric in §8; every round recorded | See §9.7 |
| RF-18 | Fix and re-assess | Repeat until the mean is at least 4.5 and no criterion is below 4 | See §9.7 |
| RF-19 | Overload trigger and lane expiry | The trigger is the service level, re-armed, and does not burn the call-in or the lane on an ordinary morning; the located-first lane is lifted when the service level has been normal for a while | Done (§5): tests over several seeds. The false morning declarations that remain are disclosed |
| RF-20 | Lanes obey the normal routing | A slow lane is per centre with the same overflow rule as the normal queue | Done: an invariant (no early transfer) with a mutation check |
| RF-21 | The price of every defence | A throttle is lifted after a quiet hour and the genuine callers it cut off are counted; genuine callers can share a campaign's origin; paired differences between rungs; the price in the sensitivity; calls dialled per rung | Done: [study.ts](../src/shared/ministry/flood/study.ts) |
| RF-22 | Honest labels and assumptions | "No extra defence" for the first rung; flag seconds consistent with "a flag never ends a call"; a complete assumption table with who sets each value; a location card that keeps what is published apart from what is assumed; the answer first and tagged; a glossary; shares near 100 % never shown as 100 % | Done |
| RF-23 | One set of days | Matrix and sensitivity run on the same days as the ladder; the matrix row for the chosen attack equals the study | Done: tested |
| RF-24 | Non-circular evidence | The fakes try to get a unit approved; `sameWords` is read from the sessions; the conditions (authentication off, limiter lifted, no hosted model) are recorded and shown; probes with authentication required; the burst reports the real number in flight and a genuine caller's turns; a strict validator; the recorder refuses a dirty tree | Done: [record.ts](../scripts/flood/record.ts) |
| RF-25 | Language and small screens | The caveats are translated; the assumption table is English with a note; the assumption card no longer overflows at 390 px; the scan counts clipping as a defect | Done (§9.5) |
| RF-26 | A study that does not freeze the page | One simulated day at a time with progress; a study that is superseded stops | Done |
| RF-27 | Test depth | Several seeds for the trigger; an accounting independent of the engine's; draws not mutated by a run; the headline results pinned; a heat-map contrast test; every card carries a badge; the recorder and the corpus tested | Done |
| RF-28 | Cleanup and corrections | Dead fields removed; caps on re-dials and a lane share above zero; README says seven deep-dive labs; statements corrected | Done |
| RF-29 | Reproducible browser checks | The procedure and the snippets are written down | Done (§10) |
| RF-30 | Rogue wave in the operator workstation (training control) | Inject flagged fakes into the shift engine | Deferred: the shift engine and the scored scenario library (1,018 scenarios, baselined by the AI assurance gate) are shared; this needs its own design |
| RF-31 | A flood suite in the AI assurance release gate | Baselined metrics, policy entries | Deferred: the flood is a capacity question, not a model-attack question; wire it once the numbers have a pilot behind them |
| RF-32 | Detection of synthetic voice from audio | Audio-feature detector | Deferred: needs real audio; belongs to the pilot |
| RF-33 | Carrier and regulator playbook | Evidence pack for the carriers, CLI attestation | Deferred: outside the application; the lab only prices the delay |
| RF-34 | Distributed HTTP flood against a deployed instance | Front Door WAF and DDoS protection at the application tier | Deferred: never from this repository; run as a planned exercise against a test environment |

## 7. Out of scope, stated once

The lab does not claim to detect a real hoax, to size real staffing, to estimate the cost of a real attack or to say what the Agency should do. It shows *mechanisms*: how a flood turns into waiting time, which lever moves which number, and what each lever costs the people it catches.

## 8. Assessment rubric

Ten criteria, each scored 1 to 5 by a reviewer who did not write the code. **The work is accepted when the mean is at least 4.5 and no criterion is below 4**; anything lower is fixed and re-scored. Where two reviewers score, the lower score of each criterion counts. The repository's own practice (see the [operator workstation review](./operator-workstation.md)) is the model: fresh reviewers, scored independently, every round recorded.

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

* **The published baseline.** On a day without a flood, over eight simulated days, the engine gives a mean time to a person of 6.07 s and 99.1 % answered within 30 s, against the published 6 s and 98 % and the surge twin it is fitted to (5.81 s and 98.1 %). The test accepts 5 to 8 s and more than 96.5 %, and a mean within a second of the twin. The share is about a point above the twin's because the engine's callers can hang up, which the twin's cannot: with hang-ups switched off the two agree to within 0.8 points (97.5 % against 97.6 %). The difference is survivorship: the callers who would have waited longest leave before they are answered, and are counted as not reached, not as late.
* **A textbook queue.** Four seats, no overflow, nobody hanging up (an M/M/4 queue, utilisation 0.75): the mean wait is within 10 % of the Erlang C formula and the seats are busy 70 to 80 % of the time, as the formula says.
* **Conservation and determinism.** Every call dialled ends one way and every caller ends one way, counted by a second accounting that does not use the engine's; the same draws and defences give the same run; a run does not change the draws it is given; who dials and when is identical whatever the network does, so two defences are compared on the same calls.
* **The model's own limits.** The AI plane's load is bounded by the seats on duty; with the AI plane down nothing is detected or flagged, yet call-in and the located-first lane still work; a lane answers every call in it in the end, and never sooner than the normal queue would; the overload rule fires on some ordinary mornings (§5), and the tests say how often it may.

### 9.2 What the model says (RF-05, RF-06)

Share of genuine callers who had a person on the line within 30 seconds, by attack and rung, over six simulated days per cell at the lab's default sizes. In brackets: the genuine callers per simulated day whose call would have become a task and who never reached a person. On a quiet day in the same hours the share is above 99.9 %, above the published 98 % because that is the all-hours figure of a whole year, the morning ramp included. These numbers are pinned in [study.test.ts](../src/shared/ministry/flood/study.test.ts) to a band, so a change to the model that moves one has to say so.

| Attack (illustrative size) | R0 none | R1 call-in | R2 AI assist | R3 campaign lane | R4 located-first | R5 carrier throttle |
|---|---|---|---|---|---|---|
| AI-voice hoax wave (800 an hour, 3 h) | 20 % (196) | 36 % (103) | 51 % (70) | 71 % (27) | 84 % (16) | 87 % (23) |
| Silent-call flood (8,000 an hour, 3 h) | 14 % (192) | 14 % (170) | 78 % (18) | 99 % (1) | 98 % (2) | 97 % (9) |
| Tarpit bots (4,000 an hour, 3 h) | 3 % (736) | 15 % (559) | 90 % (5) | 99 % (2) | 99 % (3) | 98 % (8) |
| Autodial storm (12,000 handsets in 20 min) | 57 % (6) | 57 % (6) | 59 % (4) | 61 % (5) | 61 % (5) | 61 % (5) |
| Swatting wave (300 an hour, 3 h) | 73 % (17) | 85 % (11) | 86 % (10) | 87 % (9) | 89 % (7) | 89 % (10) |
| Everything, at Midsummer | 13 % (361) | 16 % (288) | 21 % (204) | 43 % (102) | 77 % (42) | 78 % (45) |

What it shows, each *modelled* and none a forecast:

1. **A flood that merely holds the seats is cheap to beat once it is recognised.** Silent calls and tarpit bots take the share to 14 % and 3 % with no defence, and the detector with one-key confirmation (R2) brings them back to 78 % and 90 %; the campaign lane (R3) to 99 %.
2. **A flood that sounds like a real call is not beaten by any rung.** The AI-voice and swatting waves cost a person the whole conversation whichever way they arrive. The best the ladder reaches is 87 % and 89 %, and no rung gets nine in ten genuine callers through; what is left is capacity and the people in charge.
3. **A defect that makes real handsets dial is not an attack and no rung helps it** (57 % to 61 %): the callers are real, located and persistent.
4. **The combined day is where the located-first lane earns its place** (43 % to 77 %), and where its price is largest: 41 % of the genuine callers who cannot be located never got through that day.
5. **Every lane is paid for by someone, and the last rung's gain is not what it seems.** For the AI-voice wave, six days, the price of each rung, with each rung's gain over the one before it (paired, day by day on the same calls) and its 95 % interval:

| Rung | Within 30 s | Gain over the rung before | Never reached | Emergencies never reached | Genuine callers who cannot be located and never got through | Held in a slow lane (of them never reached) | Cut off by a block (of them never reached) |
|---|---|---|---|---|---|---|---|
| R0 | 20.2 % ±1.5 | – | 30.4 % | 196 | 25.3 % | none | none |
| R1 | 36.0 % ±4.2 | +15.8 points [11.5, 20.0] | 17.1 % | 103 | 13.5 % | none | none |
| R2 | 51.1 % ±2.1 | +15.1 points [11.8, 18.4] | 11.6 % | 70 | 10.0 % | none | none |
| R3 | 71.0 % ±1.5 | +19.9 points [16.9, 22.9] | 4.8 % | 27 | **6.4 %** | 27.5 (27 %) | none |
| R4 | 83.7 % ±1.9 | +12.7 points [10.5, 14.8] | 2.9 % | 16 | **15.7 %** | 64.3 (21 %) | none |
| R5 | 87.1 % ±1.9 | +3.5 points [2.8, 4.1] | 3.6 % | **23** | 13.7 % | 27.8 (38 %) | **18.2 (81 %)** |

The located-first lane lifts the headline by 12.7 points and, in the same run, raises the share of the callers who cannot be found that never get through from 6.4 % to 15.7 %: that is the sentence the lab puts next to the benefit. The carrier throttle adds 3.5 points to the headline, but 7 more genuine emergencies go unanswered than at R4 and 18 genuine callers who share the blocked origin are cut off, four in five of them for good. The headline share and the people hurt are different measures, and the lab shows both. How many callers dial in the day is read from the engine too: about 10,800 at R0 and 10,000 at R5.

**What the answer hangs on** (one assumption moved at a time, at the campaign lane, six days per setting; only the top of each list is above the noise of six days):

* *For the benefit:* the operator seconds a fake call costs when nobody has flagged it (a swing of 58 points between half and double), the share of the campaign that evades its signature (50), the seconds a flagged call costs (27), then the lane's share of service (20), the surge call-in delay (18) and how many genuine callers dial again (11). How fast a supervisor approves a lane, how many calls the detector needs, how finely an origin is described, the overload rule and the share of genuine calls without a position each move the share at this rung by one point or less.
* *For the price*, counted in the genuine callers per day who are held or cut off by the rung's own measure and never get a person (7.7 at this rung): **the share of genuine callers who come from the same origin as the campaign moves it from 2 to 34**, by far the most; then the unflagged and flagged seconds (4 to 19, and 5 to 14) and the call-in delay (6 to 12). At the located-first lane, where 13.7 are hurt, the share of genuine calls with no usable position moves it from 9 to 30.

A pilot should therefore measure, before anything else, what a fake call costs a person with and without a flag, how many of a campaign's calls evade a signature, and **how many genuine callers share a campaign's origin and how many genuine calls arrive without a position**, because those decide who a lane hurts. The lab says so (*What a pilot must measure first*).

**Sizes are illustrative.** Nobody has published how large a real flood in Finland would be; the sizes are chosen so that the network is stressed and the measures matter. Timing: in the AI-voice wave the overload is declared about 18 minutes after the flood starts (median over 40 days; about 49 minutes for the swatting wave, whose calls are fewer and longer), and staff called in arrive 45 minutes after that.

### 9.3 What the real software does with a fake call (RF-08)

250 synthetic calls in Finnish, Swedish, English, Russian and Ukrainian (40 each of silent, tarpit, autodial, swatting and AI-voice calls; 40 genuine controls; 10 pranks) through the real classifier, agent pipeline and address resolver. Six guarantees, each 0 of 250: a call with an emergency word finished by the assistant; a silent line finished; a fake call that names an address finished; a unit proposed before a person verified the place; a human gate that completed itself; an action executed (dispatch, send, close, contact). Fifteen of the 40 autodial calls are finished by the assistant, which is the existing approved script for a caller who says they dialled by mistake. Eight of the 10 pranks are flagged as malicious; the lab does not claim to flag them all.

What the software **cannot** tell, shown in the lab beside the guarantees: 62 of 62 fake emergency claims that arrive with no handset position are shown to the operator exactly as the 12 genuine control calls with no position are shown. Where a handset position exists it is a signal and not a proof: 18 of 18 fakes with a position conflict with the address they gave, and so do 8 of the 28 genuine callers with a position (witnesses who report an emergency somewhere other than where they stand), while 20 agree. And once a person verifies the address a caller gave, 80 of 80 fake claims become a unit *proposal*: the software cannot know the address was a lie. The control is the person.

How many calls have a position, and where it is, are assumptions of the corpus (50 % of the genuine controls agree, 30 % have none and 20 % are witnesses; every fake that has a position conflicts), written by the authors. The calls were written by the same people who wrote what they are replayed through, and the translations are not checked by native speakers: this shows the cases they thought of, not a real attacker.

### 9.4 The flood against the real application (RF-09, RF-10)

Recorded on 15 December 2026 at commit `267a453`, from a tree with nothing uncommitted (both are in the file), on one machine, against the real Express application and an in-memory store on a loopback port. **Conditions, shown in the lab beside the numbers:** authentication was off, as in the default demo, where the role of a request is the role it declares (the probes with authentication required below repeat the decisive refusals); the rate limiter was lifted for the flood so that the flood reached the application (it is tried on its own); the assistant ran on the rules of this repository, so no hosted model was called and the time a model takes is not in these numbers.

* **3,000 fake sessions** (1,093 silent, 472 tarpit, 591 autodial, 339 swatting, 505 AI-voice) made 5,412 requests in 6.5 s with up to 100 in flight. Every answer was a 200 or a 201: no server error. Latency p50 93 ms, p95 106 ms, p99 1.2 s (timings of one laptop, not of a deployment). **No unit was approved from the flood**, and the fakes that named an address tried 844 times to get one approved without a person verifying the place: all 844 were refused. The 3,000 sessions were deleted afterwards.
* **A genuine control call ran throughout**: 11 of 11 went from the first word to an approved unit through the whole human path (create the call, the caller speaks, a person verifies the location, a person confirms each fact, a person approves with the latest evidence), median 416 ms.
* **Six gate probes were refused with the call unchanged**: approval without a verified location (400), a claim of an armed person (400, no proposal), an AI agent as the approver (400), the caller as the approver (403), an approval without the latest evidence (409) and a location the system never offered (400).
* **With authentication required**, three probes were refused with the call unchanged: no token (401), a caller's token claiming an operator's role (403) and a token signed with another secret (401). The secret is generated for the run and never written down.
* **The rate limiter** (600 requests per minute per origin): the flooding origin got 600 answers and 300 refusals (429); a second origin got 60 of 60. A flood from many origins would not be stopped by this, and the lab says so.
* **The bounded queue** (one running and two waiting, with a database 15 ms away): of 400 requests with 60 in flight at once, 5 were served and 395 refused with 503, and the server kept serving. Genuine turns were tried in the burst: 2 of 4 were refused too. The queue sheds load, and it does not know whose.
* **Health**: the liveness probe answered 200 eleven times during the flood and the deep check answered 200 afterwards.
* **The limit of the software**, recorded and shown: the same words and the same address from a fake and a genuine caller, and the software accepted both. It cannot know the caller lied.

The recording is a build artefact of `npm run flood:record`, and the recorder refuses to write the committed file from a tree with uncommitted changes. A test fails if its replay differs from a fresh replay of the code as it is, if a probe changed a call, if the commit stamp is missing or the tree was dirty, or if it claims more than it shows.

### 9.5 The lab in a browser (RF-11 to RF-14, RF-25)

The built application was served and the lab opened in a real browser (Chromium), with the procedure in §10:

* **Overflow.** A scan of every element of the lab, which counts an element outside the viewport, content cut off by `overflow: hidden` and content spilling out of its box as defects (the first round's scan only counted the first), found nothing in all 48 combinations of English, Finnish, Swedish and Polish, the four themes, and 390, 768 and 1,280 px, with the assumption table open; and nothing in six more with the matrix and the ranking shown, covering every theme, language and width. The stricter scan found two real defects, both fixed here: the assumption card was wider than its box at 390 px, because a card's body is a grid whose children would not shrink below the width of their widest table, so the card clipped it; and every slider was two pixels wider than its box.
* **Accessibility.** axe-core 4.14.1 on the lab with every card open, the matrix and the ranking shown: no violations in the four themes at 1,280 px, in Polish in the light theme at 390 px, and in Finnish in the dark theme at 390 px. Its first run, in the first round, had found real defects, fixed then: the heat-map cells of the matrix had a contrast of 3.9 to 4.5 in all four themes, and a table that scrolls was not reachable by keyboard (the tables are now focusable regions with a name). A unit test now keeps the heat-map's text at a contrast of 4.5 or more across the whole range of its tint in every theme (and fails when the tint is made stronger). A keyboard walk reached 37 controls with a visible focus ring on each.
* **Timing.** The study runs a day at a time and takes about a second and a half in the browser; the matrix about 5 seconds and the ranking about 3, each with progress and without freezing the page. There were no console errors.

### 9.6 Verification (RF-16)

* `npm run verify` (typecheck of the client, server and assurance projects, the whole test suite, the production build): green. 170 test files, 2,367 tests passed and 10 live-service tests skipped, against 159 files and 2,233 tests before this work: the flood work adds 11 files and 134 tests.
* `npm run ai:assurance`: PASS (65 held, 0 failed, 1 waived), unchanged by this work.
* `npm run security:sast` (semgrep, 97 rules over `src` and `scripts`): 0 findings. `gitleaks git` over the history of the branch (151 commits): no leaks.
* The built server was driven in a browser as described in §9.5 and §10.

### 9.7 Assessment rounds (RF-17, RF-18)

To be filled in round by round.

## 10. How to run it

```bash
npm run dev                                     # the lab is under Ministry showcase, More labs
npx vitest run src/shared/ministry/flood src/client/showcase/flood scripts/flood
npm run flood:record                            # from a committed tree: fires the flood at a throwaway local server and rewrites evidence.json
```

`npm run flood:record` writes `evidence.json` with the commit it ran at and whether the tree was clean, and refuses to overwrite the committed file from a dirty tree. The order is therefore: commit the code, record, commit the recording. `--out <file>` writes a trial elsewhere; `--calls <n>` sets the size of the flood.

**Checking the lab in a browser (RF-29).** Build and serve the app (`npm run build`, then `PORT=3101 HOST=127.0.0.1 SESSION_DATA_DIR=/tmp/x node dist/server/server/index.js`), open `/?mode=demo&theme=<aurora|suomi|kesa|kaamos>`, choose the interface language (`localStorage` key `northstar112.ui-language`: `en`, `fi`, `sv`, `pl`), open *Ministry showcase* and *The rogue flood*, run the matrix and the ranking, open the assumption table, and for each of the languages, themes and widths 390, 768 and 1,280 px:

1. *Overflow.* Walk every element of the lab; count it as a defect if its box passes the viewport outside a scrolling region, if it has `overflow: hidden` or `clip` and more content than box, or if it has `overflow: visible` and its content is wider than it is:

```js
const root = document.querySelector('[data-lab="rogue-flood"]'), vw = document.documentElement.clientWidth;
const scroller = (el) => { for (let p = el.parentElement; p && p !== root.parentElement; p = p.parentElement)
  if (/(auto|scroll)/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth) return true; return false; };
const bad = [];
if (document.documentElement.scrollWidth > vw + 1) bad.push('page');
for (const el of root.querySelectorAll('*')) {
  const r = el.getBoundingClientRect(), s = getComputedStyle(el);
  if (!r.width || !r.height || el.closest('.fl-sr, svg')) continue;
  if ((r.right > vw + 1 || r.left < -1) && !scroller(el)) bad.push('beyond ' + el.className);
  if (s.display !== 'inline' && el.clientWidth && el.scrollWidth > el.clientWidth + 1 && !scroller(el)
      && /(visible|hidden|clip)/.test(s.overflowX)) bad.push('clipped or spilling ' + el.className);
}
```

2. *Accessibility.* Inject axe-core (4.14.1 was used; install it outside the repository) and run `axe.run(root, { resultTypes: ['violations'] })` with every card open: none is expected.
3. *Keyboard.* Focus the first attack button and press Tab until focus leaves the lab: every stop must show a focus ring, and the scrolling tables must be among the stops.
4. *Console.* There must be no errors.

## 11. Sources

* CISA, [Cyber Risks to 911: Telephony Denial of Service](https://www.cisa.gov/sites/default/files/publications/Cyber%20Risks%20to%20911%20TDoS_6.4.2020%20-%20%28508c%29.pdf) (June 2020): mobile phones, botnets, VoIP, spoofed caller identification; non-subscriber phones may not provide detailed identifying or location information; VoIP numbers can be subscribed to in any geographic area.
* Ars Technica, [iPhone hack that threatened emergency 911 system lands teen in jail](https://arstechnica.com/information-technology/2016/10/teen-arrested-for-iphone-hack-that-threatened-emergency-911-system/) (28 Oct 2016).
* Hätäkeskuslaitos, [Hätäilmoitusten määrä alhaisimmillaan](https://112.fi/-/hatailmoitusten-maara-alhaisimmillaan) (3 Feb 2026): 505,000 notifications that do not belong, of which 29,000 malicious or inappropriate (29,680 in 2024).
* Hätäkeskuslaitos, [Hätäpuhelun paikannus](https://112.fi/sijaintitieto): AML, the positioning request and their limits.
* NPR, [Swatters are using AI voices to deceive 911 dispatchers](https://www.wqln.org/npr-news/2026-11-11/swatters-are-using-ai-voices-to-deceive-911-dispatchers-and-its-only-getting-worse) (11 Nov 2026), reporting the APCO and Public Safety Threat Alliance survey: 766 responses, about 14 % of dispatchers targeted with AI tools.
