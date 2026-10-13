# Northstar 112 AI Operations POC

An Azure-ready, fully interactive proof of concept for safe AI assistance in a simulated Finnish 112 emergency call-taker workflow.

> **POC boundary:** This application uses synthetic data and deterministic simulated AI providers. It is not certified for operational emergency use and has no live dispatch integration.

## What is implemented

- 14 reproducible Finnish, Swedish, English, Russian, Arabic, Sámi, and unsupported-language scenarios
- streaming-style transcript and translation
- source-linked fact extraction
- versioned, cited protocol guidance
- location verification and conflict handling
- deterministic resource eligibility and ranking
- server-enforced human dispatch approval
- non-urgent automation with emergency escalation
- structured incident-record drafting and approval
- manual fallback and failure scenarios
- immutable in-session audit evidence
- value, safety, quality, fairness, and cost evaluation dashboard
- 30-day synthetic executive reporting for hospital and emergency-network leadership
- centre, clinical-pathway, language, safety, workforce-capacity, and financial KPIs
- audited transcription fallback with repeat, interpreter, alternative-text, and manual-note paths
- role simulation for every human stakeholder and bounded AI actor
- guided animated business demonstration using the functional API
- live Azure AI Speech microphone transcription (speech to text)
- live Azure neural-voice playback (text to speech)
- production container and Azure Container Apps infrastructure

## Local operation

Requirements:

- Node.js 20 or newer
- npm 10 or newer

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. The API is available at `http://localhost:3001/api/health`.

The synthetic workflows run without Azure credentials. To use the live speech-to-text and text-to-speech panel locally, set:

```bash
export SPEECH_REGION=northeurope
export SPEECH_KEY="<your Azure AI Speech key>"
npm run dev
```

The browser receives only a short-lived Speech authorization token. The subscription key remains on the server.

## Validation

```bash
npm run typecheck
npm test
npm run build
npm start
```

The production server listens on `PORT`, defaulting to `3001`, and serves both the API and compiled web application.

## Business review flow

1. Open **Business demo**.
2. Select **Run the story**.
3. Watch the functional Finnish chest-pain scenario progress.
4. Review the transcript, structured facts, protocol evidence, verified location, and response proposal.
5. Explicitly approve the simulated unit as the human operator.
6. Open **Evaluation** to review value and safety results.
7. Open **Executive** for the hospital and emergency-network KPI command view.
8. Open **Assurance** to review policy controls and the POC boundary.
9. Use **Operations** to replay all adversarial and degraded-mode scenarios.

### Live speech demonstration

1. Open **Operations** or **Business demo** and start a scenario.
2. In **Azure AI Speech demo**, choose Finnish, Swedish, or English.
3. Select **Start microphone transcription**, allow browser microphone access, and speak one phrase.
4. Verify that the Azure transcript appears in the panel.
5. Enter an operator prompt and select **Play synthesized speech**.
6. Verify that the selected Azure neural voice plays through the browser.

The live speech panel calls Azure AI Speech. The scenario transcript and all emergency outcomes remain synthetic and disconnected from live dispatch.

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

The selected role changes the default dashboard and available authority. Only the call taker, dispatcher, and supervisor can approve a simulated dispatch, and the server independently enforces this rule.

The actor lab also documents and exposes all seven automated actors: Call Assist, Triage Guidance, Location Verification, Dispatch Proposal, Incident Record, Non-Urgent Contact, and Safety Policy.

## Container

```bash
docker build -t northstar-112-poc:0.1.0 .
docker run --rm -p 3001:3001 northstar-112-poc:0.1.0
```

Verify:

```bash
curl http://localhost:3001/api/health
```

## Azure deployment

The supplied infrastructure deploys the application to Azure Container Apps with:

- HTTPS-only external ingress;
- system-assigned managed identity;
- liveness and readiness probes;
- Log Analytics;
- Azure Container Registry with managed-identity image pulls;
- an Azure AI Speech S0 account for speech recognition and neural speech synthesis;
- a Container Apps secret containing the Speech account key;
- configurable warm replicas; and
- synthetic-only runtime configuration.

### Deploy with Azure Developer CLI

Requirements:

- Azure Developer CLI (`azd`)
- an Azure subscription where you can create a resource group, role assignments, Container Apps, Container Registry, Log Analytics, and Azure AI Speech

Sign in and deploy the infrastructure and application:

```bash
azd auth login
azd env new
azd up
```

`azd up` prompts for the environment name, subscription, and region. It then:

1. creates the resource group and all resources from `infra/main.bicep`;
2. uploads the source and builds the application in Azure Container Registry with the root `Dockerfile`;
3. pushes the image to the provisioned Azure Container Registry;
4. deploys the image to the `web` Container App; and
5. prints the application endpoint.

For a non-interactive environment, configure the environment first:

```bash
azd env new northstar-demo
azd env set AZURE_SUBSCRIPTION_ID "<subscription-id>"
azd env set AZURE_LOCATION "northeurope"
azd up --no-prompt
```

Useful follow-up commands:

```bash
azd show
azd deploy web
azd monitor --overview
azd down
```

The Bicep template uses a public Microsoft bootstrap image only while the Container App is first provisioned. `azd deploy` replaces it with the image built from this repository.

For enterprise use, put authentication in front of the public ingress or configure internal ingress and private networking. The POC deliberately does not claim that the provided public demo topology satisfies production emergency-service accreditation.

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

All authority checks run on the server. The browser cannot bypass the operator/supervisor role, verified-location, available-unit, and explicit-approval gates.

## Project structure

```text
src/client/            React operator, demo, evaluation, and assurance UI
src/server/data/       Synthetic scenarios and ground truth
src/server/domain/     Orchestration, safety policy, and evaluation engine
src/server/            Express API and production host
src/shared/            Shared domain contracts
infra/                 Azure Container Apps infrastructure
docs/                  Assurance and handover evidence
```

## Production gaps

Before a controlled live pilot, replace simulated adapters with approved services and complete:

- operational telephony integration;
- approved speech and translation evaluation;
- authoritative protocol ingestion;
- production geospatial and dispatch-system adapters;
- identity, private networking, secrets, and evidence retention;
- DPIA, threat model, national-security review, and operational accreditation;
- high-availability and centre-local degraded operation;
- operator training and union/employee consultation;
- statistically adequate multilingual evaluation; and
- EU AI Act high-risk conformity planning.

## Reporting data

The executive dashboard is backed by a typed `/api/reporting/executive` endpoint with 30 days of deterministic synthetic sample data. It includes six response centres, five clinical pathways, six language categories, value calculations, safety controls, and management alerts. Every view is labelled synthetic; these figures demonstrate the reporting contract and presentation, not observed hospital or emergency-service performance.

See [POC scope](./poc-scope.md), [implementation evidence](./docs/implementation-evidence.md), and [assurance register](./docs/assurance-register.md).
