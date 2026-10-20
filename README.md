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
- transactional, persistent session and audit evidence
- saved-call history, resume, and JSON evidence export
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

### Interface languages and UI assessment

Use **Interface language** in the header to select **Suomi**, **Svenska**, or **English**. English is the default; the choice is saved in this browser. All six views and speech-demo controls use the selected interface language, with Finnish/Finland-Swedish date and number conventions where appropriate.

This changes interface text, not the recorded language of caller statements, clinical/protocol content, incident records, or audit evidence. Speech-recognition language is a separate control. The translations are demo terminology and require qualified Finnish/Swedish domain review before operational use; they are not evidence of clinical or language-fairness validation.

The [UI realism assessment](./docs/ui-realism-assessment.md) compares the demo with public OpenMRS, Oracle Health, OnCall Dispatch, OpenEMR and NHS design documentation. The demo is a plausible AI-assistance workspace, **not** a complete EHR or operational CAD replacement.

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

**Privacy and retention boundary:** persist synthetic scenario data only. Do not enter real caller information in manual notes. Microphone audio and the separate live Speech panel's recognized text are **not recorded or saved** in session history. Sessions have no automatic expiry; the existing `DELETE /api/sessions/:id` explicitly removes a synthetic session and its events. This is demo cleanup, not a legally approved retention/deletion policy.

The demo still has no enterprise authentication or per-user history isolation. Put approved authentication/access controls in front of it before exposing stored data, and do not use it with live emergency data. Application-level audit append checks and managed database backups do not constitute WORM storage, non-repudiation, recording linkage, or statutory evidence retention. Production additionally requires an approved retention schedule, recording/object storage, lawful processing, least-privilege database identity, private networking, backup/restore exercises, and legal/security approval.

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

That command uses disposable container-local storage. To retain synthetic sessions across container replacement, use a named volume:

```bash
docker run --rm -p 3001:3001 \
  --mount source=northstar-112-data,target=/app/data \
  northstar-112-poc:0.1.0
```

Use `DATABASE_URL` instead for multiple containers/replicas; never mount a shared PGlite directory across them.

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
azd env set DATABASE_ADMIN_PASSWORD "<unique-strong-password-at-least-16-characters>"
azd up
```

`azd up` prompts for the subscription and primary application region. `AZURE_AI_SERVICES_LOCATION` independently selects the Azure AI Speech region; if unset or empty, Speech uses the primary application region. The application's `SPEECH_REGION` is configured automatically to match the Speech account. The deployment then:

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
azd env set AZURE_AI_SERVICES_LOCATION "swedencentral"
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

For enterprise use, put authentication in front of the public ingress or configure internal ingress and private networking. The POC deliberately does not claim that the provided public demo topology satisfies production emergency-service accreditation.

If Speech reports a token HTTP 401/403, check the authentication mode before changing the language: token acquisition is language-independent. A resource with `disableLocalAuth: true` rejects the key-based token endpoint. Deploy the managed-identity configuration, verify `SPEECH_ENDPOINT` points to the resource's custom subdomain, and allow time for the Speech role assignment to propagate. Do not enable keys merely to bypass an organizational policy. The public demo token endpoint must be protected by enterprise authentication before use outside a controlled synthetic demonstration.

The database adds ongoing Azure cost. Provisioning requires PostgreSQL Flexible Server quota in the selected region. Supply a real unique password securely (for example through your secret manager/CI), not the placeholder above; do not commit it. The synthetic POC uses the database administrator for schema initialization and permits Azure-service database ingress, with certificate-verified TLS. This is not a production least-privilege/private-network design. The configured seven-day database backup window is not a legal record-retention decision.

The example Bicep parameter file deliberately leaves `databaseAdminPassword` empty and will not deploy unchanged. Supply that secure parameter through your deployment tooling; the `azd` parameter file resolves it from `DATABASE_ADMIN_PASSWORD`.

#### Database password validation during service deployment

If `deploy-web` fails with `databaseAdminPassword.minLength`, check `DATABASE_ADMIN_PASSWORD` in the active `azd` environment. Both provisioning and service deployment resolve this variable because `azd deploy web` reapplies the infrastructure template. A password supplied through another mechanism during initial provisioning does not replace this environment variable.

Select the intended environment and configure its **existing** database administrator password (at least 16 characters) through your approved secret-handling workflow, then rerun `azd deploy web`. Do not print the password, commit the local `.azure` directory, weaken the template constraint, or generate a replacement for an already-provisioned database merely to bypass validation. Changing an existing database credential requires a coordinated rotation of the database password and application connection secret.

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
