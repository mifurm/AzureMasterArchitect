# Northstar 112 AI Operations POC

An Azure-ready, fully interactive proof of concept for safe AI assistance in a simulated Finnish 112 emergency call-taker workflow.

> **POC boundary:** Use synthetic content only. Scenario providers are deterministic; optional continuous recognition, translation, and voice playback call Azure AI Speech. Runtime extraction and automation are bounded demo rules, not validated clinical AI. The application is not certified for operational emergency use and has no live dispatch integration.

## Two ways in

The start screen (`/`) offers two options. Both run on the same API and the same synthetic data.

| | **112 operator workstation** (`/?mode=operator`) | **Guided demo** (`/?mode=demo`) |
|---|---|---|
| For | A call-taker working a simulated shift | A presenter or stakeholder |
| What you see | A control-room application: a work queue with waiting times, one call at a time with its identity always in view, facts to confirm with one key, the proposed response and a two-step alert, the incident record, and Incidents, Units and Shift pages | The Ministry showcase, the business walk-through, evaluation, executive and assurance views, role simulation and the speech demonstration |
| Keys | `1` and `2` on the start screen | `←` `→`, `N`, `Esc` in the showcase |

In the workstation, press `A` to answer the next call, `F` to jump to the facts that need a decision, `Enter` to confirm one, `Shift+Enter` to arm the alert and `?` for every key. Telephony and ERICA are shown as *Simulated*: nothing is sent to a real unit. The user menu opens the guided demo and the start screen, and holds the training controls (speed, arrivals, adding a contact). Design, safety model, keyboard map, responsive behaviour and how it was reviewed: [docs/operator-workstation.md](docs/operator-workstation.md).

## What is implemented

