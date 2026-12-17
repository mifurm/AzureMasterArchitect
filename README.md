# Northstar 112

**AI-assisted emergency call handling for Finland's 112 service: a working, deployable proof of concept.**

*Every operator-minute back. In every language. Every decision human.*

[![Deploy](https://github.com/mifurm/AzureMasterArchitect/actions/workflows/cd.yml/badge.svg?branch=main)](https://github.com/mifurm/AzureMasterArchitect/actions/workflows/cd.yml)
[![Security](https://github.com/mifurm/AzureMasterArchitect/actions/workflows/security.yml/badge.svg?branch=main)](https://github.com/mifurm/AzureMasterArchitect/actions/workflows/security.yml)
[![AI assurance](https://github.com/mifurm/AzureMasterArchitect/actions/workflows/ai-assurance.yml/badge.svg?branch=main)](https://github.com/mifurm/AzureMasterArchitect/actions/workflows/ai-assurance.yml)

Northstar 112 is an agentic assistant that works **beside** a 112 call-taker, never in the way of the call, ERICA or dispatch. It transcribes and translates, structures what the caller says, cites the protocol question to ask next, checks the address, ranks suitable units, drafts the incident record and, inside narrow approved scripts, handles the contacts that do not belong at 112. **A person decides every alert.**

This repository is the case made runnable: an **operator workstation** in which to work a simulated shift, a **Ministry showcase** that builds the value case from the Emergency Response Centre Agency's own published figures, the **safety rules enforced on the server**, and the **pipeline, infrastructure and tests** behind them. It is not part of Finland's 112 system.

> **POC boundary:** Use synthetic content only. Scenario providers are deterministic; optional continuous recognition, translation, and voice playback call Azure AI Speech, and so does the synthetic sound of the workstation's simulated calls. Runtime extraction and automation are bounded demo rules, not validated clinical AI. The application is not certified for operational emergency use and has no live dispatch, telephony or ERICA integration.

![Screenshot of the 112 operator workstation during a synthetic chest-pain call: the work queue on the left; the live transcript, facts to confirm and a cited protocol question in the middle; the incident map, address match and a unit proposal with an Alert button on the right.](docs/images/operator-workstation.png)

*The operator workstation (the Suomi look) half a minute into a synthetic chest-pain call. The transcript shows the translation first, every fact says where it came from, the protocol question cites its source, and the proposed unit waits for a person: **AI proposes, you decide.** Nothing is sent to ERICA or a real unit.*

<details>
<summary>The same moment in Finnish (Swedish, English and Polish are also available)</summary>

![Työasema suomeksi: the same call with the whole workstation in Finnish, from the queue and the facts to the alert button, "Hälytä MED-214".](docs/images/operator-workstation-fi.png)

</details>

| **6 s** | **5,330 → 6,100** | **≈ 107 h/day ≈ 20 FTE** | **35 of 35** |
|:---:|:---:|:---:|:---:|
| mean answer time in 2025: speed is not the problem. *Published* | notifications per duty FTE, actual → target: productivity is. *Published* | operator time the assistant could return (P10–P90: 60–159 h). *Modelled* | policy-gate probes held on 14 replayed scenarios. *Measured* |

Every figure about performance or value, in the product and in this README, says where it comes from: published, modelled, measured, target or pilot-will-measure ([how to read the tags](#executive-and-evaluation-evidence)).

**Jump to:** [Why](#why-this-exists) · [What it does](#what-the-assistant-does) · [See it](#two-ways-in) · [Evidence](#executive-and-evaluation-evidence) · [Architecture](#architecture) · [Run it](#run-it-locally) · [Deploy](#azure-deployment) · [Limits](#production-gaps) · [Docs](#documentation-map)

## Why this exists

Finland's 112 is answered by the Emergency Response Centre Agency (Hätäkeskuslaitos): six networked centres (Kerava, Turku, Pori, Vaasa, Kuopio and Oulu) on the shared ERICA system, working in Finnish and Swedish and, for other languages, through interpreters. In the Agency's own 2025 figures **speed is not the problem; efficiency, language access and unneeded load are**:

| Published, 2025 | Figure | Target or reading |
|---|---|---|
| Mean answer time | 6 s; 98 % answered within 30 s | below 10 s; 95 % |
| Notifications per duty FTE | 5,330 | 6,100 (the productivity programme needs 14.4 % more) |
| Cost per notification | €27.4 | at most €25.4 |
| Resource utilisation | 96.7 % (centres 92.9 % to 103.1 %) | little slack to absorb a surge |
| Notifications that do not belong at 112 | 505,000 of 2,652,550 (19 %) | |
| Interpreted calls | 1,844 in 41 languages (Russian 710, Ukrainian 594, Arabic 214) | callers sometimes hang up before the interpreter connects |
| Emergency text messages | 23,900, up from 7,390 | real-time text nationally by 28 June 2027 |

The figures are read from the Agency's 2025 annual accounts, its 2026–29 performance agreement with the Ministry of the Interior, the 2027 budget proposal and 112.fi statistics; each is cited in [`src/shared/ministry/core/baseline.ts`](src/shared/ministry/core/baseline.ts). Two dates frame the timing. The EU AI Act's high-risk obligations (Annex III 5(d), emergency dispatch) apply from **2 December 2027**, so conformity has to be designed in now rather than added later. And the performance agreement asks the Agency to map AI opportunities in 2026 and **pilot AI in 2027** (*Mittari 5*). The regulatory baseline (among others the EU AI Act, GDPR, the Act on Emergency Response Centre Operations 692/2010 and the Cybersecurity Act 124/2025 that transposes NIS2) is turned into solution requirements in [docs/regulatory-requirements.md](docs/regulatory-requirements.md); this repository builds evidence for it and is not a conformity claim.

**The proposal** is the case study in [`scope.md`](scope.md): an assistive, agentic system that helps the call-taker settle the six things a call needs within seconds (where the caller is, which language, which triage protocol, what to ask next, which units, what to record), takes clearly non-urgent contacts inside approved scripts, and **keeps a human responsible for every emergency dispatch**.

- **Who it is for:** the 112 call-takers and dispatch personnel who use it, the Agency's Director-General who sponsors it, the Ministry of the Interior that steers the Agency, and the callers it serves, including those who do not speak Finnish or Swedish or who use text, eCall or other technical channels.
- **The finish line (targets to test, never results):** 15 % less handling time (at national volume, roughly 18 operators' capacity in the case study's arithmetic), 30 % of eligible non-urgent contacts handled without an operator, and 60 % less reporting effort.

**What this repository adds is the evidence**, kept in three separate piles:

| Evidence | What it says |
|---|---|
| **Modelled** | A transparent call model with editable assumptions puts the value at about **107 operator hours a day (P10–P90: 60–159), about 20 FTE (11–29)**, closing 28 % of the gap to 6,100 notifications per duty FTE. It brings the alarm on a Finnish chest-pain call about **13 seconds earlier** (P10–P90: 22 to 6 seconds) and reaches the alarm for a Ukrainian-speaking caller in 0:38 instead of 4:23 while an interpreter connects, with a person still approving it. These are expectations, not results: nobody has timed 112 operators with and without AI. |
| **Measured** | The real policy code holds on all 35 gate probes across the 14 scored scenarios (every wrong role, excluded unit and early approval is refused), and, by default, an AI red team attacks every release. |
| **Still to measure** | Speech accuracy by language and channel, read-back burden and silent errors in live-like calls, override rate and automation bias, AI running cost per call, and routing for Sámi and other unsupported languages. The 2027 training-room pilot is designed to replace every modelled assumption with a measurement. |

## What the assistant does

The assistant sits **beside** the call-taker. Telephony, ERICA and dispatch stay authoritative and keep working if every AI component fails; the operator confirms what the assistant suggests and decides every alert. The workstation's phase line follows the Agency's own process: receive, locate, assess, alert, wrap up.

```mermaid
sequenceDiagram
    autonumber
    actor Caller
    participant Ops as Telephony and ERICA<br/>(authoritative)
    participant AI as AI plane<br/>(advisory)
    actor Op as Operator

    Caller->>Ops: calls 112
    Note over Ops: The call, risk assessment and dispatch<br/>go on exactly as today
    Ops-->>AI: isolated audio copy
    AI-->>Op: transcript, facts, next question,<br/>location, units, record draft
    Note over AI: May fail at any moment.<br/>The call and ERICA never notice.
    Op->>Ops: confirms or corrects, then approves
    Note over Op,Ops: A person decides every alert
```

Inside the AI plane the audio goes through speech recognition and language identification, translation, fact extraction and suggestions, and schema, evidence and policy checks before the operator sees any of it.

For the operator it:

1. **transcribes and translates** the call as it goes on, translation first and the original always one line away;
2. **structures what the caller says** into facts, each with its source and confidence, and shows what is still unconfirmed;
3. **guides the call** with the next protocol question, its rationale and a citation to a versioned, owner-approved source;
4. **works on the location**: ranks address candidates with confidence, flags conflicts and ambiguity (a place that exists in two towns), and keeps the dispatch gate closed until the address is settled;
5. **proposes units** from availability, location and capability, and says why a unit is excluded;
6. **drafts the incident record** for the operator to correct and approve;
7. **handles clearly non-urgent contacts** inside approved scripts and hands anything urgent, ambiguous or unsupported to a person; and
8. **keeps the evidence**: every output, recommendation and human decision lands in a tamper-evident audit trail.

| Actor | Autonomy in the case study | What it does | Boundary that is enforced |
|---|---|---|---|
| Call Assist | L1, assistive | Transcript, translation, speaker turns and structured facts, each with source and confidence | Cannot confirm a low-confidence fact or take an operational action |
| Triage Guidance | about L1–L2, recommends | Retrieves the approved protocol and recommends the next question with rationale and citation | Cannot diagnose, invent guidance or determine a disposition |
| Location Verification | added by the POC, recommends | Resolves spoken addresses and landmarks to ranked candidates with confidence and conflict state | An unverified location keeps the resource and dispatch gates closed |
| Dispatch Proposal | L1, recommends | Ranks eligible units by location, availability, capability and deterministic rules | Can only propose; an unsuitable unit fails server approval |
| Incident Record | L2, drafts | Builds a source-aware structured record from confirmed call state | The operator owns review and approval; dispatch never approves the record |
| Non-Urgent Contact | L3, inside one approved script | Completes one eligible information script while watching every turn for danger | Stops on urgency, uncertainty, unsupported intent or a request for a person |
| Safety Policy | not an AI | Enforces authority, location, confidence, language, fallback and approval gates on the server | Cannot be changed by caller speech or by another agent |

**Human in command, enforced rather than requested:**

- The server refuses to approve a dispatch unless a permitted role value (call taker, dispatcher or supervisor; client-supplied unless `AUTH_REQUIRE` is on), a verified location, an eligible unit and an explicit approval are all present. The alert itself takes two steps: arm it, then confirm after a 600 ms pause; an armed alert disarms itself after 10 s.
- No tool in the agent catalogue can dispatch, close an incident or contact a caller, so there is nothing for a caller's words to reach. Speech is data, never instructions; the injection guard is a speed bump, and the missing tool and the human gate are the defence.
- The assistant's reading is never shown as settled. A fact stays *Suggested* until a person confirms it, doubtful recognition is flagged, and anything contradictory, uncertain or in an unsupported language (Northern Sámi has no Azure speech or translation) goes to a human.
- Approving a dispatch never approves the record: each is a separate human decision, and a later edit invalidates the review.
- Every change commits its snapshot and its audit events in one transaction, and the audit trail is a SHA-256 hash chain that `GET /api/sessions/:id/audit/verify` recomputes.

## Two ways in

Once it is [running](#quick-start), the start screen (`/`) offers two options. Both run on the same API and the same synthetic data.

| | **112 operator workstation** (`/?mode=operator`) | **Guided demo** (`/?mode=demo`) |
|---|---|---|
| For | A call-taker working a simulated shift | A presenter or stakeholder |
| What you see | A control-room application: a work queue with waiting times, one call at a time with its identity always in view, facts to confirm with one key, the proposed response and a two-step alert, the incident record, and Incidents, Units and Shift pages; with Azure AI Speech, the calls are heard, in Finnish, Swedish, English, Ukrainian and Polish | The Ministry showcase, the business walk-through, evaluation, executive and assurance views, role simulation and the speech demonstration |
| Keys | `1` and `2` on the start screen | `←` `→`, `N`, `Esc` in the showcase |

In the workstation, press `A` to answer the next call, `F` to jump to the facts that need a decision, `Enter` to confirm one, `Shift+Enter` to arm the alert and `?` for every key. Telephony and ERICA are shown as *Simulated*: nothing is sent to a real unit. The user menu opens the guided demo and the start screen, and holds the training controls (speed, arrivals, adding a contact). Design, safety model, keyboard map, responsive behaviour and how it was reviewed: [docs/operator-workstation.md](docs/operator-workstation.md).

**Hear the calls.** With Azure AI Speech configured (see [Azure Maps, crew contact and Azure AI Speech](#azure-maps-crew-contact-and-azure-ai-speech-optional)), answering a call plays it: a calm operator voice and a different caller voice, with what the caller's end of a 112 call sounds like: a mobile line that breaks up, traffic and wind, a horn, someone screaming, bystanders shouting, a siren on its way. The two road-accident calls (English and Ukrainian) are the loudest. `M` turns the sound on or off, and the Audio button sets the volume and the line quality (clear voices, a realistic line or a poor one). The voices are Microsoft's MAI-Voice (Ukrainian, which MAI-Voice does not cover yet, uses Azure neural voices), and MAI-Transcribe reads each caller line back through the same noisy line to show how much of it a recogniser keeps. All of it is generated from the scripts: no microphone, no real caller, nothing stored. How it is built, what was measured and what could not be: [docs/operator-voice.md](docs/operator-voice.md).

## What is in the repository

- **112 operator workstation** that drives the real API: a seeded work queue with overflow, call answering, translation-first transcript, facts pinned for confirmation, location verification, a two-step human alert, record review and an audit trail, with Finnish, Swedish, English and Polish text, four calls in Polish in the shift, two road-accident calls (English and Ukrainian) and four themes (see [Two ways in](#two-ways-in)).
- **Spoken calls in the workstation:** the simulated calls are rendered as audio on the server (Azure AI Speech, MAI-Voice for the operator and the caller in Finnish, Swedish, English and Polish; Azure neural voices for Ukrainian), with the caller's end of the line made imperfect on purpose (band-limited mobile audio with dropouts, traffic, wind, a crowd, horns, a scream, bystanders, a siren) and heard by the browser with the transcript following the voice. MAI-Transcribe reads the same audio back and the workstation shows how many caller lines survived the line. See [docs/operator-voice.md](docs/operator-voice.md).
- **Call assistance:** streaming-style transcript and translation; source-linked fact extraction; versioned, cited protocol guidance; location verification and conflict handling; deterministic resource eligibility and ranking; non-urgent automation with emergency escalation; manual fallback and failure scenarios; and audited transcription fallback with repeat, interpreter, alternative-text and manual-note paths.
- **Human control and records:** server-enforced human dispatch approval; early human-approved **simulated** response decisions while synthetic capture continues, with explicit review of subsequent evidence; editable incident-record drafts, optimistic concurrency, uncertainty acknowledgement and independent human review; role simulation for every human stakeholder and bounded AI actor; transactional, persistent session and audit evidence; saved-call history, resume and JSON evidence export; and isolated synthetic shadow capture with append-only, reference-linked evaluator reviews.
- **Live speech:** continuous Azure AI Speech transcription and FI/SV/EN/PL translation connected to saved synthetic calls; live Azure neural-voice playback (text to speech); optional, separately consented synthetic recording with source-linked segments and durable database chunks; and a bounded browser transcript outbox, retained operator-note drafts, measured processing latency and an explicit human gap-resolution loop.
- **Scenarios and languages:** 1,020 reproducible Finnish, Swedish, English, Polish, Russian, Ukrainian, Arabic, Sámi, and unsupported-language examples (the original 14 remain the scored evaluation suite; 1,000 multi-issue cases across six languages are exploratory fixtures with unvalidated translations; four hand-written Polish calls mirror calls the shift already plays (chest pain, an ambiguous place, a corrected flat number, an emergency hidden in a pharmacy request); and two hand-written road-accident calls, one in English and one in Ukrainian, are the shift's loudest, with a spoken soundscape); a searchable library of longer multi-turn cases that retain uncertainty and end in human review; and language coverage shown per platform support (Northern Sámi has no Azure speech or translation support, so no accuracy is claimed).
- **Evidence and value:** an evidence-ledger evaluation (replayed safety gates and the extraction benchmark are measured, time and capacity figures are modelled with ranges, published Finnish 112 figures are cited, and pilot-only questions are listed as "pilot will measure"); an executive view built from published Finnish 112 figures, a transparent call-timeline model (P10–P90) and replay-measured safety, with a provenance badge on every number; a guided animated business demonstration using the functional API (Northstar City, see [Business review flow](#business-review-flow)); and the **Ministry showcase** (the opening view of the guided demo): a guided story of ten chapters and seven deep-dive labs built on the Agency's published figures (see [Ministry showcase](#ministry-showcase)).
- **Maps and analytics:** a Finland-wide synthetic ambulance/police/fire fleet map, six labelled 112 centres, city grouping, service icons, verified-incident route previews and configurable Teams crew contact; gathered-session activity analytics, read-only Fabric ingestion views, Lakehouse/Power BI deployment assets and optional authenticated report embedding.
- **Safety, resilience and security hardening:** opt-in application authentication (OIDC/Entra ID or development HMAC tokens) with server-enforced role-binding, a resilience layer (circuit breaker/timeout/retry) wrapping Azure Speech/Maps/Local Foundry calls, a tamper-evident audit hash chain, operational-incident classification with NIS2-style 24h/72h/1-month timers, API hardening (security headers, rate limiting), configurable database connection pooling, a centre-local offline store-and-forward outbox and a bounded backpressure queue for live-call ingestion; see [docs/resilience-scale-roadmap.md](docs/resilience-scale-roadmap.md) for the full capability record, file references and remaining gaps.
- **Platform and pipeline:** a demo container and Azure Container Apps infrastructure ([Azure deployment](#azure-deployment)); an [alternative Azure Local VM/AKS synthetic deployment](deploy/azure-local/README.md), using a DocumentDB-compatible or PostgreSQL store and optional review-only Foundry Local inference (target-environment verification remains required); GitHub Actions that gate every pull request and every push to `main`, run an AI evaluation and red team on every release and roll back an unhealthy revision ([CI/CD and shift-left security](#cicd-and-shift-left-security)); and more than 2,000 automated tests.

## Ministry showcase

The **guided demo** (`/?mode=demo`) opens on the **Ministry showcase**, a guided story of about 15 minutes for the Ministry of the Interior and the Emergency Response Centre Agency. It is built on the Agency's own published figures (performance agreement 2026–29, annual accounts 2025, budget proposal 2027). Every number carries a provenance badge, explained in [Executive and evaluation evidence](#executive-and-evaluation-evidence). All calls, voices and results are synthetic; nothing is a real emergency call and a human decides every dispatch.

![Screenshot of the Ministry showcase overview in the Suomi look: the headline "Every operator-minute back. In every language. Every decision human.", the chapter navigation and four headline numbers tagged published or modelled.](docs/images/ministry-showcase.png)

Keys: `←` / `→` change chapter, `N` shows presenter notes, `Esc` returns to the overview. Every chapter also works on its own. Only **Pull the plug** needs the API: `GET /api/ministry/resilience/state` and `POST …/chaos`, `…/turn`, `…/transfer`, `…/correction` (scripted synthetic text only, validated with strict schemas, bounded in-memory sessions, one shared simulation per server process, behind the same authentication and rate limiting as the rest of `/api`). The other chapters run in the browser. The evidence pack reads `/api/health` and `/api/evaluation` when you press *Generate*.

| # | Chapter | What it demonstrates | Evidence |
|---|---|---|---|
| 1 | Your numbers | Speed is green (6 s mean answer time); efficiency, language access and unneeded load are not | PUBLISHED, TARGET |
| 2 | The same call, twice | One synthetic call handled as today and with AI assist; the alarm moves earlier, the clock stops at the human-approval gate | MODELLED (editable durations, P10–P90) |
| 3 | A language nobody on shift speaks | Language identification, routing and a live translation bridge while the interpreter connects; Northern Sámi routes straight to a human | MEASURED (241 held-out sentences), MODELLED (alarm delay) |
| 4 | Run the benchmark | A synthetic multilingual corpus through an assumed speech-error channel: silent errors versus read-back burden | MEASURED on an ASSUMED channel |
| 5 | Break it on purpose | One call at a time: which facts survive, which are wrong, which a human catches | MEASURED |
| 6 | Who is in charge? | Experience automation bias on yourself with planted errors; autonomy ceilings and instant take-back | MEASURED on your own decisions, DESIGN controls |
| 7 | Pull the plug | Kill ASR, translation, a hub or the WAN mid-call; the operational plane never depends on the AI | Real breakers and failover, simulated model endpoints |
| 8 | The surge twin | A calibrated six-centre queue simulation: the Ministry's own KPIs with and without AI under surges and sick leave | MODELLED, calibrated to published answer times |
| 9 | AI Act evidence pack | An Annex III 5(d) dossier generated from the running system, gaps included | MEASURED (counts and checks), classification left to counsel |
| 10 | The 2027 pilot design | Mittari 5 as a measurable plan with gates, a power calculator and a crossover schedule | TARGET, PILOT WILL MEASURE |

More labs: **The five agents at work** (Northstar City played from a recording of the real API, with no server), **Quality at 100% coverage** (QA copilot), **Where is the caller?** (address resolution against handset position), **Inside the agents** (traced, bounded agents and a prompt-injection guard), **The calls that do not belong** (non-urgent classification with false containment first), **eCall, text, devices and real-time text** and **The rogue flood** (thousands of fake calls that cannot be placed on a map, fired at the six-centre network: who still gets through under each defence and whom each one delays, modelled; what the real software and the real application did with such calls, measured and recorded; and what no defence can promise). The flood lab and its backlog are described in [docs/rogue-call-flood.md](docs/rogue-call-flood.md).

Chapter 2 is the shortest route to the point of the whole project. After the replay, the alarm on the assisted side comes about 13 seconds earlier, the human approval is still the gate, every figure is tagged *modelled*, and every assumption behind it is a slider you can change:

![Screenshot of chapter 2, "The same call, twice", after a replay: a timeline with the alarm at 0:39 today and 0:26 with AI assist, five modelled result cards (13 seconds earlier, 94 seconds less operator work per call, 107 hours a day returned nationally), the distribution of 2,000 assumption draws and the editable assumptions.](docs/images/same-call-twice.png)

Code layout: shared logic and tests live in `src/shared/ministry/<area>/` (`core`, `truth`, `language`, `resilience`, `capacity`, `assurance`, `agents`, `channels`, `trust`, `city`), the UI in `src/client/showcase/<area>/` with the shared kit in `core/`, and the resilience simulation API in `src/server/ministry/resilience/`. `src/shared/ministry/core/baseline.ts` holds every cited published figure with its source; labs import from it instead of retyping facts.

Honest limits, stated in the product as well: the call-timeline durations are assumptions that the training-room pilot must replace; the benchmark's speech channel is assumed, so it tests extraction and read-back logic, not Azure recognition; language-identification, address, retrieval and non-urgent evaluation sets were written by the same engineers who built the logic and show the cases they thought of; translations and call scripts are not validated by native speakers; Northern Sámi has no Azure speech or translation support, so no accuracy is shown for it.

## Executive and evaluation evidence

![Screenshot of the Executive view in the Suomi look: "About 107 operator hours a day ≈ 19.5 FTE ≈ €2.3M a year", tagged modelled and drawn as P10 to P90 bars, above the published 2025 figures for mean answer time, notifications per duty FTE, cost per notification, utilisation, notifications that do not belong at 112 and interpreted calls.](docs/images/executive-value.png)

Both pages draw on the same five kinds of evidence and never mix them. Every number carries a provenance badge:

| Badge | Meaning |
|---|---|
| **MEASURED** | Computed by running the code in this session on synthetic inputs (policy-gate replay, extraction and read-back benchmark). |
| **MODELLED** | Produced by a transparent model from editable assumptions, shown with P10–P90 ranges. Not a result until a pilot replaces the assumptions. |
| **PUBLISHED** | A figure published by the Finnish authorities, read from the cited primary source (see `src/shared/ministry/core/baseline.ts`). |
| **TARGET** | A steering target or legal deadline, not an observed result. |
| **PILOT WILL MEASURE** | Cannot be measured on synthetic data; listed as a pilot acceptance question. |

`GET /api/evaluation` returns the evidence ledger: scenarios replayed through the real policy code, an extraction benchmark on an **assumed** speech-error channel (it tests the extraction and read-back logic, not Azure speech recognition), the modelled alarm-delay and capacity figures, published anchors, and the pilot questions. The retired per-scenario fixture metrics (handling seconds, F1, cost) no longer exist.

`GET /api/reporting/executive` returns the executive view: published 2025 actuals against the steering targets, the modelled operator time returned (hours per day, FTE, gross euros, share of the 2029 productivity adjustment, share of the 5,330 to 6,100 notifications-per-duty-FTE gap), replay-measured safety, and what the pilot must measure. The call model lives in `src/shared/ministry/core/call-model.ts`; every default duration is an editable assumption, the hero demo and both reports use one seeded run (`canonicalSummary`), and the modelled value is gross of AI running cost.

There are no per-centre, per-pathway or daily series: the Agency does not publish them and fabricated tables are not evidence. Northern Sámi has no Azure Speech or Translator support (checked on Microsoft Learn, 21 Nov 2026), so no accuracy is shown for it.

**What is measured today:** 14 of 14 scored scenarios replayed through the real policy code, with 35 gate probes (a wrong role, an excluded unit, approval before the proposal is ready and a missing approval record are each attempted and must be refused), 1 of 1 escalation scenarios ending with a human, and every audit trail structurally valid; and, on an **assumed** speech-error channel, 1.6 % of critical entities coming out wrong and unflagged while 92.1 % of the wrong ones are flagged for read-back. On every release the [AI evaluation and red team](docs/ai-assurance.md) replays all 1,020 scenarios and fires a versioned corpus of synthetic attacks (52 seeds in six languages under 18 mutators) at the guard, the agent pipeline, the API running as the release image and the defences around the optional LLM extractor, holding every score to a committed baseline.

## Architecture

### Target: assist beside ERICA, never in the call path

Finland's 112 already runs six networked centres on the shared ERICA system with automatic call overflow, so resilience is designed in at the network level today. The solution concept in [PPT/112.md](PPT/112.md) (a concept, not a description of a deployed service) adds an AI plane **alongside** that, never inside it:

- **Operational plane:** telephony, ERICA and dispatch stay authoritative and never depend on the AI. An ERICA adapter would start read-only; a write needs an approved interface and an operator's confirmation.
- **AI plane:** streaming recognition and language identification, translation, fact extraction and draft summaries, checked against schema, evidence and policy before an operator sees them. The candidate placement is two geographically separated **Azure Local hubs** for low-latency inference, with central Azure or another controlled estate for evaluation, model lifecycle, monitoring and policy. Per-centre inference only pays if AI assistance itself, not just the emergency service, must survive the isolation of a centre.
- **Session continuity:** the AI session follows the call identifier, not a building. If a transfer fails, the next operator sees which context is missing; it is never silently reconstructed.
- **Failure behaviour:** speech recognition down, the transcript is hidden or marked unavailable; translation down, the established interpreter path; contradictory or unsupported output, flagged and never auto-written; hub or WAN down, the other hub or no AI at all; ERICA adapter down, the AI stays read-only; session transfer fails, the gap is shown.

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 24, "rankSpacing": 40, "padding": 8}}}%%
flowchart LR
    centres["Six emergency<br/>response centres<br/>(networked, with<br/>shared ERICA)"]
    erica["ERICA and<br/>telephony<br/>(authoritative,<br/>independent of<br/>the AI)"]
    hubA["AI hub A<br/>(Azure Local)<br/>centres 1 to 3<br/>(illustrative)"]
    hubB["AI hub B<br/>(Azure Local)<br/>centres 4 to 6<br/>(illustrative)"]
    central["Central Azure<br/>or controlled<br/>estate: evaluation,<br/>model lifecycle,<br/>monitoring, policy"]

    centres --> erica
    centres --> hubA
    centres --> hubB
    hubA <-- "session<br/>state" --> hubB
    hubA -. governance .-> central
    hubB -. governance .-> central
```

The **Pull the plug** lab (chapter 7) runs this against the real circuit breakers, timeouts and failover, with simulated model endpoints, and its capacity model shows why two hubs must be sized for the loss of one. At the published Midsummer 2026 volume (28,115 notifications in a day) and an assumed intraday peak, about 241 calls are in progress at once; the naive "half the peak plus 20 % headroom" sizing leaves the surviving hub at 166 % utilisation and 96 calls without AI. That is *modelled*; a GPU benchmark on the chosen hardware must replace it.

![Screenshot of chapter 7, "Pull the plug", with both AI hubs killed during a call at Oulu: the operational plane is up, AI assistance reads "Unavailable, continue with ERICA and the caller", and the diagram shows the AI plane above the line with two Azure Local hubs and central governance, and telephony, ERICA and dispatch below it.](docs/images/pull-the-plug.png)

### What this repository builds

```mermaid
%%{init: {"flowchart": {"nodeSpacing": 18, "rankSpacing": 28, "padding": 6, "diagramPadding": 4}}}%%
flowchart LR
    subgraph browser ["Browser"]
        ws["Operator workstation"]
        gd["Guided demo<br/>showcase, executive,<br/>evaluation, assurance"]
    end

    subgraph app ["Azure Container App: one Node.js image"]
        api["Express API<br/>validated, rate-limited,<br/>opt-in Entra ID auth"]
        policy["Safety policy and agents<br/>server-side human gate"]
        ledger["Evidence ledger and<br/>Ministry simulations"]
        res["Resilience layer<br/>timeout, retry, circuit breaker"]
    end

    db[("PostgreSQL<br/>snapshots, revisions,<br/>audit hash chain")]
    speech["Azure AI Speech"]
    maps["Azure Maps"]
    fabric["Fabric and Power BI<br/>read-only views"]

    ws --> api
    gd --> api
    api --> policy
    api --> ledger
    api --> res
    api --> db
    res --> speech
    res --> maps
    db -.-> fabric
```

The agents cooperate around one authoritative call state, and nothing reaches a simulated outcome without a person:

```text
Synthetic call
      |
      v
Audio / language simulation
      |
      v
Authoritative call state -----> Audit evidence
      |
      +--> Call assist: transcript, translation, facts
      +--> Protocol retrieval: grounded next questions
      +--> Location adapter: verified/conflicting candidates
      +--> Resource adapter: deterministic eligible units
      +--> Record generator: structured draft
      |
      v
Server-side safety policy
      |
      v
Human operator approval -----> Simulated outcome only
```

The server enforces the simulated role-value, verified-location, available-unit,
and explicit-approval gates. Unless `AUTH_REQUIRE` is on (it is opt-in, and binds the
claimed role to an authenticated identity), role values are client supplied, so these
gates do not establish real operator identity or prevent a caller of the API from
impersonating a role.

The proposed integration path is a **separate, non-blocking sidecar** fed by an
authority-approved interface, with ERICA and existing telephony/dispatch remaining
authoritative. The POC has no ERICA adapter or telephony integration, and its own
synthetic capture closure waits for queued evidence; it does not demonstrate
independent production failover. A future sidecar must not delay or control call
answering, routing, alerting, or closure, and needs isolation, backpressure,
monitoring and tested centre-local fallback.

[Finnish ERC guidance](https://112.fi/en/handling-emergency-calls) states that
authorities can be alerted during the call; the [Ministry of the Interior](https://intermin.fi/en/emergency-response/emergency-response-centres)
describes the shared ERICA system. See the [implementation report](./docs/implementation-evidence.md#finnish-112-alignment-report)
for the research, changes and remaining release gates.

### Design decisions and the alternatives not taken

| Decision | Why | Alternative not taken |
|---|---|---|
| **AI beside ERICA, in its own plane** | AI downtime must never block call answering, routing, dispatch or closure; ERICA stays the system of record ([PPT/112.md](PPT/112.md) §3 and §7; demonstrated by the Pull the plug lab) | AI in the call path, or writing to ERICA unattended |
| **Safety by construction, then by guard** | No agent has a tool that can dispatch, close or contact; the server enforces the gates; the injection guard is measured as the speed bump it is ([ai-assurance.md](docs/ai-assurance.md)) | Relying on prompts, a guard or client-side checks |
| **Deterministic, grounded logic over model memory** | Scenario providers, extraction, eligibility and ranking are deterministic and source-linked; protocol guidance comes only from a versioned, owner-approved catalogue (none is shipped); the optional LLM extractor is off, and nothing it returns is accepted unless it follows from the caller's own words | A model's memory for protocol or clinical content |
| **Provenance on every number** | Measured, modelled, published, target or pilot-will-measure, so a modelled expectation can never read as a result | The earlier per-scenario fixture KPIs (handling seconds, F1, cost): an independent review found fixtures presented as results, so they were removed ([implementation-evidence.md](docs/implementation-evidence.md#ministry-showcase-increment)) |
| **Two AI hubs, sized for the loss of one** | Pooled GPUs and a simpler estate than six sites; each hub must be able to carry the whole peak | Per-centre inference (more hardware, model distribution and support) or central-only inference (WAN and cloud dependence) |
| **Fail loudly, never silently local** | A call is accepted only with durable storage: with PostgreSQL unreachable the server stays up, serves the client and the showcase, answers `503` with `Retry-After` to anything that saves or reads a call and reconnects by itself | Falling back to embedded storage, or buffering writes it cannot guarantee |
| **Identity without keys** | Managed identity and role assignments for the registry pull, Speech and Maps; key authentication is off on Speech and Maps; the pipeline signs in with OpenID Connect and stores no long-lived Azure credential | Shared keys and stored secrets |
| **Gates before the release** | Secrets, SAST, dependencies, infrastructure and workflow scans, then an image that must boot, scan clean and survive the AI red team, then a release that rolls back if unhealthy ([CI/CD](#cicd-and-shift-left-security)) | `azd deploy` from a working tree, which skips every gate |
| **A control-room application, not a dashboard** | Three prototypes (a triptych CAD console, a guided cockpit and a map-first board) were built on real scenario data and scored by two independent critics; a hybrid on the triptych frame won ([operator-workstation.md](docs/operator-workstation.md)) | The explanatory interface the project started with |

### Where the architecture stands

An architecture review of this code base in November 2026 ([Northstar-112-Production-Readiness.pptx](Northstar-112-Production-Readiness.pptx)) concluded that the stack is viable and the boundaries need redesign before production: **reduce the safety-critical failure domain before adding infrastructure.**

| Keep | Reconsider | Prove |
|---|---|---|
| Human decision gates; transactional safety; explicit uncertainty; evidence provenance | Operational coupling; optional identity; snapshot amplification; offline assumptions | Real integration behaviour; independent validation; recovery under failure; representative capacity |

### From proof of concept to a pilot

The delivery path in [PPT/112.md](PPT/112.md) runs **Discover → Shadow → Assist → Approve → Expand → Scale**. The 2027 pilot design lab (chapter 10) reads Mittari 5 as a training-room crossover (8–12 trainee operators on scripted role-play calls, with and without the assistant), then Shadow, then Assist, with a person deciding everything throughout. This repository sits **before** all of them: it has the mechanisms (an immutable synthetic shadow mode with independent-reference review, the pilot design lab, the evidence pack) but no real data, no ERICA interface and no approved protocol corpus. Seven decisions are still needed before detailed design: the approved telephony and ERICA interfaces; national peak concurrency and target AI coverage; latency and critical-error thresholds; whether each centre must keep AI assistance in complete WAN isolation; data placement, retention and offline constraints; the supported Azure Local, GPU, Kubernetes and model-runtime combination; and how operator approvals, corrections and accountability are recorded (see [PPT/112.md](PPT/112.md) §10 and [Production gaps](#production-gaps)).

**The recommendation this work supports** is to approve a controlled pilot *design*, not a deployment: keep emergency authority human, start with the training-room crossover and a bounded Shadow phase, run AI Act conformity and governance in parallel rather than after, and let a task or language advance only when its approved evidence is sufficient.

## Project structure

```text
src/client/            React entry (launcher, mode routing), i18n (fi, sv, en, pl) and shared UI
src/client/operator/   The 112 operator workstation: shift engine, call desk, pages, chrome, maps
src/client/demo/       The guided demo shell: operations, business demo, executive, evaluation, roles
src/client/showcase/   Ministry showcase shell, shared kit and one directory per lab
src/client/database/   The "database is stopped" notice and the Start database control
src/client/themes.css  Design tokens: one block per UI theme (see docs/ui-themes.md)
src/server/            Express API and production host
src/server/domain/     Orchestration, safety policy, live-call handling and the evaluation engine
src/server/data/       Scenarios, session stores (PostgreSQL, DocumentDB), audit chain, analytics
src/server/ministry/   Evidence ledger and the pull-the-plug resilience simulation API
src/shared/            Shared domain contracts, fleet and value model
src/shared/ministry/   Pure logic and tests for the labs; core/baseline.ts holds the published figures
scripts/ai-assurance/  The AI evaluation and red team: attacks, mutators, suites, oracles, policy
ai-assurance/          The committed baseline and policy every release is held to
scripts/ci/            Pipeline scripts: tool installer, smoke test, provision, release, bootstrap
scripts/city/          Records the real API for the Northstar City lab (npm run city:record)
scripts/flood/         Records a flood of fake calls against the real application on loopback for the Rogue flood lab (npm run flood:record), writes the figures of its document that the model gives (npm run flood:report) and checks that its tests can fail (npm run flood:mutate -- engine|recorder|validator)
.github/               Workflows (CI, Security, Deploy, AI assurance, Infra, Start database)
infra/                 Azure Container Apps infrastructure (main.bicep, env.bicepparam)
deploy/azure-local/    Alternative synthetic deployment on Azure Local (VM and AKS assets)
fabric/                Power Query, DAX and the SQL reader role for the Fabric and Power BI plan
docs/                  Assurance, regulatory, security and handover evidence (see the docs map)
```

Tests sit next to the code they test (`*.test.ts` and `*.test.tsx`).

## Run it locally

Everything synthetic runs without Azure credentials. The sections below describe the guided demo's views (**Operations**, **Business demo**, **Executive**, …) unless they say otherwise; the workstation is described in [docs/operator-workstation.md](docs/operator-workstation.md).

### Quick start

Requirements: Node.js 20 or newer (CI runs on 22 and 24, and `.nvmrc` pins 22) and npm 10 or newer.

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. The API is available at `http://127.0.0.1:3001/api/health`.
The server binds to loopback by default. Set `HOST` explicitly only if another
interface is required; by default the application does not authenticate clients
(see [Resilience, scale, and security hardening](#resilience-scale-and-security-hardening)).
Sessions are saved in an embedded PostgreSQL (PGlite) under `data/sessions/`, which Git ignores
(see [Conversation persistence](#conversation-persistence)).

**A two-minute tour.**

1. On the start screen press `2` for the guided demo, open chapter 2, **The same call, twice**, and press **Play the call** (4× or 8× if you are in a hurry). The alarm moves earlier, a person still approves it, and every figure says whether it is modelled.
2. Open **Executive** for the value, with its ranges, beside the published figures it is measured against.
3. Switch back with **Operator | Demo** in the header, press `A` to answer the call and wait about half a minute for the proposal (the training controls in the user menu speed the shift up). Press `F` to jump to the facts that need a decision and `Enter` to confirm each, then `Shift+Enter` and `Enter` to alert the unit. Nothing is sent anywhere.

### Interface languages and UI assessment

Use **Interface language** in the header (in the workstation, the language switch in the top bar) to select **Suomi**, **Svenska**, **English** or **Polski**. English is the default; the choice is saved in this browser and shared by both options. The operator workstation, the business, executive, evaluation, assurance and role views and the speech-demo controls use the selected interface language, with Finnish/Finland-Swedish/Polish date and number conventions where appropriate. The Ministry showcase translates its navigation, chapter titles, headline numbers and provenance vocabulary; long explanatory prose inside the labs falls back to English. The workstation also translates the protocol questions, findings, record text, audit events and unit reasons of the ten scenarios its shift plays (the six original ones and the four Polish ones); scenarios outside those are shown as recorded.

**Polish calls.** Four calls in the shift are spoken in Polish, by the caller and, where the script has one, the operator or the automated service, each a counterpart of a call that is already there: chest pain with a verified address, a place that exists in two towns, a flat number the caller corrects, and a pharmacy request that hides a collapsed person. They arrive in the queue with the others and can be added from **Training controls → Add a call to the queue** (marked **PL**). On a Polish screen a Polish caller needs no translation beside what was said; on a Finnish, Swedish or English screen the Polish original is shown under its translation, as for any other language. The callers are Polish speakers in Finland, so the addresses are Finnish and the centre is the one that takes every other call. The four calls are also in the Operations scenario library; they are not part of the scored evaluation suite.

This changes interface text, not the recorded language of caller statements, clinical/protocol content, incident records, or audit evidence. Speech-recognition language is a separate control. The translations are demo terminology and require qualified Finnish/Swedish/Polish domain review before operational use; they are not evidence of clinical or language-fairness validation.

The [UI realism assessment](./docs/ui-realism-assessment.md) compares the demo with public OpenMRS, Oracle Health, OnCall Dispatch, OpenEMR and NHS design documentation. The guided demo is a plausible AI-assistance workspace, **not** a complete EHR or operational CAD replacement; the operator workstation closes several of the gaps that assessment lists (worklist, persistent incident context, resource status, density) but remains a simulated training environment without telephony, ERICA or live dispatch.

### UI themes

Four looks ship with the app. Pick one with the colour chips next to **Interface language** in the header (the workstation has a **Theme** menu in its top bar), or from **Choose a look** at the bottom of the Ministry showcase overview. The choice is saved in this browser, and `?theme=suomi` opens a link in a given look.

| Theme | Look | Best for |
| --- | --- | --- |
| `aurora` (Revontuli) | the original dark teal control-room look; the default | dim wall displays |
| `suomi` | state blue and white with the yellow of the 112 signal, as on valtioneuvosto.fi, intermin.fi and 112.fi | projectors, bright rooms, print |
| `kesa` (Kesä, Summer) | birch cream, spruce green and cloudberry | long workshops |
| `kaamos` (Kaamos, Polar night) | midnight blue, ice blue and candle amber | dark rooms |

Every colour lives in `src/client/themes.css`, one token block per theme; components use only those tokens. `src/client/themes.test.ts` fails if a component stylesheet hard-codes a colour or if a theme loses WCAG AA contrast. [UI themes](./docs/ui-themes.md) has the review that motivated them, the measured contrast and legibility results, and how to add a theme.

### National fleet map and crew contact

In **Operations → Live assist**, the **National response fleet** shows 77 illustrative
ambulances, police vehicles and fire engines in 25 locations, from Åland and Helsinki to Utsjoki.
Filter by vehicle type or search for a city/unit, then select a map marker or vehicle
card. All positions, availability and crew descriptions are **synthetic snapshots**,
not actual Finnish emergency-service coverage or live GPS. Scenario resource
availability is reflected for matching unit IDs; nationwide vehicles are not added
to the scenario's dispatch candidates.

Both the street map and offline schematic also label the six mainland Finland
112 emergency response centres: **Kerava, Kuopio, Oulu, Pori, Turku and Vaasa**.
These are approximate city reference points, not facility addresses, and remain
visible when vehicle filters are applied. See the [official centre information](https://112.fi/en/organization).
Vehicle colours and distinct ambulance/police-car/fire-engine symbols, marker
tooltips, list entries and selected-vehicle details identify the responding service:
**Emergency Medical Services**, **Police** or **Fire and Rescue**. At national zoom,
city badges group vehicles; select one to zoom to individual vehicles. Centre
cards focus the map, and **National overview** restores Finland-wide bounds.
Vehicle display offsets separate overlapping icons and do not change route origins.
These are synthetic service categories, not verified fleet ownership or maintenance
records. The 112 centres coordinate responses; they do not own these demo vehicles.

Without Azure credentials, the map is an offline schematic. Its dashed incident
line is **not a road route, distance or ETA**. Exactly one verified incident location
and an available vehicle are required for any route preview. Map selection never
approves dispatch or automatically sends police to a medical call; the
human-approval workflow governs only the simulated outcome.

### Fabric analytics and Power BI

The **Executive** workspace now separates measured activity from the evidence-based
value view above it. `/api/analytics` reads persisted synthetic sessions, manual-mode
state, human approvals, unresolved gaps and latency samples directly from
PostgreSQL. Missing latency is displayed as **Not measured**, not zero.

Five restricted `analytics` views form the Fabric ingestion contract. Data Factory
can load complete snapshots into a Lakehouse, then Power BI can present gathered
activity through an authenticated report. Transcript/clinical text, recordings,
crew contacts and incident coordinates are excluded.

See the [approved plan and Fabric deployment guide](./docs/fabric-plan.md) for
Power Query, SQL permissions, DAX measures, schedule, licensing and validation.
No Fabric workspace was available at implementation time: the default UI states
**Fabric workspace not configured**, and local activity charts are explicitly not
Fabric-hosted. No paid capacity is automatically provisioned.

### Azure Maps, crew contact and Azure AI Speech (optional)

Azure Maps is used for interactive street maps and driving-route geometry. To enable it locally:

```bash
az login
export AZURE_MAPS_CLIENT_ID="<Azure Maps account uniqueId, not the application client ID>"
npm run dev
```

Grant your signed-in developer **Azure Maps Data Reader** on that Maps account.
The server uses `DefaultAzureCredential` and the `https://atlas.microsoft.com/.default`
scope. No subscription key is sent to the browser. The Web SDK obtains renewable,
short-lived Entra tokens from `/api/maps/token`; road routes use the server-side
Azure Maps Route API (`2025-01-01`). Azure failures are shown explicitly, with a
retry action and labelled schematic fallback for map-loading failures.
Map overlays share the map's lifetime, so a failed map can be disposed without
removing layers from an already-disposed SDK instance or blanking the application.
If a deployed map returns HTTP 403, verify that the Container App identity has
**Azure Maps Data Reader** (`423170ca-a8f6-4b0f-8487-9e4eb8f49bfa`) on the Maps
account. **Storage Blob Data Reader** does not authorize Azure Maps requests.
Redeploy the corrected infrastructure to apply the Maps role assignment.
Routes are ordinary driving previews using synthetic vehicle origins, **not
validated emergency-driving routes or operational arrival estimates**. They do
not replace the scenario's independent synthetic ETA/ranking model.

To enable actual crew-contact handoff, configure unit IDs with Teams-enabled
test accounts (omit unconfigured vehicles):

```bash
export FLEET_CREW_CONTACTS='{"MED-214":"ambulance-demo@example.com","POL-500":"patrol-demo@example.com"}'
```

The sample addresses are placeholders: replace them with authorized test accounts.
**Call crew in Teams** and **Message crew in Teams** open Microsoft Teams for the
selected account. Sign-in, tenant policy and recipient availability determine
whether contact succeeds; the app never claims delivery or an established call.
Contacts are validated at startup and unknown unit IDs are rejected.
No radio/TETRA/VIRVE, CAD, AVL or live crew directory is integrated.

The Bicep deployment provisions a Gen2 Azure Maps account with key authentication
disabled and grants the Container App identity resource-scoped **Azure Maps Data
Reader** access. Configure `FLEET_CREW_CONTACTS` separately in the app environment.
By default the POC does not authenticate clients (`AUTH_REQUIRE` is opt-in, see
[Resilience, scale, and security hardening](#resilience-scale-and-security-hardening)),
so its token and configuration endpoints are for an access-restricted synthetic
demonstration only. Before exposing this feature operationally, enforce authenticated,
authorized access, protect the token endpoint, tune the rate limits, and add approved
fleet telemetry and a governed crew directory. Do not enter real emergency locations
or crew details in this demo.

The synthetic workflows run without Azure credentials. To use the live speech-to-text and text-to-speech panel locally, set:

```bash
export SPEECH_REGION=northeurope
export SPEECH_KEY="<your Azure AI Speech key>"
npm run dev
```

The browser receives only a short-lived Speech authorization token. The subscription key remains on the server. Key authentication must be enabled on the resource for this local-development option.

For a resource that disables keys, use Microsoft Entra authentication instead:

```bash
az login
export SPEECH_REGION=swedencentral
export SPEECH_ENDPOINT="https://<your-speech-custom-subdomain>.cognitiveservices.azure.com/"
npm run dev
```

Grant the signed-in developer **Cognitive Services Speech User** on that Speech resource. In Azure Container Apps the same flow uses the application's system-assigned managed identity, with its resource-scoped role configured by Bicep. `SPEECH_ENDPOINT` selects Microsoft Entra authentication even if a key is also present; authentication failures never silently fall back to a key.

The same settings make the workstation's calls audible ([docs/operator-voice.md](docs/operator-voice.md)). They call Azure AI Speech from the server only, using the MAI-Voice voices and MAI-Transcribe-2.5, so the Speech resource must be in a region that offers them (Sweden Central does at the time of writing); where it is not, the calls stay written, as before. Set `VOICE_ENABLED=false` to switch the spoken calls off while keeping the speech panel. Try one without the browser: `npm run voice:render -- en-road-accident realistic voice --out call.wav --recognise`.

### Conversation persistence

Scope requires an auditable record of agent outputs, recommendations, and human approvals. Sessions are therefore saved, not just held in process memory:

- **Local default:** embedded PostgreSQL (PGlite), stored in `data/sessions/`, which is excluded from Git. Node.js 20+ remains supported and no separate database service is needed.
- **External/shared database:** set `DATABASE_URL` to a PostgreSQL connection URL. This selects PostgreSQL instead of PGlite; connection or write failures are surfaced, never silently redirected to local storage.
- **Local path override:** set `SESSION_DATA_DIR` to a writable, durable directory. PGlite is single-process storage: do not share its directory between processes or replicas.
- **Azure:** the Bicep deployment provisions a shared Azure Database for PostgreSQL Flexible Server and supplies `DATABASE_URL` through a Container Apps secret. All replicas use the same database.

Saved state includes scenario transcripts and translations, facts, guidance/citations, locations, resources, incident drafts, approval/rejection decisions, manual notes, and audit events. Each mutation commits the current snapshot, a historical snapshot revision, and newly appended audit events in one transaction. Historical revisions preserve earlier recommendations and drafts even when the workspace shows newer ones. Existing audit events cannot be rewritten through the store, and concurrent updates are serialized per session.

In **Operations**, use **Saved synthetic calls** to reopen a call after refreshing or restarting the server. **Export saved call** downloads versioned JSON containing the current session, all historical revisions, and audit trails. The API also exposes:

- `GET /api/sessions?limit=50&offset=0` (maximum page size 100; summaries only);
- `GET /api/sessions/:id` for complete saved state; and
- `GET /api/sessions/:id/export` for JSON evidence export.

**Privacy and retention boundary:** persist synthetic content only. Continuous-call transcripts, actual translations, original statements, timing, facts, corrections, decisions, and record-review evidence are saved. The separate one-phrase Speech test remains a laboratory panel and does not append its text to a call. Recording is disabled by default; optional recording requires separate browser consent and `ENABLE_SYNTHETIC_RECORDING=true` on the server. Recorded synthetic audio is stored in PostgreSQL alongside its metadata, not in immutable evidence storage.

Critical-fact suggestions retain source text and present/absent/uncertain assertions. Only explicitly declared FI/SV/EN/PL source and translation languages are extracted; missing translation-language metadata is not guessed. Unsupported source/target languages or missing translation provenance require manual handling even when the other language is extractable; original and translated evidence are retained.

The Polish patterns are stem-based (for example “ból w klatce piersiowej”, “nie oddycha”, “zasłabł”) and treat a bare “może” as “maybe” only at the start of a clause, because “nie może oddychać” is “cannot breathe”. As in the other languages, a doubt such as “nie wiem, czy …” or “nie jestem pewien/pewna” makes a finding uncertain and pauses the assistant, and a request for a person, such as “proszę o rozmowę z człowiekiem” or “połączcie mnie z operatorem”, hands the call over.

Bounded negation/question rules and original-versus-translation conflicts require human review, not clinical confidence claims. Uncertain findings require corrected text and an explicit assertion; confirmation rejects a changed source. Earlier critical findings prevent a later lost-property request from silently entering non-urgent automation.

For demonstration-mode calls, pending transcript turns and unsaved operator-note drafts are retained in **plaintext browser localStorage**. In synthetic shadow mode, pending transcript turns are held only in page memory and are lost on reload; saved turns and reviews remain on the server. Storage/queue failures are visible; retries use stable transcript IDs and do not fabricate acknowledgements. Pending audio is also **memory-only**: a reload can lose it. Recording capture is bounded at 20 MiB / 1,000 chunks, and unsaved excess is explicitly reported. This is not encrypted offline handling, an operational recording system, or a centre-local continuity guarantee.

Sessions and browser drafts have no automatic expiry. `DELETE /api/sessions/:id` explicitly removes the server session, events, revisions, and attached recording chunks; it does not remotely erase browser storage. This is demo cleanup, not an approved retention/deletion policy.

The demo still has no enterprise authentication or per-user history isolation. Put approved authentication/access controls in front of it before exposing stored data, and do not use it with live emergency data. Application-level audit append checks, recording links, and database backups do not constitute WORM storage, non-repudiation, or statutory evidence retention. Production additionally requires an approved retention schedule, operational recording/object storage, lawful processing, least-privilege database identity, private networking, backup/restore exercises, and legal/security approval. Startup rejects a configured `POC_DATA_MODE` other than `synthetic-only`; this is a runtime boundary, not a conformity assessment or a deployment approval.

### Owner-supplied protocol catalog and latency configuration

Without an approved catalog, live calls show only explicitly labelled POC clarification, never invented clinical instructions. `APPROVED_PROTOCOLS_PATH` can point to an owner-supplied JSON array. Each entry requires `id`, `version`, `approvedBy`, ISO `approvedAt`, `matches: [{ factKey, values: [...] }]`, and `questions: [{ id, question, rationale, citation, mandatory }]`. Only exact **confirmed** fact matches select guidance. Missing matches and overlapping versions are explicit; conflicts suppress guidance and remain open gaps. Invalid catalogs fail startup.

Match conditions may specify `assertion: "present"` or `"absent"`; omitted assertions mean present. A confirmed absent finding cannot activate a positive-finding protocol.

Catalog metadata records the supplying owner's approval claim; it does not independently verify a signature, licensing rights, clinical validity, or regulatory approval. No approved clinical catalog is shipped.

`TRANSCRIPT_PROCESSING_BUDGET_MS` optionally sets a positive numeric server-processing budget. Exceeding it creates a measured warning/manual fallback. No approved SLA is invented when it is unset. The UI shows actual processing p50/p95 and sample counts; roundtrip measurements are also saved. These samples do not measure telephony capture, provider recognition/translation latency, every agent stage, or representative six-centre load.

## Validation

```bash
npm run typecheck
npm test
npm run build
npm start
```

`npm run verify` runs the first three. `npm test` runs more than 2,000 tests (unit, component and API tests, including the showcase labs and the safety, language and resilience suites). `npm run test:integration` runs the DocumentDB integration tests against an in-memory
MongoDB replica set (the first run downloads a MongoDB binary), `npm run ai:assurance` runs the AI evaluation and red team offline in about 35 seconds ([docs/ai-assurance.md](docs/ai-assurance.md)), and `npm run security` runs the security gates
([CI/CD](#cicd-and-shift-left-security)).

The server serves both the API and compiled web application. `HOST` defaults to
`127.0.0.1` and `PORT` to `3001`; the container explicitly binds `0.0.0.0` inside
its network namespace.

## Business review flow

This section and its subsections are the presenter's guide to the guided demo: the business walk-through, the live speech demonstration, the synthetic shadow evaluation and a rehearsal agenda.

The **Customer context and value hypothesis** panel presents the [supplied case-study assumptions](./scope.md): Finland's bilingual 112 setting, six centres, workload, staffing pressure, affected users and executive/government stakeholders. It maps each agent to proposed workload/service/safety value and explains the illustrative 18-FTE calculation. The 15%/30%/60% headline figures are explicitly unvalidated targets, not measured results; human dispatch approval is a requirement, not an observed percentage.

1. Open **Business demo**.
2. Select **Run the story**.
3. Watch the functional Finnish chest-pain scenario progress.
4. Review the transcript, structured facts, protocol evidence, verified location, and response proposal.
5. Explicitly approve the simulated unit as the human operator.
6. Review/edit the incident record, acknowledge every remaining uncertainty with a note, and separately approve it. Dispatch approval never approves the record.
7. Open **Evaluation** to review the evidence ledger: replayed policy checks, the extraction benchmark, modelled expectations, published anchors and the questions only a pilot can answer.
8. Open **Executive** for the evidence-based value view and the activity gathered from this instance.
9. Open **Assurance** to review policy controls and the POC boundary.
10. Use **Operations** to replay adversarial and degraded-mode scenarios.

### Northstar City: the five agents at work

The Business demo opens on **Northstar City**: a small isometric city in which each of the five agents of the [scope](./scope.md) is a building and the operator has the pavilion at the centre. It animates the call as it happens, and draws only what the call's session recorded: every token that moves is a transcript line, a fact, a protocol question, a ranked unit, a record draft, an audit event or an approval that the real session gained since the last snapshot (`src/shared/ministry/city/`: `observe.ts` reads the state, `beats.ts` turns what is new into moves). Nothing is invented for the picture.

- **Autonomy is drawn as storeys.** Each building is as tall as the scope lets its agent act: Call Assist L1, Triage Guidance about L1–L2 (the second storey is dashed), Non-Urgent Contact L3, Dispatch Proposal L1, Incident Record L2. L1 recommends, L2 prepares for a person to accept, L3 acts inside limits (the vocabulary of `ministry/trust/autonomy.ts`). The ceilings are the case-study scope, not a measurement; what each agent did on the call is counted from the session and tagged MEASURED.
- **Three leashes hold them.** The barrier at the dispatch depot lifts only after a recorded human approval; the stamp on the operator's tray makes a record count only after a person accepts it; the fence round the non-urgent yard lets that agent act alone only inside its approved script, and it stops at the first sign of danger.
- **Three calls** to choose from: *Chest pain* (an emergency: a person approves the dispatch, then accepts the record), *Non-urgent contact* (the one agent allowed to act alone finishes a contained contact) and *Hidden emergency* (a routine request that reveals one: the agent stops and the operator takes over). After a decision the page returns to the city, where the unit leaves.
- **The proof drawer** under the city has four tabs. *Authority* sets each ceiling beside what the agent did on this call. *Ledger* lists the raw audit events and asks the server to verify the hash chain. *Test the gate* puts real requests to the approve route that the server must refuse (an agent's name as the role, a role without dispatch authority, an approval with nothing proposed), each followed by a fresh read of the session to show nothing changed; it says plainly that nobody signs in to this proof of concept and shows the refusal that needs sign-in as a recording. *If asked* answers the awkward questions, with the measured false-containment figure of the non-urgent agent and its limits.
- **When the live call cannot be had** (the API is down, or its database is stopped for the night), the demo says so and offers **Play the recorded run**: the same city fed by `src/client/showcase/city/recordings.json`, a recording of the real API made in-process by `npm run city:record` (the real routes and policy code on an in-memory store; the one refusal that needs sign-in switched on is recorded with authentication on). A test records again and compares, so the file cannot drift from the engine; run `npm run city:record` and review the diff when it does. The same recording is the Ministry showcase lab **The five agents at work**, which needs no server.
- **Language and motion.** Plates, tables and captions follow the interface language (Finnish, Swedish, English, Polish); the long answers in *If asked* stay English, as the long prose of the other labs does. With reduced motion nothing travels; the captions still say what would have moved.

### Live speech demonstration

For the integrated workflow:

1. In **Operations**, select a synthetic resource scenario, then open **Continuous live speech**.
2. Confirm synthetic-only content. Select FI/SV/EN/PL source and operator working language (Polish is recognised as `pl-PL`). Speaker attribution is an explicit **Caller/Operator** selector, not automatic diarization.
3. Select **Start continuous microphone**, allow the microphone, and speak synthetic statements. Interim text is provisional; final original/translated turns enter the same saved session and source-linked draft. Missing provider confidence becomes zero/manual verification, never a fabricated score.
4. Confirm critical facts and explicitly verify a location. Only Mannerheimintie 20 and Aurakatu 12 are in the synthetic location registry; other addresses remain unresolved, without invented coordinates.
5. Once POC evidence gaps are resolved and a suitable synthetic resource is available, a simulated operator, dispatcher or supervisor can approve or reject a proposal **before ending capture**. Open-call decision requests include the latest observed audit-event ID; if evidence changes before the server decides, the request is rejected. Select **Refresh latest call evidence**, review the changes and decide again. No real unit is alerted. New speech, fact/location changes, manual notes or record edits after approval open an explicit response-review gap; review the latest evidence in **Audit trail**. A stale acknowledgement is rejected; an identical retry of a saved review is safe. The original decision is retained, not automatically changed.
6. If network submission fails, inspect pending evidence, retain operator notes, and explicitly retry. Operator-note drafts can be prepared locally, but saving them as audited manual evidence requires explicitly enabling **Manual mode**. Do not reload with pending audio. Recognition offsets on reopened segments are concatenated from the last saved segment end, not wall-clock call timing.
7. Select **End live call**. Pending evidence must save before normal closure. Inspect **Audit trail** for gaps, actual timing samples, and optional recording playback. An incomplete recording is explicitly marked as a manual gap. Capture closure is a POC state transition and does not control actual telephony.
8. If no response was approved and gaps remain, resolve them and use **Reassess resolved gaps** with a review reason. This is a human continuation decision, not a claim that a failed provider recovered. Review eligible resources, then independently correct and approve the final record. An open live record cannot be finally approved.

### Synthetic shadow evaluation

Select **Synthetic shadow evaluation** as the capture mode before starting a new
continuous synthetic call. This immutable mode retains speech, extracted facts,
and an evaluation-only draft, while suppressing caller automation, protocol
guidance, location verification, resource proposals, simulated dispatch, and
record decisions. The server rejects those decision/edit endpoints in shadow
mode. Outputs remain visible in this POC workspace; this is **not** a blinded
operational shadow deployment or an ERICA interface.

After ending capture, open **Audit trail → Synthetic shadow review**. Against an
independently prepared **synthetic** reference, record the reference ID and
language, output area, finding, outcome and explanation. A recognized turn is
optional so a completely missed turn can be marked omitted. Corrections explicitly
supersede the latest review, preserving the earlier assessment and audit history.
Stable review IDs make an identical retry idempotent.

The displayed counts cover only selected reviewed findings, grouped by the
reviewer-supplied language. They do **not** establish completeness, recall,
accuracy, fairness, reviewer identity, agreement, or operational readiness.
An authorized evaluation program must define and independently verify the
reference set, denominators, representativeness, thresholds and reviewer process.
Unsaved shadow transcript turns disappear on page reload; server-saved synthetic
sessions/reviews still persist and have no automatic expiry.

Non-urgent demo automation accepts only exact bounded lost-property phrases, for example **“I need lost property information.”** or **“Lost property information, please.”** (in Polish **„Potrzebuję informacji o rzeczach znalezionych.”**) Script version 1.3 requires the original and any explicitly declared translation to independently match their language's bounded phrases. Earlier unclassified call content prevents entry, even when no critical fact was extracted. A defined acknowledgement such as **“Thank you.”** (**„Dziękuję.”**) completes the script only when its source and translation agree; other content, uncertainty, human intervention, or emergency indicators escalate. Missing acknowledgement remains an open gap. Escalation/provider failure removes the automatic non-urgent classification and restores incident/location review requirements. The script is a synthetic demo, not an approved municipal disposition.

The standalone laboratory panel remains available separately:

1. Open **Operations** or **Business demo** and start a scenario.
2. In **Azure AI Speech demo**, choose Finnish, Swedish, English or Polish.
3. Select **Start microphone transcription**, allow browser microphone access, and speak one phrase.
4. Verify that the Azure transcript appears in the panel.
5. Enter an operator prompt and select **Play synthesized speech**.
6. Verify that the selected Azure neural voice plays through the browser.

Both Speech surfaces call Azure AI Speech. Only the continuous-call surface saves its final turns into the workflow; neither connects to operational telephony or real dispatch.

### Approximately 15-minute rehearsal

| Minutes | Runnable segment |
|---|---|
| 0-2 | Customer problem, bilingual 112 context, six centres, workload and explicit synthetic-only boundary |
| 2-5 | Guided emergency scenario: evidence, location, capability exclusions and human dispatch decision |
| 5-8 | Continuous FI/SV/EN/PL Speech call: provisional/final text, actual translation, source-linked draft and manual confirmation |
| 8-10 | Bounded lost-property script, hidden-emergency escalation and failed-provider/manual recovery |
| 10-12 | Correct the record, review uncertainty, separately accept it, inspect history/export and optional synthetic recording |
| 12-14 | Evaluation/Executive/Assurance: unvalidated value targets, capacity assumptions, hosting, legal/security and resilience blockers |
| 14-15 | Summarize what is demonstrated versus unapproved; capture sponsor questions and acceptance decisions |

Before presenting, verify Speech authentication and microphone permissions, keep only synthetic test phrases, decide explicitly whether recording is enabled, and rehearse the manual fallback with recording disabled. If Speech is unavailable, demonstrate the saved deterministic scenario and disclose the provider failure rather than calling replayed text live recognition.

This is a proposed agenda, not a completed timed sponsor rehearsal. The audience, February Tech Connect date/context, and meaning of the 60-minute working window require sponsor confirmation; the 60 minutes is not silently treated as a presentation duration.

To review transcription fallback:

1. Open **Operations**.
2. Select **Noisy audio**, **Unsupported language**, or **AI service timeout**.
3. Start the simulation.
4. Choose an approved recovery action.
5. Add a confirmed operator note.
6. Open **Audit trail** to verify the recovery action and manual evidence.

## Role simulation

Open **Roles** or use the **Simulated role** selector in the header. The POC includes:

- emergency caller;
- 112 call taker;
- dispatch coordinator;
- shift supervisor;
- quality and training evaluator;
- hospital receiving lead;
- agency or hospital executive;
- emergency protocol owner;
- privacy, security, and AI governance reviewer;
- platform administrator;
- language and accessibility specialist; and
- employee representative.

The selected role changes the default dashboard and available actions. Only the call taker, dispatcher, and supervisor role values can approve a simulated dispatch, and the server checks that value. Roles are supplied by the client and are **not authenticated identities** unless `AUTH_REQUIRE` is on, which binds the claimed role to the identity in a verified token.

The actor lab also documents and exposes all seven automated actors: Call Assist, Triage Guidance, Location Verification, Dispatch Proposal, Incident Record, Non-Urgent Contact, and Safety Policy.

## Container

```bash
docker build -t northstar-112-poc:0.1.0 .
docker run --rm -p 127.0.0.1:3001:3001 northstar-112-poc:0.1.0
```

That command uses disposable container-local storage. To retain synthetic sessions across container replacement, use a named volume:

```bash
docker run --rm -p 127.0.0.1:3001:3001 \
  --mount source=northstar-112-data,target=/app/data \
  northstar-112-poc:0.1.0
```

Use `DATABASE_URL` instead for multiple containers/replicas; never mount a shared PGlite directory across them.

Verify:

```bash
curl http://127.0.0.1:3001/api/health
```

### Alternate microservices topology (synthetic only)

Use Docker Compose v2.24+ from this branch. Choose a URL-safe database password and keep it for the lifetime
of the local volume (for example, save it as `NORTHSTAR_DB_PASSWORD` in your ignored `.env`):

```bash
export NORTHSTAR_DB_PASSWORD="$(openssl rand -hex 24)"
docker compose -f compose.microservices.yml up --build --wait
curl http://127.0.0.1:3001/api/health
```

Open `http://127.0.0.1:3001` (or set `NORTHSTAR_PORT` to another local port). Only the gateway is published,
on loopback; it serves the same SPA, proxies streaming API traffic and enforces the common API rate limit.
Command, query and provider containers enforce route ownership and reuse the existing API validation and
role checks. Use the ignored `.northstar-distributed.env` for backend settings such as `AUTH_*`, Speech,
Maps and Foundry configuration. Rate-limit settings belong in the shell or Compose `.env`.
If your network requires an approved npm mirror, set `NPM_REGISTRY` to its URL before building.

| Process | Responsibility |
| --- | --- |
| Gateway | Same-origin SPA, API routing and dependency-free liveness. |
| Commands | Saved-call mutations, recording writes, human approval, database controls, and the stateful incident and resilience demos. |
| Queries | Saved-call reads, exports, recording playback, scenarios, analytics and evaluation. SQL read models see committed writes without projection lag. |
| Providers | Azure Speech, voice and Maps routes, route previews and Foundry review. |
| Transcript worker | Drains a bounded PostgreSQL command queue in enqueue order per session. The session snapshot, revision, audit events and queue result commit together. |

Transcript submissions normally return the updated session as before. During worker downtime, a committed
submission returns retryable `503` if it does not finish in time; retry with the **same transcript event ID**.
A full queue rejects new work explicitly. Human approval remains synchronous and shadow mode still cannot
dispatch. The gateway's liveness probe does not depend on any other service; the deep health route reports
database health and command-process diagnostics, not a topology-wide health rollup.

This topology deliberately shares PostgreSQL to keep atomic writes and immediate reads. It uses command/query
separation and durable messaging, **not** event sourcing: session snapshots remain authoritative and the audit
trail is not used to rebuild them. A PostgreSQL outage does not accept new transcript commands. The monolith's
experimental offline outbox is not enabled in this topology; multi-hub reconciliation, Azure Local placement,
and live ERICA or telephony integration are not implemented here. The existing Azure deployment and default
monolith entry point are unchanged.

Run `npm run test:microservices` for an isolated Compose smoke test. It exercises the gateway, authorization,
binary recording, PostgreSQL rollback and transcript replay, audit integrity and service outages. It uses a
temporary database and removes its own containers and volume. Stop your demo with
`docker compose -f compose.microservices.yml down` (omit `--volumes` to retain your data).

## Azure deployment

The supplied infrastructure deploys the application to Azure Container Apps with:

- HTTPS-only application ingress, internal to the Container Apps environment by default;
- system-assigned managed identity;
- liveness and readiness probes on `GET /api/health/live` (no dependency checks, see [When the database is stopped](#when-the-database-is-stopped));
- Log Analytics;
- Azure Container Registry with a user-assigned managed identity authorized for image pulls before Container App provisioning;
- an Azure AI Speech S0 account for speech recognition and neural speech synthesis (and, for the workstation's spoken calls, MAI-Voice and MAI-Transcribe);
- a PostgreSQL 16 Flexible Server (Burstable B1ms, 32 GiB, seven-day backups) for shared conversation persistence;
- a TLS-verified database connection URL stored as a Container Apps secret;
- managed-identity Speech authentication with a resource-scoped **Cognitive Services Speech User** role and key authentication disabled;
- an Azure Maps account (Gen2) with key authentication disabled and a resource-scoped **Azure Maps Data Reader** role for the application;
- 0.5 vCPU and 1 GiB per replica, with configurable warm replicas (`minReplicas`, default 1) that scale to three on HTTP concurrency; and
- synthetic-only runtime configuration.

### Deploy with Azure Developer CLI

Use `azd` to stand up a first, personal environment. Once the [pipeline](#cicd-and-shift-left-security) owns an environment, release through it instead: `azd deploy` builds whatever is in your working tree without the gates.

Requirements:

- Azure Developer CLI (`azd`)
- an Azure subscription where you can create a resource group, role assignments, Container Apps, Container Registry, Log Analytics, and Azure AI Speech

Sign in and deploy the infrastructure and application:

```bash
azd auth login
azd env new northstar-demo
azd env set AZURE_AI_SERVICES_LOCATION "swedencentral"
azd env set PUBLIC_DEMO_INGRESS "false"
azd env set DATABASE_ADMIN_PASSWORD "<unique-strong-password-at-least-16-characters>"
azd up
```

`azd up` prompts for the subscription and primary application region. `AZURE_AI_SERVICES_LOCATION` independently selects the Azure AI Speech region; if unset or empty, Speech uses the primary application region. The application's `SPEECH_REGION` is configured automatically to match the Speech account. The deployment then:

1. creates the resource group and all resources from `infra/main.bicep`;
2. uploads the source and builds the application in Azure Container Registry with the root `Dockerfile`;
3. pushes the image to the provisioned Azure Container Registry;
4. deploys the image to the `web` Container App; and
5. prints the application endpoint, which is not directly reachable from outside
   the Container Apps environment with the default internal app ingress.

For a non-interactive environment, configure the environment first:

```bash
azd env new northstar-demo
azd env set AZURE_SUBSCRIPTION_ID "<subscription-id>"
azd env set AZURE_LOCATION "northeurope"
azd env set AZURE_AI_SERVICES_LOCATION "swedencentral"
azd env set PUBLIC_DEMO_INGRESS "false"
azd env set DATABASE_ADMIN_PASSWORD "<unique-strong-password-at-least-16-characters>"
azd up --no-prompt
```

In this example, Container Apps, Container Registry, and Log Analytics deploy to North Europe, while Azure AI Speech deploys to Sweden Central. Choose a Speech-supported region that meets your latency, availability, and data-residency requirements.

Useful follow-up commands:

```bash
azd show
azd deploy web
azd monitor --overview
azd down
```

The Bicep template uses a public Microsoft bootstrap image only while the Container App is first provisioned, with ingress and health probes on port `80` at `/`. The `web` service uses the `main` deployment module so `azd deploy` reapplies the template with `SERVICE_WEB_IMAGE_NAME`, switching the image, ingress, and `/api/health/live` probes together to port `3001`. Subsequent provisioning reuses that image. The application's system-assigned identity remains enabled; registry pulls use a separate user-assigned identity with registry-scoped `AcrPull` permission.

If an earlier deployment failed while provisioning the Container App, rerun `azd up` in the same environment after applying these changes. Existing infrastructure is reused; deleting the resource group is not required.

The optional `PUBLIC_DEMO_INGRESS` value is `false` or empty by default. To
make the unauthenticated synthetic demo reachable through the environment's
public ingress, explicitly set `azd env set PUBLIC_DEMO_INGRESS "true"` and
redeploy. Do this only for an access-controlled synthetic demonstration; anyone
who can reach the app can call its APIs and obtain the available provider tokens.
Changing this setting on an existing deployment changes endpoint reachability.
Internal app ingress is directly reachable only by other apps in the same
Container Apps environment; environment-level HTTP routes can expose an internal
app if separately configured. The template creates no such route. See
[Azure Container Apps ingress](https://learn.microsoft.com/azure/container-apps/ingress-overview).
Internal app ingress alone is not an authenticated private-network architecture,
and the supplied Speech, registry and database resources retain public network
settings. Approved identity, private networking, data controls and resilience are
still required before any operational use.

If Speech reports a token HTTP 401/403, check the authentication mode before changing the language: token acquisition is language-independent. A resource with `disableLocalAuth: true` rejects the key-based token endpoint. Deploy the managed-identity configuration, verify `SPEECH_ENDPOINT` points to the resource's custom subdomain, and allow time for the Speech role assignment to propagate. Do not enable keys merely to bypass an organizational policy. The public demo token endpoint must be protected by enterprise authentication before use outside a controlled synthetic demonstration.

The database adds ongoing Azure cost. Provisioning requires PostgreSQL Flexible Server quota in the selected region. Supply a real unique password securely (for example through your secret manager/CI), not the placeholder above; do not commit it. The synthetic POC uses the database administrator for schema initialization and permits Azure-service database ingress, with certificate-verified TLS. This is not a production least-privilege/private-network design. The configured seven-day database backup window is not a legal record-retention decision.

The example Bicep parameter file deliberately leaves `databaseAdminPassword` empty and will not deploy unchanged. Supply that secure parameter through your deployment tooling; the `azd` parameter file resolves it from `DATABASE_ADMIN_PASSWORD`.

#### Database password validation during service deployment

If `deploy-web` fails with `databaseAdminPassword.minLength`, check `DATABASE_ADMIN_PASSWORD` in the active `azd` environment. Both provisioning and service deployment resolve this variable because `azd deploy web` reapplies the infrastructure template. A password supplied through another mechanism during initial provisioning does not replace this environment variable.

Select the intended environment and configure its **existing** database administrator password (at least 16 characters) through your approved secret-handling workflow, then rerun `azd deploy web`. Do not print the password, commit the local `.azure` directory, weaken the template constraint, or generate a replacement for an already-provisioned database merely to bypass validation. Changing an existing database credential requires a coordinated rotation of the database password and application connection secret.

### When the database is stopped

The PostgreSQL server in the demonstration subscription is **stopped every night at about 23:05 UTC (01:05 Finnish time)** by the tenant's `MCAPSGovernance-AutomationApp`; its morning attempt at about 08:37 UTC to write `require_secure_transport` and `ssl_min_protocol_version` fails with `ServerIsBusy` while the server is stopped. Azure also restarts a server that has been stopped for seven days, so it runs again briefly before the next stop. Nothing in this repository controls that automation. The Activity Log on the server shows each stop with that caller.

The application is built to survive it:

- the container probes call `GET /api/health/live`, which checks nothing but the process, so a stopped database neither restarts the replica nor removes it from rotation;
- if the database is unreachable at start-up the server still starts, serves the web client, the Ministry showcase, the scenario library, the evaluation and executive reports and the pull-the-plug lab, and keeps connecting in the background (2 s, doubling to 30 s);
- anything that saves or reads a call (`/api/sessions/**`, `/api/analytics`) answers `503` with `Retry-After` and a message that nothing was saved; no call is accepted without durable storage and nothing falls back to embedded storage;
- `GET /api/health` is the deep check: `200` with `database.status: "ok"`, or `503` with `status: "degraded"` and `database.status: "unavailable"`;
- when the database returns the server reconnects without a restart. A wrong password or missing database is not an outage, so start-up still fails fast.

**From the application.** While the database is stopped the application says so and starts it when asked: a banner on the launcher and the guided demo, and a **Start database** button beside *Storage* in the workstation's status bar. The button calls `POST /api/database/start`; the server asks Azure Resource Manager, with the application's own managed identity, to start the server that `DATABASE_SERVER_ID` names (`infra/main.bicep` sets it), and the page shows how it goes (about three minutes, then the application reconnects by itself and the notice clears). `GET /api/database` reports `database.status` and, while the database is unreachable, what Azure says the server is doing.

It needs a one-time grant that the pipeline cannot give: the pipeline's identity may only assign the roles `infra/main.bicep` names and cannot create roles, and the application should not hold more than it needs. Someone with Owner (or User Access Administrator) on the resource group runs `scripts/ci/grant-database-start.sh` once the version with the button is deployed (`--dry-run` first shows what it does). It reads `DATABASE_SERVER_ID` from the running application, so the role can only land on the server the application will try to start. It creates the custom role **Northstar 112 Database Starter**, with the two permissions `flexibleServers/read` and `flexibleServers/start/action` and nothing else, and assigns it to the application's identity on the database server only. Until it has run the notice says that the application is not allowed to start the database and points to the workflow below; run the script again if the application's identity is ever re-created. The application can only start the server, never stop, restart, change or delete it; the server is never chosen by a request; a start is sent only to a server that is stopped and, by each running replica, at most once a minute; the route accepts six requests a minute from each visitor and only as JSON. On the public demonstration ingress anyone who can open the application can press the button, which can only keep the server running until the next nightly stop; with `AUTH_REQUIRE=true` it needs the `administrator` role.

The **Start database** workflow does the same from GitHub and needs no grant. To bring saved-call features back after the nightly stop, run it. It signs in with OpenID Connect, starts the server and waits until `GET /api/health` reports the database as ok, which takes about three minutes from a stopped server (the first real run: 2 min 36 s, 125 s of it the server starting) and under a minute if the server is already running:

```bash
gh workflow run start-database.yml
gh run watch --exit-status              # pick the run
```

Or by hand, with an Azure session of your own:

```bash
az postgres flexible-server start -g rg-northstart-v1 --name northstar112-db-f5gwrzjnjo6hy   # about 2 minutes
curl https://<app-fqdn>/api/health      # status "ok" once the server has reconnected (within about 30 s)
```

Starting the server only lasts until the next 23:05 UTC. A lasting change has to come from the governance owner, for example an exemption for this synthetic demonstration, or a compliant design (Microsoft Entra-only authentication, which the tenant's audit policy asks for and this POC does not use). A scheduled morning start would respect the nightly stop but adds an automation that this repository does not provide; the workflow above starts it when someone asks.

## CI/CD and shift-left security

GitHub Actions gates every pull request and every push to `main`, and deploys `main` to Azure Container Apps. See
[docs/cicd.md](./docs/cicd.md) for the design, the one-time Azure setup and the operating notes.

| Workflow | What it does |
|---|---|
| **CI** | Types, unit tests and build on Node 22 and 24, the DocumentDB integration tests, Bicep lint. |
| **Security** | gitleaks over the full history, Semgrep, `npm audit` and Trivy, hadolint, PSRule for Azure over the Bicep, actionlint and zizmor over the pipelines, and an image build that must boot, pass the smoke test and scan clean. Also runs weekly. |
| **Deploy** | After the gates: verifies the image, runs the AI evaluation and red team against it, provisions the infrastructure when `infra/` changed, pushes the scanned image, releases it as a new revision, smoke-tests it and rolls back if it is unhealthy. Signs in to Azure with OpenID Connect; no secret is stored. |
| **AI assurance** | Optional step of every release (`gate` by default, `report` or `off` with a recorded reason): synthetic attacks on the guard, the agent pipeline, the API (as the release image) and the LLM extractor's defences, a replay of the 1,020 scenarios, every score held to a committed baseline, and, when a model is configured, the same attacks on a real one. Also runs on pull requests that touch the AI code and weekly. See [docs/ai-assurance.md](./docs/ai-assurance.md). |
| **Infrastructure** | On demand: show the plan, or apply without releasing an image. |
| **Start database** | On demand: start the PostgreSQL server after the nightly stop and wait until the application reports the database as ok (`gh workflow run start-database.yml`). |

Run the same gates locally before pushing:

```bash
npm run hooks:install   # pre-commit: gitleaks on staged changes, shellcheck, actionlint, hadolint
npm run security        # secrets, dependencies, SAST, infrastructure, pipelines (tools: docs/cicd.md)
npm run verify:image    # build the image, boot it, smoke-test it and scan it (needs Docker)
npm run ai:assurance    # the AI evaluation and red team, offline, about 35 seconds (docs/ai-assurance.md)
```

Once the pipeline owns the environment, deploy through it rather than `azd deploy`: azd builds whatever is in your working tree
without the gates, and `azd provision` re-applies the template with the image name it remembers, which rolls the app back to it.

## Resilience, scale, and security hardening

These capabilities are implemented and tested but disabled by default so the
existing synthetic-POC behavior is unchanged unless explicitly configured.
See [docs/resilience-scale-roadmap.md](docs/resilience-scale-roadmap.md) for
what each does and does not cover.

| Variable | Purpose |
|---|---|
| `AUTH_REQUIRE=true` | Requires a bearer token on every `/api` request and enforces that the request's `role` field matches the authenticated identity's granted roles. |
| `AUTH_OIDC_ISSUER`, `AUTH_OIDC_AUDIENCE`, `AUTH_OIDC_JWKS_URI`, `AUTH_OIDC_ROLES_CLAIM` | Verifies tokens against a real OIDC/Entra ID issuer and JWKS; `AUTH_OIDC_ROLES_CLAIM` defaults to `roles`. |
| `AUTH_DEV_TOKENS=true`, `AUTH_DEV_HMAC_SECRET` | Local/dev/test-only HMAC-signed tokens issued via `POST /api/auth/dev-token`; cannot be combined with `AUTH_OIDC_ISSUER`. |
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX` | API rate limiting (default: 600 requests per 60s per client); `/api/health` and `/api/health/live` are exempt. |
| `REDIS_URL` | Enables the shared Redis cache backend instead of the in-memory default. |
| `ANALYTICS_CACHE_TTL_MS` | Caches `GET /api/analytics` for this many milliseconds to reduce database load under high dashboard-refresh concurrency. Default `0` disables caching (real-time, matching prior behavior). |
| `LIVE_TURN_QUEUE_CONCURRENCY`, `LIVE_TURN_QUEUE_MAX_LENGTH` | Bounds concurrent/queued live-transcript-turn processing; excess requests receive `503` instead of unbounded queuing. |
| `DATABASE_POOL_MAX`, `DATABASE_POOL_MIN`, `DATABASE_POOL_IDLE_TIMEOUT_MS` | PostgreSQL connection pool tuning. |
| `DATABASE_SERVER_ID` | The resource ID of the PostgreSQL flexible server that the **Start database** button may start (`infra/main.bicep` sets it). Unset, the application has no button and `POST /api/database/start` answers 501. A value that is not exactly one such resource ID stops the server from starting. Starting needs the role that `scripts/ci/grant-database-start.sh` gives the application. |
| `DOCUMENTDB_POOL_MAX`, `DOCUMENTDB_POOL_MIN` | DocumentDB/MongoDB connection pool tuning. |
| `OFFLINE_OUTBOX_DIR`, `OFFLINE_OUTBOX_RECONCILE_INTERVAL_MS` | Buffers session `create`/`delete` operations to a local durable file when the configured store is unreachable (Azure Local degraded mode), replaying them once reconnected. `update()` is never buffered; it fails fast to manual fallback. |

`GET /api/sessions/:id/audit/verify` recomputes the session's audit hash
chain and reports whether it still matches the stored head — a tamper
check, not legal non-repudiation evidence. `GET /api/health` additionally
reports each wrapped dependency's circuit-breaker state, the live-turn
queue's current depth and whether the database is reachable (`503` and
`status: "degraded"` when it is not); `GET /api/health/live` is the
dependency-free probe endpoint. `POST /api/incidents` and related endpoints track
operational incidents (security/privacy/AI-safety/availability) with
Cybersecurity Act 124/2025 (NIS2)-style 24-hour/72-hour/1-month milestone
timers; this register is in-memory only and does not survive a restart.

## Production gaps

Before a controlled live pilot, replace simulated adapters with approved services and complete:

- operational telephony integration;
- approved speech and translation evaluation;
- an owner-approved protocol corpus and independently verified approval evidence;
- production geospatial and dispatch-system adapters;
- enterprise identity provisioning (MFA, session revocation), private networking, full secrets automation, and durable evidence retention — basic auth/RBAC and an audit hash chain are implemented (see above), and a Key Vault reference resolver exists and is tested but is not yet called at start-up ([security review A-5](docs/security-review.md)); none of them is enterprise identity or WORM storage;
- DPIA, threat model, national-security review, and operational accreditation;
- multi-region active-active high availability and a tested unplanned-failure drill — single-zone autoscaling, a PodDisruptionBudget, and a centre-local create/delete offline outbox are implemented, but regional failover is not;
- operator training and union/employee consultation;
- statistically adequate multilingual evaluation; and
- EU AI Act high-risk conformity planning.

## Documentation map

| Document | What it holds |
|---|---|
| [scope.md](scope.md) | The case study: problem, in and out of scope, governance, and the finish-line measures |
| [poc-scope.md](poc-scope.md) | The proof of concept's objectives, value hypotheses, user journeys and functional scope |
| [PPT/112.md](PPT/112.md) | The solution concept: operational and AI planes, Azure Local hubs, session continuity, failure behaviour, phased delivery and the decisions still required |
| [docs/implementation-evidence.md](docs/implementation-evidence.md) | The Finnish 112 alignment report, the implemented actors, the scored suite, requirement traceability and evidence limitations |
| [docs/operator-workstation.md](docs/operator-workstation.md) | The workstation: why it was redesigned, the three prototypes, the design as built, its safety model, keys, responsive behaviour and how it was checked |
| [docs/operator-voice.md](docs/operator-voice.md) | The spoken calls: the voices and models by language, how a call with a bad line and a noisy street is built, the audio controls, what was measured, the limits and how to tune it |
| [docs/assurance-register.md](docs/assurance-register.md) | Safety controls with their test evidence, privacy, the threat model and the acceptance blockers |
| [docs/regulatory-requirements.md](docs/regulatory-requirements.md) | Regulatory findings (EU AI Act, GDPR, Finnish emergency-response and health-data law, NIS2, accessibility, procurement) turned into solution requirements |
| [docs/resilience-scale-roadmap.md](docs/resilience-scale-roadmap.md) | Why resilience and scale matter for Finland's 112, the prioritised backlog and what has been implemented |
| [docs/ai-assurance.md](docs/ai-assurance.md) | The AI evaluation and red team that run on every release, what the first run found and the limits |
| [docs/rogue-call-flood.md](docs/rogue-call-flood.md) | The rogue flood: the threat model for a huge number of fake calls that cannot be located, the plan and backlog, the evidence tiers (modelled, replayed, recorded live), the results and how the work was assessed |
| [docs/cicd.md](docs/cicd.md) | The pipelines, security gates, one-time Azure setup, operating notes and infrastructure risk register |
| [docs/security-review.md](docs/security-review.md) | The November 2026 security review and its open findings |
| [docs/fabric-plan.md](docs/fabric-plan.md) | The Fabric and Power BI plan and deployment guide |
| [docs/ui-realism-assessment.md](docs/ui-realism-assessment.md), [docs/ui-themes.md](docs/ui-themes.md) | How the UI compares with public control-room and clinical systems, and the four looks |
| [deploy/azure-local/README.md](deploy/azure-local/README.md) | The Azure Local alternative: VM and AKS assets, DocumentDB and Foundry Local |
| [Northstar-112-Production-Readiness.pptx](Northstar-112-Production-Readiness.pptx) | The November 2026 architecture review: what to keep, reconsider and prove before production |
