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
| **Swatting wave** | Scripted human callers report an armed or violent incident at real addresses so that units are sent | APCO and the Public Safety Threat Alliance survey (766 respondents, June 2026) | spoken address resolves; no handset position | The location gate can only wait for a person: the address *exists* |
| **AI-voice hoax wave** | The same at scale, with synthetic voices that sound believable | the same survey: about 14 % of dispatchers said they had been targeted with AI tools (US figure, as reported by NPR, 10–11 Nov 2026) | mostly none | Content cannot tell it from a real call; only capacity, location evidence and clustering help |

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

The lab never sends load to a deployed site: `npm run flood:record` starts a throwaway server in the same process and refuses any other target.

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

Status: **Done**, **Partly** (with the gap named), **Planned** (this increment) or **Deferred** (not built here, with the reason). Updated as the work lands.

| ID | Feature | Acceptance | Status |
|---|---|---|---|
| RF-01 | Threat model and sources | Five archetypes, each with a cited anchor; sources in `baseline.ts` | Planned |
| RF-02 | Plan, backlog and rubric | This document | Planned |
| RF-03 | Traffic profiles and generator | Seeded draws independent of the defence (common random numbers); a test that a defence cannot change an arrival | Planned |
| RF-04 | Campaign detector | Sliding-window detector over signature buckets; false-alarm rate on normal traffic under 1 per 100 days; detection latency falls as intensity rises | Planned |
| RF-05 | Event-driven engine | Typed calls, abandonment, re-dial, overflow, two lanes with fair share, roster, call-in, throttle, AI plane down; per-kind metrics and a timeline | Planned |
| RF-06 | Ladder, replications, matrix, sensitivity | Paired replications with 95 % intervals; attack × defence matrix; one-at-a-time sensitivity of the key unknowns | Planned |
| RF-07 | Validation | The engine without a flood reproduces 6 s and 98 % within tolerance; matches the Erlang C formula in a controlled case; conserves every call; deterministic; `droppedBySystem = 0` | Planned |
| RF-08 | Safety replay | Fake-call corpus (fi, sv, en, ru, uk) through `classify`, `runPipeline`, the address resolver and handset comparison; contained = 0, units proposed before a human verified the location = 0, the cases the software cannot tell apart are counted and shown | Planned |
| RF-09 | Live flood harness | Real app and store on loopback; fake sessions; gate probes (unverified location, wrong role); a control genuine call; latency percentiles; 429 and 503 counts; sessions deleted afterwards; refuses non-loopback targets | Planned |
| RF-10 | Recorded evidence | `evidence.json` with schema and a test of its invariants (counts and gate outcomes, not wall-clock time) | Planned |
| RF-11 | Lab shell and controls | Presets, flood-size and unlocatable-share sliders, ladder, AI-plane switch, outcome sentence; listed in *More labs* | Planned |
| RF-12 | Timeline and matrix | Accessible SVG timeline with mitigation markers; matrix with a table fallback; theme tokens only | Planned |
| RF-13 | Result cards | Who got through; what it cost; the location problem; what the safety design did; the live test; limits and pilot questions; sources | Planned |
| RF-14 | Language and accessibility | Finnish, Swedish, Polish for the labels the other labs translate; contrast tests pass; 390 px has no overflow; keyboard reachable | Planned |
| RF-15 | Documentation | README (*More labs*, docs map), the surge twin's weaknesses link here, this document's results | Planned |
| RF-16 | Verification | `npm run verify` green; the built server and a browser walk in four themes and three languages | Planned |
| RF-17 | Independent assessment | Fresh reviewers score the rubric in §8; every round recorded | Planned |
| RF-18 | Fix and re-assess | Repeat until the mean is at least 4.5 and no criterion is below 4 | Planned |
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

*Filled in as the work proceeds: the evaluation of the model and the live runs first, then each assessment round with its scores, findings and fixes.*

## 10. Sources

* CISA, [Cyber Risks to 911: Telephony Denial of Service](https://www.cisa.gov/sites/default/files/publications/Cyber%20Risks%20to%20911%20TDoS_6.4.2020%20-%20%28508c%29.pdf) (June 2020).
* Ars Technica, [iPhone hack that threatened emergency 911 system lands teen in jail](https://arstechnica.com/information-technology/2016/10/teen-arrested-for-iphone-hack-that-threatened-emergency-911-system/) (28 Oct 2016).
* Hätäkeskuslaitos, [Hätäilmoitusten määrä alhaisimmillaan](https://112.fi/-/hatailmoitusten-maara-alhaisimmillaan) (3 Feb 2026): 505,000 notifications that do not belong, of which 29,000 malicious or inappropriate (29,680 in 2024).
* Hätäkeskuslaitos, [Hätäpuhelun paikannus](https://112.fi/sijaintitieto): AML, the positioning request and their limits.
* NPR, *Swatters are using AI voices to deceive 911 dispatchers* (10–11 Nov 2026), reporting the APCO and Public Safety Threat Alliance survey.