- a **112 operator workstation** that drives the real API: a seeded work queue with overflow, call answering, translation-first transcript, facts pinned for confirmation, location verification, a two-step human alert, record review and an audit trail, with Finnish, Swedish, English and Polish text, four calls in Polish in the shift, and four themes (see [Two ways in](#two-ways-in))
- [Alternative Azure Local VM/AKS synthetic deployment](deploy/azure-local/README.md), using a DocumentDB-compatible or PostgreSQL store and optional review-only Foundry Local inference; target-environment verification remains required
- opt-in application authentication (OIDC/Entra ID or development HMAC tokens) with server-enforced role-binding, a resilience layer (circuit breaker/timeout/retry) wrapping Azure Speech/Maps/Local Foundry calls, a tamper-evident audit hash chain, operational-incident classification with NIS2-style 24h/72h/1-month timers, API hardening (security headers, rate limiting), configurable database connection pooling, a centre-local offline store-and-forward outbox, and a bounded backpressure queue for live-call ingestion — see [docs/resilience-scale-roadmap.md](docs/resilience-scale-roadmap.md) for the full capability record, file references, and remaining gaps
- 1,018 reproducible Finnish, Swedish, English, Polish, Russian, Arabic, Sámi, and unsupported-language examples; the original 14 remain the scored evaluation suite, 1,000 multi-issue cases across six languages are exploratory fixtures with unvalidated translations, and four hand-written Polish calls (chest pain, an ambiguous place, a corrected flat number, an emergency hidden in a pharmacy request) mirror calls the shift already plays
- streaming-style transcript and translation
- source-linked fact extraction
- versioned, cited protocol guidance
- location verification and conflict handling
- deterministic resource eligibility and ranking
- Finland-wide synthetic ambulance/police/fire fleet map, six labelled 112 centres, city grouping, service icons, verified-incident route previews, and configurable Teams crew contact
- server-enforced human dispatch approval
- non-urgent automation with emergency escalation
- editable incident-record drafts, optimistic concurrency, uncertainty acknowledgement, and independent human review
- manual fallback and failure scenarios
- transactional, persistent session and audit evidence
- saved-call history, resume, and JSON evidence export
- evidence-ledger evaluation: replayed safety gates and the extraction benchmark are measured, time and capacity figures are modelled with ranges, published Finnish 112 figures are cited, and pilot-only questions are listed as "pilot will measure"
- searchable synthetic example library with longer multi-turn cases that retain uncertainty and end in human review
- executive view built from published Finnish 112 figures, a transparent call-timeline model (P10–P90) and replay-measured safety, with a provenance badge on every number
- gathered-session activity analytics, read-only Fabric ingestion views, Lakehouse/Power BI deployment assets and optional authenticated report embedding
- language coverage shown per platform support (Northern Sámi has no Azure speech or translation support, so no accuracy is claimed)
- audited transcription fallback with repeat, interpreter, alternative-text, and manual-note paths
- role simulation for every human stakeholder and bounded AI actor
- guided animated business demonstration using the functional API
- continuous Azure AI Speech transcription and FI/SV/EN/PL translation connected to saved synthetic calls
- early human-approved **simulated** response decisions while synthetic capture continues, with explicit review of subsequent evidence
- isolated synthetic shadow capture and append-only, reference-linked evaluator reviews
- optional, separately consented synthetic recording with source-linked segments and durable database chunks
- bounded browser transcript outbox, retained operator-note drafts, measured processing latency, and an explicit human gap-resolution loop
- live Azure neural-voice playback (text to speech)
- demo container and Azure Container Apps infrastructure
- a **Ministry showcase** (the opening view of the guided demo): a guided story of ten chapters and six deep-dive labs built on the Agency's published figures, with a provenance badge on every number (see [Ministry showcase](#ministry-showcase))

## Ministry showcase

The **guided demo** (`/?mode=demo`) opens on the **Ministry showcase**, a guided story of about 15 minutes for the Ministry of the Interior and the Emergency Response Centre Agency. It is built on the Agency's own published figures (performance agreement 2026–29, annual accounts 2025, budget proposal 2027). Every number carries a provenance badge, explained in [Executive and evaluation evidence](#executive-and-evaluation-evidence). All calls, voices and results are synthetic; nothing is a real emergency call and a human decides every dispatch.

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

More labs: **The five agents at work** (Northstar City played from a recording of the real API, with no server), **Quality at 100% coverage** (QA copilot), **Where is the caller?** (address resolution against handset position), **Inside the agents** (traced, bounded agents and a prompt-injection guard), **The calls that do not belong** (non-urgent classification with false containment first) and **eCall, text, devices and real-time text**.

Code layout: shared logic and tests live in `src/shared/ministry/<area>/` (`core`, `truth`, `language`, `resilience`, `capacity`, `assurance`, `agents`, `channels`, `trust`, `city`), the UI in `src/client/showcase/<area>/` with the shared kit in `core/`, and the resilience simulation API in `src/server/ministry/resilience/`. `src/shared/ministry/core/baseline.ts` holds every cited published figure with its source; labs import from it instead of retyping facts.

Honest limits, stated in the product as well: the call-timeline durations are assumptions that the training-room pilot must replace; the benchmark's speech channel is assumed, so it tests extraction and read-back logic, not Azure recognition; language-identification, address, retrieval and non-urgent evaluation sets were written by the same engineers who built the logic and show the cases they thought of; translations and call scripts are not validated by native speakers; Northern Sámi has no Azure speech or translation support, so no accuracy is shown for it.

## Local operation

### Interface languages and UI assessment

Use **Interface language** in the header (in the workstation, the language switch in the top bar) to select **Suomi**, **Svenska**, **English** or **Polski**. English is the default; the choice is saved in this browser and shared by both options. The operator workstation, the business, executive, evaluation, assurance and role views and the speech-demo controls use the selected interface language, with Finnish/Finland-Swedish/Polish date and number conventions where appropriate. The Ministry showcase translates its navigation, chapter titles, headline numbers and provenance vocabulary; long explanatory prose inside the labs falls back to English. The workstation also translates the protocol questions, findings, record text, audit events and unit reasons of the ten scenarios its shift plays (the six original ones and the four Polish ones); scenarios outside those are shown as recorded.

**Polish calls.** Four calls in the shift are spoken in Polish, by the caller and, where the script has one, the operator or the automated service, each a counterpart of a call that is already there: chest pain with a verified address, a place that exists in two towns, a flat number the caller corrects, and a pharmacy request that hides a collapsed person. They arrive in the queue with the others and can be added from **Training controls → Add a call to the queue** (marked **PL**). On a Polish screen a Polish caller needs no translation beside what was said; on a Finnish, Swedish or English screen the Polish original is shown under its translation, as for any other language. The callers are Polish speakers in Finland, so the addresses are Finnish and the centre is the one that takes every other call. The four calls are also in the Operations scenario library; they are not part of the scored evaluation suite.

The sections below describe the guided demo's views (**Operations**, **Business demo**, **Executive**, …) unless they say otherwise; the workstation is described in [docs/operator-workstation.md](docs/operator-workstation.md).

This changes interface text, not the recorded language of caller statements, clinical/protocol content, incident records, or audit evidence. Speech-recognition language is a separate control. The translations are demo terminology and require qualified Finnish/Swedish/Polish domain review before operational use; they are not evidence of clinical or language-fairness validation.

The [UI realism assessment](./docs/ui-realism-assessment.md) compares the demo with public OpenMRS, Oracle Health, OnCall Dispatch, OpenEMR and NHS design documentation. The guided demo is a plausible AI-assistance workspace, **not** a complete EHR or operational CAD replacement; the operator workstation closes several of the gaps that assessment lists (worklist, persistent incident context, resource status, density) but remains a simulated training environment without telephony, ERICA or live dispatch.

Requirements:

- Node.js 20 or newer
- npm 10 or newer

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. The API is available at `http://127.0.0.1:3001/api/health`.
The server binds to loopback by default. Set `HOST` explicitly only if another
interface is required; the application does not authenticate clients.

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
This POC has no application authentication: its token/configuration endpoints are
for an access-restricted synthetic demonstration only. Before exposing this feature
operationally, add authenticated, authorized access, token endpoint protection,
rate limits, approved fleet telemetry and a governed crew directory. Do not enter
real emergency locations or crew details in this demo.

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

Critical-fact suggestions retain source text and present/absent/uncertain assertions. Only explicitly declared FI/SV/EN/PL source and translation languages are extracted (the Polish patterns are stem-based, for example “ból w klatce piersiowej”, “nie oddycha”, “zasłabł”, and treat a bare “może” as “maybe” only at the start of a clause, because “nie może oddychać” is “cannot breathe”; a doubt such as “nie wiem, czy …” or “nie jestem pewien/pewna” makes a finding uncertain and pauses the assistant, and a request for a person, such as “proszę o rozmowę z człowiekiem” or “połączcie mnie z operatorem”, hands the call over, as in the other languages); missing translation-language metadata is not guessed. Unsupported source/target languages or missing translation provenance require manual handling even when the other language is extractable; original and translated evidence are retained. Bounded negation/question rules and original-versus-translation conflicts require human review, not clinical confidence claims. Uncertain findings require corrected text and an explicit assertion; confirmation rejects a changed source. Earlier critical findings prevent a later lost-property request from silently entering non-urgent automation.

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

`npm run verify` runs the first three. `npm run test:integration` runs the DocumentDB integration tests against an in-memory
MongoDB replica set (the first run downloads a MongoDB binary), and `npm run security` runs the security gates
([CI/CD](#cicd-and-shift-left-security)).

The server serves both the API and compiled web application. `HOST` defaults to
`127.0.0.1` and `PORT` to `3001`; the container explicitly binds `0.0.0.0` inside
its network namespace.

## Business review flow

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

The selected role changes the default dashboard and available actions. Only the call taker, dispatcher, and supervisor role values can approve a simulated dispatch, and the server checks that value. Roles are supplied by the client and are **not authenticated identities**.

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

## Azure deployment

The supplied infrastructure deploys the application to Azure Container Apps with:

- HTTPS-only application ingress, internal to the Container Apps environment by default;
- system-assigned managed identity;
- liveness and readiness probes on `GET /api/health/live` (no dependency checks, see [When the database is stopped](#when-the-database-is-stopped));
- Log Analytics;
- Azure Container Registry with a user-assigned managed identity authorized for image pulls before Container App provisioning;
- an Azure AI Speech S0 account for speech recognition and neural speech synthesis;
- a PostgreSQL 16 Flexible Server (Burstable B1ms, 32 GiB, seven-day backups) for shared conversation persistence;
- a TLS-verified database connection URL stored as a Container Apps secret;
- managed-identity Speech authentication with a resource-scoped **Cognitive Services Speech User** role and key authentication disabled;
- configurable warm replicas; and
- synthetic-only runtime configuration.

### Deploy with Azure Developer CLI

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

The Bicep template uses a public Microsoft bootstrap image only while the Container App is first provisioned, with ingress and health probes on port `80` at `/`. The `web` service uses the `main` deployment module so `azd deploy` reapplies the template with `SERVICE_WEB_IMAGE_NAME`, switching the image, ingress, and `/api/health` probes together to port `3001`. Subsequent provisioning reuses that image. The application's system-assigned identity remains enabled; registry pulls use a separate user-assigned identity with registry-scoped `AcrPull` permission.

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
| **AI assurance** | Optional step of every release (`gate` by default, `report` or `off` with a recorded reason): synthetic attacks on the guard, the agent pipeline, the API (as the release image) and the LLM extractor's defences, a replay of the 1,018 scenarios, every score held to a committed baseline, and, when a model is configured, the same attacks on a real one. Also runs on pull requests that touch the AI code and weekly. See [docs/ai-assurance.md](./docs/ai-assurance.md). |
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

## Architecture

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
and explicit-approval gates. Since role values are client supplied and there is
no application authentication, these gates do not establish real operator identity
or prevent a caller of the API from impersonating a role.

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

## Project structure

```text
src/client/            React entry (launcher, mode routing), i18n and shared UI
src/client/operator/   The 112 operator workstation: shift engine (shift/), call desk (workstation/), pages, chrome, map geometry
src/client/demo/       The guided demo shell: operations, business demo, executive, evaluation, assurance and role views
src/client/themes.css  Design tokens: one block per UI theme (see docs/ui-themes.md)
src/client/showcase/   Ministry showcase shell, shared kit and one directory per lab
src/server/data/       Synthetic scenarios and ground truth
src/server/domain/     Orchestration, safety policy, and evaluation engine
src/server/ministry/   Evidence ledger and the pull-the-plug resilience simulation API
src/server/            Express API and production host
src/shared/            Shared domain contracts
src/shared/ministry/   Pure logic and tests for the showcase labs; core/baseline.ts holds the cited published figures
infra/                 Azure Container Apps infrastructure (main.bicep, env.bicepparam for pipelines, bicepconfig.json)
.github/               Workflows (CI, Security, Deploy, Infrastructure, Start database) and Dependabot
scripts/ci/            Pipeline scripts: tool installer, smoke test, provision, release, database start, Azure bootstrap, image verification
docs/                  Assurance and handover evidence; cicd.md describes the pipelines
```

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
| `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX` | API rate limiting (default: 600 requests per 60s per client); `/api/health` is exempt. |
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
- enterprise identity provisioning (MFA, session revocation), private networking, full secrets automation, and durable evidence retention — basic auth/RBAC, Key Vault reference resolution, and an audit hash chain are implemented (see above), but are not enterprise identity or WORM storage;
- DPIA, threat model, national-security review, and operational accreditation;
- multi-region active-active high availability and a tested unplanned-failure drill — single-zone autoscaling, a PodDisruptionBudget, and a centre-local create/delete offline outbox are implemented, but regional failover is not;
- operator training and union/employee consultation;
- statistically adequate multilingual evaluation; and
- EU AI Act high-risk conformity planning.

## Executive and evaluation evidence

Both pages are built from the same three kinds of evidence and never mix them. Every number carries a provenance badge:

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

See [POC scope](./poc-scope.md), [implementation evidence](./docs/implementation-evidence.md), [assurance register](./docs/assurance-register.md), [regulatory findings and solution requirements](./docs/regulatory-requirements.md), and the [resilience, scale, and framework-alignment roadmap](./docs/resilience-scale-roadmap.md) for a prioritized backlog of not-yet-implemented capabilities.
